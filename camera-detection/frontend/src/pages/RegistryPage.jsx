import { useEffect, useRef, useState } from 'react';
import { Check, Plus, Trash2, Truck, UserPlus } from 'lucide-react';
import { api } from '../services/api.js';
import { SurveillanceEngine } from '../services/surveillanceEngine.js';

export default function RegistryPage() {
  const imageRef = useRef(null);
  const engineRef = useRef(null);

  const [personnel, setPersonnel] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [photoUrl, setPhotoUrl] = useState('');
  const [captures, setCaptures] = useState([]);
  const [msg, setMsg] = useState('');

  const [personForm, setPersonForm] = useState({
    badge_code: '',
    full_name: '',
    department: '',
    role: 'employee',
  });

  const [vehicleForm, setVehicleForm] = useState({
    plate_number: '',
    vehicle_type: 'truck',
    company_name: '',
    driver_name: '',
  });

  async function loadLists() {
    const [pRes, vRes] = await Promise.all([api.getPersonnel(), api.getVehicles()]);
    setPersonnel(pRes.personnel || []);
    setVehicles(vRes.vehicles || []);
  }

  useEffect(() => {
    loadLists();
    return () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    };
  }, []);

  async function captureFacePhoto() {
    if (!imageRef.current || !photoUrl) return;
    setMsg('');
    if (!engineRef.current) engineRef.current = new SurveillanceEngine();
    await engineRef.current.init();
    const det = await engineRef.current.detectSource(imageRef.current, {
      maxWidth: 640,
      detectObjects: false,
    });
    const face = det.faces?.[0];
    if (!face || !face.embedding) {
      setMsg('Aucun visage détecté sur cette photo.');
      return;
    }
    setCaptures((prev) => [...prev, { vector: face.embedding, quality_score: face.score }]);
  }

  async function handleAddPerson(e) {
    e.preventDefault();
    setMsg('');
    if (captures.length === 0) {
      setMsg('Capturez au moins 1 photo visage avant d enregistrer l employé.');
      return;
    }
    const res = await api.createPerson(personForm);
    await api.enrollPersonEmbeddings(res.person.id, captures);
    setPersonForm({ badge_code: '', full_name: '', department: '', role: 'employee' });
    setCaptures([]);
    setMsg(`Employé ${res.person.full_name} enregistré avec vecteurs faciaux.`);
    loadLists();
  }

  async function handleAddVehicle(e) {
    e.preventDefault();
    setMsg('');
    await api.createVehicle(vehicleForm);
    setVehicleForm({ plate_number: '', vehicle_type: 'truck', company_name: '', driver_name: '' });
    setMsg('Véhicule autorisé enregistré.');
    loadLists();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {msg && (
        <div className="pill ok" style={{ alignSelf: 'flex-start' }}>
          {msg}
        </div>
      )}

      <div className="grid-2">
        <div className="card">
          <div className="card-title">
            <span>Enrôler Employé / Visiteur Autorisé</span>
          </div>
          <form className="form-grid" onSubmit={handleAddPerson}>
            <div className="field">
              <label>Nom complet *</label>
              <input
                required
                value={personForm.full_name}
                onChange={(e) => setPersonForm({ ...personForm, full_name: e.target.value })}
                placeholder="Ex. Karim Haddad"
              />
            </div>
            <div className="field">
              <label>Code badge</label>
              <input
                value={personForm.badge_code}
                onChange={(e) => setPersonForm({ ...personForm, badge_code: e.target.value })}
                placeholder="Auto si vide (EMP-...)"
              />
            </div>
            <div className="field">
              <label>Service / Zone</label>
              <input
                value={personForm.department}
                onChange={(e) => setPersonForm({ ...personForm, department: e.target.value })}
                placeholder="Ex. Maintenance"
              />
            </div>
            <div className="field">
              <label>Rôle</label>
              <select
                value={personForm.role}
                onChange={(e) => setPersonForm({ ...personForm, role: e.target.value })}
              >
                <option value="employee">Employé</option>
                <option value="supervisor">Superviseur</option>
                <option value="driver">Chauffeur</option>
                <option value="visitor">Visiteur autorisé</option>
              </select>
            </div>

            <div className="field full">
              <label>Photo visage (1 à 3 captures)</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      if (photoUrl) URL.revokeObjectURL(photoUrl);
                      setPhotoUrl(URL.createObjectURL(f));
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!photoUrl || captures.length >= 3}
                  onClick={captureFacePhoto}
                >
                  <Check size={15} /> Capturer ({captures.length}/3)
                </button>
              </div>
              {photoUrl && (
                <img
                  ref={imageRef}
                  src={photoUrl}
                  alt="Aperçu"
                  style={{ maxHeight: 160, objectFit: 'contain', marginTop: 8, borderRadius: 8 }}
                />
              )}
            </div>

            <div className="field full">
              <button type="submit" className="btn btn-primary">
                <UserPlus size={16} /> Enregistrer employé
              </button>
            </div>
          </form>
        </div>

        <div className="card">
          <div className="card-title">
            <span>Enregistrer Camion (`truck`) / Véhicule Autorisé</span>
          </div>
          <form className="form-grid" onSubmit={handleAddVehicle}>
            <div className="field">
              <label>Immatriculation *</label>
              <input
                required
                value={vehicleForm.plate_number}
                onChange={(e) => setVehicleForm({ ...vehicleForm, plate_number: e.target.value })}
                placeholder="Ex. TRK4582DZ"
              />
            </div>
            <div className="field">
              <label>Type</label>
              <select
                value={vehicleForm.vehicle_type}
                onChange={(e) => setVehicleForm({ ...vehicleForm, vehicle_type: e.target.value })}
              >
                <option value="truck">Camion (truck)</option>
                <option value="car">Voiture (car)</option>
                <option value="van">Utilitaire (van)</option>
                <option value="bus">Bus</option>
              </select>
            </div>
            <div className="field">
              <label>Société / Transporteur</label>
              <input
                value={vehicleForm.company_name}
                onChange={(e) => setVehicleForm({ ...vehicleForm, company_name: e.target.value })}
                placeholder="Ex. TransLog"
              />
            </div>
            <div className="field">
              <label>Chauffeur</label>
              <input
                value={vehicleForm.driver_name}
                onChange={(e) => setVehicleForm({ ...vehicleForm, driver_name: e.target.value })}
                placeholder="Nom chauffeur"
              />
            </div>
            <div className="field full">
              <button type="submit" className="btn btn-primary">
                <Truck size={16} /> <Plus size={14} /> Ajouter véhicule autorisé
              </button>
            </div>
          </form>

          <div className="table-wrap" style={{ marginTop: 18 }}>
            <table>
              <thead>
                <tr>
                  <th>Plaque</th>
                  <th>Type</th>
                  <th>Société</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((v) => (
                  <tr key={v.id}>
                    <td><strong>{v.plate_number}</strong></td>
                    <td><span className="tag info">{v.vehicle_type}</span></td>
                    <td>{v.company_name || '—'}</td>
                    <td>
                      <button
                        className="btn btn-danger"
                        style={{ padding: '4px 8px' }}
                        onClick={async () => {
                          await api.deleteVehicle(v.id);
                          loadLists();
                        }}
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
      </div>

      <div className="card">
        <div className="card-title">Personnel autorisé ({personnel.length})</div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Badge</th>
                <th>Nom</th>
                <th>Service</th>
                <th>Rôle</th>
                <th>Vecteurs</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {personnel.map((p) => (
                <tr key={p.id}>
                  <td>{p.badge_code}</td>
                  <td><strong>{p.full_name}</strong></td>
                  <td>{p.department || '—'}</td>
                  <td>{p.role}</td>
                  <td>{p.embeddings_count}</td>
                  <td>
                    <button
                      className="btn btn-danger"
                      style={{ padding: '4px 8px' }}
                      onClick={async () => {
                        await api.deletePerson(p.id);
                        loadLists();
                      }}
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
    </div>
  );
}
