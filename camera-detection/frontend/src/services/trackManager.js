/**
 * Gestionnaire de déduplication temps réel (Session Track Manager).
 * Garantit qu'une même personne (connue ou inconnue) ou un même camion
 * qui se déplace dans le champ ne crée qu'UNE seule capture et UNE seule annonce.
 */

function cosineSimilarity(a, b) {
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

function computeIoU(boxA, boxB) {
  if (!boxA || !boxB) return 0;
  const [ax, ay, aw, ah] = boxA;
  const [bx, by, bw, bh] = boxB;
  const x1 = Math.max(ax, bx);
  const y1 = Math.max(ay, by);
  const x2 = Math.min(ax + aw, bx + bw);
  const y2 = Math.min(ay + ah, by + bh);
  if (x2 <= x1 || y2 <= y1) return 0;
  const inter = (x2 - x1) * (y2 - y1);
  const union = aw * ah + bw * bh - inter;
  return union > 0 ? inter / union : 0;
}

function boxArea(box) {
  if (!box) return 0;
  return Math.max(0, Number(box[2] || 0)) * Math.max(0, Number(box[3] || 0));
}

function checkCaptureUpgrade(track, newBox, now) {
  const area = boxArea(newBox);
  const bestArea = track.bestArea || area;
  const elapsed = now - (track.lastUpgradeAt || 0);
  if (area >= bestArea * 1.35 && elapsed >= 1500) {
    track.bestArea = area;
    track.lastUpgradeAt = now;
    return true;
  }
  return false;
}

function isInsideOrClose(faceBox, bodyBox) {
  if (!faceBox || !bodyBox) return false;
  const [fx, fy, fw, fh] = faceBox;
  const [bx, by, bw, bh] = bodyBox;
  const cx = fx + fw / 2;
  const cy = fy + fh / 2;
  return cx >= bx - 20 && cx <= bx + bw + 20 && cy >= by - 20 && cy <= by + bh + 20;
}

function isInsideVehicleLowerArea(faceBox, objects) {
  if (!faceBox || !Array.isArray(objects)) return false;
  const [fx, fy, fw, fh] = faceBox;
  const cx = fx + fw / 2;
  const cy = fy + fh / 2;
  return objects.some((obj) => {
    if (!['car', 'truck', 'bus'].includes(obj.label) || !obj.box) return false;
    const [vx, vy, vw, vh] = obj.box;
    return cx >= vx && cx <= vx + vw && cy >= vy + vh * 0.35 && cy <= vy + vh;
  });
}

export class SurveillanceTrackManager {
  constructor() {
    this.sessionTag = Date.now().toString(36);
    this.seq = 0;
    this.personTracks = new Map();
    this.vehicleTracks = new Map();
  }

  resetSession() {
    this.sessionTag = Date.now().toString(36);
    this.seq = 0;
    this.personTracks.clear();
    this.vehicleTracks.clear();
  }

  /**
   * Resolves faces + COCO objects (truck/car/bus/motorcycle/person) into deduplicated tracks.
   * When plateOnly=true (low gate plate camera), faces and person objects are ignored.
   */
  processDetections({ faces = [], objects = [] }, gallery, { plateOnly = false } = {}) {
    const now = Date.now();
    const settings = gallery?.settings || {};
    const matchThreshold = Number(settings.match_threshold ?? 0.6);
    const reidThreshold = Number(settings.unknown_reid_threshold ?? 0.58);
    const dedupMs = Number(settings.dedup_window_sec ?? 180) * 1000;

    const personMap = new Map((gallery?.persons || []).map((p) => [p.id, p]));
    const embeddings = gallery?.embeddings || [];
    const results = [];
    const matchedFaceBoxes = [];

    // 1) Process detected faces first (skipped in plateOnly mode)
    for (const face of plateOnly ? [] : faces) {
      if (isInsideVehicleLowerArea(face.box, objects)) continue;
      matchedFaceBoxes.push(face.box);

      let bestPersonId = null;
      let bestScore = -1;
      if (Array.isArray(face.embedding) && face.embedding.length > 0) {
        for (const cand of embeddings) {
          const score = cosineSimilarity(face.embedding, cand.embedding_vector);
          if (score > bestScore) {
            bestScore = score;
            bestPersonId = cand.person_id;
          }
        }
      }

      if (bestPersonId !== null && bestScore >= matchThreshold) {
        const person = personMap.get(bestPersonId);
        const trackKey = `person_auth_${bestPersonId}_${this.sessionTag}`;
        const existing = this.personTracks.get(trackKey);
        const isNew = !existing || now - existing.lastSeenAt > dedupMs;

        const track = {
          trackKey,
          entityCategory: 'person',
          objectLabel: 'person',
          personId: bestPersonId,
          displayName: person ? `${person.full_name} (${person.badge_code})` : `Employé #${bestPersonId}`,
          accessStatus: 'authorized',
          confidenceScore: Number(bestScore.toFixed(4)),
          detectionScore: Number((face.score ?? 0).toFixed(4)),
          livenessScore: face.combinedLiveness ?? null,
          box: face.box,
          embedding: face.embedding,
          lastSeenAt: now,
          seenCount: existing && !isNew ? existing.seenCount + 1 : 1,
          isNew,
          bestArea: isNew ? boxArea(face.box) : existing.bestArea,
          lastUpgradeAt: isNew ? now : existing.lastUpgradeAt,
          shouldUpgradeCapture: false,
          shouldSync: isNew || now - existing.lastSyncedAt >= 2000,
          lastSyncedAt: isNew ? now : existing?.lastSyncedAt || 0,
        };
        if (!isNew) {
          track.shouldUpgradeCapture = checkCaptureUpgrade(track, face.box, now);
          if (track.shouldUpgradeCapture) track.shouldSync = true;
        }
        if (track.shouldSync) track.lastSyncedAt = now;
        this.personTracks.set(trackKey, track);
        results.push(track);
        continue;
      }

      // Unknown person: match against active unknown tracks by embedding OR spatial proximity
      let matchedTrack = null;
      let bestUnknownSim = -1;
      for (const [, tr] of this.personTracks) {
        if (tr.personId !== null || now - tr.lastSeenAt > dedupMs) continue;
        if (tr.embedding && face.embedding) {
          const sim = cosineSimilarity(face.embedding, tr.embedding);
          if (sim >= reidThreshold && sim > bestUnknownSim) {
            bestUnknownSim = sim;
            matchedTrack = tr;
          }
        }
        if (
          !matchedTrack &&
          now - tr.lastSeenAt < 2500 &&
          (computeIoU(face.box, tr.box) >= 0.28 ||
            (!tr.embedding && isInsideOrClose(face.box, tr.bodyBox || tr.box)))
        ) {
          matchedTrack = tr;
          if (!tr.embedding && face.embedding) tr.embedding = face.embedding;
        }
      }

      if (matchedTrack) {
        matchedTrack.box = face.box;
        matchedTrack.lastSeenAt = now;
        matchedTrack.seenCount += 1;
        matchedTrack.isNew = false;
        matchedTrack.shouldUpgradeCapture = checkCaptureUpgrade(matchedTrack, face.box, now);
        matchedTrack.shouldSync =
          matchedTrack.shouldUpgradeCapture || now - matchedTrack.lastSyncedAt >= 2500;
        if (matchedTrack.shouldSync) matchedTrack.lastSyncedAt = now;
        results.push({ ...matchedTrack });
      } else {
        this.seq += 1;
        const trackKey = `person_unk_${this.sessionTag}_${this.seq}`;
        const newTrack = {
          trackKey,
          entityCategory: 'person',
          objectLabel: 'person',
          personId: null,
          displayName: `Personne inconnue #${this.seq}`,
          accessStatus: 'unknown',
          confidenceScore: Number(Math.max(0, bestScore).toFixed(4)),
          detectionScore: Number((face.score ?? 0).toFixed(4)),
          livenessScore: face.combinedLiveness ?? null,
          box: face.box,
          embedding: face.embedding,
          lastSeenAt: now,
          seenCount: 1,
          isNew: true,
          bestArea: boxArea(face.box),
          lastUpgradeAt: now,
          shouldUpgradeCapture: false,
          shouldSync: true,
          lastSyncedAt: now,
        };
        this.personTracks.set(trackKey, newTrack);
        results.push({ ...newTrack });
      }
    }

    // 2) CenterNet 'person' silhouettes (skipped in plateOnly mode)
    for (const obj of objects) {
      if (obj.label === 'person') {
        if (plateOnly) continue;
        const linkedToFace = matchedFaceBoxes.some((fBox) => isInsideOrClose(fBox, obj.box));
        if (linkedToFace) continue;

        let recentTrack = null;
        for (const [, tr] of this.personTracks) {
          if (now - tr.lastSeenAt < 3000 && computeIoU(obj.box, tr.bodyBox || tr.box) >= 0.25) {
            recentTrack = tr;
            break;
          }
        }
        if (recentTrack) {
          recentTrack.bodyBox = obj.box;
          recentTrack.lastSeenAt = now;
          recentTrack.seenCount += 1;
          recentTrack.isNew = false;
          recentTrack.shouldSync = now - recentTrack.lastSyncedAt >= 2500;
          if (recentTrack.shouldSync) recentTrack.lastSyncedAt = now;
          results.push({ ...recentTrack, box: obj.box });
        } else {
          this.seq += 1;
          const trackKey = `person_body_${this.sessionTag}_${this.seq}`;
          const bodyTrack = {
            trackKey,
            entityCategory: 'person',
            objectLabel: 'person',
            personId: null,
            displayName: `Personne détectée #${this.seq}`,
            accessStatus: 'unknown',
            confidenceScore: obj.score,
            detectionScore: obj.score,
            livenessScore: null,
            box: obj.box,
            bodyBox: obj.box,
            embedding: null,
            lastSeenAt: now,
            seenCount: 1,
            isNew: true,
            bestArea: boxArea(obj.box),
            lastUpgradeAt: now,
            shouldUpgradeCapture: false,
            shouldSync: true,
            lastSyncedAt: now,
          };
          this.personTracks.set(trackKey, bodyTrack);
          results.push({ ...bodyTrack });
        }
        continue;
      }

      // 3) Vehicles: truck, car, bus, motorcycle
      if (!['truck', 'car', 'bus', 'motorcycle'].includes(obj.label)) continue;

      let matchedVeh = null;
      let bestIoU = 0;
      for (const [, tr] of this.vehicleTracks) {
        if (tr.objectLabel !== obj.label || now - tr.lastSeenAt > 12000) continue;
        const iou = computeIoU(obj.box, tr.box);
        if (iou >= 0.22 && iou > bestIoU) {
          bestIoU = iou;
          matchedVeh = tr;
        }
      }

      if (matchedVeh) {
        matchedVeh.box = obj.box;
        matchedVeh.confidenceScore = Math.max(matchedVeh.confidenceScore || 0, obj.score || 0);
        matchedVeh.lastSeenAt = now;
        matchedVeh.seenCount += 1;
        matchedVeh.isNew = false;
        matchedVeh.needsOcr =
          !matchedVeh.detectedPlate &&
          (matchedVeh.ocrAttempts || 0) < 12 &&
          now - (matchedVeh.lastOcrAt || 0) >= 2000;
        matchedVeh.shouldUpgradeCapture = checkCaptureUpgrade(matchedVeh, obj.box, now);
        matchedVeh.shouldSync =
          matchedVeh.shouldUpgradeCapture || now - matchedVeh.lastSyncedAt >= 2500;
        if (matchedVeh.shouldSync) matchedVeh.lastSyncedAt = now;
        results.push({ ...matchedVeh });
      } else {
        this.seq += 1;
        const trackKey = `veh_${obj.label}_${this.sessionTag}_${this.seq}`;
        const newVeh = {
          trackKey,
          entityCategory: 'vehicle',
          objectLabel: obj.label,
          personId: null,
          detectedPlate: null,
          displayName: `${obj.label.toUpperCase()} #${this.seq}`,
          accessStatus: 'plate_pending',
          confidenceScore: obj.score,
          box: obj.box,
          lastSeenAt: now,
          seenCount: 1,
          isNew: true,
          bestArea: boxArea(obj.box),
          lastUpgradeAt: now,
          shouldUpgradeCapture: false,
          needsOcr: true,
          ocrAttempts: 0,
          lastOcrAt: 0,
          shouldSync: true,
          lastSyncedAt: now,
        };
        this.vehicleTracks.set(trackKey, newVeh);
        results.push({ ...newVeh });
      }
    }

    return results;
  }

  registerDirectPlateTrack(plateText, box, vehicleGallery = []) {
    if (!plateText) return null;
    const now = Date.now();
    const trackKey = `veh_plate_${plateText}_${this.sessionTag}`;
    const existing = this.vehicleTracks.get(trackKey);
    const found = vehicleGallery.find((v) => v.plate_number === plateText);
    const accessStatus = found ? (found.is_authorized ? 'authorized' : 'unauthorized') : 'unauthorized';
    const displayName = found
      ? `PLAQUE • ${plateText} (${found.company_name || 'Autorisé'})`
      : `PLAQUE • ${plateText}`;

    if (existing) {
      existing.box = box;
      existing.lastSeenAt = now;
      existing.seenCount += 1;
      existing.isNew = false;
      existing.shouldSync = now - existing.lastSyncedAt >= 2000;
      if (existing.shouldSync) existing.lastSyncedAt = now;
      return { ...existing };
    }

    const track = {
      trackKey,
      entityCategory: 'vehicle',
      objectLabel: found?.vehicle_type || 'car',
      personId: null,
      detectedPlate: plateText,
      displayName,
      accessStatus,
      confidenceScore: 0.9,
      box,
      lastSeenAt: now,
      seenCount: 1,
      isNew: true,
      bestArea: boxArea(box),
      lastUpgradeAt: now,
      shouldUpgradeCapture: false,
      needsOcr: false,
      shouldSync: true,
      lastSyncedAt: now,
    };
    this.vehicleTracks.set(trackKey, track);
    return { ...track };
  }

  markOcrAttempt(trackKey) {
    const tr = this.vehicleTracks.get(trackKey);
    if (!tr) return;
    tr.ocrAttempts = (tr.ocrAttempts || 0) + 1;
    tr.lastOcrAt = Date.now();
    tr.needsOcr = false;
  }

  attachPlateToTrack(trackKey, plateText, vehicleGallery = []) {
    const tr = this.vehicleTracks.get(trackKey);
    if (!tr) return null;
    tr.needsOcr = false;
    if (!plateText) return tr;
    tr.detectedPlate = plateText;
    const found = vehicleGallery.find((v) => v.plate_number === plateText);
    if (found) {
      tr.accessStatus = found.is_authorized ? 'authorized' : 'unauthorized';
      tr.displayName = `${tr.objectLabel.toUpperCase()} • ${plateText} (${found.company_name || 'Autorisé'})`;
    } else {
      tr.accessStatus = 'unauthorized';
      tr.displayName = `${tr.objectLabel.toUpperCase()} • ${plateText}`;
    }
    return tr;
  }
}
