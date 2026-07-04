# ⚡ WattsUp — office power monitor

**Live dashboard + Discord bot for an office's fans & lights, driven by
one shared backend — so chat and screen can never disagree.**

Built for the Techathon Nationals preliminary round ("Lights, Fans,
Discord"). 18 simulated devices across 3 rooms, real-time WebSocket
updates, anomaly alerts (after-hours use, rooms running everything for
2 h+), energy + cost tracking in ৳, click-to-toggle floor plan, demo
scenarios for judging, and a documented, Wokwi-simulatable hardware
path to replace the simulator with real ESP32 nodes.

## Architecture — one source of truth

![System architecture](diagrams/system-architecture.svg)

```
              ┌───────────── one Node.js process ─────────────┐
 simulator ──▶│  STATE STORE ──▶ alert engine ──▶ REST + WS   │──▶ web dashboard
 (or ESP32    │  18 devices · sim clock · kWh/৳               │──▶ Discord bot ──▶ office staff
  nodes)      └───────────────────────────────────────────────┘
```

The dashboard renders it, the bot speaks it — both are thin clients of
the same `/api/*` endpoints and the same `/ws` push feed
([API reference](docs/api.md)). Full diagram:
[`diagrams/system-architecture.svg`](diagrams/system-architecture.svg)
(hand-authored SVG, not Mermaid).

## Quickstart

**Requirements:** Node.js ≥ 18 (≥ 20 recommended). That's all.

### 1 · Backend + dashboard — zero install

```bash
node backend/server.js
# ⚡ WattsUp backend on http://localhost:3000
```

Open **http://localhost:3000**. The backend is dependency-free (pure
Node stdlib — a deliberate deviation from the suggested Socket.IO,
stated & reasoned in the code), so there is nothing to `npm install`
for the core demo.

### 2 · Discord bot

```bash
cp .env.example .env          # then edit .env:
#   DISCORD_TOKEN=…             ← from the Developer Portal (below)
#   DISCORD_ALERT_CHANNEL_ID=…  ← optional, for proactive alert posts

cd bot && npm install && node index.js     # or from root: npm run bot
```

<details>
<summary><b>Creating the Discord bot (2 minutes)</b></summary>

1. [discord.com/developers/applications](https://discord.com/developers/applications) → **New Application** → name it *WattsUp*.
2. **Bot** tab → **Reset Token** → copy into `.env` as `DISCORD_TOKEN`.
3. Same page: enable **MESSAGE CONTENT INTENT** (required for `!commands`).
4. **OAuth2 → URL Generator**: scope `bot`; permissions *View Channels,
   Send Messages, Read Message History* (permissions integer `68608`).
   Open the generated URL and invite the bot to your server.
5. For proactive alerts: Discord **Settings → Advanced → Developer
   Mode**, then right-click your alerts channel → **Copy Channel ID**
   into `.env` as `DISCORD_ALERT_CHANNEL_ID`.

</details>

Then in any channel the bot can read:

| command | reply |
|---------|-------|
| `!status` | office overview — watts now, on/18, per-room, alert count |
| `!room work2` | one room, device by device (`drawing`, `wr1`, `work 2`… all resolve) |
| `!usage` | kWh today + cost estimate in ৳ |
| `!alerts` | active + recently resolved anomalies |
| `!help` | the list above |

The bot also **posts alerts on its own** the moment a rule fires — it
subscribes to the same WebSocket push the dashboard uses.

*(Optional)* set `LLM_API_KEY` (Anthropic) in `.env` and replies get a
natural-language polish; on any failure the bot silently falls back to
its deterministic templates.

### 3 · Both at once

```bash
npm run dev        # backend + bot with prefixed logs
```

## Demo scenarios (for judging)

Buttons on the dashboard, or curl:

```bash
curl -X POST localhost:3000/api/scenario/night     # 22:03, WR2 forgotten ON → after-hours alert
curl -X POST localhost:3000/api/scenario/overuse   # WR1 all-on for 2h10m → continuous-use alert
curl -X POST localhost:3000/api/scenario/reset     # back to the live clock
```

`night` reproduces the brief's example exactly: *2 fans + 3 lights left
ON in Work Room 2 at 10 PM* — dashboard pulses red, alert card appears,
and the bot posts the warning to Discord unprompted.

## Configuration

| var | default | meaning |
|-----|---------|---------|
| `PORT` | `3000` | backend + dashboard port |
| `SIM_SEED` | `42` | RNG seed — same seed ⇒ same toggle sequence |
| `SIM_TICK_MS` | `4000` | simulator tick interval |
| `DISCORD_TOKEN` | — | bot token |
| `DISCORD_ALERT_CHANNEL_ID` | — | channel for proactive alerts |
| `BACKEND_URL` | `http://localhost:3000` | where the bot finds the backend |
| `COMMAND_PREFIX` | `!` | bot command prefix |
| `LLM_API_KEY` / `LLM_MODEL` | — / `claude-haiku-4-5` | optional reply polish |
| `COST_PER_KWH_BDT` | `8.5` | tariff for the ৳ estimate |

## Verification (self-test)

```bash
node scripts/verify.js     # or: npm run verify
```

Boots a scratch backend and machine-checks **22 assertions** mapped to
the judging criteria: data model & totals math, autonomous simulation,
WebSocket hello + pushes, toggle round-trip, both alert rules with the
brief's exact example, alert resolution, room aliases, energy/cost
math, static hosting + traversal guard, bot message logic, negative
cases, deliverable files, and commit history — then prints a
criterion → status table. Two things are intentionally left to human
eyes: UI aesthetics, and a live Discord login (bot *logic* is tested
against a real backend without logging in).

## A note on 15 vs 18 devices

The brief says *"2 fans and 3 lights in each room"* (= 15) **and**
*"all 18 devices" / "Total Devices: 18"* (= 18). We keep the
thrice-repeated total of **18** by modelling **2 fans + 4 lights per
room**, preserving "2 fans per room", and the split lives in **one
config line** ([`backend/config.js`](backend/config.js) → `ROOMS`) — a
one-character change (`lights: 3`) yields the 15-device reading, and
everything (dashboard, bot, alerts, tests) adapts automatically.

## Hardware path

[`docs/hardware.md`](docs/hardware.md) — one ESP32 per room, PC817
opto-isolated per-device sensing + clamp-CT current, full BOM, pin map
and safety reasoning. Simulate it in two minutes with
[`hardware/wokwi/`](hardware/wokwi/). The node posts the same JSON the
simulator generates, so real hardware is a drop-in.

## Project structure

```
backend/            zero-dependency server (state, simulator, alerts, REST, WS)
  server.js         entrypoint — node backend/server.js
  config.js         rooms/devices/office-hours/tariff (the 15↔18 switch lives here)
  lib/              state · simulator · alerts · wss · httpapi · rng · env
frontend/           vanilla-JS dashboard (served by the backend)
  js/officeLayout.js  the animated office top-view (signature element)
bot/                discord.js bot + pure message-format layer (unit-testable)
hardware/wokwi/     diagram.json + sketch.ino — paste into wokwi.com
diagrams/           system architecture SVG + office layout preview
docs/               hardware.md · api.md · video-script.md
scripts/            verify.js (self-test) · dev.js · render-layout-preview.js
```

## Pushing to GitHub

The repo ships with its full commit history:

```bash
git remote add origin https://github.com/<you>/wattsup.git
git push -u origin main
```

## License

MIT — see [LICENSE](LICENSE).
