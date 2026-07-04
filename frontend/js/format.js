'use strict';

/* Tiny formatting helpers shared across the dashboard. */

const Fmt = {
  watts(w) {
    return `${Math.round(w).toLocaleString('en-US')} W`;
  },

  kwh(k) {
    return `${k.toFixed(2)} kWh`;
  },

  bdt(v) {
    return `\u09F3 ${v.toFixed(2)}`; // ৳ — Bangladeshi taka
  },

  /** "14:03:22" from an epoch-ms value, in the viewer's locale clock. */
  clock(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  },

  hhmm(ms) {
    return Fmt.clock(ms).slice(0, 5);
  },

  dateLine(ms) {
    return new Date(ms).toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  },

  /** "3m", "2h 05m", "just now" — how long since an ISO timestamp. */
  since(iso, nowMs) {
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return '';
    const s = Math.max(0, Math.floor((nowMs - t) / 1000));
    if (s < 45) return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    return `${h}h ${String(m % 60).padStart(2, '0')}m ago`;
  },
};

if (typeof module !== 'undefined') module.exports = Fmt; // for Node-side tests
