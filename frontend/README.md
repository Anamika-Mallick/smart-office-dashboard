# Office Power Monitor — Web Dashboard

Real-time web dashboard for the office's lights, fans, and electricity usage.
Built with **React + Vite**. It consumes the **shared backend** live over
WebSocket, so it always reflects the same state as the Discord bot.

> Start the [backend](../backend) first — the dashboard connects to it.

## Run it

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

By default it connects to `ws://localhost:4000/ws`. Point it elsewhere with a
`.env` file:

```
VITE_WS_URL=ws://your-host:4000/ws
```

Other scripts: `npm run build`, `npm run preview`.

## What it shows

- **Live Device Status** — all 15 devices (3 rooms × 2 fans + 3 lights), grouped
  by room, each labeled, updating in real time. Click a device to toggle it
  (the toggle is sent to the backend, so every client + the bot see the change).
- **Power Consumption** — total watts now + per-room breakdown.
- **Active Alerts** — timestamped: devices on after office hours (9 AM–5 PM), and
  any room with all devices on continuously over 2 hours.
- **Office Floor Plan (bonus)** — top view where lights glow when ON and fans
  spin when ON, from the same live state.

## Architecture

```
src/data/simulator.js   <-- backend seam: WebSocket client to the shared backend
src/data/useDevices.js  --> React hook subscribing to live snapshots
src/utils/power.js      --> pure display helpers (watts, kWh)
src/utils/alerts.js     --> pure alert rules (mirrors the backend)
src/components/*         --> presentational panels
```

The dashboard holds **no authoritative state** — `simulator.js` just subscribes
to the backend's WebSocket and re-renders on each snapshot. Device state, power,
and alerts all originate from `backend/src/simulator.js`.

Earlier this file *was* a standalone in-browser simulator; it was swapped for the
WebSocket client without changing any component, because it kept the same
`subscribe / snapshot / toggle` interface.
