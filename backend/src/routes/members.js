import { Router } from 'express';
import pool from '../config/db.js';
import { computeEmbeddingHash, normalizeVector } from '../services/matchingService.js';

const router = Router();

/**
 * Lists all members along with their latest subscription status and embedding count.
 */
router.get('/', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM v_member_access_status ORDER BY member_id DESC'
    );
    res.json({ members: rows });
  } catch (err) {
    next(err);
  }
});

/**
 * Lists available subscription plans.
 */
router.get('/plans', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, duration_days, price_cents, allowed_zones FROM subscription_plans WHERE is_active = 1 ORDER BY duration_days ASC'
    );
    res.json({ plans: rows });
  } catch (err) {
    next(err);
  }
});

/**
 * Creates a new member and optionally an initial subscription.
 */
router.post('/', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const {
      member_code,
      first_name,
      last_name,
      email = null,
      phone = null,
      status = 'active',
      biometric_consent = false,
      plan_id = null,
      payment_status = 'paid',
    } = req.body || {};

    if (!first_name || !last_name) {
      return res.status(400).json({ error: 'first_name et last_name sont obligatoires' });
    }

    const code =
      member_code && String(member_code).trim()
        ? String(member_code).trim()
        : `MBR-${Date.now().toString().slice(-6)}`;

    const consentFlag = biometric_consent ? 1 : 0;

    await conn.beginTransaction();

    const [result] = await conn.query(
      `INSERT INTO members (member_code, first_name, last_name, email, phone, status, biometric_consent, consent_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        code,
        String(first_name).trim(),
        String(last_name).trim(),
        email ? String(email).trim() : null,
        phone ? String(phone).trim() : null,
        status,
        consentFlag,
        consentFlag ? new Date() : null,
      ]
    );

    const memberId = result.insertId;

    if (plan_id) {
      const [plans] = await conn.query(
        'SELECT id, duration_days FROM subscription_plans WHERE id = ? AND is_active = 1',
        [Number(plan_id)]
      );
      if (plans.length === 0) {
        await conn.rollback();
        return res.status(400).json({ error: 'Formule d abonnement introuvable' });
      }
      const duration = plans[0].duration_days;
      await conn.query(
        `INSERT INTO subscriptions (member_id, plan_id, start_date, end_date, payment_status)
         VALUES (?, ?, CURDATE(), DATE_ADD(CURDATE(), INTERVAL ? DAY), ?)`,
        [memberId, Number(plan_id), duration, payment_status]
      );
    }

    await conn.commit();

    const [created] = await pool.query(
      'SELECT * FROM v_member_access_status WHERE member_id = ?',
      [memberId]
    );
    return res.status(201).json({ member: created[0] });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Code membre ou email déjà existant' });
    }
    return next(err);
  } finally {
    conn.release();
  }
});

/**
 * Updates member status, biometric consent, or latest subscription payment status.
 */
router.patch('/:id', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const memberId = Number(req.params.id);
    const { status, biometric_consent, payment_status } = req.body || {};

    const [existing] = await conn.query('SELECT id FROM members WHERE id = ?', [memberId]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Membre introuvable' });
    }

    await conn.beginTransaction();

    if (status !== undefined) {
      await conn.query('UPDATE members SET status = ? WHERE id = ?', [status, memberId]);
    }

    if (biometric_consent !== undefined) {
      const consentFlag = biometric_consent ? 1 : 0;
      await conn.query(
        'UPDATE members SET biometric_consent = ?, consent_date = ? WHERE id = ?',
        [consentFlag, consentFlag ? new Date() : null, memberId]
      );
      // RGPD: withdrawing biometric consent purges stored embeddings
      if (!consentFlag) {
        await conn.query('DELETE FROM face_embeddings WHERE member_id = ?', [memberId]);
      }
    }

    if (payment_status !== undefined) {
      await conn.query(
        `UPDATE subscriptions SET payment_status = ?
         WHERE id = (
           SELECT id FROM (
             SELECT id FROM subscriptions WHERE member_id = ? ORDER BY end_date DESC, id DESC LIMIT 1
           ) AS latest_sub
         )`,
        [payment_status, memberId]
      );
    }

    await conn.commit();

    const [updated] = await pool.query(
      'SELECT * FROM v_member_access_status WHERE member_id = ?',
      [memberId]
    );
    return res.json({ member: updated[0] });
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    conn.release();
  }
});

/**
 * Enrolls one or more facial embedding vectors for a consenting member.
 */
router.post('/:id/embeddings', async (req, res, next) => {
  try {
    const memberId = Number(req.params.id);
    const { embeddings, model_version = 'human-faceres-v1' } = req.body || {};

    if (!Array.isArray(embeddings) || embeddings.length === 0) {
      return res.status(400).json({ error: 'Au moins un vecteur facial est requis' });
    }

    const [members] = await pool.query(
      'SELECT id, biometric_consent FROM members WHERE id = ?',
      [memberId]
    );
    if (members.length === 0) {
      return res.status(404).json({ error: 'Membre introuvable' });
    }
    if (!members[0].biometric_consent) {
      return res.status(403).json({
        error: 'Consentement biométrique requis avant d enregistrer des vecteurs faciaux',
      });
    }

    let inserted = 0;
    for (let i = 0; i < embeddings.length; i += 1) {
      const item = embeddings[i];
      const normalized = normalizeVector(item.vector);
      const hash = computeEmbeddingHash(normalized);
      const qualityScore = Number(item.quality_score ?? 1.0);
      const isPrimary = i === 0 ? 1 : 0;

      const [result] = await pool.query(
        `INSERT IGNORE INTO face_embeddings
          (member_id, embedding_vector, vector_dim, model_version, embedding_hash, quality_score, is_primary)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          memberId,
          JSON.stringify(normalized),
          normalized.length,
          model_version,
          hash,
          qualityScore,
          isPrimary,
        ]
      );
      inserted += result.affectedRows;
    }

    return res.status(201).json({
      member_id: memberId,
      saved_count: inserted,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * Deletes a member (cascades to subscriptions and face_embeddings).
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const memberId = Number(req.params.id);
    const [result] = await pool.query('DELETE FROM members WHERE id = ?', [memberId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Membre introuvable' });
    }
    return res.json({ deleted: true, member_id: memberId });
  } catch (err) {
    return next(err);
  }
});

export default router;
