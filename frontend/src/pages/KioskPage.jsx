import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, CheckCircle2, Play, ShieldAlert, XCircle } from 'lucide-react';
import MediaSourceSelector from '../components/MediaSourceSelector.jsx';
import { api } from '../services/api.js';
import { OfflineFaceEngine } from '../services/faceEngine.js';

export default function KioskPage() {
  const videoRef = useRef(null);
  const imageRef = useRef(null);
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const streamRef = useRef(null);
  const objectUrlRef = useRef(null);
  const loopTimerRef = useRef(null);
  const busyRef = useRef(false);
  const lastIdentifyRef = useRef(0);

  const [sourceMode, setSourceMode] = useState('photo');
  const [fileName, setFileName] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [streamActive, setStreamActive] = useState(false);
  const [engineStatus, setEngineStatus] = useState('Prêt (hors ligne)');
  const [settings, setSettings] = useState({
    target_fps: 6,
    capture_resolution: '720p',
    cooldown_ms: 3500,
    liveness_threshold: 0.5,
  });
  const [metrics, setMetrics] = useState({
    backend: 'wasm',
    processingMs: 0,
    liveness: null,
    faceScore: null,
  });
  const [decision, setDecision] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    api
      .getSettings()
      .then((res) => setSettings((prev) => ({ ...prev, ...res.settings })))
      .catch(() => {});

    return () => {
      stopAll();
    };
  }, []);

  function clearCanvas() {
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  }

  function stopStreamLoop() {
    if (loopTimerRef.current) {
      clearInterval(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    clearCanvas();
    setStreamActive(false);
  }

  function stopAll() {
    stopStreamLoop();
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setMediaUrl('');
    setFileName('');
    setEngineStatus('Prêt (hors ligne)');
  }

  function handleModeChange(nextMode) {
    stopAll();
    setDecision(null);
    setErrorMsg('');
    setMetrics((m) => ({ ...m, processingMs: 0, liveness: null, faceScore: null }));
    setSourceMode(nextMode);
  }

  async function ensureEngine() {
    setEngineStatus('Chargement modèles Wasm locaux...');
    if (!engineRef.current) {
      engineRef.current = new OfflineFaceEngine();
    }
    const initInfo = await engineRef.current.init();
    setMetrics((m) => ({ ...m, backend: initInfo.backend }));
  }

  async function handleFileSelected(file) {
    stopStreamLoop();
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setFileName(file.name);
    setMediaUrl(url);
    setDecision(null);
    setErrorMsg('');
  }

  function drawOverlay(box, allowedState, sourceEl) {
    const canvas = canvasRef.current;
    if (!canvas || !sourceEl) return;

    const w = sourceEl.videoWidth || sourceEl.naturalWidth || 640;
    const h = sourceEl.videoHeight || sourceEl.naturalHeight || 480;
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    if (!box) return;
    const [bx, by, bw, bh] = box;
    ctx.lineWidth = Math.max(3, Math.round(w / 220));
    ctx.strokeStyle =
      allowedState === true ? '#10b981' : allowedState === false ? '#ef4444' : '#38bdf8';
    ctx.strokeRect(bx, by, bw, bh);
  }

  async function analyzeSinglePhoto() {
    if (!imageRef.current || !mediaUrl) return;
    setErrorMsg('');
    try {
      await ensureEngine();
      setEngineStatus('Analyse photo...');
      const det = await engineRef.current.detectImageSource(imageRef.current);
      setMetrics({
        backend: det.backend || 'wasm',
        processingMs: det.processingMs || 0,
        liveness: det.faceFound ? det.combinedLiveness : null,
        faceScore: det.faceFound ? det.score : null,
      });

      if (!det.faceFound || !det.embedding) {
        drawOverlay(null, null, imageRef.current);
        setDecision(null);
        setErrorMsg('Aucun visage détecté sur cette photo.');
        setEngineStatus('Prêt');
        return;
      }

      const result = await api.identifyFace({
        embedding: det.embedding,
        liveness_score: det.combinedLiveness,
        processing_ms: det.processingMs,
        kiosk_code: 'KIOSK-ENTREE-01',
      });
      setDecision(result);
      drawOverlay(det.box, result.allowed, imageRef.current);
      setEngineStatus('Analyse photo terminée');
    } catch (err) {
      setErrorMsg(err.message);
      setEngineStatus('Erreur');
    }
  }

  async function startVideoOrWebcamLoop() {
    setErrorMsg('');
    try {
      await ensureEngine();
      const video = videoRef.current;
      if (!video) return;

      if (sourceMode === 'webcam') {
        const is720 = settings.capture_resolution === '720p';
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: is720 ? 1280 : 640 },
            height: { ideal: is720 ? 720 : 480 },
            facingMode: 'user',
          },
          audio: false,
        });
        streamRef.current = stream;
        video.src = '';
        video.srcObject = stream;
      } else {
        if (!mediaUrl) {
          setErrorMsg('Sélectionnez d abord une vidéo locale (.mp4 / .webm).');
          return;
        }
        video.srcObject = null;
        video.src = mediaUrl;
        video.loop = true;
      }

      await video.play();
      setStreamActive(true);
      setEngineStatus(
        sourceMode === 'video' ? 'Analyse vidéo locale active' : 'Analyse webcam temps réel active'
      );

      const intervalMs = Math.max(100, Math.round(1000 / Number(settings.target_fps || 6)));
      loopTimerRef.current = setInterval(processVideoFrame, intervalMs);
    } catch (err) {
      setErrorMsg(err.message || 'Impossible de démarrer le flux');
      setEngineStatus('Erreur');
      stopStreamLoop();
    }
  }

  async function processVideoFrame() {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.paused || busyRef.current || !engineRef.current) {
      return;
    }
    busyRef.current = true;

    try {
      const det = await engineRef.current.detectImageSource(video);
      setMetrics({
        backend: det.backend || 'wasm',
        processingMs: det.processingMs || 0,
        liveness: det.faceFound ? det.combinedLiveness : null,
        faceScore: det.faceFound ? det.score : null,
      });

      if (!det.faceFound) {
        drawOverlay(null, null, video);
        return;
      }

      drawOverlay(det.box, decision?.allowed ?? null, video);

      const now = Date.now();
      if (now - lastIdentifyRef.current < Number(settings.cooldown_ms || 3500)) {
        return;
      }
      if (!det.embedding || det.embedding.length === 0) return;

      lastIdentifyRef.current = now;
      const result = await api.identifyFace({
        embedding: det.embedding,
        liveness_score: det.combinedLiveness,
        processing_ms: det.processingMs,
        kiosk_code: 'KIOSK-ENTREE-01',
      });
      setDecision(result);
      drawOverlay(det.box, result.allowed, video);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      busyRef.current = false;
    }
  }

  const bannerClass = !decision
    ? ''
    : decision.allowed
      ? 'granted'
      : decision.recognition_status === 'denied_unpaid'
        ? 'warning'
        : 'denied';

  return (
    <div className="grid-2">
      <div className="card">
        <div className="card-title">
          <span>Borne de contrôle d accès (CPU / Wasm)</span>
          {sourceMode === 'photo' ? (
            <button className="btn btn-primary" onClick={analyzeSinglePhoto} disabled={!mediaUrl}>
              <Play size={16} /> Analyser la photo
            </button>
          ) : !streamActive ? (
            <button
              className="btn btn-primary"
              onClick={startVideoOrWebcamLoop}
              disabled={sourceMode === 'video' && !mediaUrl}
            >
              <Camera size={16} />{' '}
              {sourceMode === 'video' ? 'Lire & analyser la vidéo' : 'Démarrer la webcam'}
            </button>
          ) : (
            <button className="btn btn-danger" onClick={stopStreamLoop}>
              <CameraOff size={16} /> Arrêter
            </button>
          )}
        </div>

        <MediaSourceSelector
          mode={sourceMode}
          onModeChange={handleModeChange}
          onFileSelected={handleFileSelected}
          fileName={fileName}
          disabled={streamActive}
        />

        <div className="video-stage">
          {sourceMode === 'photo' ? (
            mediaUrl ? (
              <img ref={imageRef} src={mediaUrl} alt="Photo de test borne" />
            ) : (
              <div className="stage-placeholder">
                Étape 1 du protocole : chargez une photo test puis cliquez sur « Analyser la photo ».
              </div>
            )
          ) : (
            <video ref={videoRef} muted playsInline loop={sourceMode === 'video'} />
          )}
          <canvas ref={canvasRef} />
          <div className="video-overlay-metrics">
            <span className="metric-chip">Moteur : {metrics.backend.toUpperCase()}</span>
            <span className="metric-chip">Latence : {metrics.processingMs} ms</span>
            <span className="metric-chip">
              Liveness : {metrics.liveness !== null ? `${Math.round(metrics.liveness * 100)}%` : '—'}
            </span>
          </div>
        </div>

        {errorMsg && (
          <p style={{ color: 'var(--danger)', marginTop: 12, fontSize: '0.9rem' }}>{errorMsg}</p>
        )}

        {decision && (
          <div className={`decision-banner ${bannerClass}`}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {decision.allowed ? (
                <CheckCircle2 size={28} color="#10b981" />
              ) : decision.recognition_status === 'denied_unpaid' ? (
                <ShieldAlert size={28} color="#f59e0b" />
              ) : (
                <XCircle size={28} color="#ef4444" />
              )}
              <div>
                <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                  {decision.member
                    ? `${decision.member.first_name} ${decision.member.last_name} (${decision.member.member_code})`
                    : 'Visiteur non identifié'}
                </div>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                  {decision.reason} — Statut : {decision.recognition_status}
                </div>
              </div>
            </div>
            <div style={{ textAlign: 'right', fontSize: '0.84rem' }}>
              <div>
                Confiance :{' '}
                {decision.confidence_score !== null
                  ? `${Math.round(decision.confidence_score * 100)}%`
                  : '—'}
              </div>
              <div>Liveness : {Math.round((decision.liveness_score ?? 0) * 100)}%</div>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span>Paramètres d exécution offline</span>
          <span className="tag ok">{engineStatus}</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: '0.9rem' }}>
          <div className="pill">Source active : {sourceMode.toUpperCase()}</div>
          <div className="pill">Modèles : /public/models/ (100 % local)</div>
          <div className="pill">Binaires Wasm : /public/wasm/ (SIMD CPU)</div>
          <div className="pill">Résolution cible : {settings.capture_resolution}</div>
          <div className="pill">Cadence analyse : {settings.target_fps} FPS</div>
          <div className="pill">Seuil Liveness : {settings.liveness_threshold}</div>
          <div className="pill">Cooldown journalisation : {settings.cooldown_ms} ms</div>
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', marginTop: 18 }}>
          Protocole recommandé : commencez en mode <strong>Photo test</strong> pour vérifier les
          scénarios déterministes, puis passez en <strong>Vidéo locale</strong> pour tester le flux
          continu et le score Liveness réel avant la <strong>Webcam</strong>.
        </p>
      </div>
    </div>
  );
}
