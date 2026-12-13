// api.js — backend communication

function resolveApiBase() {
  const override = new URLSearchParams(window.location.search).get('apiBase');
  if (override) return override.replace(/\/$/, '');

  const { hostname, port, protocol, origin } = window.location;
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    // Served by FastAPI itself, or by a separate static server on another port.
    return port === '8000' ? `${origin}/api` : `${protocol}//${hostname}:8000/api`;
  }
  return 'https://prompt-engineering-playground.onrender.com/api';
}

const API_BASE = resolveApiBase();

function errorMessage(body, fallback) {
  if (!body) return fallback;
  const { detail } = body;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map(d => `${(d.loc || []).slice(1).join('.')}: ${d.msg}`).join('; ');
  }
  return fallback;
}

async function apiFetch(path, options = {}) {
  const res = await fetch(API_BASE + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(errorMessage(body, `${res.status} ${res.statusText || 'Request failed'}`));
  }
  return res.json();
}

const post = (path, payload) => apiFetch(path, { method: 'POST', body: JSON.stringify(payload) });

const API = {
  health: () => apiFetch('/health'),
  models: () => apiFetch('/models'),

  generate: (payload) => post('/generate', payload),
  compare: (payload) => post('/compare', payload),

  getPrompts: () => apiFetch('/prompts'),
  savePrompt: (payload) => post('/prompts', payload),
  deletePrompt: (id) => apiFetch(`/prompts/${id}`, { method: 'DELETE' }),

  getHistory: (limit = 100) => apiFetch(`/history?limit=${limit}`),
  deleteHistoryEntry: (id) => apiFetch(`/history/${id}`, { method: 'DELETE' }),
  clearHistory: () => apiFetch('/history', { method: 'DELETE' }),
};
