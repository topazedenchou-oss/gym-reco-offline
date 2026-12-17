import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import pool from '../src/config/db.js';
import { normalizePlate, deleteCaptureFile } from '../src/services/surveillanceService.js';

describe('camera-detection backend & deduplication', () => {
  const testTrackPerson = 'test_person_walk_001';
  const testTrackTruck = 'test_truck_001';

  afterAll(async () => {
    const [rows] = await pool.query(
      'SELECT capture_path FROM surveillance_events WHERE track_key IN (?, ?)',
      [testTrackPerson, testTrackTruck]
    );
    for (const r of rows) {
      if (r.capture_path) deleteCaptureFile(r.capture_path);
    }
    await pool.query('DELETE FROM surveillance_events WHERE track_key IN (?, ?)', [
      testTrackPerson,
      testTrackTruck,
    ]);
    await pool.end();
  });

  it('normalizes license plates cleanly', () => {
    expect(normalizePlate('trK-4582 dz')).toBe('TRK4582DZ');
    expect(normalizePlate('ab 123 cd')).toBe('AB123CD');
  });

  it('GET /api/health confirms factory_surveillance_db connection', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.database).toBe('connected');
    expect(res.body.module).toBe('camera-detection');
  });

  it('deduplicates walking person to a single capture/row and increments seen_count', async () => {
    const first = await request(app).post('/api/events/upsert').send({
      track_key: testTrackPerson,
      entity_category: 'person',
      object_label: 'person',
      confidence_score: 0.88,
      liveness_score: 0.91,
      bbox: { xPct: 20, yPct: 15, wPct: 12, hPct: 18, rawBox: [100, 60, 80, 90] },
      source_code: 'CAM-PORTAIL-01',
    });
    expect(first.status).toBe(201);
    expect(first.body.created).toBe(true);
    expect(first.body.event.seen_count).toBe(1);
    expect(first.body.event.liveness_score).toBeCloseTo(0.91, 2);

    // Same person keeps walking -> same track_key -> no duplicate row
    const second = await request(app).post('/api/events/upsert').send({
      track_key: testTrackPerson,
      entity_category: 'person',
      object_label: 'person',
      confidence_score: 0.91,
      source_code: 'CAM-PORTAIL-01',
    });
    expect(second.status).toBe(200);
    expect(second.body.created).toBe(false);
    expect(second.body.event.id).toBe(first.body.event.id);
    expect(second.body.event.seen_count).toBe(2);
  });

  it('detects truck and upgrades capture when vehicle moves closer with plate', async () => {
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    const res = await request(app).post('/api/events/upsert').send({
      track_key: testTrackTruck,
      entity_category: 'vehicle',
      object_label: 'truck',
      confidence_score: 0.45,
      bbox: { xPct: 10, yPct: 10, wPct: 15, hPct: 15, rawBox: [50, 50, 75, 75] },
      capture_base64: tinyPng,
      source_code: 'DRONE-USINE-01',
    });
    expect(res.status).toBe(201);
    const firstCapture = res.body.event.capture_path;

    const upgraded = await request(app).post('/api/events/upsert').send({
      track_key: testTrackTruck,
      entity_category: 'vehicle',
      object_label: 'truck',
      detected_plate: 'TRK-4582-DZ',
      confidence_score: 0.84,
      bbox: { xPct: 20, yPct: 25, wPct: 55, hPct: 45, rawBox: [100, 125, 275, 225] },
      capture_base64: tinyPng,
      upgrade_capture: true,
      source_code: 'DRONE-USINE-01',
    });
    expect(upgraded.status).toBe(200);
    expect(upgraded.body.created).toBe(false);
    expect(upgraded.body.event.id).toBe(res.body.event.id);
    expect(upgraded.body.event.seen_count).toBe(2);
    expect(upgraded.body.event.detected_plate).toBe('TRK4582DZ');
    expect(upgraded.body.event.access_status).toBe('authorized');
    expect(upgraded.body.event.capture_path).not.toBeNull();
    if (firstCapture && upgraded.body.event.capture_path !== firstCapture) {
      expect(upgraded.body.event.capture_path).toContain(testTrackTruck);
    }

    const gallery = await request(app).get('/api/events/gallery');
    expect(gallery.status).toBe(200);
    expect(
      gallery.body.cameras.some(
        (c) => c.source_code === 'CAM-PORTAIL-BAS' && c.source_kind === 'plate_camera'
      )
    ).toBe(true);
  });
});
