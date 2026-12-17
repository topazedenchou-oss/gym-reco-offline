const API_BASE = '/api';

async function apiRequest(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erreur API (${res.status})`);
  }
  return data;
}

export const api = {
  health: () => apiRequest('/health'),
  getGallery: () => apiRequest('/events/gallery'),
  upsertEvent: (payload) =>
    apiRequest('/events/upsert', { method: 'POST', body: JSON.stringify(payload) }),
  updateEventPlate: (id, plateNumber) =>
    apiRequest(`/events/${id}/plate`, {
      method: 'PATCH',
      body: JSON.stringify({ plate_number: plateNumber }),
    }),
  getEvents: (category = '', sourceCode = '', limit = 80) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (category) qs.set('category', category);
    if (sourceCode) qs.set('source_code', sourceCode);
    return apiRequest(`/events?${qs.toString()}`);
  },
  getStats: (sourceCode = '') => {
    const qs = new URLSearchParams();
    if (sourceCode) qs.set('source_code', sourceCode);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest(`/events/stats${suffix}`);
  },
  getPersonnel: () => apiRequest('/personnel'),
  createPerson: (payload) =>
    apiRequest('/personnel', { method: 'POST', body: JSON.stringify(payload) }),
  enrollPersonEmbeddings: (id, embeddings) =>
    apiRequest(`/personnel/${id}/embeddings`, {
      method: 'POST',
      body: JSON.stringify({ embeddings }),
    }),
  deletePerson: (id) => apiRequest(`/personnel/${id}`, { method: 'DELETE' }),
  getVehicles: () => apiRequest('/vehicles'),
  createVehicle: (payload) =>
    apiRequest('/vehicles', { method: 'POST', body: JSON.stringify(payload) }),
  deleteVehicle: (id) => apiRequest(`/vehicles/${id}`, { method: 'DELETE' }),
};
