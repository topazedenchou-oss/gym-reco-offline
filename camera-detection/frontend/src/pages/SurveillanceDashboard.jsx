import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Edit3, Eye, RefreshCw, ZoomIn } from 'lucide-react';
import { api } from '../services/api.js';

export default function SurveillanceDashboard() {
  const [stats, setStats] = useState(null);
  const [events, setEvents] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [category, setCategory] = useState('');
  const [sourceCode, setSourceCode] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [plateDraft, setPlateDraft] = useState('');
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [showOverlayBox, setShowOverlayBox] = useState(true);

  async function loadData(cat = category, src = sourceCode) {
    const [sRes, eRes, gRes] = await Promise.all([
      api.getStats(src),
      api.getEvents(cat, src, 100),
      api.getGallery(),
    ]);
    const loaded = eRes.events || [];
    setStats(sRes.stats);
    setEvents(loaded);
    setCameras(gRes.cameras || []);
    setSelectedEvent((prev) => {
      if (prev) {
        const refreshed = loaded.find((ev) => ev.id === prev.id);
        if (refreshed) return refreshed;
      }
      return loaded.find((ev) => ev.capture_path) || loaded[0] || null;
    });
  }

  useEffect(() => {
    loadData(category, sourceCode);
  }, [category, sourceCode]);

  async function savePlate(eventId) {
    if (!plateDraft.trim()) return;
    await api.updateEventPlate(eventId, plateDraft.trim());
    setEditingId(null);
    setPlateDraft('');
    loadData(category, sourceCode);
  }

  const eventsWithCaptures = events.filter((ev) => Boolean(ev.capture_path));
  const selectedIndex = selectedEvent
    ? eventsWithCaptures.findIndex((ev) => ev.id === selectedEvent.id)
    : -1;

  function stepCapture(delta) {
    if (selectedIndex < 0 || eventsWithCaptures.length === 0) return;
    const nextIdx = (selectedIndex + delta + eventsWithCaptures.length) % eventsWithCaptures.length;
    setSelectedEvent(eventsWithCaptures[nextIdx]);
  }

  const bbox = selectedEvent?.bbox || null;
  const overlayClass =
    selectedEvent?.access_status === 'authorized'
      ? 'authorized'
      : selectedEvent?.entity_category === 'vehicle'
        ? 'vehicle'
        : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <h2>Tableau de bord Surveillance Usine & Véhicules</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            value={sourceCode}
            onChange={(e) => setSourceCode(e.target.value)}
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              padding: '7px 12px',
            }}
          >
            <option value="">Toutes les caméras / drones</option>
            {cameras.map((c) => (
              <option key={c.source_code} value={c.source_code}>
                {c.source_code} — {c.name}
              </option>
            ))}
          </select>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              padding: '7px 12px',
            }}
          >
            <option value="">Tout afficher</option>
            <option value="person">Personnes uniquement</option>
            <option value="vehicle">Camions &amp; Véhicules</option>
          </select>
          <button className="btn btn-secondary" onClick={() => loadData(category, sourceCode)}>
            <RefreshCw size={15} /> Actualiser
          </button>
        </div>
      </div>

      {stats && (
        <div className="stats-row">
          <div className="stat-card">
            <div className="stat-label">Événements uniques</div>
            <div className="stat-value">{stats.total_events}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Personnes uniques</div>
            <div className="stat-value" style={{ color: 'var(--primary)' }}>
              {stats.unique_persons ?? 0}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Camions / Véhicules (Plaques lues)</div>
            <div className="stat-value" style={{ color: 'var(--accent)' }}>
              {stats.trucks_count ?? 0} / {stats.unique_vehicles ?? 0} ({stats.plates_read ?? 0})
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Alertes (Inconnus / Non autorisés)</div>
            <div className="stat-value" style={{ color: 'var(--warning)' }}>
              {stats.security_alerts ?? 0}
            </div>
          </div>
        </div>
      )}

      {selectedEvent && (
        <div className="card">
          <div className="card-title">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Eye size={18} color="#38bdf8" />
              Vérification Détection #{selectedEvent.id} — Encadré Objet & Valeurs du Modèle
            </span>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ fontSize: '0.82rem', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  checked={showOverlayBox}
                  onChange={(e) => setShowOverlayBox(e.target.checked)}
                />
                Afficher encadré détection
              </label>
              {eventsWithCaptures.length > 1 && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '4px 8px' }}
                    onClick={() => stepCapture(-1)}
                    title="Capture précédente"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '4px 8px' }}
                    onClick={() => stepCapture(1)}
                    title="Capture suivante"
                  >
                    <ChevronRight size={16} />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="grid-2">
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
              {selectedEvent.capture_path ? (
                <div className="inspector-stage">
                  <img src={selectedEvent.capture_path} alt={selectedEvent.object_label} />
                  {showOverlayBox && bbox && (
                    <div
                      className={`bbox-overlay ${overlayClass}`}
                      style={{
                        left: `${bbox.xPct}%`,
                        top: `${Math.max(0, bbox.yPct)}%`,
                        width: `${bbox.wPct}%`,
                        height: `${bbox.hPct}%`,
                      }}
                    >
                      <span className="bbox-badge">
                        {selectedEvent.entity_category === 'person'
                          ? selectedEvent.full_name || 'Personne inconnue'
                          : `${selectedEvent.object_label.toUpperCase()} ${
                              selectedEvent.detected_plate || ''
                            }`.trim()}
                        {selectedEvent.confidence_score !== null
                          ? ` • ${Math.round(selectedEvent.confidence_score * 100)}%`
                          : ''}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="stage-placeholder">Aucune image enregistrée pour cet événement.</div>
              )}
            </div>

            <div className="modal-meta" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
              <div className="meta-item">
                <div className="meta-label">Objet détecté (Classe / Catégorie)</div>
                <strong>
                  {selectedEvent.object_label} ({selectedEvent.entity_category})
                </strong>
              </div>
              <div className="meta-item">
                <div className="meta-label">Identité / Immatriculation</div>
                <strong>
                  {selectedEvent.entity_category === 'person'
                    ? selectedEvent.full_name || 'Personne inconnue'
                    : selectedEvent.detected_plate || 'Plaque non lue'}
                </strong>
              </div>
              <div className="meta-item">
                <div className="meta-label">Score Modèle / Similarité</div>
                <strong>
                  {selectedEvent.confidence_score !== null
                    ? `${selectedEvent.confidence_score.toFixed(4)} (${Math.round(
                        selectedEvent.confidence_score * 100
                      )}%)`
                    : '—'}
                </strong>
              </div>
              <div className="meta-item">
                <div className="meta-label">Score Liveness (Vivant)</div>
                <strong>
                  {selectedEvent.liveness_score !== null &&
                  selectedEvent.liveness_score !== undefined
                    ? `${selectedEvent.liveness_score.toFixed(4)} (${Math.round(
                        selectedEvent.liveness_score * 100
                      )}%)`
                    : '—'}
                </strong>
              </div>
              <div className="meta-item">
                <div className="meta-label">Position BBox (où se trouve la cible)</div>
                <strong>
                  {bbox
                    ? `X:${bbox.rawBox?.[0]} Y:${bbox.rawBox?.[1]} (${bbox.rawBox?.[2]}×${bbox.rawBox?.[3]} px | ${bbox.xPct}%, ${bbox.yPct}%)`
                    : 'Ancienne capture sans BBox'}
                </strong>
              </div>
              <div className="meta-item">
                <div className="meta-label">Statut & Caméra</div>
                <strong>
                  {selectedEvent.access_status} • {selectedEvent.source_code || '—'}
                </strong>
              </div>
              <div className="meta-item">
                <div className="meta-label">1ère détection → Dernière vue</div>
                <strong>
                  {new Date(selectedEvent.first_seen_at).toLocaleTimeString('fr-FR')} →{' '}
                  {new Date(selectedEvent.last_seen_at).toLocaleTimeString('fr-FR')}
                </strong>
              </div>
              <div className="meta-item">
                <div className="meta-label">Passages / Track</div>
                <strong>
                  x{selectedEvent.seen_count} ({selectedEvent.track_key})
                </strong>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-title">
          <span>Journal dédupliqué (factory_surveillance_db → surveillance_events)</span>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 400 }}>
            Cliquez sur une ligne ou sa capture pour inspecter l encadré et les valeurs ci-dessus
          </span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Capture</th>
                <th>Date (1ère / Dernière vue)</th>
                <th>Type</th>
                <th>Identité / Immatriculation</th>
                <th>Caméra / Drone</th>
                <th>Statut</th>
                <th>Passages</th>
              </tr>
            </thead>
            <tbody>
              {events.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ color: 'var(--text-muted)' }}>
                    Aucun événement enregistré.
                  </td>
                </tr>
              ) : (
                events.map((ev) => (
                  <tr
                    key={ev.id}
                    className={selectedEvent?.id === ev.id ? 'tr-selected' : ''}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedEvent(ev)}
                  >
                    <td>
                      {ev.capture_path ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <img
                            className="capture-thumb"
                            src={ev.capture_path}
                            alt={ev.object_label}
                          />
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '4px 6px' }}
                            title="Inspecter l encadré et les valeurs"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedEvent(ev);
                            }}
                          >
                            <ZoomIn size={13} />
                          </button>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>—</span>
                      )}
                    </td>
                    <td style={{ fontSize: '0.8rem' }}>
                      <div>{new Date(ev.first_seen_at).toLocaleString('fr-FR')}</div>
                      <div style={{ color: 'var(--text-muted)' }}>
                        → {new Date(ev.last_seen_at).toLocaleTimeString('fr-FR')}
                      </div>
                    </td>
                    <td>
                      <span className="tag info">{ev.object_label}</span>
                    </td>
                    <td>
                      {ev.entity_category === 'person' ? (
                        <div>
                          <strong>{ev.full_name || 'Personne inconnue'}</strong>
                          {ev.badge_code && (
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                              {ev.badge_code} • {ev.department || 'Usine'}
                            </div>
                          )}
                        </div>
                      ) : editingId === ev.id ? (
                        <div style={{ display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                          <input
                            value={plateDraft}
                            onChange={(e) => setPlateDraft(e.target.value)}
                            placeholder="Ex. TRK4582DZ"
                            style={{
                              background: 'var(--bg)',
                              color: 'var(--text)',
                              border: '1px solid var(--border)',
                              borderRadius: 6,
                              padding: '4px 8px',
                              width: 120,
                            }}
                          />
                          <button
                            className="btn btn-primary"
                            style={{ padding: '4px 8px', fontSize: '0.78rem' }}
                            onClick={() => savePlate(ev.id)}
                          >
                            OK
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div>
                            <strong>{ev.detected_plate || 'Plaque non lue'}</strong>
                            {ev.company_name && (
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                {ev.company_name}
                              </div>
                            )}
                          </div>
                          <button
                            className="btn btn-secondary"
                            style={{ padding: '3px 7px' }}
                            title="Saisir / corriger immatriculation"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingId(ev.id);
                              setPlateDraft(ev.detected_plate || '');
                            }}
                          >
                            <Edit3 size={13} />
                          </button>
                        </div>
                      )}
                    </td>
                    <td>
                      <div>{ev.source_code || '—'}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {ev.zone_name || ''}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`tag ${
                          ev.access_status === 'authorized'
                            ? 'ok'
                            : ev.access_status === 'plate_pending'
                              ? 'info'
                              : ev.access_status === 'unauthorized'
                                ? 'err'
                                : 'warn'
                        }`}
                      >
                        {ev.access_status}
                      </span>
                    </td>
                    <td>x{ev.seen_count}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
