import { useEffect, useState } from 'react';
import { RefreshCw, Save, Trash2 } from 'lucide-react';
import { api } from '../services/api.js';

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [members, setMembers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [settings, setSettings] = useState({
    match_threshold: 0.62,
    liveness_threshold: 0.5,
    target_fps: 6,
    capture_resolution: '720p',
    cooldown_ms: 3500,
  });
  const [saveMsg, setSaveMsg] = useState('');

  async function loadAll() {
    try {
      const [sRes, mRes, lRes, cfgRes] = await Promise.all([
        api.getDashboardStats(),
        api.getMembers(),
        api.getAccessLogs(40),
        api.getSettings(),
      ]);
      setStats(sRes);
      setMembers(mRes.members || []);
      setLogs(lRes.logs || []);
      setSettings(cfgRes.settings || {});
    } catch (err) {
      setSaveMsg(err.message);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleSaveSettings(e) {
    e.preventDefault();
    setSaveMsg('');
    try {
      const res = await api.updateSettings(settings);
      setSettings(res.settings);
      setSaveMsg('Paramètres enregistrés dans system_settings.');
    } catch (err) {
      setSaveMsg(err.message);
    }
  }

  async function togglePaymentPaid(member) {
    const nextStatus = member.payment_status === 'paid' ? 'overdue' : 'paid';
    await api.updateMember(member.member_id, { payment_status: nextStatus });
    loadAll();
  }

  async function handleDeleteMember(memberId) {
    await api.deleteMember(memberId);
    loadAll();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>Tableau de bord & Base de données locale</h2>
        <button className="btn btn-secondary" onClick={loadAll}>
          <RefreshCw size={15} /> Actualiser
        </button>
      </div>

      {stats && (
        <div className="stats-row">
          <div className="stat-card">
            <div className="stat-label">Membres inscrits</div>
            <div className="stat-value">{stats.members.total_members}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Visages enrôlés</div>
            <div className="stat-value">{stats.members.enrolled_faces_members}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Accès autorisés (jour)</div>
            <div className="stat-value" style={{ color: 'var(--primary)' }}>
              {stats.today.granted_today ?? 0}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Alertes / Impayés</div>
            <div className="stat-value" style={{ color: 'var(--warning)' }}>
              {stats.alerts.length}
            </div>
          </div>
        </div>
      )}

      <div className="grid-2">
        <div className="card">
          <div className="card-title">Membres & Statuts d abonnement</div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Membre</th>
                  <th>Formule</th>
                  <th>Paiement</th>
                  <th>Vecteurs</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.member_id}>
                    <td>{m.member_code}</td>
                    <td>
                      {m.first_name} {m.last_name}
                    </td>
                    <td>{m.plan_name || '—'}</td>
                    <td>
                      <span
                        className={`tag ${
                          m.payment_status === 'paid'
                            ? 'ok'
                            : m.payment_status === 'overdue'
                              ? 'warn'
                              : 'err'
                        }`}
                      >
                        {m.payment_status || 'aucun'}
                      </span>
                    </td>
                    <td>{m.embeddings_count}</td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button
                        className="btn btn-secondary"
                        style={{ padding: '4px 8px', fontSize: '0.78rem' }}
                        onClick={() => togglePaymentPaid(m)}
                      >
                        Basculer paiement
                      </button>
                      <button
                        className="btn btn-danger"
                        style={{ padding: '4px 8px' }}
                        onClick={() => handleDeleteMember(m.member_id)}
                        title="Supprimer membre"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-title">Seuils Wasm & Biométrie (MySQL)</div>
          <form className="form-grid" onSubmit={handleSaveSettings}>
            <div className="field">
              <label>Seuil similarité cosinus (0.4 - 0.9)</label>
              <input
                type="number"
                step="0.01"
                min="0.3"
                max="0.95"
                value={settings.match_threshold}
                onChange={(e) => setSettings({ ...settings, match_threshold: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Seuil Liveness anti-spoof</label>
              <input
                type="number"
                step="0.01"
                min="0.1"
                max="0.95"
                value={settings.liveness_threshold}
                onChange={(e) => setSettings({ ...settings, liveness_threshold: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Cadence CPU (FPS)</label>
              <input
                type="number"
                min="1"
                max="15"
                value={settings.target_fps}
                onChange={(e) => setSettings({ ...settings, target_fps: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Résolution webcam</label>
              <select
                value={settings.capture_resolution}
                onChange={(e) => setSettings({ ...settings, capture_resolution: e.target.value })}
              >
                <option value="480p">480p (CPU léger)</option>
                <option value="720p">720p (Standard)</option>
              </select>
            </div>
            <div className="field full">
              <button className="btn btn-primary" type="submit">
                <Save size={16} /> Enregistrer les paramètres
              </button>
            </div>
          </form>
          {saveMsg && (
            <p style={{ marginTop: 10, color: 'var(--primary)', fontSize: '0.88rem' }}>{saveMsg}</p>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-title">Journal des passages (access_logs)</div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Membre</th>
                <th>Statut</th>
                <th>Confiance</th>
                <th>Liveness</th>
                <th>CPU (ms)</th>
                <th>Motif</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ color: 'var(--text-muted)' }}>
                    Aucun événement enregistré pour le moment.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td>{new Date(l.created_at).toLocaleString('fr-FR')}</td>
                    <td>{l.member_code ? `${l.first_name} ${l.last_name}` : 'Inconnu'}</td>
                    <td>
                      <span
                        className={`tag ${
                          l.recognition_status === 'granted'
                            ? 'ok'
                            : l.recognition_status === 'denied_unpaid'
                              ? 'warn'
                              : 'err'
                        }`}
                      >
                        {l.recognition_status}
                      </span>
                    </td>
                    <td>{l.confidence_score !== null ? l.confidence_score.toFixed(2) : '—'}</td>
                    <td>{l.liveness_score !== null ? l.liveness_score.toFixed(2) : '—'}</td>
                    <td>{l.processing_ms ?? '—'}</td>
                    <td>{l.reason}</td>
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
