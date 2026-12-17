import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, CheckCircle2, Play, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import MediaSourceSelector from '../components/MediaSourceSelector.jsx';
import { api } from '../services/api.js';
import { OfflineFaceEngine } from '../services/faceEngine.js';
import { matchFacesLocally } from '../services/localMatcher.js';

export default function KioskPage() {
  const videoRef = useRef(null);
  const imageRef = useRef(null);
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const streamRef = useRef(null);
  const objectUrlRef = useRef(null);
  const rafRef = useRef(null);
  const runningRef = useRef(false);
  const busyRef = useRef(false);
  const galleryRef = useRef({ candidates: [], memberMap: new Map(), settings: {} });
  const localLogCooldownRef = useRef(new Map());

  const [sourceMode, setSourceMode] = useState('photo');
  const [fileName, setFileName] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [streamActive, setStreamActive] = useState(false);
  const [engineStatus, setEngineStatus] = useState('Prêt (hors ligne)');
  const [galleryCount, setGalleryCount] = useState(0);
  const [settings, setSettings] = useState({
    target_fps: 6,
    capture_resolution: '720p',
    cooldown_ms: 3500,
    liveness_threshold: 0.5,
    match_threshold: 0.62,
  });
  const [metrics, setMetrics] = useState({
    backend: 'wasm',
    processingMs: 0,
    facesCount: 0,
    liveness: null,
  });
  const [frameResults, setFrameResults] = useState([]);
  const [decision, setDecision] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  async function syncGallery() {
    try {
      const data = await api.getGallery();
      const memberMap = new Map();
      for (const m of data.members || []) {
        memberMap.set(m.member_id, m);
      }
      const nextSettings = { ...settings, ...(data.settings || {}) };
      galleryRef.current = {
        candidates: data.candidates || [],
        memberMap,
        settings: nextSettings,
      };
      setSettings(nextSettings);
      setGalleryCount((data.candidates || []).length);
    } catch {
      // Conservation du cache local si l'API est temporairement indisponible
    }
  }

  useEffect(() => {
    syncGallery();
    const refreshTimer = setInterval(syncGallery, 30000);
    return () => {
      clearInterval(refreshTimer);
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
    runningRef.current = false;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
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
    setFrameResults([]);
    setEngineStatus('Prêt (hors ligne)');
  }

  function handleModeChange(nextMode) {
    stopAll();
    setDecision(null);
    setErrorMsg('');
    setMetrics((m) => ({ ...m, processingMs: 0, facesCount: 0, liveness: null }));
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
    setFrameResults([]);
    setErrorMsg('');
  }

  function drawFacesOverlay(items, sourceEl) {
    const canvas = canvasRef.current;
    if (!canvas || !sourceEl) return;

    const w = sourceEl.videoWidth || sourceEl.naturalWidth || 640;
    const h = sourceEl.videoHeight || sourceEl.naturalHeight || 480;
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    if (!items || items.length === 0) return;

    const lineW = Math.max(2, Math.round(w / 240));
    const fontSize = Math.max(13, Math.round(w / 48));
    ctx.font = `600 ${fontSize}px system-ui, sans-serif`;

    for (const item of items) {
      if (!item.box) continue;
      const [bx, by, bw, bh] = item.box;
      const color = item.allowed
        ? '#10b981'
        : item.recognition_status === 'denied_unpaid'
          ? '#f59e0b'
          : '#ef4444';

      ctx.lineWidth = lineW;
      ctx.strokeStyle = color;
      ctx.strokeRect(bx, by, bw, bh);

      const scoreTxt =
        item.confidence_score !== null && item.confidence_score !== undefined
          ? ` ${Math.round(item.confidence_score * 100)}%`
          : '';
      const label = item.member
        ? `${item.member.first_name} ${item.member.last_name}${scoreTxt}`
        : item.recognition_status === 'denied_spoof'
          ? `Spoof (${Math.round((item.liveness_score ?? 0) * 100)}%)`
          : `Inconnu${scoreTxt}`;

      const textMetrics = ctx.measureText(label);
      const padX = 8;
      const boxH = fontSize + 10;
      const labelY = Math.max(0, by - boxH);

      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fillRect(bx, labelY, textMetrics.width + padX * 2, boxH);
      ctx.fillStyle = color;
      ctx.fillText(label, bx + padX, labelY + fontSize + 2);
    }
  }

  function pickPrimaryDecision(results) {
    if (!results || results.length === 0) return null;
    const granted = results.find((r) => r.allowed);
    if (granted) return granted;
    const knownDenied = results.find((r) => r.member);
    if (knownDenied) return knownDenied;
    return results[0];
  }

  function dispatchBackgroundAuditLogs(matchedResults, processingMs) {
    const cooldownMs = Number(galleryRef.current.settings?.cooldown_ms || 3500);
    const now = Date.now();
    const toPersist = [];

    for (const r of matchedResults) {
      if (!r.embedding && r.recognition_status !== 'denied_spoof') continue;
      const key = r.member ? `member:${r.member.member_id}` : r.recognition_status;
      const lastSent = localLogCooldownRef.current.get(key) || 0;
      if (now - lastSent >= cooldownMs) {
        localLogCooldownRef.current.set(key, now);
        toPersist.push({
          embedding: r.embedding,
          liveness_score: r.liveness_score,
          box: r.box,
        });
      }
    }

    if (toPersist.length > 0) {
      api
        .identifyBatch({
          faces: toPersist,
          processing_ms: processingMs,
          kiosk_code: 'KIOSK-ENTREE-01',
        })
        .catch(() => {});
    }
  }

  async function analyzeSinglePhoto() {
    if (!imageRef.current || !mediaUrl) return;
    setErrorMsg('');
    try {
      await syncGallery();
      await ensureEngine();
      setEngineStatus('Analyse photo...');
      const det = await engineRef.current.detectImageSource(imageRef.current, { maxWidth: 640 });
      const faces = det.faces || [];
      setMetrics({
        backend: det.backend || 'wasm',
        processingMs: det.processingMs || 0,
        facesCount: faces.length,
        liveness: faces[0] ? faces[0].combinedLiveness : null,
      });

      if (faces.length === 0) {
        drawFacesOverlay([], imageRef.current);
        setFrameResults([]);
        setDecision(null);
        setErrorMsg('Aucun visage détecté sur cette photo.');
        setEngineStatus('Prêt');
        return;
      }

      const batchRes = await api.identifyBatch({
        faces: faces.map((f) => ({
          embedding: f.embedding,
          liveness_score: f.combinedLiveness,
          box: f.box,
        })),
        processing_ms: det.processingMs,
        kiosk_code: 'KIOSK-ENTREE-01',
      });
      const results = batchRes.results || [];
      setFrameResults(results);
      setDecision(pickPrimaryDecision(results));
      drawFacesOverlay(results, imageRef.current);
      setEngineStatus('Analyse photo terminée');
    } catch (err) {
      setErrorMsg(err.message);
      setEngineStatus('Erreur');
    }
  }

  async function startVideoOrWebcamLoop() {
    setErrorMsg('');
    try {
      await syncGallery();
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
      runningRef.current = true;
      setStreamActive(true);
      setEngineStatus(
        sourceMode === 'video' ? 'Analyse vidéo rapide active' : 'Analyse webcam rapide active'
      );

      scheduleNextFrame();
    } catch (err) {
      setErrorMsg(err.message || 'Impossible de démarrer le flux');
      setEngineStatus('Erreur');
      stopStreamLoop();
    }
  }

  function scheduleNextFrame() {
    if (!runningRef.current) return;
    rafRef.current = requestAnimationFrame(runFrameStep);
  }

  async function runFrameStep() {
    if (!runningRef.current) return;
    if (!busyRef.current) {
      await processVideoFrame();
    }
    scheduleNextFrame();
  }

  async function processVideoFrame() {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.paused || busyRef.current || !engineRef.current) {
      return;
    }
    busyRef.current = true;

    try {
      const det = await engineRef.current.detectImageSource(video, { maxWidth: 480 });
      const faces = det.faces || [];
      setMetrics({
        backend: det.backend || 'wasm',
        processingMs: det.processingMs || 0,
        facesCount: faces.length,
        liveness: faces[0] ? faces[0].combinedLiveness : null,
      });

      if (faces.length === 0) {
        drawFacesOverlay([], video);
        setFrameResults([]);
        return;
      }

      // Matching local en mémoire (< 1 ms), affichage immédiat sans attendre le réseau
      const matched = matchFacesLocally(faces, galleryRef.current);
      setFrameResults(matched);
      drawFacesOverlay(matched, video);

      const primary = pickPrimaryDecision(matched);
      if (primary) {
        setDecision(primary);
      }

      // Journalisation MySQL non bloquante en arrière-plan
      dispatchBackgroundAuditLogs(matched, det.processingMs);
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
            <span className="metric-chip">Visages : {metrics.facesCount}</span>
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

        {frameResults.length > 1 && (
          <div className="captures-strip">
            {frameResults.map((r, i) => (
              <div key={i} className="capture-chip">
                Visage #{i + 1} :{' '}
                {r.member ? `${r.member.first_name} ${r.member.last_name}` : r.recognition_status} (
                {r.confidence_score !== null ? `${Math.round(r.confidence_score * 100)}%` : '—'})
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span>Paramètres d exécution offline</span>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '4px 10px', fontSize: '0.78rem' }}
            onClick={syncGallery}
          >
            <RefreshCw size={13} /> Sync ({galleryCount} vecteurs)
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: '0.9rem' }}>
          <div className="pill">État : {engineStatus}</div>
          <div className="pill">Source active : {sourceMode.toUpperCase()} (vitesse 1x)</div>
          <div className="pill">Pipeline rapide : 480px + matching mémoire &lt; 1 ms</div>
          <div className="pill">Détection simultanée : jusqu à 10 visages / frame</div>
          <div className="pill">Seuil similarité : {settings.match_threshold}</div>
          <div className="pill">Seuil Liveness : {settings.liveness_threshold}</div>
          <div className="pill">Cooldown journalisation / membre : {settings.cooldown_ms} ms</div>
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', marginTop: 18 }}>
          Note : si vous venez d enrôler un nouveau membre dans l onglet <strong>Enrôlement</strong>,
          cliquez sur <strong>Sync</strong> (ou relancez la borne) pour charger immédiatement son
          vecteur dans le cache rapide.
        </p>
      </div>
    </div>
  );
}
