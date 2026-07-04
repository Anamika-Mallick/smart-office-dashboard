'use strict';

/**
 * REST API + static hosting for the dashboard.
 *
 *   GET  /api/state              full snapshot (devices, rooms, totals, alerts)
 *   GET  /api/room/:idOrAlias    one room ("wr1", "work1", "drawing", …)
 *   GET  /api/usage              watts now + kWh today (+ cost estimate)
 *   GET  /api/alerts             active + recently resolved alerts
 *   GET  /api/history            recent total-watt samples for the chart
 *   GET  /api/scenarios          list of demo scenario names
 *   POST /api/scenario/:name     trigger a demo scenario (night|overuse|reset)
 *   POST /api/device/:id/toggle  simulator override — flip one device
 *   GET  /healthz                liveness probe
 *
 * The Discord bot calls these same endpoints — one source of truth.
 */

const fs = require('fs');
const path = require('path');

const FRONTEND_ROOT = path.join(__dirname, '..', '..', 'frontend');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

// Friendly room aliases → canonical room id. The bot passes raw user
// input to /api/room/:alias, so this map is THE resolver for everyone.
const ROOM_ALIASES = {
  dr: 'dr', drawing: 'dr', drawingroom: 'dr', waiting: 'dr', lounge: 'dr', d: 'dr',
  wr1: 'wr1', work1: 'wr1', workroom1: 'wr1', w1: 'wr1', room1: 'wr1', '1': 'wr1',
  wr2: 'wr2', work2: 'wr2', workroom2: 'wr2', w2: 'wr2', room2: 'wr2', '2': 'wr2',
};

function resolveRoomId(raw) {
  const key = String(raw || '').toLowerCase().replace(/[\s_-]+/g, '');
  return ROOM_ALIASES[key] || null;
}

function createRequestHandler(ctx) {
  // ctx: { state, alertEngine, rng, afterMutation(reason) }
  return function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean);

    // permissive CORS so the API is easy to poke at from anywhere local
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return end(res, 204, '');

    try {
      if (parts[0] === 'api') return api(req, res, url, parts.slice(1), ctx);
      if (url.pathname === '/healthz') return json(res, 200, { ok: true });
      return serveStatic(url.pathname, res);
    } catch (err) {
      console.error('[http] handler error:', err);
      return json(res, 500, { error: 'internal error' });
    }
  };
}

// ── /api routes ───────────────────────────────────────────────────────

function api(req, res, url, parts, ctx) {
  const { state, alertEngine, rng, afterMutation } = ctx;
  const nowMs = state.simNow();

  // GET /api/state
  if (req.method === 'GET' && parts[0] === 'state' && parts.length === 1) {
    return json(res, 200, { ...state.snapshot(), alerts: alertEngine.summary() });
  }

  // GET /api/room/:idOrAlias
  if (req.method === 'GET' && parts[0] === 'room' && parts.length === 2) {
    const roomId = resolveRoomId(decodeURIComponent(parts[1]));
    if (!roomId) {
      return json(res, 404, {
        error: `unknown room "${decodeURIComponent(parts[1])}"`,
        hint: 'try: drawing, work1/wr1, work2/wr2',
      });
    }
    const snap = state.snapshot();
    const room = snap.rooms.find((r) => r.id === roomId);
    return json(res, 200, {
      simNow: snap.simNow,
      simNowIso: snap.simNowIso,
      officeHours: snap.officeHours,
      room,
      alerts: alertEngine.summary().active.filter((a) => a.roomId === roomId),
    });
  }

  // GET /api/usage
  if (req.method === 'GET' && parts[0] === 'usage') {
    const snap = state.snapshot();
    return json(res, 200, {
      simNow: snap.simNow,
      simNowIso: snap.simNowIso,
      totals: snap.totals,
      perRoom: snap.rooms.map((r) => ({
        id: r.id,
        name: r.name,
        watts: r.watts,
        energyKwhToday: r.energyKwhToday,
      })),
    });
  }

  // GET /api/alerts
  if (req.method === 'GET' && parts[0] === 'alerts') {
    return json(res, 200, { simNowIso: state.snapshot().simNowIso, ...alertEngine.summary() });
  }

  // GET /api/history
  if (req.method === 'GET' && parts[0] === 'history') {
    return json(res, 200, { samples: state.history });
  }

  // GET /api/scenarios
  if (req.method === 'GET' && parts[0] === 'scenarios') {
    return json(res, 200, {
      scenarios: [
        { name: 'night', description: 'Jump to 10 PM with Work Room 2 forgotten ON (after-hours alert)' },
        { name: 'overuse', description: 'Work Room 1 all-on for 2h10m (continuous-use alert)' },
        { name: 'reset', description: 'Back to live clock and a normal office' },
      ],
    });
  }

  // POST /api/scenario/:name
  if (req.method === 'POST' && parts[0] === 'scenario' && parts.length === 2) {
    const { runScenario } = require('./simulator');
    const result = runScenario(decodeURIComponent(parts[1]), state, rng);
    if (!result) return json(res, 404, { error: 'unknown scenario', valid: ['night', 'overuse', 'reset'] });
    // every scenario stages a fresh story — wipe alert continuity so
    // first-detected timestamps belong to THIS scenario, not to whatever
    // was active before a 14-hour clock jump
    alertEngine.reset();
    afterMutation(`scenario:${result.scenario}`);
    console.log(`[scenario] ${result.scenario} → ${result.message}`);
    return json(res, 200, result);
  }

  // POST /api/device/:id/toggle   (simulator override, used by dashboard clicks & tests)
  if (req.method === 'POST' && parts[0] === 'device' && parts[2] === 'toggle') {
    const id = decodeURIComponent(parts[1]);
    const device = state.byId.get(id);
    if (!device) return json(res, 404, { error: `unknown device "${id}"` });
    return readBody(req, (body) => {
      const force = body && (body.force === 'on' || body.force === 'off') ? body.force : null;
      const next = force || (device.status === 'on' ? 'off' : 'on');
      state.setDevice(id, next, nowMs);
      afterMutation(`toggle:${id}`);
      console.log(`[sim] override ${id} → ${next}`);
      return json(res, 200, { id, status: next, lastChanged: device.lastChanged });
    });
  }

  return json(res, 404, { error: `no such endpoint: ${req.method} ${url.pathname}` });
}

// ── static files (the dashboard) ──────────────────────────────────────

function serveStatic(pathname, res) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.normalize(path.join(FRONTEND_ROOT, rel));
  // path-traversal guard: never serve outside frontend/
  if (!filePath.startsWith(FRONTEND_ROOT + path.sep) && filePath !== FRONTEND_ROOT) {
    return end(res, 403, 'forbidden');
  }
  fs.readFile(filePath, (err, data) => {
    if (err) return end(res, 404, 'not found');
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-store', // live demo: always fresh
    });
    res.end(data);
  });
}

// ── helpers ───────────────────────────────────────────────────────────

function readBody(req, cb) {
  let raw = '';
  req.on('data', (c) => {
    raw += c;
    if (raw.length > 10_000) req.destroy(); // tiny bodies only
  });
  req.on('end', () => {
    let body = null;
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        body = null;
      }
    }
    cb(body);
  });
}

function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function end(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

module.exports = { createRequestHandler, resolveRoomId };
