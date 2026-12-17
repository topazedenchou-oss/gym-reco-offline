import pool from '../config/db.js';

const DEFAULT_SETTINGS = {
  match_threshold: 0.62,
  liveness_threshold: 0.50,
  target_fps: 6,
  capture_resolution: '720p',
  cooldown_ms: 3500,
};

/**
 * Loads system settings from MySQL with safe numeric fallbacks.
 * @returns {Promise<Record<string, string | number>>}
 */
export async function getSystemSettings() {
  const [rows] = await pool.query('SELECT setting_key, setting_value FROM system_settings');
  const settings = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (['match_threshold', 'liveness_threshold', 'target_fps', 'cooldown_ms'].includes(row.setting_key)) {
      const parsed = Number(row.setting_value);
      if (Number.isFinite(parsed)) {
        settings[row.setting_key] = parsed;
      }
    } else {
      settings[row.setting_key] = row.setting_value;
    }
  }
  return settings;
}
