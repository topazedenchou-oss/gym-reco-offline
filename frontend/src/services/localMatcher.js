/**
 * Client-side cosine similarity & membership evaluation (< 1 ms)
 * using the local gallery synced from /api/access/gallery.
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

export function evaluateMemberAccessLocal(memberRow) {
  if (!memberRow) {
    return {
      recognitionStatus: 'denied_unknown',
      allowed: false,
      reason: 'Visage non reconnu dans la base locale',
    };
  }
  if (memberRow.member_status === 'suspended') {
    return {
      recognitionStatus: 'denied_suspended',
      allowed: false,
      reason: 'Compte membre suspendu',
    };
  }
  if (!memberRow.subscription_id || memberRow.member_status === 'expired') {
    return {
      recognitionStatus: 'denied_expired',
      allowed: false,
      reason: 'Abonnement expiré ou inexistant',
    };
  }
  if (memberRow.payment_status === 'overdue' || memberRow.payment_status === 'cancelled') {
    return {
      recognitionStatus: 'denied_unpaid',
      allowed: false,
      reason: 'Abonnement impayé ou annulé',
    };
  }
  const endDay = String(memberRow.end_date || '').slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  if (!endDay || endDay < today) {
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

/**
 * Matches all detected faces in a frame against the in-memory gallery.
 * @param {Array} faces
 * @param {{ candidates: Array, memberMap: Map, settings: object }} gallery
 */
export function matchFacesLocally(faces, gallery) {
  const { candidates = [], memberMap = new Map(), settings = {} } = gallery || {};
  const livenessThreshold = Number(settings.liveness_threshold ?? 0.5);
  const matchThreshold = Number(settings.match_threshold ?? 0.62);

  return faces.map((face, idx) => {
    const liveness = Number(face.combinedLiveness ?? 1);
    if (liveness < livenessThreshold) {
      return {
        faceIndex: idx,
        box: face.box,
        embedding: face.embedding,
        allowed: false,
        recognition_status: 'denied_spoof',
        confidence_score: null,
        liveness_score: liveness,
        reason: 'Suspicion d usurpation (visage non vivant)',
        member: null,
      };
    }

    if (!Array.isArray(face.embedding) || face.embedding.length === 0) {
      return {
        faceIndex: idx,
        box: face.box,
        embedding: null,
        allowed: false,
        recognition_status: 'denied_unknown',
        confidence_score: null,
        liveness_score: liveness,
        reason: 'Vecteur facial indisponible',
        member: null,
      };
    }

    let bestScore = -1;
    let bestMemberId = null;

    for (let i = 0; i < candidates.length; i += 1) {
      const cand = candidates[i];
      const score = cosineSimilarity(face.embedding, cand.embedding_vector);
      if (score > bestScore) {
        bestScore = score;
        bestMemberId = cand.member_id;
      }
    }

    const safeScore = Math.max(0, Number(bestScore.toFixed(4)));
    if (bestMemberId === null || bestScore < matchThreshold) {
      return {
        faceIndex: idx,
        box: face.box,
        embedding: face.embedding,
        allowed: false,
        recognition_status: 'denied_unknown',
        confidence_score: safeScore,
        liveness_score: liveness,
        reason: 'Visage non reconnu',
        member: null,
      };
    }

    const memberRow = memberMap.get(bestMemberId) || null;
    const decision = evaluateMemberAccessLocal(memberRow);
    return {
      faceIndex: idx,
      box: face.box,
      embedding: face.embedding,
      allowed: decision.allowed,
      recognition_status: decision.recognitionStatus,
      confidence_score: safeScore,
      liveness_score: liveness,
      reason: decision.reason,
      member: memberRow,
    };
  });
}
