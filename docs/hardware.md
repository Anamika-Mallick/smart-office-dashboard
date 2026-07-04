# Hardware — one-room sensor node (ESP32)

> Deliverable for the "basic hardware schematic (one room)" requirement.
> Simulatable version: [`hardware/wokwi/`](../hardware/wokwi/) (open both files on wokwi.com — guide at the bottom).

## What this node does

One ESP32 per room senses the **real ON/OFF state** of that room's
**2 fans + 4 lights** (6 devices — see the 15-vs-18 note in the README)
plus the room's **total current draw**, and reports JSON telemetry.
The backend was designed so this node is a **1:1 drop-in for the
simulator**: same device ids, same shape, same single source of truth.

```
 mains AC ──► device switch ──► fan/light
                   │ (switched line, per device)
                   ▼
        [ PC817 AC optocoupler module ×6 ]      [ SCT-013 clamp CT ]
                   │ 3.3 V logic                        │ analog
                   ▼                                    ▼
   GPIO 32 33 25 26 27 14  ◄── ESP32 ──►  GPIO 34 (ADC1, input-only)
                   │
                   ▼  Wi-Fi → HTTP POST /api/ingest
             shared backend  →  dashboard + Discord bot
```

## Bill of materials

| # | Part | Qty | Role |
|---|------|-----|------|
| 1 | ESP32 DevKit-C v4 | 1 | MCU + Wi-Fi |
| 2 | PC817 AC optocoupler input module (built-in rectifier + resistors, 220 V input) | 6 | one per device: senses "switched line is live" as isolated 3.3 V logic |
| 3 | SCT-013-030 clamp CT **or** ACS712-20A module | 1 | room current draw (power estimate) |
| 4 | Burden resistor 33 Ω + 10 µF cap (SCT-013 only) | 1 | convert CT current to ADC voltage, smooth it |
| 5 | 5 V USB supply / buck module | 1 | powers the node |
| 6 | Dupont wires, DIN enclosure, terminal blocks | — | assembly |

*(Wokwi stand-ins: slide switch = optocoupler output, potentiometer = current-sensor output.)*

## Pin map

| ESP32 pin | Connects to | Why this pin |
|-----------|-------------|--------------|
| GPIO 32 | Fan 1 opto OUT | input-capable, no boot-strap role |
| GPIO 33 | Fan 2 opto OUT | 〃 |
| GPIO 25 | Light 1 opto OUT | 〃 |
| GPIO 26 | Light 2 opto OUT | 〃 |
| GPIO 27 | Light 3 opto OUT | 〃 |
| GPIO 14 | Light 4 opto OUT | 〃 |
| GPIO 34 | Current sensor OUT | **input-only ADC1** pin — ideal for a pure analog input; ADC1 keeps working even when Wi-Fi is on (ADC2 doesn't) |
| 3V3 | Opto module VCC ×6, sensor VCC | logic-side supply |
| GND | All module grounds | **single common ground** — logic levels are meaningless without it |

Strap pins **0, 2, 12, 15 are deliberately avoided** so nothing wired to
the node can ever hold the ESP32 in the wrong boot mode.

## Connection list

```
For each device i in {Fan1→32, Fan2→33, Light1→25, Light2→26, Light3→27, Light4→14}:
  device's SWITCHED live wire ─► PC817 module AC-IN L
  neutral                     ─► PC817 module AC-IN N
  PC817 OUT                   ─► GPIO(i)          (module VCC→3V3, GND→GND)

Current sensing (option A, non-invasive — recommended):
  SCT-013 clamp around the room's live feeder (no wire cutting)
  CT output ─► 33 Ω burden ─► GPIO 34, with 10 µF to GND
Current sensing (option B): ACS712-20A in series with the feeder,
  OUT ─► GPIO 34   (VCC→5 V, GND→GND)
```

## Design reasoning (the "why")

* **Optocouplers, not voltage dividers.** The devices run on 220 V AC.
  A PC817 AC-input module gives **galvanic isolation** — the mains side
  and the ESP32 share no copper, so a fault can't put line voltage on
  the logic (or the person holding it). Resistor dividers from mains are
  disqualified on safety alone.
* **`INPUT_PULLDOWN` on every sense pin.** If a module is unplugged or
  fails open, the pin reads a **definite OFF** instead of floating and
  flickering random states into the dashboard.
* **60 ms debounce in firmware.** The opto's output ripples with the
  50 Hz half-cycles (module smoothing is imperfect). 60 ms spans several
  half-cycles, so a device must be *stably* on/off to register — no
  chatter, and still far faster than any human toggles a switch.
* **Why not INA219?** It's a common suggestion, but the INA219 is a
  **DC** shunt monitor — useless on 220 V AC loads. For AC you want a
  clamp CT (SCT-013, non-invasive: clips around the wire) or a Hall
  sensor (ACS712, isolated but wired in series). We spec the SCT-013
  first because it never touches the conductor.
* **Per-device state + per-room current** is the cheap, honest split:
  6 optos tell you *which* devices are on; one CT tells you *how much*
  the room draws. Per-device CTs would triple the BOM for little gain —
  the backend already knows each device's rated wattage.
* **One node per room** scales linearly: 3 rooms = 3 identical nodes,
  each posting with its own `ROOM_ID`.

## Safety notes

Mains-side work (opto taps, CT clamp) belongs to a qualified
electrician, on a fused circuit, with the breaker off. The ESP32 side is
extra-low-voltage and safe to handle; keep the two sides physically
separated in the enclosure.

## Simulate it on Wokwi (2 minutes)

1. Go to **wokwi.com** → *New Project* → **ESP32**.
2. Replace the sketch with [`hardware/wokwi/sketch.ino`](../hardware/wokwi/sketch.ino).
3. Open the `diagram.json` tab and paste [`hardware/wokwi/diagram.json`](../hardware/wokwi/diagram.json).
4. Press ▶. The serial monitor prints one JSON line per change + every 2 s.
5. Flip the slide switches (= devices turning on/off) and turn the
   potentiometer (= room current) — watch the JSON follow.

> If Wokwi ever renames a part's pin anchors, re-drag that one wire in
> the editor; part *types* above are the stable Wokwi catalogue names.

The JSON on that serial monitor is exactly what the production
`postTelemetry()` block (commented at the bottom of the sketch) would
POST to the shared backend — which is why the simulator can stand in
for real hardware without the dashboard or bot noticing.
