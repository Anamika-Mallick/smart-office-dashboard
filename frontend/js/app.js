'use strict';

/**
 * Dashboard controller.
 *
 *   boot ─▶ GET /api/state + /api/history ─▶ first paint
 *        └▶ WebSocket /ws ─▶ every push repaints panels in place
 *
 * If the socket drops, we back off (1 s → 10 s), show a "reconnecting"
 * pill, and re-sync from the `hello` message on reconnect.
 */
(() => {
  const $ = (sel) => document.querySelector(sel);

  const app = {
    snap: null, // latest snapshot (incl. alerts)
    history: [],
    simOffsetMs: 0,
    layoutBuilt: false,
  };

  const ICONS = {
    fan: '<svg viewBox="0 0 24 24" width="15" height="15"><g fill="currentColor"><circle cx="12" cy="12" r="2.2"/><ellipse cx="12" cy="6.4" rx="2.6" ry="4.4"/><ellipse cx="12" cy="6.4" rx="2.6" ry="4.4" transform="rotate(120 12 12)"/><ellipse cx="12" cy="6.4" rx="2.6" ry="4.4" transform="rotate(240 12 12)"/></g></svg>',
    light:
      '<svg viewBox="0 0 24 24" width="15" height="15"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2 2M16.7 16.7l2 2M18.7 5.3l-2 2M7.3 16.7l-2 2"/></g></svg>',
  };

  // ── boot ─────────────────────────────────────────────────────────────

  async function boot() {
    try {
      const [stateRes, histRes] = await Promise.all([fetch('/api/state'), fetch('/api/history')]);
      apply(await stateRes.json(), (await histRes.json()).samples);
    } catch (err) {
      console.error('bootstrap failed', err);
      setWsPill('down');
    }
    connectWS();
    setInterval(tickClock, 500);
    wireControls();
  }

  // ── websocket with reconnect ─────────────────────────────────────────

  let retryMs = 1000;
  function connectWS() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);

    ws.onopen = () => {
      retryMs = 1000;
      setWsPill('live');
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'hello' || msg.type === 'state') {
          apply(msg.state, msg.history);
        }
      } catch (err) {
        console.error('bad ws message', err);
      }
    };
    ws.onclose = () => {
      setWsPill('down');
      setTimeout(connectWS, retryMs);
      retryMs = Math.min(10000, retryMs * 1.8);
    };
    ws.onerror = () => ws.close();
  }

  // ── apply a snapshot ────────────────────────────────────────────────

  function apply(snap, history) {
    app.snap = snap;
    app.simOffsetMs = snap.simOffsetMs;
    if (history) app.history = history;
    else if (snap.totals) {
      app.history.push({ t: snap.simNow, w: snap.totals.watts });
      if (app.history.length > 320) app.history.shift();
    }

    tickClock();
    renderMeter();
    renderRooms();
    renderAlerts();
    renderLayout();
    PowerChart.render($('#chart'), app.history, snap.simNow);
  }

  // ── header / clock ──────────────────────────────────────────────────

  function tickClock() {
    if (!app.snap) return;
    const nowMs = Date.now() + app.simOffsetMs;
    $('#sim-clock').textContent = Fmt.clock(nowMs);
    $('#sim-date').textContent = Fmt.dateLine(nowMs);

    const { start, end } = app.snap.officeHours;
    const h = new Date(nowMs).getHours();
    const inHours = h >= start && h < end;
    const hoursPill = $('#pill-hours');
    hoursPill.textContent = inHours ? `office hours \u00b7 ${start}:00\u2013${end}:00` : 'after hours';
    hoursPill.className = `pill ${inHours ? 'pill-ok' : 'pill-warn'}`;

    const simPill = $('#pill-sim');
    if (Math.abs(app.simOffsetMs) > 60_000) {
      const hrs = app.simOffsetMs / 3600000;
      simPill.textContent = `sim clock ${hrs >= 0 ? '+' : '\u2212'}${Math.abs(hrs).toFixed(1)} h`;
      simPill.hidden = false;
    } else {
      simPill.hidden = true;
    }
  }

  function setWsPill(state) {
    const el = $('#pill-ws');
    if (state === 'live') {
      el.className = 'pill pill-live';
      el.innerHTML = '<span class="dot"></span>live';
    } else {
      el.className = 'pill pill-down';
      el.innerHTML = '<span class="dot"></span>reconnecting\u2026';
    }
  }

  // ── power meter panel ───────────────────────────────────────────────

  function renderMeter() {
    const t = app.snap.totals;
    $('#big-watts').textContent = Math.round(t.watts).toLocaleString('en-US');
    $('#meter-sub').textContent = `${t.devicesOn} of ${t.deviceCount} devices on`;
    $('#meter-energy').innerHTML =
      `<span>${Fmt.kwh(t.energyKwhToday)} today</span>` +
      `<span class="cost">\u2248 ${Fmt.bdt(t.estCostBdtToday)} <em>@ ${t.costPerKwhBdt}/kWh</em></span>`;

    const maxW = Math.max(250, ...app.snap.rooms.map((r) => r.watts));
    $('#room-bars').innerHTML = app.snap.rooms
      .map(
        (r) => `
      <div class="bar-row">
        <span class="bar-name">${r.name}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${Math.max(2, (r.watts / maxW) * 100).toFixed(1)}%"></span></span>
        <span class="bar-val">${Math.round(r.watts)} W</span>
      </div>`
      )
      .join('');
  }

  // ── device chips per room ───────────────────────────────────────────

  function renderRooms() {
    const nowMs = app.snap.simNow;
    $('#rooms').innerHTML = app.snap.rooms
      .map((room) => {
        const devices = [...room.devices].sort((a, b) =>
          a.type === b.type ? a.label.localeCompare(b.label) : a.type === 'fan' ? -1 : 1
        );
        const chips = devices
          .map((d) => {
            const on = d.status === 'on';
            const meta = on ? `${d.powerWatts} W \u00b7 ${Fmt.since(d.lastChanged, nowMs)}` : `off \u00b7 ${Fmt.since(d.lastChanged, nowMs)}`;
            return `<button class="chip ${on ? 'on' : 'off'}" data-dev="${d.id}" title="click to toggle (simulator override)">
              <span class="chip-ic">${ICONS[d.type]}</span>
              <span class="chip-name">${d.label}</span>
              <span class="chip-meta">${meta}</span>
            </button>`;
          })
          .join('');
        return `<div class="room-group">
          <div class="room-head">
            <span class="room-title">${room.name}</span>
            <span class="room-stat">${room.devicesOn}/${room.deviceCount} on \u00b7 ${Math.round(room.watts)} W</span>
          </div>
          <div class="chips">${chips}</div>
        </div>`;
      })
      .join('');
  }

  // ── alerts panel ────────────────────────────────────────────────────

  function renderAlerts() {
    const { active = [], recentResolved = [] } = app.snap.alerts || {};
    $('#alert-count').textContent = active.length;
    $('#alert-count').className = `count ${active.length ? 'count-hot' : ''}`;

    const activeHtml = active.length
      ? active
          .map(
            (a) => `
        <div class="alert ${a.severity}">
          <div class="alert-top">
            <span class="alert-type">${a.type === 'after_hours' ? 'AFTER HOURS' : 'ON &gt; 2 HOURS'}</span>
            <span class="alert-since">since ${a.firstDetectedAt.slice(11, 16)}</span>
          </div>
          <div class="alert-msg">${a.message}</div>
        </div>`
          )
          .join('')
      : '<div class="all-clear"><span class="tick">\u2713</span> All clear \u2014 no anomalies right now.</div>';

    const resolvedHtml = recentResolved.length
      ? `<div class="resolved-head">recently resolved</div>` +
        recentResolved
          .slice(0, 3)
          .map((a) => `<div class="resolved-row">\u2713 ${a.room} \u00b7 ${a.type === 'after_hours' ? 'after hours' : 'on &gt; 2 h'} \u00b7 cleared ${a.resolvedAt.slice(11, 16)}</div>`)
          .join('')
      : '';

    $('#alerts-list').innerHTML = activeHtml + resolvedHtml;
  }

  // ── office layout (signature element) ───────────────────────────────

  function renderLayout() {
    const host = $('#layout');
    if (!app.layoutBuilt) {
      host.innerHTML = OfficeLayout.layoutSVG(app.snap.rooms);
      app.layoutBuilt = true;
    }
    const alertRooms = new Set((app.snap.alerts?.active || []).map((a) => a.roomId));
    for (const room of app.snap.rooms) {
      const rect = document.getElementById(`room-${room.id}`);
      if (rect) rect.classList.toggle('room-alert', alertRooms.has(room.id));
      const wattsEl = document.getElementById(`roomwatts-${room.id}`);
      if (wattsEl) wattsEl.textContent = `${Math.round(room.watts)} W`;
      const onEl = document.getElementById(`roomon-${room.id}`);
      if (onEl) onEl.textContent = `${room.devicesOn}/${room.deviceCount} on`;
      for (const d of room.devices) {
        const g = document.getElementById(`dev-${d.id}`);
        if (!g) continue;
        g.classList.toggle('on', d.status === 'on');
        g.classList.toggle('off', d.status !== 'on');
        const title = g.querySelector('title');
        if (title)
          title.textContent = `${d.label} \u2014 ${d.status.toUpperCase()}${d.status === 'on' ? ` (${d.powerWatts} W)` : ''}`;
      }
    }
  }

  // ── interactions ────────────────────────────────────────────────────

  function wireControls() {
    document.addEventListener('click', async (e) => {
      const dev = e.target.closest('[data-dev]');
      if (dev) {
        dev.classList.add('busy');
        try {
          await fetch(`/api/device/${dev.dataset.dev}/toggle`, { method: 'POST' });
        } finally {
          setTimeout(() => dev.classList.remove('busy'), 250);
        }
        return;
      }
      const btn = e.target.closest('[data-scenario]');
      if (btn) {
        btn.classList.add('busy');
        try {
          await fetch(`/api/scenario/${btn.dataset.scenario}`, { method: 'POST' });
        } finally {
          setTimeout(() => btn.classList.remove('busy'), 400);
        }
      }
    });
  }

  boot();
})();
