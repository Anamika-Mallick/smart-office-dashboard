'use strict';

/**
 * Device simulator — stands in for the real ESP32 sensor nodes
 * (see docs/hardware.md). Every tick it nudges a few devices toward a
 * time-of-day duty target, so the office looks busy at 11 AM and mostly
 * dark at 11 PM (with the occasional forgotten fan — that's the point
 * of the whole product).
 *
 * Seeded RNG ⇒ the toggle sequence is reproducible for a given seed,
 * which keeps demos predictable while still looking alive.
 */

const { DUTY, ROOMS } = require('../config');
const { isOfficeHour } = require('./state');

function dutyFor(state, roomId, nowMs) {
  const kind = ROOMS.find((r) => r.id === roomId).kind;
  return isOfficeHour(nowMs) ? DUTY.office[kind] : DUTY.after[kind];
}

/** Give the demo a plausible opening frame instead of everything-off. */
function seedInitialState(state, rng, nowMs) {
  for (const d of state.devices) {
    const wantOn = rng.chance(dutyFor(state, d.roomId, nowMs));
    if (wantOn) {
      // pretend it was switched on 5–90 minutes ago
      const backdateMs = (5 + rng.int(85)) * 60 * 1000;
      state.setDevice(d.id, 'on', nowMs, { backdateMs });
    }
  }
  // "Somebody always forgets something" — never boot into a fully dark
  // office, even at 2 AM. Two forgotten devices make the opening frame
  // interesting AND (after hours) prove the alert engine right away.
  let on = state.devices.filter((d) => d.status === 'on').length;
  while (on < 2) {
    const d = rng.pick(state.devices.filter((x) => x.status === 'off'));
    state.setDevice(d.id, 'on', nowMs, { backdateMs: (10 + rng.int(50)) * 60 * 1000 });
    on++;
  }
  state.reseedEnergyBase(nowMs);
}

/**
 * One simulator tick: consider 0–3 random devices and flip each toward
 * its room's duty target with some inertia. Returns the list of changed
 * device ids (empty ⇒ quiet tick, which is realistic too).
 */
function tick(state, rng, nowMs) {
  const changed = [];
  const considered = rng.chance(0.3) ? 0 : 1 + rng.int(3); // 0..3
  for (let i = 0; i < considered; i++) {
    const d = rng.pick(state.devices);
    const target = dutyFor(state, d.roomId, nowMs);
    const wantOn = rng.chance(target);
    const want = wantOn ? 'on' : 'off';
    if (want !== d.status && rng.chance(0.75)) {
      state.setDevice(d.id, want, nowMs);
      changed.push(d.id);
    }
  }
  return changed;
}

// ── demo scenarios (triggered via POST /api/scenario/:name) ──────────

const SCENARIOS = {
  /**
   * "night" — the flagship demo: jump the office clock to 10 PM tonight
   * and leave Work Room 2 exactly as in the brief's example (2 fans +
   * 3 lights ON) while everything else is dark ⇒ the after-hours alert
   * fires immediately and the bot's proactive warning has its moment.
   */
  night(state, nowMs) {
    const target = new Date(nowMs);
    target.setHours(22, 3, 0, 0); // 10:03 PM tonight
    state.jumpTo(target.getTime());
    const t = state.simNow();
    for (const d of state.devices) state.setDevice(d.id, 'off', t);
    const forgotten = ['wr2-fan-1', 'wr2-fan-2', 'wr2-light-1', 'wr2-light-2', 'wr2-light-3'];
    for (const id of forgotten) {
      state.setDevice(id, 'on', t, { backdateMs: 40 * 60 * 1000 }); // "since ~9:23 PM"
    }
    return 'Simulated 10:03 PM — Work Room 2 left with 2 fans + 3 lights ON.';
  },

  /**
   * "overuse" — force the second alert rule: Work Room 1 with all six
   * devices ON, backdated so the room has been fully on for 2h 10m.
   */
  overuse(state, nowMs) {
    const backdateMs = (2 * 60 + 10) * 60 * 1000;
    for (const d of state.roomDevices('wr1')) {
      state.setDevice(d.id, 'on', nowMs, { backdateMs });
    }
    const room = state.rooms.find((r) => r.id === 'wr1');
    room.allOnSince = nowMs - backdateMs;
    // Book the energy that story implies so !usage stays coherent.
    const ratedW = state.roomDevices('wr1').reduce((s, d) => s + d.ratedWatts, 0);
    room.baseWh += ratedW * (backdateMs / 3600000);
    return 'Work Room 1: all 6 devices ON continuously for 2h 10m.';
  },

  /** "reset" — back to live clock and a normal, freshly seeded office. */
  reset(state, nowMs, rng) {
    state.resetClock();
    const t = state.simNow();
    for (const d of state.devices) state.setDevice(d.id, 'off', t);
    seedInitialState(state, rng, t);
    return 'Back to live clock with a fresh, realistic office state.';
  },
};

// friendly aliases accepted by the API
const SCENARIO_ALIASES = {
  night: 'night',
  'after-hours': 'night',
  afterhours: 'night',
  '10pm': 'night',
  overuse: 'overuse',
  'all-on': 'overuse',
  allon: 'overuse',
  '2h': 'overuse',
  reset: 'reset',
  live: 'reset',
  normal: 'reset',
};

function runScenario(name, state, rng) {
  const key = SCENARIO_ALIASES[String(name || '').toLowerCase()];
  if (!key) return null;
  const message = SCENARIOS[key](state, state.simNow(), rng);
  return { scenario: key, message };
}

module.exports = { seedInitialState, tick, runScenario, SCENARIO_ALIASES };
