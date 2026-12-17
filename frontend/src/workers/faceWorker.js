import Human from '@vladmandic/human';

let human = null;
let ready = false;

async function initEngine() {
  if (ready && human) return;

  human = new Human({
    backend: 'wasm',
    wasmPath: '/wasm/',
    modelBasePath: '/models/',
    cacheModels: true,
    validateModels: false,
    debug: false,
    async: true,
    warmup: 'none',
    filter: {
      enabled: true,
      equalization: false,
      autoBrightness: true,
    },
    face: {
      enabled: true,
      detector: {
        enabled: true,
        rotation: false,
        maxDetected: 1,
        minConfidence: 0.55,
      },
      mesh: { enabled: true },
      iris: { enabled: false },
      emotion: { enabled: false },
      description: { enabled: true },
      antispoof: { enabled: true },
      liveness: { enabled: true },
    },
    body: { enabled: false },
    hand: { enabled: false },
    object: { enabled: false },
    gesture: { enabled: false },
  });

  await human.load();
  await human.warmup();
  ready = true;
}

self.onmessage = async (event) => {
  const { type, id, bitmap } = event.data || {};

  if (type === 'init') {
    try {
      await initEngine();
      self.postMessage({
        type: 'init:done',
        id,
        backend: human.tf?.getBackend?.() || 'wasm',
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        id,
        error: err?.message || 'Erreur initialisation moteur Wasm',
      });
    }
    return;
  }

  if (type === 'detect') {
    const start = performance.now();
    try {
      if (!ready) await initEngine();
      const result = await human.detect(bitmap);
      const processingMs = Math.round(performance.now() - start);
      const face = result?.face?.[0] || null;

      let payload = {
        type: 'detect:done',
        id,
        processingMs,
        backend: human.tf?.getBackend?.() || 'wasm',
        faceFound: false,
      };

      if (face) {
        const real = typeof face.real === 'number' ? face.real : 1;
        const live = typeof face.live === 'number' ? face.live : 1;
        const combinedLiveness = Number(Math.min(real, live).toFixed(4));

        payload = {
          ...payload,
          faceFound: true,
          box: face.box,
          score: Number((face.faceScore ?? face.boxScore ?? 0).toFixed(4)),
          realScore: Number(real.toFixed(4)),
          liveScore: Number(live.toFixed(4)),
          combinedLiveness,
          embedding: face.embedding ? Array.from(face.embedding) : null,
        };
      }

      self.postMessage(payload);
    } catch (err) {
      self.postMessage({
        type: 'error',
        id,
        error: err?.message || 'Erreur inférence Wasm',
      });
    } finally {
      if (bitmap && typeof bitmap.close === 'function') {
        bitmap.close();
      }
    }
  }
};
