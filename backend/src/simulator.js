// The single source of truth for device state. Lives ONLY on the backend.
// Both the web dashboard (via WebSocket) and the Discord bot (via REST) read
// from this one instance — satisfying the brief's "one backend" requirement.

import { EventEmitter } from 'node:events';
import { createInitialDevices } from './devices.js';
import { totalPower, powerByRoom, devicesOnCount } from './power.js';
import { computeAlerts } from './alerts.js';

const TICK_MS = 2000;

export class DeviceSimulator extends EventEmitter {
  constructor() {
    super();
    this.devices = createInitialDevices();
    this.lastTick = Date.now();
    // Seed today's energy with a plausible morning baseline (Watt-hours) so
    // "today's usage" isn't zero at boot; accumulates live from here.
    this.energyWh = 3200;
    this.interval = null;
  }

  start() {
    if (this.interval) return;
    this.lastTick = Date.now();
    this.interval = setInterval(() => this.tick(), TICK_MS);
    this.interval.unref?.();
  }

  stop() {
    clearInterval(this.interval);
    this.interval = null;
  }

  setDevice(device, status, now) {
    if (device.status === status) return;
    device.status = status;
    device.lastChanged = now;
    device.onSince = status === 'on' ? now : null;
  }

  toggle(id) {
    const now = Date.now();
    const device = this.devices.find((d) => d.id === id);
    if (!device) return false;
    this.setDevice(device, device.status === 'on' ? 'off' : 'on', now);
    this.emit('update', this.snapshot());
    return true;
  }

  tick() {
    const now = Date.now();
    const elapsedHours = (now - this.lastTick) / 3_600_000;
    this.energyWh += totalPower(this.devices) * elapsedHours;
    this.lastTick = now;

    // Flip 1-2 random devices so the dashboard stays visibly live.
    const flips = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < flips; i++) {
      const device = this.devices[Math.floor(Math.random() * this.devices.length)];
      this.setDevice(device, device.status === 'on' ? 'off' : 'on', now);
    }

    this.emit('update', this.snapshot());
  }

  // Full computed snapshot: raw device state PLUS derived power + alerts, so
  // every consumer agrees on the same numbers without recomputing.
  snapshot() {
    const now = Date.now();
    const devices = this.devices.map((d) => ({ ...d }));
    return {
      at: now,
      devices,
      energyWh: Math.round(this.energyWh),
      power: {
        total: totalPower(devices),
        byRoom: powerByRoom(devices),
        devicesOn: devicesOnCount(devices),
      },
      alerts: computeAlerts(devices, now),
    };
  }
}

export const simulator = new DeviceSimulator();
