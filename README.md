# Lights, Fans, Discord — Office Power Monitor

Monitor a small office's lights and fans and its electricity usage through **two
interfaces that share one backend**: a real-time **web dashboard** and a
**Discord bot**. There's no physical hardware — device data is **simulated** and
changes continuously so everything stays live.

```
[Simulated Device Layer]  ->  [Backend API]  ->  [ Web Dashboard ]  &&  [ Discord Bot ]  ->  users
     15 devices               single source        React + Vite            discord.js
   (2 fans + 3 lights          of truth             live via WebSocket     !status !room !usage
    per room, ×3)              REST + WebSocket
```

The dashboard and the bot **never hold their own state** — both read from the one
backend, so they always show the same reality. See
[`docs/system-diagram.svg`](docs/system-diagram.svg).

## Repository layout

| Path | What it is |
|---|---|
| [`backend/`](backend) | Node/Express + WebSocket API. Owns the simulator — the single source of truth. |
| [`frontend/`](frontend) | React + Vite dashboard. Consumes the backend live over WebSocket. |
| [`bot/`](bot) | Discord bot. Reads the backend over REST; posts proactive alerts. |
| [`docs/`](docs) | System diagram + circuit schematic (with pin-mapping and reasoning). |

## The office (fixed domain model)

- **3 rooms**: Drawing Room, Work Room 1, Work Room 2.
- **Per room**: 2 fans (60 W) + 3 lights (15 W) = 5 devices → **15 devices total**.
- Each device carries `status` (on/off), `watts`, `room`, `onSince`, `lastChanged`.
- **Office hours 9 AM – 5 PM** drive the alert logic.

## Quick start

You need **Node 18+** (tested on Node 24). Run each part in its own terminal.

### 1. Backend (start this first)

```bash
cd backend
npm install
npm run dev        # http://localhost:4000  (REST + ws://localhost:4000/ws)
```

Check it: open <http://localhost:4000/api/state> — you should see live JSON.

### 2. Frontend dashboard

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

It connects to the backend over WebSocket automatically. Override with
`VITE_WS_URL` if the backend runs elsewhere.

### 3. Discord bot

```bash
cd bot
npm install
cp .env.example .env     # then fill in DISCORD_TOKEN
npm start
```

Commands: `!status`, `!room <name>` (e.g. `!room work1`), `!usage`, `!help`.
Set `ALERT_CHANNEL_ID` in `.env` to enable proactive alert posts. Set
`ANTHROPIC_API_KEY` to have replies rephrased by an LLM (otherwise friendly
built-in templates are used — no key required).

## Backend API

| Method | Route | Returns |
|---|---|---|
| GET | `/api/state` | Full snapshot: `devices`, `power {total, byRoom, devicesOn}`, `alerts`, `energyWh` |
| GET | `/api/rooms/:room` | One room (accepts shorthand like `work1`, `drawing`) |
| GET | `/api/health` | Liveness + device/room counts |
| POST | `/api/toggle/:id` | Flip one device (used by dashboard cards) |
| WS | `/ws` | Pushes a fresh snapshot on every simulator tick (~2 s) |

## Features vs. the brief

- **Web dashboard** — live device status by room, live total + per-room power
  meter, timestamped alerts panel, and a bonus animated floor plan (lights glow,
  fans spin). Updates with no page refresh (WebSocket).
- **Discord bot** — `!status`, `!room`, `!usage` answered from the real backend
  data; friendly/conversational; bonus proactive alert posts.
- **System diagram** — [`docs/system-diagram.svg`](docs/system-diagram.svg) (not Mermaid).
- **Circuit schematic** — [`docs/circuit-schematic.md`](docs/circuit-schematic.md)
  + [`.svg`](docs/circuit-schematic.svg): representative one-room ESP32 sensing
  circuit with pin map, connection list, and electrical reasoning. **Live Wokwi
  simulation:** <https://wokwi.com/projects/468585522535987201>
  (firmware: [`docs/esp32-sense-firmware.ino`](docs/esp32-sense-firmware.ino)).

## Note on the brief's device count

The brief (v1.1) says "2 fans and 3 lights ... 15 devices total". Some lines
still read "6 devices per room" / "18 devices" — those are arithmetic slips; the
office-setup line, the `!status` example, and the floor plan's 6 fans + 9 lights
all confirm **15 devices** (2 fans + 3 lights per room). This project uses 15.
