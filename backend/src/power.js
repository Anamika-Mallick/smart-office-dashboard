// Pure power calculations, shared shape with the frontend.

import { ROOMS } from './devices.js';

export function totalPower(devices) {
  return devices.reduce((sum, d) => (d.status === 'on' ? sum + d.watts : sum), 0);
}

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
