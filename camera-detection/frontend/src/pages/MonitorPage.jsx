import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Play, RefreshCw, RotateCcw } from 'lucide-react';
import MediaSourceSelector from '../components/MediaSourceSelector.jsx';
import { api } from '../services/api.js';
import { ocrPlateSafely } from '../services/ocrHelper.js';
import { readCloseUpFramePlate, warmOcrWorker } from '../services/ocrService.js';
import { captureSceneWithBox, SurveillanceEngine } from '../services/surveillanceEngine.js';
import { SurveillanceTrackManager } from '../services/trackManager.js';

export default function MonitorPage() {
  const videoRef = useRef(null);
  const imageRef = useRef(null);
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const trackerRef = useRef(new SurveillanceTrackManager());
  const streamRef = useRef(null);
  const objectUrlRef = useRef(null);
  const rafRef = useRef(null);
  const runningRef = useRef(false);
  const busyRef = useRef(false);
  const lastDirectOcrAtRef = useRef(0);
  const galleryRef = useRef({ settings: {}, persons: [], embeddings: [], vehicles: [], cameras: [] });

  const [sourceMode, setSourceMode] = useState('photo');
  const [cameraCode, setCameraCode] = useState('DRONE-USINE-01');
  const [cameras, setCameras] = useState([]);
  const [fileName, setFileName] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [streamActive, setStreamActive] = useState(false);
  const [statusMsg, setStatusMsg] = useState('Prêt (hors ligne)');
  const [metrics, setMetrics] = useState({ backend: 'wasm', ms: 0, activeTracks: 0 });
  const [sessionFeed, setSessionFeed] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');

  const selectedCamera = cameras.find((c) => c.source_code === cameraCode) || null;
  const isPlateOnlyCamera = selectedCamera?.source_kind === 'plate_camera';

  async function syncGallery() {
    try {
      const data = await api.getGallery();
      galleryRef.current = data;
      setCameras(data.cameras || []);
    } catch {
      // Conservation du cache local
    }
  }

  useEffect(() => {
    syncGallery();
    const timer = setInterval(syncGallery, 30000);
    return () => {
      clearInterval(timer);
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
    setStatusMsg('Prêt (hors ligne)');
  }

  function resetTracksSession() {
    trackerRef.current.resetSession();
    setSessionFeed([]);
  }

  function handleModeChange(nextMode) {
    stopAll();
    setErrorMsg('');
    setSourceMode(nextMode);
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
    setErrorMsg('');
  }

  async function ensureEngine() {
    setStatusMsg('Chargement modèles Wasm + CenterNet + OCR...');
    if (!engineRef.current) {
      engineRef.current = new SurveillanceEngine();
    }
    warmOcrWorker().catch(() => {});
    const info = await engineRef.current.init();
    setMetrics((m) => ({ ...m, backend: info.backend }));
  }

  function drawTracksOverlay(tracks, sourceEl) {
    const canvas = canvasRef.current;
    if (!canvas || !sourceEl) return;

    const w = sourceEl.videoWidth || sourceEl.naturalWidth || 640;
    const h = sourceEl.videoHeight || sourceEl.naturalHeight || 480;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    const lineW = Math.max(2, Math.round(w / 240));
    const fontSize = Math.max(13, Math.round(w / 46));
    ctx.font = `600 ${fontSize}px system-ui, sans-serif`;

    for (const tr of tracks) {
      if (!tr.box) continue;
      const [bx, by, bw, bh] = tr.box;
      const color =
        tr.accessStatus === 'authorized'
          ? '#10b981'
          : tr.entityCategory === 'vehicle'
            ? '#38bdf8'
            : '#f59e0b';

      ctx.lineWidth = lineW;
      ctx.strokeStyle = color;
      ctx.strokeRect(bx, by, bw, bh);

      const label = `${tr.displayName} (x${tr.seenCount})`;
      const tm = ctx.measureText(label);
      const padX = 8;
      const boxH = fontSize + 10;
      const labelY = Math.max(0, by - boxH);

      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fillRect(bx, labelY, tm.width + padX * 2, boxH);
      ctx.fillStyle = color;
      ctx.fillText(label, bx + padX, labelY + fontSize + 2);
    }
  }

  function persistAndAnnounceTracks(tracks, sourceEl) {
    for (const tr of tracks) {
      if (tr.isNew) {
        const { dataUrl, bbox } = captureSceneWithBox(sourceEl, tr.box);
        setSessionFeed((prev) => [
          {
            trackKey: tr.trackKey,
            entityCategory: tr.entityCategory,
            objectLabel: tr.objectLabel,
            displayName: tr.displayName,
            accessStatus: tr.accessStatus,
            capture: dataUrl,
            seenCount: 1,
            time: new Date().toLocaleTimeString('fr-FR'),
          },
          ...prev.slice(0, 29),
        ]);

        api
          .upsertEvent({
            track_key: tr.trackKey,
            entity_category: tr.entityCategory,
            object_label: tr.objectLabel,
            person_id: tr.personId,
            detected_plate: tr.detectedPlate || null,
            confidence_score: tr.confidenceScore,
            liveness_score: tr.livenessScore ?? null,
            bbox,
            source_code: cameraCode,
            capture_base64: dataUrl,
            access_status: tr.accessStatus,
          })
          .catch(() => {});

        if (tr.entityCategory === 'vehicle' && tr.needsOcr) {
          ocrPlateSafely(sourceEl, tr.box, tr.trackKey, trackerRef.current, galleryRef.current.vehicles, cameraCode, setSessionFeed);
        }
      } else {
        let upgradeData = null;
        if (tr.shouldUpgradeCapture) {
          upgradeData = captureSceneWithBox(sourceEl, tr.box);
        }

        setSessionFeed((prev) =>
          prev.map((item) =>
            item.trackKey === tr.trackKey
              ? {
                  ...item,
                  seenCount: tr.seenCount,
                  capture: upgradeData?.dataUrl || item.capture,
                }
              : item
          )
        );
        if (tr.shouldSync) {
          api
            .upsertEvent({
              track_key: tr.trackKey,
              entity_category: tr.entityCategory,
              object_label: tr.objectLabel,
              person_id: tr.personId,
              detected_plate: tr.detectedPlate || null,
              confidence_score: tr.confidenceScore,
              liveness_score: tr.livenessScore ?? null,
              bbox: upgradeData?.bbox || null,
              capture_base64: upgradeData?.dataUrl || null,
              upgrade_capture: Boolean(upgradeData?.dataUrl),
              source_code: cameraCode,
              access_status: tr.accessStatus,
            })
            .catch(() => {});
        }
        if (tr.entityCategory === 'vehicle' && tr.needsOcr) {
          ocrPlateSafely(
            sourceEl,
            tr.box,
            tr.trackKey,
            trackerRef.current,
            galleryRef.current.vehicles,
            cameraCode,
            setSessionFeed
          );
        }
      }
    }
  }

  async function analyzePhoto() {
    if (!imageRef.current || !mediaUrl) return;
    setErrorMsg('');
    try {
      await syncGallery();
      await ensureEngine();
      setStatusMsg('Analyse photo (personnes + véhicules)...');
      const det = await engineRef.current.detectSource(imageRef.current, {
        maxWidth: 640,
        detectFaces: !isPlateOnlyCamera,
        detectObjects: true,
      });
      let tracks = trackerRef.current.processDetections(det, galleryRef.current, {
        plateOnly: isPlateOnlyCamera,
      });
      if (isPlateOnlyCamera && tracks.length === 0) {
        const direct = await readCloseUpFramePlate(imageRef.current);
        if (direct?.plate) {
          const directTrack = trackerRef.current.registerDirectPlateTrack(
            direct.plate,
            direct.box,
            galleryRef.current.vehicles
          );
          if (directTrack) tracks = [directTrack];
        }
      }
      setMetrics({
        backend: det.backend || 'wasm',
        ms: det.processingMs || 0,
        activeTracks: tracks.length,
      });
      drawTracksOverlay(tracks, imageRef.current);
      persistAndAnnounceTracks(tracks, imageRef.current);
      setStatusMsg(`Analyse terminée (${tracks.length} cible(s))`);
    } catch (err) {
      setErrorMsg(err.message);
      setStatusMsg('Erreur');
    }
  }

  async function startStream() {
    setErrorMsg('');
    try {
      await syncGallery();
      await ensureEngine();
      const video = videoRef.current;
      if (!video) return;

      if (sourceMode === 'webcam') {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'environment' },
          audio: false,
        });
        streamRef.current = stream;
        video.src = '';
        video.srcObject = stream;
      } else {
        if (!mediaUrl) {
          setErrorMsg('Sélectionnez d abord une vidéo drone/caméra.');
          return;
        }
        video.srcObject = null;
        video.src = mediaUrl;
        video.loop = true;
      }

      await video.play();
      runningRef.current = true;
      setStreamActive(true);
      setStatusMsg('Surveillance temps réel active');
      rafRef.current = requestAnimationFrame(stepLoop);
    } catch (err) {
      setErrorMsg(err.message);
      stopStreamLoop();
    }
  }

  async function stepLoop() {
    if (!runningRef.current) return;
    if (!busyRef.current) {
      await processVideoFrame();
    }
    if (runningRef.current) {
      rafRef.current = requestAnimationFrame(stepLoop);
    }
  }

  async function processVideoFrame() {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.paused || busyRef.current || !engineRef.current) {
      return;
    }
    busyRef.current = true;
    try {
      const det = await engineRef.current.detectSource(video, {
        maxWidth: 512,
        detectFaces: !isPlateOnlyCamera,
        detectObjects: true,
      });
      let tracks = trackerRef.current.processDetections(det, galleryRef.current, {
        plateOnly: isPlateOnlyCamera,
      });
      if (isPlateOnlyCamera && tracks.length === 0 && Date.now() - lastDirectOcrAtRef.current >= 1200) {
        lastDirectOcrAtRef.current = Date.now();
        const direct = await readCloseUpFramePlate(video);
        if (direct?.plate) {
          const directTrack = trackerRef.current.registerDirectPlateTrack(
            direct.plate,
            direct.box,
            galleryRef.current.vehicles
          );
          if (directTrack) tracks = [directTrack];
        }
      }
      setMetrics({
        backend: det.backend || 'wasm',
        ms: det.processingMs || 0,
        activeTracks: tracks.length,
      });
      drawTracksOverlay(tracks, video);
      persistAndAnnounceTracks(tracks, video);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      busyRef.current = false;
    }
  }

  return (
    <div className="grid-2">
      <div className="card">
        <div className="card-title">
          <span>Flux Surveillance Usine / Drone</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select
              value={cameraCode}
              onChange={(e) => setCameraCode(e.target.value)}
              style={{
                background: 'var(--bg)',
                color: 'var(--text)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: '6px 10px',
              }}
            >
              {cameras.map((c) => (
                <option key={c.source_code} value={c.source_code}>
                  {c.source_code} ({c.zone_name})
                </option>
              ))}
            </select>

            {sourceMode === 'photo' ? (
              <button className="btn btn-primary" onClick={analyzePhoto} disabled={!mediaUrl}>
                <Play size={16} /> Analyser photo
              </button>
            ) : !streamActive ? (
              <button
                className="btn btn-primary"
                onClick={startStream}
                disabled={sourceMode === 'video' && !mediaUrl}
              >
                <Camera size={16} /> Démarrer surveillance
              </button>
            ) : (
              <button className="btn btn-danger" onClick={stopStreamLoop}>
                <CameraOff size={16} /> Arrêter
              </button>
            )}
          </div>
        </div>

        <MediaSourceSelector
          mode={sourceMode}
          onModeChange={handleModeChange}
          onFileSelected={handleFileSelected}
          fileName={fileName}
          disabled={streamActive}
        />

        {isPlateOnlyCamera && (
          <div className="pill ok" style={{ marginBottom: 10 }}>
            Mode Spécial Caméra Plaque Portail (Avant Bas) : Date &amp; Immatriculation uniquement
            (détection personnes/visages désactivée)
          </div>
        )}

        <div className="video-stage">
          {sourceMode === 'photo' ? (
            mediaUrl ? (
              <img ref={imageRef} src={mediaUrl} alt="Capture surveillance" />
            ) : (
              <div className="stage-placeholder">
                Chargez une photo ou vidéo d usine/drone : les personnes et camions (<code>truck</code>)
                sont détectés et dédupliqués automatiquement.
              </div>
            )
          ) : (
            <video ref={videoRef} muted playsInline loop={sourceMode === 'video'} />
          )}
          <canvas ref={canvasRef} />
          <div className="video-overlay-metrics">
            <span className="metric-chip">Moteur : {metrics.backend.toUpperCase()}</span>
            <span className="metric-chip">Latence : {metrics.ms} ms</span>
            <span className="metric-chip">Cibles frame : {metrics.activeTracks}</span>
          </div>
        </div>

        {errorMsg && (
          <p style={{ color: 'var(--danger)', marginTop: 10, fontSize: '0.88rem' }}>{errorMsg}</p>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span>Détections uniques (Session sans doublon)</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
              onClick={syncGallery}
            >
              <RefreshCw size={13} /> Sync BDD
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
              onClick={resetTracksSession}
            >
              <RotateCcw size={13} /> Nouvelle session
            </button>
          </div>
        </div>

        <p style={{ color: 'var(--text-muted)', fontSize: '0.83rem', marginBottom: 12 }}>
          Statut : <strong>{statusMsg}</strong> — Lorsqu une personne entre puis marche dans la
          scène, une seule capture est conservée et son compteur de passages s incrémente.
        </p>

        <div className="feed-list">
          {sessionFeed.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              Aucune détection unique pour cette session.
            </p>
          ) : (
            sessionFeed.map((item) => (
              <div key={item.trackKey} className="feed-item">
                {item.capture ? (
                  <img className="capture-thumb" src={item.capture} alt={item.displayName} />
                ) : (
                  <div className="capture-thumb" />
                )}
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{item.displayName}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    {item.objectLabel.toUpperCase()} • {item.time} • vu {item.seenCount}x
                  </div>
                </div>
                <span
                  className={`tag ${
                    item.accessStatus === 'authorized'
                      ? 'ok'
                      : item.accessStatus === 'plate_pending'
                        ? 'info'
                        : 'warn'
                  }`}
                >
                  {item.accessStatus}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
