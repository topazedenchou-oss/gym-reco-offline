import { Router } from 'express';
import pool from '../config/db.js';

const router = Router();

/**
 * Returns aggregated dashboard metrics and membership alerts.
 */
router.get('/stats', async (_req, res, next) => {
  try {
    const [[memberCounts]] = await pool.query(`
      SELECT
        COUNT(*) AS total_members,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_members,
        SUM(CASE WHEN biometric_consent = 1 THEN 1 ELSE 0 END) AS consented_members,
        (SELECT COUNT(DISTINCT member_id) FROM face_embeddings) AS enrolled_faces_members
      FROM members
    `);

    const [[todayAccess]] = await pool.query(`
      SELECT
        COUNT(*) AS total_events_today,
        SUM(CASE WHEN recognition_status = 'granted' THEN 1 ELSE 0 END) AS granted_today,
        SUM(CASE WHEN recognition_status IN ('denied_unpaid', 'denied_expired', 'denied_suspended') THEN 1 ELSE 0 END) AS denied_membership_today,
        SUM(CASE WHEN recognition_status IN ('denied_unknown', 'denied_spoof') THEN 1 ELSE 0 END) AS security_alerts_today,
        ROUND(AVG(processing_ms)) AS avg_processing_ms
      FROM access_logs
      WHERE DATE(created_at) = CURDATE()
    `);

    const [alerts] = await pool.query(`
      SELECT member_id, member_code, first_name, last_name, member_status, plan_name, end_date, payment_status
      FROM v_member_access_status
      WHERE payment_status IN ('overdue', 'cancelled')
         OR member_status IN ('expired', 'suspended')
         OR (end_date IS NOT NULL AND end_date < CURDATE())
      ORDER BY end_date ASC
    `);

    res.json({
      members: memberCounts,
      today: todayAccess,
      alerts,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
