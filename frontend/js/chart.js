'use strict';

/**
 * Minimal SVG line chart: total office watts over the last ~15 minutes.
 * Redrawn from the sample ring buffer on every state push — cheap
 * (≤300 points) and dependency-free.
 */
const PowerChart = (() => {
  const W = 560;
  const H = 130;
  const PAD = { l: 8, r: 8, t: 12, b: 8 };
  const WINDOW_MS = 15 * 60 * 1000;

  function render(el, samples, nowMs) {
    if (!el) return;
    const cut = nowMs - WINDOW_MS;
    const pts = samples.filter((s) => s.t >= cut);
    if (pts.length < 2) {
      el.innerHTML = '<div class="chart-empty">collecting samples\u2026</div>';
      return;
    }

    const t0 = pts[0].t;
    const t1 = pts[pts.length - 1].t;
    const span = Math.max(1, t1 - t0);
    const maxW = Math.max(100, ...pts.map((p) => p.w)) * 1.15;

    const X = (t) => PAD.l + ((t - t0) / span) * (W - PAD.l - PAD.r);
    const Y = (w) => H - PAD.b - (w / maxW) * (H - PAD.t - PAD.b);

    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.w).toFixed(1)}`).join(' ');
    const area = `${line} L${X(t1).toFixed(1)},${H - PAD.b} L${X(t0).toFixed(1)},${H - PAD.b} Z`;
    const last = pts[pts.length - 1];

    el.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="chart-svg" aria-label="Total power, last 15 minutes">
        <path class="chart-area" d="${area}"/>
        <path class="chart-line" d="${line}"/>
        <circle class="chart-dot" cx="${X(last.t).toFixed(1)}" cy="${Y(last.w).toFixed(1)}" r="3.5"/>
      </svg>
      <div class="chart-meta">
        <span>last 15 min</span>
        <span>peak ${Math.round(Math.max(...pts.map((p) => p.w)))} W</span>
      </div>`;
  }

  return { render };
})();
