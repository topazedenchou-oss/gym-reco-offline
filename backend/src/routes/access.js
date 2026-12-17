import { Router } from 'express';
import pool from '../config/db.js';
import {
  evaluateMemberAccess,
  findBestMatch,
  normalizeVector,
} from '../services/matchingService.js';
import { getSystemSettings } from '../services/settingsService.js';

const router = Router();
const lastLogTimestamps = new Map();

async function resolveKioskId(kioskCode) {
  const [kiosks] = await pool.query(
    'SELECT id FROM kiosk_devices WHERE device_code = ? AND is_active = 1 LIMIT 1',
    [kioskCode]
  );
  const kioskId = kiosks.length > 0 ? kiosks[0].id : null;
  if (kioskId) {
    await pool.query('UPDATE kiosk_devices SET last_seen_at = NOW() WHERE id = ?', [kioskId]);
  }
  return kioskId;
}

async function loadActiveCandidates() {
  const [candidates] = await pool.query(
    `SELECT fe.member_id, fe.embedding_vector
     FROM face_embeddings fe
     INNER JOIN members m ON m.id = fe.member_id
     WHERE m.biometric_consent = 1`
  );
  return candidates;
}

async function loadMemberStatusById(memberId, cacheMap = null) {
  if (cacheMap && cacheMap.has(memberId)) {
    return cacheMap.get(memberId);
  }
  const [rows] = await pool.query(
    'SELECT * FROM v_member_access_status WHERE member_id = ? LIMIT 1',
    [memberId]
  );
  const row = rows[0] || null;
  if (cacheMap) cacheMap.set(memberId, row);
  return row;
}

async function evaluateFaceProbe({
  embedding,
  liveness_score = 1.0,
  candidates,
  settings,
  memberStatusCache,
}) {
  const livenessThreshold = Number(settings.liveness_threshold);
  const matchThreshold = Number(settings.match_threshold);
  const livenessVal = Number(liveness_score);

  if (!Number.isFinite(livenessVal) || livenessVal < livenessThreshold) {
    return {
      allowed: false,
      recognition_status: 'denied_spoof',
      confidence_score: null,
      liveness_score: Number.isFinite(livenessVal) ? livenessVal : 0,
      reason: 'Suspicion d usurpation (visage non vivant)',
      member: null,
      logReason: 'Score anti-usurpation (liveness) insuffisant',
    };
  }

  if (!Array.isArray(embedding) || embedding.length === 0) {
    return {
      allowed: false,
      recognition_status: 'denied_unknown',
      confidence_score: null,
      liveness_score: livenessVal,
      reason: 'Vecteur facial manquant',
      member: null,
      logReason: 'Vecteur facial manquant',
    };
  }

  const normalizedProbe = normalizeVector(embedding);
  const match = findBestMatch(normalizedProbe, candidates, matchThreshold);

  if (!match.matched) {
    return {
      allowed: false,
      recognition_status: 'denied_unknown',
      confidence_score: Number(match.bestScore.toFixed(4)),
      liveness_score: livenessVal,
      reason: 'Visage non reconnu',
      member: null,
      logReason: 'Aucun membre correspondant au seuil configuré',
    };
  }

  const memberRow = await loadMemberStatusById(match.bestMemberId, memberStatusCache);
  const decision = evaluateMemberAccess(memberRow);

  return {
    allowed: decision.allowed,
    recognition_status: decision.recognitionStatus,
    confidence_score: Number(match.bestScore.toFixed(4)),
    liveness_score: livenessVal,
    reason: decision.reason,
    member: memberRow,
    logReason: decision.reason,
  };
}

async function insertAccessLog({ kioskId, processingMs, outcome }) {
  await pool.query(
    `INSERT INTO access_logs (member_id, kiosk_id, recognition_status, confidence_score, liveness_score, processing_ms, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      outcome.member ? outcome.member.member_id : null,
      kioskId,
      outcome.recognition_status,
      outcome.confidence_score,
      outcome.liveness_score,
      Number(processingMs) || 0,
      outcome.logReason,
    ]
  );
}

/**
 * Returns enrolled facial embeddings and member access statuses for fast local matching.
 */
router.get('/gallery', async (_req, res, next) => {
  try {
    const settings = await getSystemSettings();
    const candidates = await loadActiveCandidates();
    const parsedCandidates = candidates.map((c) => ({
      member_id: c.member_id,
      embedding_vector:
        typeof c.embedding_vector === 'string'
          ? JSON.parse(c.embedding_vector)
          : c.embedding_vector,
    }));

    const [members] = await pool.query(
      'SELECT * FROM v_member_access_status WHERE biometric_consent = 1'
    );

    res.json({
      settings,
      candidates: parsedCandidates,
      members,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Single-face identification (photo test / direct call). Always logs the attempt.
 */
router.post('/identify', async (req, res, next) => {
  try {
    const {
      embedding,
      liveness_score = 1.0,
      processing_ms = 0,
      kiosk_code = 'KIOSK-ENTREE-01',
    } = req.body || {};

    const settings = await getSystemSettings();
    const kioskId = await resolveKioskId(kiosk_code);

    if (
      (!Array.isArray(embedding) || embedding.length === 0) &&
      Number(liveness_score) >= Number(settings.liveness_threshold)
    ) {
      return res.status(400).json({ error: 'Vecteur facial manquant' });
    }

    const candidates = await loadActiveCandidates();
    const outcome = await evaluateFaceProbe({
      embedding,
      liveness_score,
      candidates,
      settings,
    });

    await insertAccessLog({ kioskId, processingMs: processing_ms, outcome });

    const { logReason: _ignored, ...publicOutcome } = outcome;
    return res.json(publicOutcome);
  } catch (err) {
    return next(err);
  }
});

/**
 * Multi-face batch identification for video / live webcam frames.
 * Evaluates all detected faces simultaneously and throttles DB logging per member.
 */
router.post('/identify-batch', async (req, res, next) => {
  try {
    const {
      faces = [],
      processing_ms = 0,
      kiosk_code = 'KIOSK-ENTREE-01',
    } = req.body || {};

    if (!Array.isArray(faces) || faces.length === 0) {
      return res.json({ results: [] });
    }

    const settings = await getSystemSettings();
    const cooldownMs = Number(settings.cooldown_ms || 3500);
    const kioskId = await resolveKioskId(kiosk_code);
    const candidates = await loadActiveCandidates();
    const memberStatusCache = new Map();
    const now = Date.now();
    const results = [];

    for (let i = 0; i < faces.length; i += 1) {
      const faceInput = faces[i] || {};
      const outcome = await evaluateFaceProbe({
        embedding: faceInput.embedding,
        liveness_score: faceInput.liveness_score ?? 1.0,
        candidates,
        settings,
        memberStatusCache,
      });

      const logKey = outcome.member
        ? `member:${outcome.member.member_id}`
        : outcome.recognition_status;
      const lastLoggedAt = lastLogTimestamps.get(logKey) || 0;
      let logged = false;

      if (now - lastLoggedAt >= cooldownMs) {
        await insertAccessLog({ kioskId, processingMs: processing_ms, outcome });
        lastLogTimestamps.set(logKey, now);
        logged = true;
      }

      const { logReason: _ignored, ...publicOutcome } = outcome;
      results.push({
        faceIndex: i,
        box: faceInput.box || null,
        logged,
        ...publicOutcome,
      });
    }

    return res.json({ results });
  } catch (err) {
    return next(err);
  }
});

/**
 * Returns recent access logs with member and kiosk metadata.
 */
router.get('/logs', async (req, res, next) => {
  try {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
    const statusFilter = req.query.status || null;

    let query = `
      SELECT
        al.id,
        al.member_id,
        m.member_code,
        m.first_name,
        m.last_name,
        kd.device_code AS kiosk_code,
        kd.name AS kiosk_name,
        al.recognition_status,
        al.confidence_score,
        al.liveness_score,
        al.processing_ms,
        al.reason,
        al.created_at
      FROM access_logs al
      LEFT JOIN members m ON m.id = al.member_id
      LEFT JOIN kiosk_devices kd ON kd.id = al.kiosk_id
    `;
    const params = [];
    if (statusFilter) {
      query += ' WHERE al.recognition_status = ?';
      params.push(statusFilter);
    }
    query += ' ORDER BY al.created_at DESC, al.id DESC LIMIT ?';
    params.push(limit);

    const [logs] = await pool.query(query, params);
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

export default router;
