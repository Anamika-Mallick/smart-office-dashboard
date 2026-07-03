// Backend seam (client side). This file used to run an in-browser simulator;
// it now connects to the shared backend over WebSocket and exposes the SAME
// interface (subscribe / snapshot / toggle / start), so no component changed.
//
// The single source of truth now lives in backend/src/simulator.js. The
// dashboard and the Discord bot both read from that one backend.

import { TOTAL_DEVICES as TOTAL } from './devices.js';

const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:4000/ws';

const EMPTY_SNAPSHOT = { at: Date.now(), devices: [], energyWh: 0, power: { total: 0, byRoom: {}, devicesOn: 0 }, alerts: [] };

class BackendClient {
  constructor() {
    this.listeners = new Set();
    this.last = EMPTY_SNAPSHOT;
    this.ws = null;
    this.connected = false;
  }

  start() {
    if (this.ws) return;
    this.connect();
  }

  connect() {
    try {
      this.ws = new WebSocket(WS_URL);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'state') {
          this.last = msg.payload;
          this.emit();
        }
      } catch {
        /* ignore malformed frames */
      }
    };

    this.ws.onopen = () => {
      this.connected = true;
    };

    this.ws.onclose = () => {
      this.connected = false;
      this.ws = null;
      this.scheduleReconnect();
    };

    this.ws.onerror = () => {
      this.ws?.close();
    };
  }

  scheduleReconnect() {
    clearTimeout(this._reconnect);
    this._reconnect = setTimeout(() => this.connect(), 1500);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    fn(this.last);
    return () => this.listeners.delete(fn);
  }

  snapshot() {
    return this.last;
  }

  emit() {
    for (const fn of this.listeners) fn(this.last);
  }

  toggle(id) {
    if (this.ws && this.connected) {
      this.ws.send(JSON.stringify({ type: 'toggle', id }));
    }
  }
}

export const simulator = new BackendClient();
export const TOTAL_DEVICES = TOTAL;
