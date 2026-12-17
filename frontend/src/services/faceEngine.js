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
   * Detects face and extracts embedding from a video, image, or canvas element.
   * @param {HTMLVideoElement | HTMLImageElement | HTMLCanvasElement} source
   */
  async detectImageSource(source) {
    if (!this.worker) {
      await this.init();
    }
    const bitmap = await createImageBitmap(source);
    return this._send('detect', { bitmap }, [bitmap]);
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
