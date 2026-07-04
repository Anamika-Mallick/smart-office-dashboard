# WattsUp — REST + WebSocket API

Base URL: `http://localhost:3000` (set `PORT` in `.env` to change).
Everything the dashboard shows and everything the bot says comes from
these endpoints — there is no other data path.

## REST

### `GET /api/state`
Full snapshot: simulated clock, office-hours flag, totals, all 3 rooms
with all 18 devices, plus current alerts.

```json
{
  "simNow": 1783105423806,
  "simNowIso": "2026-07-04T22:03:00+06:00",
  "simOffsetMs": 75420000,
  "officeHours": { "start": 9, "end": 17, "active": false },
  "totals": {
    "watts": 178, "devicesOn": 5, "deviceCount": 18,
    "energyKwhToday": 3.44, "estCostBdtToday": 29.24, "costPerKwhBdt": 8.5
  },
  "rooms": [
    {
      "id": "wr2", "name": "Work Room 2", "kind": "work",
      "watts": 178, "devicesOn": 5, "deviceCount": 6,
      "allOnSince": null, "energyKwhToday": 1.28,
      "devices": [
        { "id": "wr2-fan-1", "room": "Work Room 2", "roomId": "wr2",
          "type": "fan", "label": "Fan 1", "status": "on",
          "ratedWatts": 70, "powerWatts": 70,
          "lastChanged": "2026-07-04T21:23:00+06:00" }
      ]
    }
  ],
  "alerts": { "active": [ … ], "recentResolved": [ … ] }
}
```

### `GET /api/room/:idOrAlias`
One room. Aliases are resolved server-side so the bot and any client
agree: `dr | drawing | waiting | lounge`, `wr1 | work1 | w1 | 1`,
`wr2 | work2 | w2 | 2` (case/space/dash-insensitive).
Unknown room → `404` with a hint.

### `GET /api/usage`
Totals + per-room `watts` now and `energyKwhToday`, with the BDT cost
estimate (`COST_PER_KWH_BDT`, default 8.5).

### `GET /api/alerts`
`{ simNowIso, active: [...], recentResolved: [...] }`. Alert shape:

```json
{
  "id": "afterhours-wr2",
  "type": "after_hours",            // or "all_on_2h"
  "severity": "high",               // "medium" for all_on_2h
  "roomId": "wr2", "room": "Work Room 2",
  "message": "Work Room 2 still has 2 fans + 3 lights ON after office hours (9:00–17:00) — drawing 178 W.",
  "devices": ["wr2-fan-1", "…"],
  "firstDetectedAt": "2026-07-04T22:03:00+06:00"
}
```

### `GET /api/history`
`{ samples: [{ t, w }, …] }` — recent total-watt samples (ring buffer)
that feed the dashboard's 15-minute chart.

### `GET /api/scenarios`
Lists the demo scenarios below.

### `POST /api/scenario/:name`
Stage a demo story on demand (also wired to the dashboard's buttons):

| name | effect |
|------|--------|
| `night` | clock → **22:03 tonight**, everything off except Work Room 2's 2 fans + 3 lights (the brief's example) → after-hours alert fires |
| `overuse` | Work Room 1 all 6 devices on, backdated 2 h 10 m → continuous-use alert fires |
| `reset` | back to the live clock with a fresh realistic office |

Aliases accepted: `after-hours`→night, `all-on`→overuse, `live`→reset.

```bash
curl -X POST localhost:3000/api/scenario/night
```

### `POST /api/device/:id/toggle`
Simulator override for one device (dashboard click-to-toggle uses this).
Optional body `{ "force": "on" | "off" }`; otherwise it flips.

### `GET /healthz`
`{ "ok": true }` — liveness.

## WebSocket — `ws://localhost:3000/ws`

On connect the hub sends:

```json
{ "type": "hello", "state": { …full snapshot incl. alerts… }, "history": [ … ] }
```

then on **every** change (simulator tick, toggle, scenario):

```json
{ "type": "state", "state": { …full snapshot incl. alerts… } }
```

Snapshots are small (~8 kB), so full-state push keeps every client
trivially consistent — no diffing bugs, no missed events after
reconnect. The server pings every 30 s; unresponsive clients are
dropped. The dashboard and the bot's alert watcher are both plain
consumers of this same feed.
