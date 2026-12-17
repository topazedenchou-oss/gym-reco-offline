import { Router } from 'express';
import pool from '../config/db.js';
import { normalizePlate } from '../services/surveillanceService.js';

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM authorized_vehicles ORDER BY id DESC');
    res.json({ vehicles: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const {
      plate_number,
      vehicle_type = 'truck',
      company_name = '',
      driver_name = '',
      is_authorized = true,
    } = req.body || {};

    const cleanPlate = normalizePlate(plate_number);
    if (!cleanPlate) {
      return res.status(400).json({ error: 'plate_number est obligatoire' });
    }

    const [result] = await pool.query(
      `INSERT INTO authorized_vehicles (plate_number, vehicle_type, company_name, driver_name, is_authorized)
       VALUES (?, ?, ?, ?, ?)`,
      [cleanPlate, vehicle_type, company_name || null, driver_name || null, is_authorized ? 1 : 0]
    );
    const [rows] = await pool.query('SELECT * FROM authorized_vehicles WHERE id = ?', [
      result.insertId,
    ]);
    return res.status(201).json({ vehicle: rows[0] });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Immatriculation déjà enregistrée' });
    }
    return next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const [result] = await pool.query('DELETE FROM authorized_vehicles WHERE id = ?', [
      Number(req.params.id),
    ]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Véhicule introuvable' });
    }
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
