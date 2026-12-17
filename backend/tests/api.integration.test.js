import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import pool from '../src/config/db.js';

describe('API integration with gym_reco_db', () => {
  let createdMemberId = null;

  afterAll(async () => {
    if (createdMemberId) {
      await pool.query('DELETE FROM access_logs WHERE member_id = ?', [createdMemberId]);
      await pool.query('DELETE FROM members WHERE id = ?', [createdMemberId]);
    }
    await pool.query(
      "DELETE FROM access_logs WHERE reason IN ('Score anti-usurpation (liveness) insuffisant', 'Aucun membre correspondant au seuil configuré')"
    );
    await pool.end();
  });

  it('GET /api/health confirms MySQL connection in offline mode', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.database).toBe('connected');
    expect(res.body.mode).toBe('offline');
  });

  it('GET /api/members returns seeded test members', async () => {
    const res = await request(app).get('/api/members');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.members)).toBe(true);
    expect(res.body.members.some((m) => m.member_code === 'MBR-001')).toBe(true);
  });

  it('enrolls a member, saves embedding, and grants access on identify', async () => {
    const plansRes = await request(app).get('/api/members/plans');
    expect(plansRes.status).toBe(200);
    const firstPlanId = plansRes.body.plans[0].id;

    const createRes = await request(app).post('/api/members').send({
      member_code: 'MBR-TEST-999',
      first_name: 'Test',
      last_name: 'Vitest',
      email: 'vitest@test.local',
      biometric_consent: true,
      plan_id: firstPlanId,
      payment_status: 'paid',
    });
    expect(createRes.status).toBe(201);
    createdMemberId = createRes.body.member.member_id;

    const vector = Array.from({ length: 16 }, (_, idx) => (idx === 0 ? 0.99 : 0.01));
    const enrollRes = await request(app)
      .post(`/api/members/${createdMemberId}/embeddings`)
      .send({ embeddings: [{ vector, quality_score: 0.95 }] });
    expect(enrollRes.status).toBe(201);
    expect(enrollRes.body.saved_count).toBe(1);

    const identifyRes = await request(app).post('/api/access/identify').send({
      embedding: vector,
      liveness_score: 0.92,
      processing_ms: 120,
      kiosk_code: 'KIOSK-ENTREE-01',
    });
    expect(identifyRes.status).toBe(200);
    expect(identifyRes.body.allowed).toBe(true);
    expect(identifyRes.body.recognition_status).toBe('granted');
    expect(identifyRes.body.member.member_code).toBe('MBR-TEST-999');

    const spoofRes = await request(app).post('/api/access/identify').send({
      embedding: vector,
      liveness_score: 0.1,
      processing_ms: 85,
    });
    expect(spoofRes.status).toBe(200);
    expect(spoofRes.body.allowed).toBe(false);
    expect(spoofRes.body.recognition_status).toBe('denied_spoof');

    const unknownVec = Array.from({ length: 16 }, (_, idx) => (idx === 15 ? 0.99 : 0.01));
    const batchRes = await request(app).post('/api/access/identify-batch').send({
      processing_ms: 140,
      faces: [
        { embedding: unknownVec, liveness_score: 0.9, box: [10, 10, 50, 50] },
        { embedding: vector, liveness_score: 0.93, box: [100, 20, 60, 60] },
      ],
    });
    expect(batchRes.status).toBe(200);
    expect(batchRes.body.results).toHaveLength(2);
    expect(batchRes.body.results[0].recognition_status).toBe('denied_unknown');
    expect(batchRes.body.results[1].recognition_status).toBe('granted');
    expect(batchRes.body.results[1].member.member_code).toBe('MBR-TEST-999');

    const galleryRes = await request(app).get('/api/access/gallery');
    expect(galleryRes.status).toBe(200);
    expect(galleryRes.body.members.some((m) => m.member_code === 'MBR-TEST-999')).toBe(true);
    expect(galleryRes.body.members.some((m) => m.member_code === 'MBR-004')).toBe(false);
    expect(
      galleryRes.body.candidates.some((c) => c.member_id === createdMemberId)
    ).toBe(true);
  });

  it('rejects embedding storage when member has no biometric consent', async () => {
    const membersRes = await request(app).get('/api/members');
    const noConsent = membersRes.body.members.find((m) => m.member_code === 'MBR-004');
    expect(noConsent).toBeDefined();

    const res = await request(app)
      .post(`/api/members/${noConsent.member_id}/embeddings`)
      .send({ embeddings: [{ vector: [1, 0, 0, 0] }] });
    expect(res.status).toBe(403);
  });
});
