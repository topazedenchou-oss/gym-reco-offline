import { createWorker } from 'tesseract.js';

let ocrWorkerPromise = null;

export function warmOcrWorker() {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      const worker = await createWorker('eng', 1, {
        workerPath: '/ocr/worker.min.js',
        corePath: '/ocr',
        langPath: '/ocr',
        workerBlobURL: false,
      });
      await worker.setParameters({
        tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789- ',
        tessedit_pageseg_mode: '11',
      });
      return worker;
    })();
  }
  return ocrWorkerPromise;
}

/**
 * Extracts a candidate license plate string from raw OCR text.
 * Handles dashed/spaced formats such as "FW-633-FB", "FW 633 FB", "TRK-4582-DZ", "12458-116-16".
 */
export function extractPlateFromOcrText(rawText) {
  if (!rawText) return null;
  const lines = String(rawText)
    .toUpperCase()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Prefer structured plate formats first (e.g. AA-123-AA or TRK-4582-DZ or 12458-116-16)
  const patterns = [
    /\b[A-Z]{2}[\s-]+\d{3}[\s-]+[A-Z]{2}\b/,
    /[A-Z]{2}[\s-]*\d{3}[\s-]*[A-Z]{2}/,
    /[A-Z]{1,3}[\s-]*\d{2,4}[\s-]*[A-Z]{1,3}/,
    /[A-Z0-9]{2,4}[\s-]+\d{2,5}[\s-]+[A-Z0-9]{2,4}/,
    /\d{3,6}[\s-]*\d{2,3}[\s-]*\d{2}/,
    /[A-Z0-9]{5,11}/,
  ];

  for (const line of lines) {
    for (const rx of patterns) {
      const m = line.match(rx);
      if (m) {
        const cleaned = m[0].replace(/[^A-Z0-9]/g, '');
        if (cleaned.length >= 5 && cleaned.length <= 12 && /\d{2,}/.test(cleaned)) {
          return cleaned;
        }
      }
    }
    const compact = line.replace(/[^A-Z0-9]/g, '');
    if (compact.length >= 5 && compact.length <= 12 && /\d{2,}/.test(compact)) {
      return compact;
    }
  }
  return null;
}

function buildPlateCanvas(source, vehicleBox, region, enhanceContrast = false) {
  const srcW = source.videoWidth || source.naturalWidth || source.width;
  const srcH = source.videoHeight || source.naturalHeight || source.height;
  if (!srcW || !srcH) return null;

  const [bx, by, bw, bh] = vehicleBox;
  const sx = Math.max(0, Math.round(bx + bw * region.x));
  const sy = Math.max(0, Math.round(by + bh * region.y));
  const sw = Math.min(srcW - sx, Math.round(bw * region.w));
  const sh = Math.min(srcH - sy, Math.round(bh * region.h));
  if (sw < 30 || sh < 16) return null;

  const scale = sw < 280 ? 3 : sw < 450 ? 2 : 1.5;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);

  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

  if (enhanceContrast) {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = lum > 135 ? 255 : lum < 85 ? 0 : lum;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
    ctx.putImageData(imgData, 0, 0);
  }
  return canvas;
}

/**
 * Captures vehicle bumper crops synchronously BEFORE any await so video playback
 * never drifts the frame away from vehicleBox while OCR initializes or runs.
 */
export async function readVehiclePlateOffline(source, vehicleBox) {
  if (!source || !vehicleBox) return null;

  const canvases = [
    buildPlateCanvas(source, vehicleBox, { x: 0.18, y: 0.52, w: 0.64, h: 0.36 }, false),
    buildPlateCanvas(source, vehicleBox, { x: 0.18, y: 0.52, w: 0.64, h: 0.36 }, true),
    buildPlateCanvas(source, vehicleBox, { x: 0.08, y: 0.42, w: 0.84, h: 0.52 }, false),
  ].filter(Boolean);

  if (canvases.length === 0) return null;

  try {
    const worker = await warmOcrWorker();
    for (const canvas of canvases) {
      const { data } = await worker.recognize(canvas);
      const plate = extractPlateFromOcrText(data?.text);
      if (plate) return plate;
    }
    return null;
  } catch (err) {
    console.warn('[OCR Offline]', err?.message || err);
    return null;
  }
}

/**
 * Fallback OCR scan for the low gate plate camera when a close-up vehicle bumper
 * fills the frame and CenterNet hasn't emitted an outer vehicle bounding box.
 */
export async function readCloseUpFramePlate(source) {
  if (!source) return null;
  const srcW = source.videoWidth || source.naturalWidth || source.width;
  const srcH = source.videoHeight || source.naturalHeight || source.height;
  if (!srcW || !srcH) return null;

  const fullBox = [0, 0, srcW, srcH];
  const canvases = [
    buildPlateCanvas(source, fullBox, { x: 0.15, y: 0.35, w: 0.7, h: 0.5 }, false),
    buildPlateCanvas(source, fullBox, { x: 0.15, y: 0.35, w: 0.7, h: 0.5 }, true),
  ].filter(Boolean);

  if (canvases.length === 0) return null;

  try {
    const worker = await warmOcrWorker();
    for (const canvas of canvases) {
      const { data } = await worker.recognize(canvas);
      const plate = extractPlateFromOcrText(data?.text);
      if (plate) return { plate, box: [Math.round(srcW * 0.15), Math.round(srcH * 0.35), Math.round(srcW * 0.7), Math.round(srcH * 0.5)] };
    }
    return null;
  } catch {
    return null;
  }
}
