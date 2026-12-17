import { Router } from 'express';
import pool from '../config/db.js';
import { getSystemSettings } from '../services/settingsService.js';

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    const settings = await getSystemSettings();
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.put('/', async (req, res, next) => {
  try {
    const allowedKeys = [
      'match_threshold',
      'liveness_threshold',
      'target_fps',
      'capture_resolution',
      'cooldown_ms',
    ];
    const updates = req.body || {};

    for (const key of allowedKeys) {
      if (updates[key] !== undefined) {
        await pool.query(
          `INSERT INTO system_settings (setting_key, setting_value)
           VALUES (?, ?)
           ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
          [key, String(updates[key])]
        );
      }
    }

    const settings = await getSystemSettings();
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

export default router;
