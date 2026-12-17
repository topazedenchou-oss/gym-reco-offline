import Human from '@vladmandic/human';

let human = null;
let ready = false;

const SURVEILLANCE_LABELS = new Set(['person', 'truck', 'car', 'bus', 'motorcycle']);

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
    filter: { enabled: false },
    face: {
      enabled: true,
      detector: {
        enabled: true,
        rotation: true,
        maxDetected: 10,
        minConfidence: 0.42,
        minSize: 20,
        iouThreshold: 0.25,
        skipFrames: 0,
        skipTime: 0,
      },
      mesh: { enabled: true },
      iris: { enabled: false },
      emotion: { enabled: false },
      description: {
        enabled: true,
        skipFrames: 0,
        skipTime: 0,
        minConfidence: 0.1,
      },
      antispoof: { enabled: true, skipFrames: 0, skipTime: 0 },
      liveness: { enabled: true, skipFrames: 0, skipTime: 0 },
    },
    object: {
      enabled: true,
      modelPath: 'centernet.json',
      minConfidence: 0.24,
      iouThreshold: 0.4,
      maxDetected: 15,
      skipFrames: 0,
      skipTime: 0,
    },
    body: { enabled: false },
    hand: { enabled: false },
    gesture: { enabled: false },
  });

  await human.load();
  await human.warmup();
  ready = true;
}

function scaleBox(box = [0, 0, 0, 0], scaleX = 1, scaleY = 1) {
  return [
    Math.round(box[0] * scaleX),
    Math.round(box[1] * scaleY),
    Math.round(box[2] * scaleX),
    Math.round(box[3] * scaleY),
  ];
}

self.onmessage = async (event) => {
  const {
    type,
    id,
    bitmap,
    scaleX = 1,
    scaleY = 1,
    detectFaces = true,
    detectObjects = true,
  } = event.data || {};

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
        error: err?.message || 'Erreur initialisation worker surveillance',
      });
    }
    return;
  }

  if (type === 'detect') {
    const start = performance.now();
    try {
      if (!ready) await initEngine();
      const result = await human.detect(bitmap, {
        face: { enabled: Boolean(detectFaces) },
        object: { enabled: Boolean(detectObjects) },
      });
      const processingMs = Math.round(performance.now() - start);

      const faces = (result?.face || [])
        .map((f) => {
          const real = typeof f.real === 'number' ? f.real : 1;
          const live = typeof f.live === 'number' ? f.live : 1;
          const scaled = scaleBox(f.box, scaleX, scaleY);
          return {
            box: scaled,
            score: Number(
              (f.faceScore && f.faceScore > 0 ? f.faceScore : f.score || f.boxScore || 0).toFixed(4)
            ),
            combinedLiveness: Number(Math.min(real, live).toFixed(4)),
            embedding: f.embedding ? Array.from(f.embedding) : null,
          };
        })
        .filter((f) => {
          const bw = f.box[2];
          const bh = f.box[3];
          if (!bw || !bh) return false;
          const aspect = bw / bh;
          // Reject wide horizontal non-face shapes such as car headlights + grille (e.g. 1.6+)
          return aspect >= 0.5 && aspect <= 1.28;
        });

      const minObjW = Math.max(16, Math.round((bitmap.width || 512) * 0.025 * scaleX));
      const minObjH = Math.max(16, Math.round((bitmap.height || 512) * 0.025 * scaleY));
      const objects = (result?.object || [])
        .filter((o) => SURVEILLANCE_LABELS.has(o.label))
        .map((o) => ({
          label: o.label,
          score: Number((o.score || 0).toFixed(4)),
          box: scaleBox(o.box, scaleX, scaleY),
        }))
        .filter((o) => o.box[2] >= minObjW && o.box[3] >= minObjH);

      self.postMessage({
        type: 'detect:done',
        id,
        processingMs,
        backend: human.tf?.getBackend?.() || 'wasm',
        faces,
        objects,
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        id,
        error: err?.message || 'Erreur inférence surveillance',
      });
    } finally {
      if (bitmap && typeof bitmap.close === 'function') {
        bitmap.close();
      }
    }
  }
};
