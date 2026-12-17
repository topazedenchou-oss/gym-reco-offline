import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const CAPTURES_DIR = path.resolve(__dirname, '..', '..', 'uploads', 'captures');

fs.mkdirSync(CAPTURES_DIR, { recursive: true });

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

export function computeEmbeddingHash(normalizedVector) {
  const rounded = normalizedVector.map((v) => v.toFixed(6)).join(',');
  return crypto.createHash('sha256').update(rounded).digest('hex');
}

export function normalizePlate(rawPlate) {
  if (!rawPlate) return '';
  return String(rawPlate)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

/**
 * Persists a single JPEG capture from a data URL or base64 payload for a new track.
 * Returns the relative URL path (/uploads/captures/<file>) or null if absent.
 * @param {string | null | undefined} captureBase64
 * @param {string} trackKey
 * @returns {string | null}
 */
export function saveCaptureImage(captureBase64, trackKey) {
  if (!captureBase64 || typeof captureBase64 !== 'string') return null;

  const match = captureBase64.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
  const ext = match ? (match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase()) : 'jpg';
  const payload = match ? match[2] : captureBase64;
  const buffer = Buffer.from(payload, 'base64');

  if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
    return null;
  }

  const safeSlug = String(trackKey || 'capture')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48);
  const filename = `${safeSlug}_${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(CAPTURES_DIR, filename), buffer);
  return `/uploads/captures/${filename}`;
}

export function deleteCaptureFile(capturePath) {
  if (!capturePath || typeof capturePath !== 'string') return;
  const base = path.basename(capturePath);
  if (!base || base === '.' || base === '..') return;
  const target = path.join(CAPTURES_DIR, base);
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}
