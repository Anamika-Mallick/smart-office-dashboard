# Demo video script — 3:00 max

**Prep (before recording):** backend running (`node backend/server.js`),
dashboard open in a browser, Discord open beside it with the bot online,
terminal visible. Run `POST /api/scenario/reset` so the office looks
normal. Record at 1080p; speak the *italic* lines.

---

### 0:00 – 0:20 — Hook + the one idea that matters

*"Offices burn money on fans and lights nobody remembers turning off.
WattsUp watches every device and tells you — on a live dashboard, and
right inside Discord."*

Show `diagrams/system-architecture.svg` full-screen for ~6 s. Point at
the amber box: *"One backend, one state store. The dashboard and the
bot read the same truth, so they can never disagree — that's the whole
architecture."*

### 0:20 – 1:20 — Dashboard tour (live data)

Switch to the dashboard.

- Sweep cursor over the **office top-view**: *"Three rooms, eighteen
  devices. Fans spin when they're on, lights glow."*
- Point at the **power meter**: *"Total draw right now, per-room bars,
  and today's energy in kilowatt-hours — with the cost in taka."*
- Point at a device card updating: *"The simulator flips devices with
  realistic day/night patterns — watch the numbers move on their own."*
- **Click a fan in the floor plan** → it starts spinning, wattage jumps:
  *"Everything is clickable — this click went through the same REST API
  the hardware nodes would use."*

### 1:20 – 1:50 — Night scenario → alert fires everywhere

Click **🌙 Night scene**.

*"It's now 10 PM. Someone left Work Room 2 running — two fans, three
lights."* Point as they appear: room outline pulses red, alert card
appears with the timestamp, header shows "after hours".

Slide over to Discord — the bot has **already posted** the alert on its
own: *"Nobody asked. The bot subscribed to the same WebSocket the
dashboard uses and warned the office the moment the rule fired."*

### 1:50 – 2:30 — Bot commands, side by side

In Discord, type and show replies:

- `!status` — *"Same numbers as the dashboard — 178 watts, five devices
  on."* (Keep both windows visible so identical numbers are on screen.)
- `!room work2` — *"Per-device detail, with how long each has been on."*
- `!usage` — *"Energy and cost for the day."*

Click **🔥 Overuse** on the dashboard: *"Second rule — a room running
everything for over two hours"* → second alert + second proactive
Discord post appear.

### 2:30 – 3:00 — Under the hood + close

Show the repo file tree for ~5 s, then `docs/hardware.md` scrolled to
the pin-map table: *"The hardware side is designed and simulatable — an
ESP32 per room with opto-isolated sensing, ready to replace the
simulator through the same API."*

Terminal: run `node scripts/verify.js` (it's fast) — green table
scrolls: *"And the whole system is self-tested — every judging
criterion has an automated check."*

Final frame on the dashboard: *"WattsUp — one source of truth for every
watt. Thanks for watching."*

---

**Timing guide:** hook 20 s · dashboard 60 s · night+proactive 30 s ·
bot commands 40 s · internals+close 30 s = **3:00**.
