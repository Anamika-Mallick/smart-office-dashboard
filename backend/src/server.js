// Shared backend API.
//   REST  — used by the Discord bot and for debugging / health checks.
//   WS    — pushes a fresh snapshot to the dashboard on every simulator tick,
//           so the UI updates live without polling or manual refresh.

import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';

import { simulator } from './simulator.js';
import { ROOMS, TOTAL_DEVICES, resolveRoom } from './devices.js';

const PORT = process.env.PORT || 4000;

const app = express();
app.use(cors());
app.use(express.json());

// --- REST -------------------------------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, devices: TOTAL_DEVICES, rooms: ROOMS.length, uptime: process.uptime() });
});

// Full live snapshot: devices + power + alerts. The single source of truth.
app.get('/api/state', (_req, res) => {
  res.json(simulator.snapshot());
});

// Per-room view for the bot's `!room <name>` command. Accepts shorthand
// (e.g. "work1", "drawing") via resolveRoom.
app.get('/api/rooms/:room', (req, res) => {
  const room = resolveRoom(req.params.room);
  if (!room) {
    return res.status(404).json({ error: `Unknown room "${req.params.room}"`, rooms: ROOMS });
  }
  const snap = simulator.snapshot();
  const devices = snap.devices.filter((d) => d.room === room);
  res.json({
    at: snap.at,
    room,
    devices,
    onCount: devices.filter((d) => d.status === 'on').length,
    total: devices.length,
    power: snap.power.byRoom[room],
    alerts: snap.alerts.filter((a) => a.room === room),
  });
});

// Manual control (used by the dashboard's clickable device cards).
app.post('/api/toggle/:id', (req, res) => {
  const ok = simulator.toggle(req.params.id);
  if (!ok) return res.status(404).json({ error: `Unknown device "${req.params.id}"` });
  res.json(simulator.snapshot());
});

// --- WebSocket --------------------------------------------------------------

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function send(ws, type, payload) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type, payload }));
}

wss.on('connection', (ws) => {
  send(ws, 'state', simulator.snapshot()); // push current state immediately

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === 'toggle' && msg.id) simulator.toggle(msg.id);
    } catch {
      /* ignore malformed client messages */
    }
  });
});

// Broadcast every simulator tick to all connected dashboards.
simulator.on('update', (snapshot) => {
  const data = JSON.stringify({ type: 'state', payload: snapshot });
  for (const ws of wss.clients) {
    if (ws.readyState === ws.OPEN) ws.send(data);
  }
});

simulator.start();

server.listen(PORT, () => {
  console.log(`[backend] Office Power API on http://localhost:${PORT}`);
  console.log(`[backend]   REST  GET  /api/state  /api/rooms/:room  /api/health`);
  console.log(`[backend]   WS    ws://localhost:${PORT}/ws  (live snapshots)`);
});
