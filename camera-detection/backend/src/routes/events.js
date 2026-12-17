import { Router } from 'express';
import pool from '../config/db.js';
import {
  deleteCaptureFile,
  normalizePlate,
  saveCaptureImage,
} from '../services/surveillanceService.js';

const router = Router();

async function getSurveillanceSettings() {
  const [rows] = await pool.query('SELECT setting_key, setting_value FROM surveillance_settings');
  const settings = {
    match_threshold: 0.60,
    unknown_reid_threshold: 0.58,
    dedup_window_sec: 180,
    object_min_confidence: 0.35,
  };
  for (const row of rows) {
    const num = Number(row.setting_value);
    settings[row.setting_key] = Number.isFinite(num) ? num : row.setting_value;
  }
  return settings;
}

router.get('/gallery', async (_req, res, next) => {
  try {
    const settings = await getSurveillanceSettings();
    const [persons] = await pool.query(
      'SELECT id, badge_code, full_name, department, role FROM authorized_persons WHERE is_active = 1'
    );
    const [embeddings] = await pool.query(
      `SELECT pe.person_id, pe.embedding_vector
       FROM person_embeddings pe
       INNER JOIN authorized_persons ap ON ap.id = pe.person_id
       WHERE ap.is_active = 1`
    );
    const parsedEmbeddings = embeddings.map((e) => ({
      person_id: e.person_id,
      embedding_vector:
        typeof e.embedding_vector === 'string'
          ? JSON.parse(e.embedding_vector)
          : e.embedding_vector,
    }));
    const [vehicles] = await pool.query('SELECT * FROM authorized_vehicles');
    const [cameras] = await pool.query(
      'SELECT * FROM camera_sources WHERE is_active = 1 ORDER BY id ASC'
    );

    res.json({ settings, persons, embeddings: parsedEmbeddings, vehicles, cameras });
  } catch (err) {
    next(err);
  }
});

/**
 * Deduplicated event upsert: creates 1 row + saves 1 capture when track_key is new,
 * then only updates seen_count / last_seen_at (and optional OCR plate) on subsequent frames.
 */
router.post('/upsert', async (req, res, next) => {
  try {
    const {
      track_key,
      entity_category,
      object_label,
      person_id = null,
      detected_plate = null,
      confidence_score = null,
      liveness_score = null,
      bbox = null,
      source_code = 'DRONE-USINE-01',
      capture_base64 = null,
      upgrade_capture = false,
      access_status = null,
    } = req.body || {};

    if (!track_key || !entity_category || !object_label) {
      return res
        .status(400)
        .json({ error: 'track_key, entity_category et object_label sont obligatoires' });
    }

    const [cams] = await pool.query(
      'SELECT id FROM camera_sources WHERE source_code = ? LIMIT 1',
      [source_code]
    );
    const cameraId = cams[0]?.id || null;

    const cleanPlate = normalizePlate(detected_plate) || null;
    let vehicleId = null;
    let resolvedStatus = access_status || (person_id ? 'authorized' : 'unknown');

    if (entity_category === 'vehicle') {
      if (cleanPlate) {
        const [vehRows] = await pool.query(
          'SELECT id, is_authorized FROM authorized_vehicles WHERE plate_number = ? LIMIT 1',
          [cleanPlate]
        );
        if (vehRows.length > 0) {
          vehicleId = vehRows[0].id;
          resolvedStatus = vehRows[0].is_authorized ? 'authorized' : 'unauthorized';
        } else {
          resolvedStatus = 'unauthorized';
        }
      } else {
        resolvedStatus = access_status || 'plate_pending';
      }
    }

    const [existing] = await pool.query(
      'SELECT id, capture_path, detected_plate, vehicle_id, access_status FROM surveillance_events WHERE track_key = ? LIMIT 1',
      [track_key]
    );

    if (existing.length > 0) {
      const row = existing[0];
      const nextPlate = cleanPlate || row.detected_plate;
      const nextVehicleId = vehicleId ?? row.vehicle_id;
      const nextStatus = cleanPlate ? resolvedStatus : row.access_status;

      let nextCapturePath = row.capture_path;
      let nextBboxStr = null;
      if (upgrade_capture && capture_base64) {
        const replacedPath = saveCaptureImage(capture_base64, track_key);
        if (replacedPath) {
          if (row.capture_path && row.capture_path !== replacedPath) {
            deleteCaptureFile(row.capture_path);
          }
          nextCapturePath = replacedPath;
        }
      }
      if (bbox) {
        nextBboxStr = JSON.stringify(bbox);
      }

      await pool.query(
        `UPDATE surveillance_events
         SET seen_count = seen_count + 1,
             last_seen_at = NOW(),
             detected_plate = ?,
             vehicle_id = ?,
             access_status = ?,
             confidence_score = COALESCE(?, confidence_score),
             liveness_score = COALESCE(?, liveness_score),
             bbox_json = COALESCE(?, bbox_json),
             capture_path = ?
         WHERE id = ?`,
        [
          nextPlate,
          nextVehicleId,
          nextStatus,
          confidence_score,
          liveness_score,
          nextBboxStr,
          nextCapturePath,
          row.id,
        ]
      );

      const [updated] = await pool.query('SELECT * FROM surveillance_events WHERE id = ?', [row.id]);
      return res.json({ created: false, event: updated[0] });
    }

    const capturePath = saveCaptureImage(capture_base64, track_key);
    const bboxStr = bbox ? JSON.stringify(bbox) : null;

    const [inserted] = await pool.query(
      `INSERT INTO surveillance_events
        (track_key, entity_category, object_label, person_id, vehicle_id, camera_id, detected_plate, access_status, confidence_score, liveness_score, bbox_json, capture_path, seen_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        track_key,
        entity_category,
        object_label,
        person_id,
        vehicleId,
        cameraId,
        cleanPlate,
        resolvedStatus,
        confidence_score,
        liveness_score,
        bboxStr,
        capturePath,
      ]
    );

    const [createdRows] = await pool.query('SELECT * FROM surveillance_events WHERE id = ?', [
      inserted.insertId,
    ]);
    return res.status(201).json({ created: true, event: createdRows[0] });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/plate', async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    const cleanPlate = normalizePlate(req.body?.plate_number);
    if (!cleanPlate) {
      return res.status(400).json({ error: 'Numéro d immatriculation invalide' });
    }

    const [vehRows] = await pool.query(
      'SELECT id, is_authorized FROM authorized_vehicles WHERE plate_number = ? LIMIT 1',
      [cleanPlate]
    );
    const vehicleId = vehRows[0]?.id || null;
    const status =
      vehRows.length > 0 ? (vehRows[0].is_authorized ? 'authorized' : 'unauthorized') : 'unauthorized';

    const [result] = await pool.query(
      `UPDATE surveillance_events
       SET detected_plate = ?, vehicle_id = ?, access_status = ?
       WHERE id = ?`,
      [cleanPlate, vehicleId, status, eventId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Événement introuvable' });
    }
    const [rows] = await pool.query('SELECT * FROM surveillance_events WHERE id = ?', [eventId]);
    return res.json({ event: rows[0] });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const category = req.query.category || null;
    const sourceCode = req.query.source_code || null;
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 60)));

    let sql = `
      SELECT
        se.*,
        ap.badge_code,
        ap.full_name,
        ap.department,
        av.company_name,
        av.driver_name,
        cs.source_code,
        cs.name AS camera_name,
        cs.source_kind,
        cs.zone_name
      FROM surveillance_events se
      LEFT JOIN authorized_persons ap ON ap.id = se.person_id
      LEFT JOIN authorized_vehicles av ON av.id = se.vehicle_id
      LEFT JOIN camera_sources cs ON cs.id = se.camera_id
    `;
    const conditions = [];
    const params = [];
    if (category) {
      conditions.push('se.entity_category = ?');
      params.push(category);
    }
    if (sourceCode) {
      conditions.push('cs.source_code = ?');
      params.push(sourceCode);
    }
    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }
    sql += ' ORDER BY se.last_seen_at DESC, se.id DESC LIMIT ?';
    params.push(limit);

    const [rows] = await pool.query(sql, params);
    const events = rows.map((row) => ({
      ...row,
      bbox:
        typeof row.bbox_json === 'string'
          ? JSON.parse(row.bbox_json)
          : row.bbox_json || null,
    }));
    res.json({ events });
  } catch (err) {
    next(err);
  }
});

router.get('/stats', async (req, res, next) => {
  try {
    const sourceCode = req.query.source_code || null;
    const params = [];
    let sql = `
      SELECT
        COUNT(*) AS total_events,
        SUM(CASE WHEN se.entity_category = 'person' THEN 1 ELSE 0 END) AS unique_persons,
        SUM(CASE WHEN se.entity_category = 'vehicle' THEN 1 ELSE 0 END) AS unique_vehicles,
        SUM(CASE WHEN se.object_label = 'truck' THEN 1 ELSE 0 END) AS trucks_count,
        SUM(CASE WHEN se.detected_plate IS NOT NULL THEN 1 ELSE 0 END) AS plates_read,
        SUM(CASE WHEN se.access_status IN ('unknown', 'unauthorized') THEN 1 ELSE 0 END) AS security_alerts
      FROM surveillance_events se
      LEFT JOIN camera_sources cs ON cs.id = se.camera_id
    `;
    if (sourceCode) {
      sql += ' WHERE cs.source_code = ?';
      params.push(sourceCode);
    }
    const [[counts]] = await pool.query(sql, params);
    res.json({ stats: counts });
  } catch (err) {
    next(err);
  }
});

export default router;
