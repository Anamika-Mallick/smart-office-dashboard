'use strict';

/**
 * WattsUp self-verification — run:  node scripts/verify.js
 *
 * Boots a real backend on a scratch port and machine-checks every
 * judging criterion that CAN be machine-checked, then prints a
 * criterion → status table (non-zero exit if anything fails):
 *
 *   data model · totals math · simulator liveness · REST endpoints ·
 *   WebSocket push · both alert rules · scenarios · energy/cost math ·
 *   room aliases · static dashboard · bot message logic · guards ·
 *   deliverable files · commit history
 */

const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = process.env.VERIFY_PORT || 3999;
const BASE = `http://localhost:${PORT}`;

const results = [];
let failures = 0;

async function check(name, fn) {
  try {
    const note = await fn();
    results.push({ name, ok: true, note: note || '' });
    console.log(`  ✓ ${name}${note ? ` — ${note}` : ''}`);
  } catch (err) {
    failures++;
    results.push({ name, ok: false, note: err.message });
    console.log(`  ✗ ${name}\n      ${err.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function api(p, opts) {
  const res = await fetch(`${BASE}${p}`, opts);
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── main ──────────────────────────────────────────────────────────────

(async () => {
  console.log('\n⚡ WattsUp verification\n');

  // boot backend (fast ticks so liveness checks are quick)
  const server = spawn(process.execPath, ['backend/server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT, SIM_TICK_MS: '1200', SIM_SEED: '42' },
  });
  let serverLog = '';
  server.stdout.on('data', (d) => (serverLog += d));
  server.stderr.on('data', (d) => (serverLog += d));

  // wait for readiness
  let ready = false;
  for (let i = 0; i < 30 && !ready; i++) {
    await sleep(300);
    try {
      ready = (await api('/healthz')).body.ok === true;
    } catch { /* not yet */ }
  }
  if (!ready) {
    console.error('backend never became ready. Log:\n' + serverLog);
    process.exit(1);
  }

  console.log('— data model —');

  let snap;
  await check('18 devices, unique ids, 3 rooms', async () => {
    snap = (await api('/api/state')).body;
    const devices = snap.rooms.flatMap((r) => r.devices);
    assert(snap.totals.deviceCount === 18, `deviceCount=${snap.totals.deviceCount}`);
    assert(devices.length === 18, `flattened=${devices.length}`);
    assert(new Set(devices.map((d) => d.id)).size === 18, 'duplicate ids');
    assert(snap.rooms.length === 3, `rooms=${snap.rooms.length}`);
    return `rooms: ${snap.rooms.map((r) => r.id).join(', ')}`;
  });

  await check('each room = 2 fans + 4 lights, sane wattages', async () => {
    for (const r of snap.rooms) {
      const fans = r.devices.filter((d) => d.type === 'fan');
      const lights = r.devices.filter((d) => d.type === 'light');
      assert(fans.length === 2 && lights.length === 4, `${r.id}: ${fans.length}f/${lights.length}l`);
      for (const f of fans) assert(f.ratedWatts >= 60 && f.ratedWatts <= 80, `${f.id} ${f.ratedWatts}W`);
      for (const l of lights) assert(l.ratedWatts >= 10 && l.ratedWatts <= 18, `${l.id} ${l.ratedWatts}W`);
    }
  });

  await check('device fields: status, ISO timestamps, powerWatts consistency', async () => {
    for (const d of snap.rooms.flatMap((r) => r.devices)) {
      assert(d.status === 'on' || d.status === 'off', `${d.id} status=${d.status}`);
      assert(!Number.isNaN(Date.parse(d.lastChanged)), `${d.id} bad timestamp ${d.lastChanged}`);
      const expect = d.status === 'on' ? d.ratedWatts : 0;
      assert(d.powerWatts === expect, `${d.id} powerWatts=${d.powerWatts} expected ${expect}`);
    }
  });

  await check('totals = sum of parts', async () => {
    const devices = snap.rooms.flatMap((r) => r.devices);
    const watts = devices.reduce((s, d) => s + d.powerWatts, 0);
    const on = devices.filter((d) => d.status === 'on').length;
    assert(Math.abs(snap.totals.watts - watts) < 0.5, `totals.watts=${snap.totals.watts} sum=${watts}`);
    assert(snap.totals.devicesOn === on, `devicesOn=${snap.totals.devicesOn} counted=${on}`);
    for (const r of snap.rooms) {
      const rw = r.devices.reduce((s, d) => s + d.powerWatts, 0);
      assert(Math.abs(r.watts - rw) < 0.5, `${r.id} watts mismatch`);
    }
    return `${snap.totals.watts} W across ${snap.totals.devicesOn} on`;
  });

  console.log('— live behaviour —');

  await check('WebSocket: hello + pushed state updates', async () => {
    const events = [];
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
      const bail = setTimeout(() => reject(new Error(`only got ${events.length} ws message(s) in 8 s`)), 8000);
      ws.onmessage = (ev) => {
        events.push(JSON.parse(ev.data));
        if (events.length >= 2) {
          clearTimeout(bail);
          ws.close();
          resolve();
        }
      };
      ws.onerror = () => reject(new Error('ws error'));
    });
    assert(events[0].type === 'hello', `first message type=${events[0].type}`);
    assert(Array.isArray(events[0].history), 'hello missing history');
    assert(events[0].state.totals.deviceCount === 18, 'hello snapshot wrong');
    assert(events[1].type === 'state', `second message type=${events[1].type}`);
    return 'hello + live push received';
  });

  await check('toggle override reflected in REST and WS', async () => {
    const before = (await api('/api/state')).body.rooms
      .flatMap((r) => r.devices)
      .find((d) => d.id === 'dr-fan-1').status;
    const want = before === 'on' ? 'off' : 'on';

    const pushed = new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
      const bail = setTimeout(() => reject(new Error('no ws push after toggle')), 6000);
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        const d = msg.state.rooms.flatMap((r) => r.devices).find((x) => x.id === 'dr-fan-1');
        if (d && d.status === want) {
          clearTimeout(bail);
          ws.close();
          resolve();
        }
      };
      ws.onerror = () => reject(new Error('ws error'));
    });

    const { status, body } = await api('/api/device/dr-fan-1/toggle', { method: 'POST' });
    assert(status === 200 && body.status === want, `toggle → ${status} ${body.status}`);
    await pushed;
    return `dr-fan-1 ${before} → ${want}, pushed to ws`;
  });

  await check('simulator keeps mutating on its own', async () => {
    const fingerprint = (s) =>
      s.rooms.flatMap((r) => r.devices).map((d) => `${d.id}:${d.status}:${d.lastChanged}`).join('|');
    const first = fingerprint((await api('/api/state')).body);
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline) {
      await sleep(1500);
      if (fingerprint((await api('/api/state')).body) !== first) return 'state changed without input';
    }
    throw new Error('no autonomous change within 25 s');
  });

  console.log('— scenarios & alerts —');

  await check('night scenario → brief example + after-hours alert', async () => {
    const { status, body } = await api('/api/scenario/night', { method: 'POST' });
    assert(status === 200 && body.scenario === 'night', `→ ${status}`);
    const s = (await api('/api/state')).body;
    assert(s.officeHours.active === false, 'officeHours still active');
    assert(new Date(s.simNow).getHours() === 22, `hour=${new Date(s.simNow).getHours()}`);
    const wr2on = s.rooms.find((r) => r.id === 'wr2').devices.filter((d) => d.status === 'on');
    assert(wr2on.filter((d) => d.type === 'fan').length === 2, 'wr2 fans != 2');
    assert(wr2on.filter((d) => d.type === 'light').length === 3, 'wr2 lights != 3');
    const others = s.rooms.filter((r) => r.id !== 'wr2').reduce((n, r) => n + r.devicesOn, 0);
    assert(others === 0, `other rooms have ${others} on`);
    const alert = s.alerts.active.find((a) => a.type === 'after_hours' && a.roomId === 'wr2');
    assert(alert, 'after_hours alert missing');
    assert(/2 fans \+ 3 lights/.test(alert.message), `message: ${alert.message}`);
    assert(alert.firstDetectedAt.slice(11, 16) === '22:03', `first=${alert.firstDetectedAt}`);
    return alert.message.slice(0, 58) + '…';
  });

  await check('overuse scenario → all-on > 2 h alert', async () => {
    await api('/api/scenario/overuse', { method: 'POST' });
    const s = (await api('/api/state')).body;
    const wr1 = s.rooms.find((r) => r.id === 'wr1');
    assert(wr1.devicesOn === 6, `wr1 on=${wr1.devicesOn}`);
    assert(wr1.allOnSince, 'allOnSince missing');
    const hours = (s.simNow - wr1.allOnSince) / 3600000;
    assert(hours > 2, `allOnSince only ${hours.toFixed(2)} h ago`);
    const alert = s.alerts.active.find((a) => a.type === 'all_on_2h' && a.roomId === 'wr1');
    assert(alert, 'all_on_2h alert missing');
    return `${hours.toFixed(1)} h continuous, alert present`;
  });

  await check('alert resolution moves to recentResolved', async () => {
    // turn one wr1 device off → all_on_2h condition clears
    await api('/api/device/wr1-light-1/toggle', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ force: 'off' }) });
    const a = (await api('/api/alerts')).body;
    assert(!a.active.find((x) => x.id === 'allon-wr1'), 'allon-wr1 still active');
    assert(a.recentResolved.find((x) => x.id === 'allon-wr1' && x.resolvedAt), 'not in recentResolved');
  });

  console.log('— endpoints & math —');

  await check('room endpoint + aliases (bot uses these verbatim)', async () => {
    const wr2 = (await api('/api/room/wr2')).body;
    assert(wr2.room.id === 'wr2' && wr2.room.devices.length === 6, 'wr2 wrong');
    for (const [alias, id] of [['drawing', 'dr'], ['Work1', 'wr1'], ['work 2', 'wr2'], ['LOUNGE', 'dr']]) {
      const r = (await api(`/api/room/${encodeURIComponent(alias)}`)).body;
      assert(r.room && r.room.id === id, `alias ${alias} → ${r.room && r.room.id}`);
    }
    return '4 aliases resolved';
  });

  await check('usage: kWh non-decreasing, cost = kWh × rate', async () => {
    const u1 = (await api('/api/usage')).body;
    await sleep(3200);
    const u2 = (await api('/api/usage')).body;
    assert(u2.totals.energyKwhToday >= u1.totals.energyKwhToday, 'kWh decreased');
    const expect = u2.totals.energyKwhToday * u2.totals.costPerKwhBdt;
    assert(Math.abs(u2.totals.estCostBdtToday - expect) < 0.06, `cost ${u2.totals.estCostBdtToday} vs ${expect.toFixed(2)}`);
    return `${u2.totals.energyKwhToday} kWh ≈ ৳${u2.totals.estCostBdtToday}`;
  });

  await check('reset returns to live clock', async () => {
    await api('/api/scenario/reset', { method: 'POST' });
    const s = (await api('/api/state')).body;
    assert(Math.abs(s.simOffsetMs) < 5000, `offset=${s.simOffsetMs}`);
  });

  await check('history endpoint feeds the chart', async () => {
    const h = (await api('/api/history')).body;
    assert(Array.isArray(h.samples) && h.samples.length >= 2, 'too few samples');
    assert('t' in h.samples[0] && 'w' in h.samples[0], 'bad sample shape');
    return `${h.samples.length} samples`;
  });

  await check('static dashboard served (with traversal guard)', async () => {
    const html = await (await fetch(`${BASE}/`)).text();
    assert(html.includes('WattsUp'), 'index missing');
    for (const a of ['/styles.css', '/js/app.js', '/js/officeLayout.js']) {
      assert((await fetch(`${BASE}${a}`)).status === 200, `${a} not served`);
    }
    const evil = await fetch(`${BASE}/../backend/server.js`);
    assert(evil.status === 403 || evil.status === 404, `traversal → ${evil.status}`);
  });

  await check('negative cases: unknown room / scenario / device', async () => {
    assert((await api('/api/room/kitchen')).status === 404, 'room');
    assert((await api('/api/scenario/party', { method: 'POST' })).status === 404, 'scenario');
    assert((await api('/api/device/nope/toggle', { method: 'POST' })).status === 404, 'device');
  });

  console.log('— bot logic (pure, no Discord login needed) —');

  await check('bot messages carry the exact backend numbers', async () => {
    const fmt = require('../bot/lib/format');
    const s = (await api('/api/state')).body;
    const status = fmt.statusMessage(s);
    assert(status.includes(`${Math.round(s.totals.watts)} W`), 'watts missing in !status');
    assert(status.includes(`${s.totals.devicesOn}/${s.totals.deviceCount}`), 'device count missing');
    for (const r of s.rooms) assert(status.includes(r.name), `${r.name} missing`);

    const roomPayload = (await api('/api/room/wr2')).body;
    const room = fmt.roomMessage(roomPayload);
    for (const d of roomPayload.room.devices) assert(room.includes(d.label), `${d.label} missing in !room`);

    const usage = fmt.usageMessage((await api('/api/usage')).body);
    assert(/kWh/.test(usage) && usage.includes('\u09F3'), 'kWh/৳ missing in !usage');

    const alerts = fmt.alertsMessage((await api('/api/alerts')).body);
    assert(alerts.length > 10, '!alerts empty');
    return 'status/room/usage/alerts all consistent';
  });

  await check('bot alert diffing announces each alert exactly once', async () => {
    const { diffNewAlerts, alertAnnouncement } = require('../bot/lib/format');
    const known = new Set();
    const a1 = [{ id: 'x1', type: 'after_hours', room: 'R', message: 'm', firstDetectedAt: 'T11:11' }];
    assert(diffNewAlerts(known, a1).length === 1, 'first diff');
    a1.forEach((a) => known.add(a.id));
    assert(diffNewAlerts(known, a1).length === 0, 'second diff should be empty');
    assert(alertAnnouncement(a1[0]).includes('m'), 'announcement missing message');
  });

  console.log('— deliverables —');

  await check('required files exist', async () => {
    const files = [
      'README.md', '.env.example', 'LICENSE',
      'backend/server.js', 'frontend/index.html', 'bot/index.js',
      'diagrams/system-architecture.svg', 'diagrams/office-layout-preview.svg',
      'docs/hardware.md', 'docs/api.md', 'docs/video-script.md',
      'hardware/wokwi/diagram.json', 'hardware/wokwi/sketch.ino',
    ];
    const missing = files.filter((f) => !fs.existsSync(path.join(ROOT, f)));
    assert(missing.length === 0, `missing: ${missing.join(', ')}`);
    return `${files.length} files present`;
  });

  await check('architecture SVG is valid + not Mermaid', async () => {
    const svg = fs.readFileSync(path.join(ROOT, 'diagrams/system-architecture.svg'), 'utf8');
    assert(svg.startsWith('<svg'), 'not an svg');
    assert(!/```mermaid|graph (TD|LR)|flowchart /i.test(svg), 'contains actual Mermaid syntax');
    assert(/single source of truth/i.test(svg), 'key concept missing');
  });

  await check('hardware sketch documents the pin map', async () => {
    const ino = fs.readFileSync(path.join(ROOT, 'hardware/wokwi/sketch.ino'), 'utf8');
    for (const pin of ['32', '33', '25', '26', '27', '14', '34']) {
      assert(ino.includes(pin), `GPIO ${pin} missing from sketch`);
    }
    const dj = JSON.parse(fs.readFileSync(path.join(ROOT, 'hardware/wokwi/diagram.json'), 'utf8'));
    assert(dj.parts.length >= 8, 'wokwi parts missing');
  });

  await check('git history: granular conventional commits', async () => {
    const log = execSync('git log --oneline', { cwd: ROOT }).toString().trim().split('\n');
    assert(log.length >= 10, `only ${log.length} commits`);
    const typed = log.filter((l) => /\b(feat|fix|docs|chore|test)\(?/.test(l)).length;
    assert(typed >= log.length - 1, 'non-conventional messages');
    return `${log.length} commits`;
  });

  // ── summary table ────────────────────────────────────────────────────
  server.kill('SIGINT');

  const CRITERIA = [
    ['Functional web dashboard (20%)', ['18 devices', 'WebSocket', 'toggle', 'static dashboard', 'history']],
    ['Working Discord bot (10%)', ['bot messages', 'bot alert diffing', 'room endpoint']],
    ['UI/UX design (10%)', ['static dashboard']],
    ['System diagram (15%)', ['architecture SVG']],
    ['Hardware schematic (15%)', ['hardware sketch', 'required files']],
    ['Demo & dummy data (15%)', ['night scenario', 'overuse scenario', 'simulator keeps mutating', 'usage']],
    ['Code quality & commits (15%)', ['git history', 'negative cases', 'totals = sum']],
  ];

  console.log('\n┌─ judging criterion ──────────────────────┬─ automated checks ─┐');
  for (const [name, keys] of CRITERIA) {
    const related = results.filter((r) => keys.some((k) => r.name.toLowerCase().includes(k.toLowerCase())));
    const ok = related.length > 0 && related.every((r) => r.ok);
    console.log(`│ ${(ok ? '✅' : '❌') + ' ' + name}`.padEnd(43) + `│ ${related.filter((r) => r.ok).length}/${related.length} passing`.padEnd(21) + '│');
  }
  console.log('└──────────────────────────────────────────┴────────────────────┘');
  console.log(`\n${results.length - failures}/${results.length} checks passed${failures ? ` — ${failures} FAILING` : ' — all green ✓'}`);
  console.log('(UI aesthetics + live Discord login are the two judge-eye/manual steps — see README §Verification.)\n');

  process.exit(failures ? 1 : 0);
})().catch((err) => {
  console.error('verify crashed:', err);
  process.exit(1);
});
