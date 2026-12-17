import { useEffect, useRef, useState } from 'react';
import { Camera, Check, UserPlus } from 'lucide-react';
import MediaSourceSelector from '../components/MediaSourceSelector.jsx';
import { api } from '../services/api.js';
import { OfflineFaceEngine } from '../services/faceEngine.js';

export default function EnrollPage() {
  const videoRef = useRef(null);
  const imageRef = useRef(null);
  const streamRef = useRef(null);
  const objectUrlRef = useRef(null);
  const engineRef = useRef(null);

  const [sourceMode, setSourceMode] = useState('photo');
  const [fileName, setFileName] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [plans, setPlans] = useState([]);
  const [cameraReady, setCameraReady] = useState(false);
  const [captures, setCaptures] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const [form, setForm] = useState({
    member_code: '',
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    plan_id: '',
    payment_status: 'paid',
    biometric_consent: false,
  });

  useEffect(() => {
    api
      .getPlans()
      .then((res) => {
        setPlans(res.plans || []);
        if (res.plans?.length > 0) {
          setForm((f) => ({ ...f, plan_id: String(res.plans[0].id) }));
        }
      })
      .catch(() => {});

    return () => {
      cleanupMedia();
    };
  }, []);

  function cleanupMedia() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setCameraReady(false);
    setMediaUrl('');
    setFileName('');
  }

  function handleModeChange(nextMode) {
    cleanupMedia();
    setFeedback({ type: '', message: '' });
    setSourceMode(nextMode);
  }

  async function ensureEngine() {
    if (!engineRef.current) {
      engineRef.current = new OfflineFaceEngine();
    }
    await engineRef.current.init();
  }

  async function handleFileSelected(file) {
    cleanupMedia();
    setFeedback({ type: '', message: '' });
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setFileName(file.name);
    setMediaUrl(url);

    if (sourceMode === 'video' && videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.src = url;
      videoRef.current.loop = true;
      await videoRef.current.play().catch(() => {});
    }
  }

  async function startCamera() {
    setFeedback({ type: '', message: '' });
    try {
      await ensureEngine();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      videoRef.current.src = '';
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setCameraReady(true);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function captureEmbedding() {
    setFeedback({ type: '', message: '' });
    setAnalyzing(true);
    try {
      await ensureEngine();
      const source = sourceMode === 'photo' ? imageRef.current : videoRef.current;
      if (!source || (sourceMode === 'photo' && !mediaUrl) || (sourceMode === 'video' && !mediaUrl)) {
        setFeedback({ type: 'error', message: 'Chargez une photo ou une vidéo avant de capturer.' });
        return;
      }
      if (sourceMode === 'webcam' && !cameraReady) {
        setFeedback({ type: 'error', message: 'Activez d abord la webcam.' });
        return;
      }

      const det = await engineRef.current.detectImageSource(source, { maxWidth: 640 });
      if (!det.faceFound || !det.embedding) {
        setFeedback({
          type: 'error',
          message: 'Aucun visage net détecté. Essayez une image ou frame plus nette.',
        });
        return;
      }
      setCaptures((prev) => [
        ...prev,
        {
          vector: det.embedding,
          quality_score: det.score,
          liveness: det.combinedLiveness,
          ms: det.processingMs,
          sourceLabel: sourceMode === 'photo' ? fileName || 'photo' : sourceMode,
        },
      ]);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFeedback({ type: '', message: '' });

    if (!form.biometric_consent) {
      setFeedback({
        type: 'error',
        message: 'Le consentement biométrique explicite est obligatoire pour l enrôlement.',
      });
      return;
    }
    if (captures.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Capturez au moins un vecteur facial avant d enregistrer.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createMember({
        ...form,
        plan_id: form.plan_id ? Number(form.plan_id) : null,
      });
      const memberId = created.member.member_id;
      const enrolled = await api.enrollEmbeddings(memberId, captures);
      setFeedback({
        type: 'success',
        message: `Membre ${created.member.member_code} créé avec ${enrolled.saved_count} vecteur(s) enregistré(s) dans MySQL.`,
      });
      setCaptures([]);
      setForm((f) => ({
        ...f,
        member_code: '',
        first_name: '',
        last_name: '',
        email: '',
        phone: '',
        biometric_consent: false,
      }));
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  const canCapture =
    captures.length < 3 &&
    !analyzing &&
    ((sourceMode === 'webcam' && cameraReady) || (sourceMode !== 'webcam' && Boolean(mediaUrl)));

  return (
    <div className="grid-2">
      <div className="card">
        <div className="card-title">
          <span>Enrôlement membre & Consentement RGPD</span>
        </div>

        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="field">
            <label>Prénom *</label>
            <input
              required
              value={form.first_name}
              onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              placeholder="Ex. Yassine"
            />
          </div>
          <div className="field">
            <label>Nom *</label>
            <input
              required
              value={form.last_name}
              onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              placeholder="Ex. Haddad"
            />
          </div>
          <div className="field">
            <label>Code membre (optionnel)</label>
            <input
              value={form.member_code}
              onChange={(e) => setForm({ ...form, member_code: e.target.value })}
              placeholder="Auto si vide (MBR-...)"
            />
          </div>
          <div className="field">
            <label>Téléphone</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="06..."
            />
          </div>
          <div className="field">
            <label>Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="membre@club.local"
            />
          </div>
          <div className="field">
            <label>Formule d abonnement</label>
            <select
              value={form.plan_id}
              onChange={(e) => setForm({ ...form, plan_id: e.target.value })}
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.duration_days}j — {(p.price_cents / 100).toFixed(2)} €)
                </option>
              ))}
            </select>
          </div>

          <div className="field full">
            <label className="consent-box">
              <input
                type="checkbox"
                checked={form.biometric_consent}
                onChange={(e) => setForm({ ...form, biometric_consent: e.target.checked })}
              />
              <span>
                J atteste que le membre a donné son <strong>consentement explicite</strong> pour
                l extraction et le stockage local de ses vecteurs faciaux (RGPD). Aucune image
                vidéo brute n est conservée.
              </span>
            </label>
          </div>

          <div className="field full" style={{ marginTop: 6 }}>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <UserPlus size={16} />
              {submitting ? 'Enregistrement...' : 'Enregistrer le membre et ses vecteurs'}
            </button>
          </div>
        </form>

        {feedback.message && (
          <p
            style={{
              marginTop: 14,
              color: feedback.type === 'error' ? 'var(--danger)' : 'var(--primary)',
              fontSize: '0.9rem',
            }}
          >
            {feedback.message}
          </p>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span>Capture biométrique (1 à 3 captures)</span>
          <div style={{ display: 'flex', gap: 8 }}>
            {sourceMode === 'webcam' && !cameraReady && (
              <button className="btn btn-secondary" onClick={startCamera}>
                <Camera size={16} /> Activer caméra
              </button>
            )}
            <button className="btn btn-primary" onClick={captureEmbedding} disabled={!canCapture}>
              <Check size={16} />{' '}
              {analyzing ? 'Analyse Wasm...' : `Capturer visage (${captures.length}/3)`}
            </button>
          </div>
        </div>

        <MediaSourceSelector
          mode={sourceMode}
          onModeChange={handleModeChange}
          onFileSelected={handleFileSelected}
          fileName={fileName}
        />

        <div className="video-stage">
          {sourceMode === 'photo' ? (
            mediaUrl ? (
              <img ref={imageRef} src={mediaUrl} alt="Aperçu enrôlement" />
            ) : (
              <div className="stage-placeholder">
                Importez une photo de test (.jpg / .png) pour extraire le vecteur facial.
              </div>
            )
          ) : (
            <video
              ref={videoRef}
              src={sourceMode === 'video' && mediaUrl ? mediaUrl : undefined}
              controls={sourceMode === 'video' && Boolean(mediaUrl)}
              muted
              playsInline
              loop={sourceMode === 'video'}
            />
          )}
        </div>

        <div className="captures-strip">
          {captures.map((c, idx) => (
            <div key={idx} className="capture-chip">
              #{idx + 1} ({c.sourceLabel}) — Qualité {Math.round(c.quality_score * 100)}% ({c.ms}{' '}
              ms)
            </div>
          ))}
        </div>
        {captures.length > 0 && (
          <button
            className="btn btn-secondary"
            style={{ marginTop: 12 }}
            onClick={() => setCaptures([])}
          >
            Réinitialiser les captures
          </button>
        )}
      </div>
    </div>
  );
}
