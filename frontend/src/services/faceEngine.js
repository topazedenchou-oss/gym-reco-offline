/**
 * Wrapper asynchrone autour du Web Worker Wasm offline.
 */
export class OfflineFaceEngine {
  constructor() {
    this.worker = null;
    this.pending = new Map();
    this.seq = 0;
    this.backend = 'wasm';
  }

  init() {
    if (this.worker) return Promise.resolve({ backend: this.backend });

    this.worker = new Worker(new URL('../workers/faceWorker.js', import.meta.url), {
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
        entry.reject(new Error(err.message || 'Worker crash'));
      }
      this.pending.clear();
    };

    return this._send('init');
  }

  /**
   * Detects faces and extracts embeddings from a video, image, or canvas element.
   * Downscales large frames before Wasm tensor upload to minimize CPU latency.
   * @param {HTMLVideoElement | HTMLImageElement | HTMLCanvasElement} source
   * @param {{ maxWidth?: number }} [options]
   */
  async detectImageSource(source, options = {}) {
    if (!this.worker) {
      await this.init();
    }

    const maxWidth = options.maxWidth ?? 480;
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

    return this._send('detect', { bitmap, scaleX, scaleY }, [bitmap]);
  }

  async detectVideoFrame(videoEl) {
    return this.detectImageSource(videoEl);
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
