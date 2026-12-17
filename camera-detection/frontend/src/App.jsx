import { useEffect, useState } from 'react';
import { Database, Eye, LayoutDashboard, ShieldCheck, Video, WifiOff } from 'lucide-react';
import { api } from './services/api.js';
import MonitorPage from './pages/MonitorPage.jsx';
import SurveillanceDashboard from './pages/SurveillanceDashboard.jsx';
import RegistryPage from './pages/RegistryPage.jsx';

export default function App() {
  const [tab, setTab] = useState('monitor');
  const [health, setHealth] = useState({ database: 'checking' });

  useEffect(() => {
    const check = () => {
      api
        .health()
        .then((res) => setHealth(res))
        .catch(() => setHealth({ database: 'disconnected' }));
    };
    check();
    const timer = setInterval(check, 15000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <Eye size={24} color="#38bdf8" />
          <span>FactoryWatch</span>
          <span className="brand-badge">
            <WifiOff size={12} style={{ display: 'inline', marginRight: 4 }} />
            Drone & Caméra Offline
          </span>
        </div>

        <nav className="nav-tabs">
          <button
            className={`nav-btn ${tab === 'monitor' ? 'active' : ''}`}
            onClick={() => setTab('monitor')}
          >
            <Video size={16} /> Surveillance Live
          </button>
          <button
            className={`nav-btn ${tab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setTab('dashboard')}
          >
            <LayoutDashboard size={16} /> Tableau de bord
          </button>
          <button
            className={`nav-btn ${tab === 'registry' ? 'active' : ''}`}
            onClick={() => setTab('registry')}
          >
            <ShieldCheck size={16} /> Personnel & Véhicules
          </button>
        </nav>

        <span className={`pill ${health.database === 'connected' ? 'ok' : 'err'}`}>
          <Database size={14} />
          MySQL : {health.database === 'connected' ? 'factory_surveillance_db' : 'Hors ligne'}
        </span>
      </header>

      <main className="main-content">
        {tab === 'monitor' && <MonitorPage />}
        {tab === 'dashboard' && <SurveillanceDashboard />}
        {tab === 'registry' && <RegistryPage />}
      </main>
    </div>
  );
}
