const API_BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getOverview: () => request('/overview'),
  getEmployees: () => request('/employees'),
  getWorkItems: () => request('/work-items'),
  getDependencies: () => request('/dependencies'),
  getRules: () => request('/rules'),
  getDecisions: () => request('/decisions'),
  getDecisionDetail: (id) => request(`/decisions/${id}`),
  previewDecision: (payload) =>
    request('/decisions/preview', { method: 'POST', body: JSON.stringify(payload) }),
  createDecision: (payload) =>
    request('/decisions', { method: 'POST', body: JSON.stringify(payload) }),
  approveDecision: (id) =>
    request(`/decisions/${id}/approve`, { method: 'POST' }),
  reverseDecision: (id, body = {}) =>
    request(`/decisions/${id}/reverse`, { method: 'POST', body: JSON.stringify(body) }),
  getActions: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/actions${qs ? `?${qs}` : ''}`);
  },
  updateAction: (id, body) =>
    request(`/actions/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  getNotifications: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/notifications${qs ? `?${qs}` : ''}`);
  },
  ackNotification: (id) =>
    request(`/notifications/${id}/ack`, { method: 'PATCH' }),
  evaluateJury: (payload) =>
    request('/jury/evaluate', { method: 'POST', body: JSON.stringify(payload) }),
  resetBaseline: () =>
    request('/reset', { method: 'POST' }),
};
