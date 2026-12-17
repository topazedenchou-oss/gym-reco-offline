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
    cacheSensitivity: 0,
    debug: false,
    async: true,
    warmup: 'none',
    filter: {
      enabled: false,
    },
    face: {
      enabled: true,
      detector: {
        enabled: true,
        rotation: true,
        maxDetected: 10,
        minConfidence: 0.35,
        minSize: 20,
        iouThreshold: 0.25,
        skipFrames: 0,
        skipTime: 0,
      },
      mesh: { enabled: false },
      iris: { enabled: false },
      emotion: { enabled: false },
      description: {
        enabled: true,
        skipFrames: 0,
        skipTime: 0,
        minConfidence: 0.1,
      },
      antispoof: {
        enabled: true,
        skipFrames: 0,
        skipTime: 0,
      },
      liveness: {
        enabled: true,
        skipFrames: 0,
        skipTime: 0,
      },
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

function serializeFace(face, scaleX = 1, scaleY = 1) {
  const real = typeof face.real === 'number' ? face.real : 1;
  const live = typeof face.live === 'number' ? face.live : 1;
  const combinedLiveness = Number(Math.min(real, live).toFixed(4));
  const rawBox = face.box || [0, 0, 0, 0];

  return {
    box: [
      Math.round(rawBox[0] * scaleX),
      Math.round(rawBox[1] * scaleY),
      Math.round(rawBox[2] * scaleX),
      Math.round(rawBox[3] * scaleY),
    ],
    score: Number(
      (face.faceScore && face.faceScore > 0
        ? face.faceScore
        : face.score || face.boxScore || 0
      ).toFixed(4)
    ),
    realScore: Number(real.toFixed(4)),
    liveScore: Number(live.toFixed(4)),
    combinedLiveness,
    embedding: face.embedding ? Array.from(face.embedding) : null,
  };
}

self.onmessage = async (event) => {
  const { type, id, bitmap, scaleX = 1, scaleY = 1 } = event.data || {};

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
      const faces = (result?.face || []).map((f) => serializeFace(f, scaleX, scaleY));
      const primary = faces[0] || null;

      self.postMessage({
        type: 'detect:done',
        id,
        processingMs,
        backend: human.tf?.getBackend?.() || 'wasm',
        faceFound: faces.length > 0,
        faces,
        ...(primary || {}),
      });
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
