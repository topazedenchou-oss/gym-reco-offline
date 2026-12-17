import { Router } from 'express';
import pool from '../config/db.js';
import { computeEmbeddingHash, normalizeVector } from '../services/surveillanceService.js';

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        ap.*,
        (SELECT COUNT(*) FROM person_embeddings pe WHERE pe.person_id = ap.id) AS embeddings_count
      FROM authorized_persons ap
      ORDER BY ap.id DESC
    `);
    res.json({ personnel: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { badge_code, full_name, department = '', role = 'employee' } = req.body || {};
    if (!full_name) {
      return res.status(400).json({ error: 'full_name est obligatoire' });
    }
    const code =
      badge_code && String(badge_code).trim()
        ? String(badge_code).trim()
        : `EMP-${Date.now().toString().slice(-6)}`;

    const [result] = await pool.query(
      `INSERT INTO authorized_persons (badge_code, full_name, department, role, is_active)
       VALUES (?, ?, ?, ?, 1)`,
      [code, String(full_name).trim(), department || null, role]
    );
    const [rows] = await pool.query('SELECT * FROM authorized_persons WHERE id = ?', [
      result.insertId,
    ]);
    return res.status(201).json({ person: rows[0] });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Code badge déjà existant' });
    }
    return next(err);
  }
});

router.post('/:id/embeddings', async (req, res, next) => {
  try {
    const personId = Number(req.params.id);
    const { embeddings } = req.body || {};
    if (!Array.isArray(embeddings) || embeddings.length === 0) {
      return res.status(400).json({ error: 'Au moins un vecteur facial est requis' });
    }

    const [existing] = await pool.query('SELECT id FROM authorized_persons WHERE id = ?', [
      personId,
    ]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Employé introuvable' });
    }

    let saved = 0;
    for (const item of embeddings) {
      const normalized = normalizeVector(item.vector);
      const hash = computeEmbeddingHash(normalized);
      const [result] = await pool.query(
        `INSERT IGNORE INTO person_embeddings (person_id, embedding_vector, vector_dim, embedding_hash, quality_score)
         VALUES (?, ?, ?, ?, ?)`,
        [personId, JSON.stringify(normalized), normalized.length, hash, Number(item.quality_score ?? 1)]
      );
      saved += result.affectedRows;
    }

    return res.status(201).json({ person_id: personId, saved_count: saved });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const [result] = await pool.query('DELETE FROM authorized_persons WHERE id = ?', [
      Number(req.params.id),
    ]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Employé introuvable' });
    }
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
