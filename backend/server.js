'use strict';

/**
 * WattsUp backend — one process, one source of truth.
 *
 *   ┌──────────────── this process ────────────────┐
 *   │ simulator ──mutates──▶ STATE ◀──reads── REST │──▶ dashboard, bot
 *   │      (every tick)       │                    │
 *   │                         └──push──▶ WS hub    │──▶ dashboard, bot
 *   └──────────────────────────────────────────────┘
 *
 * Run: `node backend/server.js`  → http://localhost:3000
 * No dependencies to install (pure Node stdlib).
 */

const http = require('http');
const path = require('path');

const { loadEnv } = require('./lib/env');
loadEnv(path.join(__dirname, '..'));

const { DEFAULT_SEED, DEFAULT_TICK_MS } = require('./config');
const { makeRng } = require('./lib/rng');
const { createState } = require('./lib/state');
const { createAlertEngine } = require('./lib/alerts');
const { seedInitialState, tick } = require('./lib/simulator');
const { createHub } = require('./lib/wss');
const { createRequestHandler } = require('./lib/httpapi');

const PORT = Number(process.env.PORT || 3000);
const SEED = Number(process.env.SIM_SEED || DEFAULT_SEED);
const TICK_MS = Math.max(1000, Number(process.env.SIM_TICK_MS || DEFAULT_TICK_MS));

// ── build the world ───────────────────────────────────────────────────

const state = createState();
const rng = makeRng(SEED);
const alertEngine = createAlertEngine();

seedInitialState(state, rng, state.simNow());
alertEngine.evaluate(state, state.simNow());
state.pushSample(state.simNow(), state.snapshot().totals.watts);

// ── live push ─────────────────────────────────────────────────────────

const hub = createHub({ log: console.log });

function liveMessage() {
  return { type: 'state', state: { ...state.snapshot(), alerts: alertEngine.summary() } };
}

hub.onConnect = (client) => {
  // new dashboard/bot connection: full picture immediately
  hub.sendJson(client, { ...liveMessage(), type: 'hello', history: state.history });
};

/** Re-evaluate alerts + broadcast. Called by the tick loop AND by any
 *  REST mutation (toggle/scenario) so every client updates instantly. */
function afterMutation(reason) {
  const fresh = alertEngine.evaluate(state, state.simNow());
  for (const alert of fresh) console.log(`[alert] NEW ${alert.type} — ${alert.message}`);
  state.pushSample(state.simNow(), state.snapshot().totals.watts);
  hub.broadcastJson(liveMessage());
  return fresh;
}

// ── simulator loop ────────────────────────────────────────────────────

const tickTimer = setInterval(() => {
  const nowMs = state.simNow();
  state.accrue(nowMs);
  const changed = tick(state, rng, nowMs);
  for (const id of changed) {
    const d = state.byId.get(id);
    console.log(`[sim] ${id} → ${d.status}`);
  }
  afterMutation('tick');
}, TICK_MS);

// ── HTTP + WS server ──────────────────────────────────────────────────

const server = http.createServer(createRequestHandler({ state, alertEngine, rng, afterMutation }));
server.on('upgrade', (req, socket) => {
  if (new URL(req.url, 'http://localhost').pathname === '/ws') {
    hub.handleUpgrade(req, socket);
  } else {
    socket.destroy();
  }
});

server.listen(PORT, () => {
  const snap = state.snapshot();
  console.log('──────────────────────────────────────────────');
  console.log(`⚡ WattsUp backend on http://localhost:${PORT}`);
  console.log(`   dashboard  http://localhost:${PORT}`);
  console.log(`   REST       http://localhost:${PORT}/api/state`);
  console.log(`   WebSocket  ws://localhost:${PORT}/ws`);
  console.log(`   simulator  seed=${SEED} tick=${TICK_MS}ms`);
  console.log(`   devices    ${snap.totals.deviceCount} (${snap.totals.devicesOn} on, ${snap.totals.watts} W)`);
  console.log('──────────────────────────────────────────────');
});

// ── graceful shutdown ─────────────────────────────────────────────────

function shutdown() {
  console.log('\n[server] shutting down…');
  clearInterval(tickTimer);
  hub.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
