import { useEffect, useState } from 'react';
import { Activity, Database, LayoutDashboard, ScanFace, UserPlus, WifiOff } from 'lucide-react';
import { api } from './services/api.js';
import KioskPage from './pages/KioskPage.jsx';
import EnrollPage from './pages/EnrollPage.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';

export default function App() {
  const [tab, setTab] = useState('kiosk');
  const [health, setHealth] = useState({ status: 'checking', database: 'checking' });

  useEffect(() => {
    const check = () => {
      api
        .health()
        .then((res) => setHealth(res))
        .catch(() => setHealth({ status: 'error', database: 'disconnected' }));
    };
    check();
    const timer = setInterval(check, 15000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <ScanFace size={24} color="#10b981" />
          <span>GymReco</span>
          <span className="brand-badge">
            <WifiOff size={12} style={{ display: 'inline', marginRight: 4 }} />
            Mode Offline Wasm
          </span>
        </div>

        <nav className="nav-tabs">
          <button
            className={`nav-btn ${tab === 'kiosk' ? 'active' : ''}`}
            onClick={() => setTab('kiosk')}
          >
            <Activity size={16} /> Borne Accueil
          </button>
          <button
            className={`nav-btn ${tab === 'enroll' ? 'active' : ''}`}
            onClick={() => setTab('enroll')}
          >
            <UserPlus size={16} /> Enrôlement
          </button>
          <button
            className={`nav-btn ${tab === 'admin' ? 'active' : ''}`}
            onClick={() => setTab('admin')}
          >
            <LayoutDashboard size={16} /> Tableau de bord
          </button>
        </nav>

        <div className="status-pills">
          <span className={`pill ${health.database === 'connected' ? 'ok' : 'err'}`}>
            <Database size={14} />
            MySQL : {health.database === 'connected' ? 'Connecté (gym_reco_db)' : 'Hors ligne'}
          </span>
        </div>
      </header>

      <main className="main-content">
        {tab === 'kiosk' && <KioskPage />}
        {tab === 'enroll' && <EnrollPage />}
        {tab === 'admin' && <AdminDashboard />}
      </main>
    </div>
  );
}
