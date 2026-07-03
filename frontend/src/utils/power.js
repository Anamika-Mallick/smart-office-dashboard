// Pure power calculations. Kept free of React so they can be reused by a future
// backend or Discord bot and unit-tested in isolation.

import { ROOMS } from '../data/devices';

// Total watts currently drawn across all devices that are ON.
export function totalPower(devices) {
  return devices.reduce((sum, d) => (d.status === 'on' ? sum + d.watts : sum), 0);
}

// Watts per room, keyed by room name. Rooms with nothing on report 0.
export function powerByRoom(devices) {
  const byRoom = Object.fromEntries(ROOMS.map((room) => [room, 0]));
  for (const d of devices) {
    if (d.status === 'on') byRoom[d.room] += d.watts;
  }
  return byRoom;
}

export function devicesOnCount(devices) {
  return devices.reduce((n, d) => (d.status === 'on' ? n + 1 : n), 0);
}

export function formatWatts(watts) {
  return `${Math.round(watts).toLocaleString()} W`;
}

// Watt-hours -> kWh string, e.g. 4234 -> "4.23 kWh".
export function formatKwh(wattHours) {
  return `${(wattHours / 1000).toFixed(2)} kWh`;
}
