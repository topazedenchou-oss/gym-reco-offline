export class SurveillanceEngine {
  constructor() {
    this.worker = null;
    this.pending = new Map();
    this.seq = 0;
    this.backend = 'wasm';
  }

  init() {
    if (this.worker) return Promise.resolve({ backend: this.backend });

    this.worker = new Worker(new URL('../workers/surveillanceWorker.js', import.meta.url), {
      type: 'module',
    });

    this.worker.onmessage = (event) => {
      const { id, type, error } = event.data || {};
      const entry = this.pending.get(id);
      if (!entry) return;
      this.pending.delete(id);

      if (type === 'error') {
        entry.reject(new Error(error));
      } else {
        if (event.data.backend) this.backend = event.data.backend;
        entry.resolve(event.data);
      }
    };

    this.worker.onerror = (err) => {
      for (const [, entry] of this.pending) {
        entry.reject(new Error(err.message || 'Surveillance worker error'));
      }
      this.pending.clear();
    };

    return this._send('init');
  }

  async detectSource(source, { maxWidth = 512, detectFaces = true, detectObjects = true } = {}) {
    if (!this.worker) await this.init();

    const srcW = source.videoWidth || source.naturalWidth || source.width || maxWidth;
    const srcH = source.videoHeight || source.naturalHeight || source.height || 360;
    const ratio = maxWidth > 0 && srcW > maxWidth ? maxWidth / srcW : 1;
    const targetW = Math.max(1, Math.round(srcW * ratio));
    const targetH = Math.max(1, Math.round(srcH * ratio));
    const scaleX = srcW / targetW;
    const scaleY = srcH / targetH;

    const bitmap =
      ratio < 1
        ? await createImageBitmap(source, {
            resizeWidth: targetW,
            resizeHeight: targetH,
            resizeQuality: 'low',
          })
        : await createImageBitmap(source);

    return this._send('detect', { bitmap, scaleX, scaleY, detectFaces, detectObjects }, [bitmap]);
  }

  _send(type, payload = {}, transfer = []) {
    return new Promise((resolve, reject) => {
      const id = ++this.seq;
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ type, id, ...payload }, transfer);
    });
  }

  terminate() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pending.clear();
  }
}

/**
 * Crops a JPEG thumbnail around the detected bounding box for single-capture archival.
 */
export function captureCropBase64(source, box, paddingRatio = 0.25) {
  if (!source || !box) return null;
  const srcW = source.videoWidth || source.naturalWidth || source.width;
  const srcH = source.videoHeight || source.naturalHeight || source.height;
  if (!srcW || !srcH) return null;

  const [bx, by, bw, bh] = box;
  const padX = Math.round(bw * paddingRatio);
  const padY = Math.round(bh * paddingRatio);
  const sx = Math.max(0, bx - padX);
  const sy = Math.max(0, by - padY);
  const sw = Math.min(srcW - sx, bw + padX * 2);
  const sh = Math.min(srcH - sy, bh + padY * 2);
  if (sw <= 4 || sh <= 4) return null;

  const maxThumb = 640;
  const scale = Math.min(1, maxThumb / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));

  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.88);
}

/**
 * Captures the full scene frame (downscaled to maxWidth) and computes normalized
 * bounding box percentages so the dashboard can highlight where the object/person was detected.
 */
export function captureSceneWithBox(source, box, maxWidth = 800) {
  if (!source || !box) return { dataUrl: null, bbox: null };
  const srcW = source.videoWidth || source.naturalWidth || source.width;
  const srcH = source.videoHeight || source.naturalHeight || source.height;
  if (!srcW || !srcH) return { dataUrl: null, bbox: null };

  const scale = srcW > maxWidth ? maxWidth / srcW : 1;
  const outW = Math.max(1, Math.round(srcW * scale));
  const outH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, outW, outH);

  const [bx, by, bw, bh] = box;
  const bbox = {
    xPct: Number(((bx / srcW) * 100).toFixed(2)),
    yPct: Number(((by / srcH) * 100).toFixed(2)),
    wPct: Number(((bw / srcW) * 100).toFixed(2)),
    hPct: Number(((bh / srcH) * 100).toFixed(2)),
    rawBox: [Math.round(bx), Math.round(by), Math.round(bw), Math.round(bh)],
    frameW: srcW,
    frameH: srcH,
  };

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.84),
    bbox,
  };
}
