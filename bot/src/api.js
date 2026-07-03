// Thin client for the shared backend. The bot NEVER holds its own device state
// — it always asks the backend, so it can't disagree with the dashboard.

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:4000';

async function get(path) {
  const res = await fetch(`${BACKEND_URL}${path}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Backend responded ${res.status}`);
  }
  return res.json();
}

export const api = {
  state: () => get('/api/state'),
  room: (name) => get(`/api/rooms/${encodeURIComponent(name)}`),
  health: () => get('/api/health'),
  url: BACKEND_URL,
};
