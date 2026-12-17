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
  getMembers: () => apiRequest('/members'),
  getPlans: () => apiRequest('/members/plans'),
  createMember: (payload) =>
    apiRequest('/members', { method: 'POST', body: JSON.stringify(payload) }),
  updateMember: (id, payload) =>
    apiRequest(`/members/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteMember: (id) => apiRequest(`/members/${id}`, { method: 'DELETE' }),
  enrollEmbeddings: (memberId, embeddings) =>
    apiRequest(`/members/${memberId}/embeddings`, {
      method: 'POST',
      body: JSON.stringify({ embeddings }),
    }),
  getGallery: () => apiRequest('/access/gallery'),
  identifyFace: (payload) =>
    apiRequest('/access/identify', { method: 'POST', body: JSON.stringify(payload) }),
  identifyBatch: (payload) =>
    apiRequest('/access/identify-batch', { method: 'POST', body: JSON.stringify(payload) }),
  getAccessLogs: (limit = 50, status = '') => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (status) qs.set('status', status);
    return apiRequest(`/access/logs?${qs.toString()}`);
  },
  getDashboardStats: () => apiRequest('/dashboard/stats'),
  getSettings: () => apiRequest('/settings'),
  updateSettings: (settings) =>
    apiRequest('/settings', { method: 'PUT', body: JSON.stringify(settings) }),
};
