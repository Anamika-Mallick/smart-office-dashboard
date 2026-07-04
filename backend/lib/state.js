'use strict';

/**
 * THE single source of truth.
 *
 * One in-memory store holds every device, the simulated clock, per-room
 * "all on since" tracking and today's energy accounting. The simulator
 * mutates it; the REST API, WebSocket hub, dashboard and Discord bot all
 * read the same object — so the dashboard and the bot can never disagree.
 */

const { ROOMS, OFFICE_HOURS, DUTY, HISTORY_SIZE } = require('../config');

// ── time helpers ──────────────────────────────────────────────────────

/** ISO-8601 with the machine's local UTC offset, e.g. 2026-07-04T22:03:10+06:00 */
function isoLocal(ms) {
  const d = new Date(ms);
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const off = -d.getTimezoneOffset(); // minutes east of UTC
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

function midnightOf(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function nextMidnight(ms) {
  const d = new Date(ms);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

function isOfficeHour(ms) {
  const h = new Date(ms).getHours();
  return h >= OFFICE_HOURS.start && h < OFFICE_HOURS.end;
}

// ── store ─────────────────────────────────────────────────────────────

function createState() {
  const state = {
    devices: [], // flat, ordered list of all 18 device objects
    byId: new Map(), // id → device
    rooms: [], // room meta incl. allOnSince + energy base
    simOffsetMs: 0, // simulated clock = real clock + offset
    lastAccrualMs: Date.now(),
    history: [], // ring buffer of { t, w } total-watt samples
    costPerKwh: Number(process.env.COST_PER_KWH_BDT || 8.5),
  };

  for (const roomCfg of ROOMS) {
    const room = {
      id: roomCfg.id,
      name: roomCfg.name,
      kind: roomCfg.kind,
      allOnSince: null, // ms timestamp when the LAST device switched on
      baseWh: 0, // estimated energy used today before the server started
    };
    state.rooms.push(room);

    const make = (type, index, rated) => {
      const device = {
        id: `${roomCfg.id}-${type}-${index}`,
        room: roomCfg.name,
        roomId: roomCfg.id,
        type, // "fan" | "light"
        label: `${type === 'fan' ? 'Fan' : 'Light'} ${index}`,
        status: 'off', // "on" | "off"
        ratedWatts: rated, // fixed nameplate wattage
        powerWatts: 0, // live draw: rated when on, 0 when off
        lastChanged: isoLocal(Date.now()),
        lastChangedMs: Date.now(),
        energyWhToday: 0, // accrued while this process runs
      };
      state.devices.push(device);
      state.byId.set(device.id, device);
    };

    for (let i = 1; i <= roomCfg.fans; i++) make('fan', i, roomCfg.fanWatts[i - 1]);
    for (let i = 1; i <= roomCfg.lights; i++) make('light', i, roomCfg.lightWatts[i - 1]);
  }

  // ── clock ───────────────────────────────────────────────────────────

  state.simNow = () => Date.now() + state.simOffsetMs;

  /**
   * Jump the simulated clock (used by demo scenarios, e.g. "make it 10 PM").
   * Energy is accrued up to the old sim time first; if the jump moves
   * forward we add a duty-model estimate for the skipped span so
   * "today's kWh" stays believable.
   */
  state.jumpTo = (targetMs) => {
    const before = state.simNow();
    state.accrue(before);
    state.simOffsetMs = targetMs - Date.now();
    const after = state.simNow();
    if (after > before) addEstimatedEnergy(state, before, after);
    state.lastAccrualMs = after; // never accrue across the jump itself
  };

  state.resetClock = () => {
    state.accrue(state.simNow());
    state.simOffsetMs = 0;
    state.lastAccrualMs = state.simNow();
  };

  // ── mutation (the ONLY way device status changes) ───────────────────

  /**
   * @param {string} id       device id, e.g. "wr2-fan-1"
   * @param {"on"|"off"} status
   * @param {number} nowMs    simulated timestamp of the change
   * @param {object} [opts]   { backdateMs } pretend it changed earlier
   * @returns changed:boolean
   */
  state.setDevice = (id, status, nowMs, opts = {}) => {
    const d = state.byId.get(id);
    if (!d) throw new Error(`unknown device: ${id}`);
    if (d.status === status) return false;
    state.accrue(nowMs); // settle energy at the old status first
    const stampMs = opts.backdateMs ? nowMs - opts.backdateMs : nowMs;
    d.status = status;
    d.powerWatts = status === 'on' ? d.ratedWatts : 0;
    d.lastChangedMs = stampMs;
    d.lastChanged = isoLocal(stampMs);
    refreshAllOnSince(state, d.roomId, stampMs);
    return true;
  };

  // ── energy accounting ───────────────────────────────────────────────

  /** Accrue Wh for every ON device from lastAccrualMs → nowMs (sim time),
   *  resetting counters when the interval crosses local midnight. */
  state.accrue = (nowMs) => {
    if (nowMs <= state.lastAccrualMs) return;
    let cursor = state.lastAccrualMs;
    while (cursor < nowMs) {
      const boundary = nextMidnight(cursor);
      const end = Math.min(nowMs, boundary);
      const hours = (end - cursor) / 3600000;
      for (const d of state.devices) {
        if (d.status === 'on') d.energyWhToday += d.ratedWatts * hours;
      }
      if (end === boundary) {
        // new day: today's counters start over
        for (const d of state.devices) d.energyWhToday = 0;
        for (const r of state.rooms) r.baseWh = 0;
      }
      cursor = end;
    }
    state.lastAccrualMs = nowMs;
  };

  /** Zero counters and re-seed a plausible "energy used earlier today"
   *  base from the duty model (called at boot and on scenario reset). */
  state.reseedEnergyBase = (nowMs) => {
    for (const d of state.devices) d.energyWhToday = 0;
    for (const r of state.rooms) r.baseWh = 0;
    addEstimatedEnergy(state, midnightOf(nowMs), nowMs);
    state.lastAccrualMs = nowMs;
  };

  // ── history ring buffer (for the dashboard chart) ───────────────────

  state.pushSample = (tMs, watts) => {
    state.history.push({ t: tMs, w: watts });
    if (state.history.length > HISTORY_SIZE) state.history.shift();
  };

  // ── read model ──────────────────────────────────────────────────────

  state.roomDevices = (roomId) => state.devices.filter((d) => d.roomId === roomId);

  state.totalsFor = (devices) => {
    let watts = 0;
    let on = 0;
    for (const d of devices) {
      watts += d.powerWatts;
      if (d.status === 'on') on++;
    }
    return { watts, on, count: devices.length };
  };

  /** Full JSON snapshot served over REST and pushed over WebSocket. */
  state.snapshot = () => {
    const nowMs = state.simNow();
    state.accrue(nowMs);
    const rooms = state.rooms.map((r) => {
      const devices = state.roomDevices(r.id);
      const t = state.totalsFor(devices);
      const energyWh = r.baseWh + devices.reduce((s, d) => s + d.energyWhToday, 0);
      return {
        id: r.id,
        name: r.name,
        kind: r.kind,
        watts: Math.round(t.watts),
        devicesOn: t.on,
        deviceCount: t.count,
        allOnSince: r.allOnSince || null, // ms — machine-friendly
        allOnSinceIso: r.allOnSince ? isoLocal(r.allOnSince) : null,
        energyKwhToday: round2(energyWh / 1000),
        devices: devices.map(serializeDevice),
      };
    });
    const total = state.totalsFor(state.devices);
    const kwh = rooms.reduce((s, r) => s + r.energyKwhToday, 0);
    return {
      simNow: nowMs,
      simNowIso: isoLocal(nowMs),
      simOffsetMs: state.simOffsetMs,
      officeHours: { ...OFFICE_HOURS, active: isOfficeHour(nowMs) },
      totals: {
        watts: Math.round(total.watts),
        devicesOn: total.on,
        deviceCount: total.count,
        energyKwhToday: round2(kwh),
        estCostBdtToday: round2(kwh * state.costPerKwh),
        costPerKwhBdt: state.costPerKwh,
      },
      rooms,
    };
  };

  return state;
}

// ── internals ─────────────────────────────────────────────────────────

function refreshAllOnSince(state, roomId, changeMs) {
  const room = state.rooms.find((r) => r.id === roomId);
  const devices = state.roomDevices(roomId);
  if (devices.every((d) => d.status === 'on')) {
    if (room.allOnSince == null) room.allOnSince = changeMs;
  } else {
    room.allOnSince = null;
  }
}

/**
 * Duty-cycle model: estimate Wh a room "probably used" over an interval
 * (office hours → higher duty, otherwise near-idle). Used to seed a
 * believable "today so far" figure and to fill scenario time-jumps.
 */
function addEstimatedEnergy(state, startMs, endMs) {
  if (endMs <= startMs) return;
  for (const room of state.rooms) {
    const ratedW = state
      .roomDevices(room.id)
      .reduce((s, d) => s + d.ratedWatts, 0);
    let wh = 0;
    let cursor = startMs;
    while (cursor < endMs) {
      const hourEnd = Math.min(endMs, Math.ceil((cursor + 1) / 3600000) * 3600000);
      const hours = (hourEnd - cursor) / 3600000;
      const duty = isOfficeHour(cursor) ? DUTY.office[room.kind] : DUTY.after[room.kind];
      wh += ratedW * duty * hours;
      cursor = hourEnd;
    }
    room.baseWh += wh;
  }
}

function serializeDevice(d) {
  return {
    id: d.id,
    room: d.room,
    roomId: d.roomId,
    type: d.type,
    label: d.label,
    status: d.status,
    ratedWatts: d.ratedWatts,
    powerWatts: d.powerWatts,
    lastChanged: d.lastChanged,
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

module.exports = { createState, isoLocal, isOfficeHour, midnightOf };
