# Hardware / Electrical Schematic — one representative room

**Concept / simulation only. No physical hardware is built or required.** This
document gives the pin mapping, connection list, and electrical reasoning for the
representative one-room sensing circuit. See
[`circuit-schematic.svg`](circuit-schematic.svg) for the drawn diagram.

**▶ Live Wokwi simulation:** <https://wokwi.com/projects/468585522535987201>
The firmware is in [`esp32-sense-firmware.ino`](esp32-sense-firmware.ino). In the
simulation, 5 slide switches stand in for the opto-isolated ON/OFF sense lines, a
potentiometer stands in for the current transformer, and a 16×2 I2C LCD shows the
room's live wattage. Flip a switch and the wattage updates on the LCD and in the
Serial output.

## Goal

A microcontroller (**ESP32**) senses the **ON/OFF state** of one room's devices
— 2 fans + 3 lights = 5 devices — and optionally measures the room's **current
draw**. It publishes that state over Wi-Fi to the backend. One room is
representative; the other two rooms replicate the same block.

## Why this design

- **Never wire mains into a GPIO.** Lights and fans are AC loads. Each device's
  energized state is read through an **opto-isolator**, so the ESP32's 3.3 V
  logic side is galvanically isolated from mains. The GPIO only ever sees 0/3.3 V.
- **On/off sensing, not switching.** The brief asks to *read* state, so we sense
  whether each load is energized rather than driving relays. An AC-input
  opto-isolator (PC817 fed via a current-limiting resistor + rectifier, or a
  dedicated AC opto such as the LTV-8x4 family) pulls its output transistor when
  the load is live.
- **Active-low with internal pull-ups.** Each sense GPIO uses the ESP32's
  internal pull-up. Device **OFF → line idles HIGH**; device **ON → opto pulls
  LOW**. Firmware inverts this to a boolean.
- **AC ripple filtering.** The opto output follows the AC envelope (pulses at
  ~100/120 Hz). Add a small RC low-pass (e.g. 10 kΩ + 1 µF) on each opto output,
  or integrate/debounce in firmware over a >20 ms window, so a steady logic level
  is read.
- **Optional current draw via CT.** A clip-on current transformer
  (**SCT-013-030**) on the room's live feed is inherently isolated. It needs a
  **burden resistor** across its output and a **Vcc/2 DC bias** (two equal
  resistors + coupling capacitor) so the AC signal sits in the ESP32 ADC's
  0–3.3 V range. Read on an **ADC1** pin (ADC2 is unavailable while Wi-Fi is on).
- **Watts.** Either map known ratings (fan = 60 W, light = 15 W) against the
  sensed on/off state, or derive from the CT: `P ≈ Vrms × Irms × PF`.

## Pin mapping (ESP32)

| Signal | ESP32 pin | Direction | Notes |
|---|---|---|---|
| Fan 1 sense | GPIO32 | Digital in (pull-up) | via opto, active-low |
| Fan 2 sense | GPIO33 | Digital in (pull-up) | via opto, active-low |
| Light 1 sense | GPIO25 | Digital in (pull-up) | via opto, active-low |
| Light 2 sense | GPIO26 | Digital in (pull-up) | via opto, active-low |
| Light 3 sense | GPIO27 | Digital in (pull-up) | via opto, active-low |
| Room current | GPIO34 | Analog in (ADC1_CH6) | input-only pin; CT + burden + bias |
| Status LED | GPIO2 | Digital out | onboard LED (heartbeat) |
| Logic power | 3V3 | — | opto output side + bias divider |
| Ground | GND | — | common logic ground (isolated from mains) |

Pins chosen are input-capable and avoid boot-strapping pins (GPIO0/12/15).
GPIO34 is input-only, ideal for the analog CT line. ADC1 is used because ADC2
conflicts with Wi-Fi.

## Connection list

Per device (×5), on the **isolated mains side** of the opto:
1. Load **live** tap → current-limit resistor / rectifier → opto **LED anode**.
2. Load **neutral** → opto **LED cathode**.

On the **ESP32 (3.3 V) side** of each opto:
3. Opto **collector** → the device's sense GPIO (with internal pull-up enabled)
   and optional RC filter to GND.
4. Opto **emitter** → GND.

Current transformer:
5. SCT-013 clipped around the room's **live** conductor only (not both).
6. CT output → **burden resistor** to GND, midpoint → **coupling cap** →
   junction of two equal bias resistors (3V3 ↔ GND) → **GPIO34**.

Power / common:
7. ESP32 3V3 → opto output pull-ups and bias divider; ESP32 GND → common logic
   ground. **The mains-referenced opto LED side shares no ground with the ESP32.**

## Firmware behavior (concept)

1. Configure GPIO32/33/25/26/27 as `INPUT_PULLUP`; GPIO34 as analog.
2. Every ~500 ms: read + debounce the 5 sense lines → `{ fan1..light3: on/off }`.
3. Optionally sample GPIO34 over one mains cycle → Irms → room watts.
4. POST/stream the JSON to the backend, which is the single source of truth for
   the dashboard and the Discord bot.

> In this project the data is **simulated in software** (`backend/src/simulator.js`);
> this schematic shows how the same JSON would be produced by real hardware.
