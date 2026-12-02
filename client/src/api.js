import { browserApi } from './engine/browserApi';

const ENV_API_URL = import.meta.env.VITE_API_URL;
const IS_LOCALHOST =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const API_BASE = ENV_API_URL ? `${ENV_API_URL.replace(/\/$/, '')}/api` : '/api';
const SHOULD_USE_HTTP = Boolean(ENV_API_URL) || IS_LOCALHOST;

async function request(path, fallbackFn, options = {}) {
  if (!SHOULD_USE_HTTP) {
    return fallbackFn();
  }

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json', ...options.headers },
      ...options,
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return fallbackFn();
    }
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  } catch (err) {
    if (!ENV_API_URL) {
      return fallbackFn();
    }
    throw err;
  }
}

export const api = {
  getOverview: () => request('/overview', () => browserApi.getOverview()),
  getEmployees: () => request('/employees', () => browserApi.getEmployees()),
  getWorkItems: () => request('/work-items', () => browserApi.getWorkItems()),
  getDependencies: () => request('/dependencies', () => browserApi.getDependencies()),
  getRules: () => request('/rules', () => browserApi.getRules()),
  getDecisions: () => request('/decisions', () => browserApi.getDecisions()),
  getDecisionDetail: (id) =>
    request(`/decisions/${id}`, () => browserApi.getDecisionDetail(id)),
  previewDecision: (payload) =>
    request('/decisions/preview', () => browserApi.previewDecision(payload), {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createDecision: (payload) =>
    request('/decisions', () => browserApi.createDecision(payload), {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  approveDecision: (id) =>
    request(`/decisions/${id}/approve`, () => browserApi.approveDecision(id), {
      method: 'POST',
    }),
  reverseDecision: (id, body = {}) =>
    request(`/decisions/${id}/reverse`, () => browserApi.reverseDecision(id, body), {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getActions: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/actions${qs ? `?${qs}` : ''}`, () => browserApi.getActions(params));
  },
  updateAction: (id, body) =>
    request(`/actions/${id}`, () => browserApi.updateAction(id, body), {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getNotifications: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/notifications${qs ? `?${qs}` : ''}`, () =>
      browserApi.getNotifications(params)
    );
  },
  ackNotification: (id) =>
    request(`/notifications/${id}/ack`, () => browserApi.ackNotification(id), {
      method: 'PATCH',
    }),
  getAuditLog: () => request('/log', () => browserApi.getAuditLog()),
  exportResultsCsv: () => browserApi.exportResultsCsv(),
  evaluateJury: (payload) =>
    request('/jury/evaluate', () => browserApi.evaluateJury(payload), {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resetBaseline: () =>
    request('/reset', () => browserApi.resetBaseline(), {
      method: 'POST',
    }),
};
