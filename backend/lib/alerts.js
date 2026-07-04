'use strict';

/**
 * Alert engine — evaluates the two anomaly rules from the brief on
 * every tick:
 *
 *   1. AFTER-HOURS   any device ON outside office hours (09:00–17:00).
 *      Grouped per room (one alert per room, listing what's on) so a
 *      forgotten room raises one readable alert instead of six.
 *   2. ALL-ON > 2h   a room where all devices have been on continuously
 *      for more than two hours (needs per-room "all on since" tracking,
 *      which lives in the state store).
 *
 * Alerts keep a stable id while the condition persists, remember when
 * they were FIRST detected (that's the timestamp shown everywhere) and
 * move to a "recently resolved" list when the condition clears.
 */

const { ALL_ON_ALERT_MS, OFFICE_HOURS } = require('../config');
const { isoLocal, isOfficeHour } = require('./state');

function createAlertEngine() {
  const active = new Map(); // id → alert
  const resolved = []; // most recent first, capped

  function describeOn(devices) {
    const fans = devices.filter((d) => d.type === 'fan').length;
    const lights = devices.filter((d) => d.type === 'light').length;
    const parts = [];
    if (fans) parts.push(`${fans} fan${fans > 1 ? 's' : ''}`);
    if (lights) parts.push(`${lights} light${lights > 1 ? 's' : ''}`);
    return parts.join(' + ') || 'nothing';
  }

  /** Re-evaluate all rules. Returns alerts that are NEW this pass. */
  function evaluate(state, nowMs) {
    const next = new Map();
    const fresh = [];

    for (const room of state.rooms) {
      const devices = state.roomDevices(room.id);
      const onDevices = devices.filter((d) => d.status === 'on');

      // Rule 1 — after hours
      if (!isOfficeHour(nowMs) && onDevices.length > 0) {
        const id = `afterhours-${room.id}`;
        const prev = active.get(id);
        const watts = onDevices.reduce((s, d) => s + d.powerWatts, 0);
        next.set(id, {
          id,
          type: 'after_hours',
          severity: 'high',
          roomId: room.id,
          room: room.name,
          message:
            `${room.name} still has ${describeOn(onDevices)} ON after office hours ` +
            `(${OFFICE_HOURS.start}:00–${OFFICE_HOURS.end}:00) — drawing ${Math.round(watts)} W.`,
          devices: onDevices.map((d) => d.id),
          watts: Math.round(watts),
          firstDetectedMs: prev ? prev.firstDetectedMs : nowMs,
          firstDetectedAt: prev ? prev.firstDetectedAt : isoLocal(nowMs),
        });
      }

      // Rule 2 — every device on continuously for > 2 hours
      if (room.allOnSince != null && nowMs - room.allOnSince > ALL_ON_ALERT_MS) {
        const id = `allon-${room.id}`;
        const prev = active.get(id);
        const hours = (nowMs - room.allOnSince) / 3600000;
        next.set(id, {
          id,
          type: 'all_on_2h',
          severity: 'medium',
          roomId: room.id,
          room: room.name,
          message:
            `${room.name}: all ${devices.length} devices have been ON continuously ` +
            `for ${hours.toFixed(1)} h (since ${isoLocal(room.allOnSince).slice(11, 16)}).`,
          devices: devices.map((d) => d.id),
          allOnSince: isoLocal(room.allOnSince),
          firstDetectedMs: prev ? prev.firstDetectedMs : nowMs,
          firstDetectedAt: prev ? prev.firstDetectedAt : isoLocal(nowMs),
        });
      }
    }

    // diff: what appeared, what cleared
    for (const [id, alert] of next) {
      if (!active.has(id)) fresh.push(alert);
    }
    for (const [id, alert] of active) {
      if (!next.has(id)) {
        resolved.unshift({ ...alert, resolvedAt: isoLocal(nowMs) });
        if (resolved.length > 20) resolved.pop();
      }
    }

    active.clear();
    for (const [id, alert] of next) active.set(id, alert);
    return fresh;
  }

  function clearAll(nowMs) {
    for (const [, alert] of active) {
      resolved.unshift({ ...alert, resolvedAt: isoLocal(nowMs) });
    }
    active.clear();
    resolved.splice(20);
  }

  /** Silent wipe (active + history) — used when a demo scenario stages a
   *  fresh story, so stale first-detected times don't bleed across a
   *  14-hour clock jump. */
  function reset() {
    active.clear();
    resolved.length = 0;
  }

  function summary() {
    return {
      active: [...active.values()].sort((a, b) => a.firstDetectedMs - b.firstDetectedMs),
      recentResolved: resolved.slice(0, 6),
    };
  }

  return { evaluate, summary, clearAll, reset };
}

module.exports = { createAlertEngine };
