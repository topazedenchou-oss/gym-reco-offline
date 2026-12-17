import { describe, expect, it } from 'vitest';
import {
  computeEmbeddingHash,
  cosineSimilarity,
  evaluateMemberAccess,
  findBestMatch,
  normalizeVector,
} from '../src/services/matchingService.js';

describe('matchingService', () => {
  it('normalizes a vector to unit L2 length', () => {
    const norm = normalizeVector([3, 4]);
    expect(norm[0]).toBeCloseTo(0.6, 5);
    expect(norm[1]).toBeCloseTo(0.8, 5);
  });

  it('rejects empty or zero vectors', () => {
    expect(() => normalizeVector([])).toThrow();
    expect(() => normalizeVector([0, 0, 0])).toThrow();
  });

  it('computes cosine similarity accurately', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1.0, 5);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0.0, 5);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1.0, 5);
  });

  it('finds best matching member above threshold and rejects below threshold', () => {
    const candidates = [
      { member_id: 1, embedding_vector: JSON.stringify([1, 0, 0, 0]) },
      { member_id: 2, embedding_vector: [0, 1, 0, 0] },
    ];

    const hit = findBestMatch(normalizeVector([0.95, 0.1, 0, 0]), candidates, 0.62);
    expect(hit.matched).toBe(true);
    expect(hit.bestMemberId).toBe(1);
    expect(hit.bestScore).toBeGreaterThan(0.95);

    const miss = findBestMatch(normalizeVector([0.2, 0.2, 0.9, 0.2]), candidates, 0.62);
    expect(miss.matched).toBe(false);
    expect(miss.bestMemberId).toBeNull();
  });

  it('produces deterministic hashes for equal normalized vectors', () => {
    const v1 = normalizeVector([1, 2, 3]);
    const v2 = normalizeVector([2, 4, 6]);
    expect(computeEmbeddingHash(v1)).toBe(computeEmbeddingHash(v2));
  });

  it('evaluates all gym membership access rules', () => {
    const ref = new Date('2026-12-17T10:00:00Z');

    expect(evaluateMemberAccess(null, ref).recognitionStatus).toBe('denied_unknown');
    expect(
      evaluateMemberAccess({ member_status: 'suspended', subscription_id: 1 }, ref).recognitionStatus
    ).toBe('denied_suspended');
    expect(
      evaluateMemberAccess({ member_status: 'active', subscription_id: null }, ref).recognitionStatus
    ).toBe('denied_expired');
    expect(
      evaluateMemberAccess(
        {
          member_status: 'active',
          subscription_id: 1,
          payment_status: 'overdue',
          end_date: '2027-01-10',
        },
        ref
      ).recognitionStatus
    ).toBe('denied_unpaid');
    expect(
      evaluateMemberAccess(
        {
          member_status: 'active',
          subscription_id: 1,
          payment_status: 'paid',
          end_date: '2026-12-01',
        },
        ref
      ).recognitionStatus
    ).toBe('denied_expired');

    const granted = evaluateMemberAccess(
      {
        member_status: 'active',
        subscription_id: 1,
        payment_status: 'paid',
        end_date: '2027-01-10',
      },
      ref
    );
    expect(granted.allowed).toBe(true);
    expect(granted.recognitionStatus).toBe('granted');
  });
});
