import crypto from 'node:crypto';

/**
 * Normalizes a numeric embedding vector to unit L2 length.
 * @param {number[]} vector
 * @returns {number[]}
 */
export function normalizeVector(vector) {
  if (!Array.isArray(vector) || vector.length === 0) {
    throw new Error('Embedding vector must be a non-empty array');
  }
  let sumSq = 0;
  for (let i = 0; i < vector.length; i += 1) {
    const val = Number(vector[i]);
    if (!Number.isFinite(val)) {
      throw new Error(`Invalid numeric value at index ${i}`);
    }
    sumSq += val * val;
  }
  if (sumSq === 0) {
    throw new Error('Embedding vector cannot be all zeros');
  }
  const norm = Math.sqrt(sumSq);
  return vector.map((v) => Number(v) / norm);
}

/**
 * Computes cosine similarity between two equal-length vectors.
 * Returns a value in [-1, 1] (typically [0, 1] for face descriptors).
 * @param {number[]} a
 * @param {number[]} b
 * @returns {number}
 */
export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return -1;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = Number(a[i]);
    const vb = Number(b[i]);
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return -1;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Computes a deterministic SHA-256 hash of a normalized vector for deduplication.
 * @param {number[]} normalizedVector
 * @returns {string}
 */
export function computeEmbeddingHash(normalizedVector) {
  const rounded = normalizedVector.map((v) => v.toFixed(6)).join(',');
  return crypto.createHash('sha256').update(rounded).digest('hex');
}

/**
 * Finds the best matching member across stored embedding rows.
 * @param {number[]} probeVector
 * @param {Array<{member_id: number, embedding_vector: number[] | string}>} candidates
 * @param {number} matchThreshold
 * @returns {{ matched: boolean, bestMemberId: number | null, bestScore: number, candidate: object | null }}
 */
export function findBestMatch(probeVector, candidates, matchThreshold = 0.62) {
  let bestScore = -1;
  let bestCandidate = null;

  for (const candidate of candidates) {
    const storedVector =
      typeof candidate.embedding_vector === 'string'
        ? JSON.parse(candidate.embedding_vector)
        : candidate.embedding_vector;
    const score = cosineSimilarity(probeVector, storedVector);
    if (score > bestScore) {
      bestScore = score;
      bestCandidate = candidate;
    }
  }

  if (!bestCandidate || bestScore < matchThreshold) {
    return {
      matched: false,
      bestMemberId: null,
      bestScore: Math.max(0, bestScore),
      topMemberId: bestCandidate ? bestCandidate.member_id : null,
      candidate: null,
    };
  }

  return {
    matched: true,
    bestMemberId: bestCandidate.member_id,
    bestScore,
    topMemberId: bestCandidate.member_id,
    candidate: bestCandidate,
  };
}

/**
 * Evaluates gym access decision from member status and latest subscription.
 * @param {object} memberStatusRow Row from v_member_access_status
 * @param {Date} [referenceDate]
 * @returns {{ recognitionStatus: string, allowed: boolean, reason: string }}
 */
export function evaluateMemberAccess(memberStatusRow, referenceDate = new Date()) {
  if (!memberStatusRow) {
    return {
      recognitionStatus: 'denied_unknown',
      allowed: false,
      reason: 'Visage non reconnu dans la base locale',
    };
  }

  if (memberStatusRow.member_status === 'suspended') {
    return {
      recognitionStatus: 'denied_suspended',
      allowed: false,
      reason: 'Compte membre suspendu',
    };
  }

  if (!memberStatusRow.subscription_id || memberStatusRow.member_status === 'expired') {
    return {
      recognitionStatus: 'denied_expired',
      allowed: false,
      reason: 'Abonnement expiré ou inexistant',
    };
  }

  if (memberStatusRow.payment_status === 'overdue' || memberStatusRow.payment_status === 'cancelled') {
    return {
      recognitionStatus: 'denied_unpaid',
      allowed: false,
      reason: 'Abonnement impayé ou annulé',
    };
  }

  const endDate = new Date(memberStatusRow.end_date);
  const refDay = new Date(referenceDate.toISOString().slice(0, 10));
  if (Number.isNaN(endDate.getTime()) || endDate < refDay) {
    return {
      recognitionStatus: 'denied_expired',
      allowed: false,
      reason: 'Date de fin d abonnement dépassée',
    };
  }

  return {
    recognitionStatus: 'granted',
    allowed: true,
    reason: 'Accès autorisé',
  };
}
