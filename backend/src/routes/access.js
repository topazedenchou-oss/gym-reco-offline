import { Router } from 'express';
import pool from '../config/db.js';
import {
  evaluateMemberAccess,
  findBestMatch,
  normalizeVector,
} from '../services/matchingService.js';
import { getSystemSettings } from '../services/settingsService.js';

const router = Router();

/**
 * Identifies a captured facial embedding against enrolled members and logs the access attempt.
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
    const matchThreshold = Number(settings.match_threshold);
    const livenessThreshold = Number(settings.liveness_threshold);

    // Resolve kiosk device if registered
    const [kiosks] = await pool.query(
      'SELECT id FROM kiosk_devices WHERE device_code = ? AND is_active = 1 LIMIT 1',
      [kiosk_code]
    );
    const kioskId = kiosks.length > 0 ? kiosks[0].id : null;
    if (kioskId) {
      await pool.query('UPDATE kiosk_devices SET last_seen_at = NOW() WHERE id = ?', [kioskId]);
    }

    const livenessVal = Number(liveness_score);
    if (!Number.isFinite(livenessVal) || livenessVal < livenessThreshold) {
      await pool.query(
        `INSERT INTO access_logs (member_id, kiosk_id, recognition_status, confidence_score, liveness_score, processing_ms, reason)
         VALUES (NULL, ?, 'denied_spoof', NULL, ?, ?, ?)`,
        [kioskId, Number.isFinite(livenessVal) ? livenessVal : 0, Number(processing_ms) || 0, 'Score anti-usurpation (liveness) insuffisant']
      );
      return res.json({
        allowed: false,
        recognition_status: 'denied_spoof',
        confidence_score: null,
        liveness_score: livenessVal,
        reason: 'Suspicion d usurpation (visage non vivant)',
        member: null,
      });
    }

    if (!Array.isArray(embedding) || embedding.length === 0) {
      return res.status(400).json({ error: 'Vecteur facial manquant' });
    }

    const normalizedProbe = normalizeVector(embedding);

    const [candidates] = await pool.query(
      `SELECT fe.member_id, fe.embedding_vector
       FROM face_embeddings fe
       INNER JOIN members m ON m.id = fe.member_id
       WHERE m.biometric_consent = 1`
    );

    const match = findBestMatch(normalizedProbe, candidates, matchThreshold);

    if (!match.matched) {
      await pool.query(
        `INSERT INTO access_logs (member_id, kiosk_id, recognition_status, confidence_score, liveness_score, processing_ms, reason)
         VALUES (NULL, ?, 'denied_unknown', ?, ?, ?, ?)`,
        [kioskId, match.bestScore, livenessVal, Number(processing_ms) || 0, 'Aucun membre correspondant au seuil configuré']
      );
      return res.json({
        allowed: false,
        recognition_status: 'denied_unknown',
        confidence_score: Number(match.bestScore.toFixed(4)),
        liveness_score: livenessVal,
        reason: 'Visage non reconnu',
        member: null,
      });
    }

    const [statusRows] = await pool.query(
      'SELECT * FROM v_member_access_status WHERE member_id = ? LIMIT 1',
      [match.bestMemberId]
    );
    const memberRow = statusRows[0] || null;
    const decision = evaluateMemberAccess(memberRow);

    await pool.query(
      `INSERT INTO access_logs (member_id, kiosk_id, recognition_status, confidence_score, liveness_score, processing_ms, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        match.bestMemberId,
        kioskId,
        decision.recognitionStatus,
        match.bestScore,
        livenessVal,
        Number(processing_ms) || 0,
        decision.reason,
      ]
    );

    return res.json({
      allowed: decision.allowed,
      recognition_status: decision.recognitionStatus,
      confidence_score: Number(match.bestScore.toFixed(4)),
      liveness_score: livenessVal,
      reason: decision.reason,
      member: memberRow,
    });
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
