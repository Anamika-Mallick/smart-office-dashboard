// Pure alert engine. Given the current devices and a timestamp, returns a list
// of timestamped alerts. No React, no side effects — easy to reuse and test.

import { ROOMS, OFFICE_HOURS, CONTINUOUS_ON_ALERT_HOURS, DEVICE_SPECS } from '../data/devices';

const HOUR = 3600 * 1000;
const DEVICES_PER_ROOM = DEVICE_SPECS.fan.count + DEVICE_SPECS.light.count;

function isOfficeHours(now) {
  const hour = new Date(now).getHours();
  return hour >= OFFICE_HOURS.start && hour < OFFICE_HOURS.end;
}

// Returns [{ id, level, title, detail, timestamp }], most relevant first.
// level is 'critical' | 'warning'.
export function computeAlerts(devices, now = Date.now()) {
  const alerts = [];
  const afterHours = !isOfficeHours(now);

  ROOMS.forEach((room) => {
    const roomDevices = devices.filter((d) => d.room === room);
    const onDevices = roomDevices.filter((d) => d.status === 'on');

    // (a) Devices left on outside office hours (9 AM - 5 PM).
    if (afterHours && onDevices.length > 0) {
      alerts.push({
        id: `afterhours-${room}`,
        level: 'critical',
        title: `${room}: on after office hours`,
        detail: `${onDevices.length} device${onDevices.length > 1 ? 's' : ''} still ON outside 9 AM–5 PM.`,
        timestamp: now,
      });
    }

    // (b) A room where all devices have been ON continuously for > 2 hours.
    const allOn = onDevices.length === DEVICES_PER_ROOM;
    if (allOn) {
      const oldestOnSince = Math.min(...onDevices.map((d) => d.onSince ?? now));
      const hoursOn = (now - oldestOnSince) / HOUR;
      if (hoursOn > CONTINUOUS_ON_ALERT_HOURS) {
        alerts.push({
          id: `allon-${room}`,
          level: 'warning',
          title: `${room}: all devices on ${hoursOn.toFixed(1)}h`,
          detail: `All ${DEVICES_PER_ROOM} devices have run continuously for over ${CONTINUOUS_ON_ALERT_HOURS}h.`,
          timestamp: oldestOnSince,
        });
      }
    }
  });

  // Critical (after-hours) first, then most recent.
  return alerts.sort((a, b) => {
    if (a.level !== b.level) return a.level === 'critical' ? -1 : 1;
    return b.timestamp - a.timestamp;
  });
}
