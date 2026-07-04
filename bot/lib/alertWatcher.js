'use strict';

/**
 * Proactive alerts — the bot doesn't just answer commands; it SUBSCRIBES
 * to the backend's WebSocket and posts into the alert channel the moment
 * a new anomaly fires (same push the dashboard gets).
 *
 * Dedupe rules:
 *   • first connect  → currently-active alerts are memorised silently
 *     (don't re-announce old news every time the bot restarts)
 *   • reconnects     → active alerts we've never seen fired while we
 *     were down, so they ARE announced
 *   • per-id         → each alert id is announced at most once until it
 *     resolves (resolutions are announced too, briefly)
 */

const WebSocket = require('ws');
const { alertAnnouncement, diffNewAlerts } = require('./format');

function startAlertWatcher({ backendUrl, sendToChannel, log = console.log }) {
  const wsUrl = backendUrl.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws';
  const known = new Set();
  let first = true;
  let retryMs = 1000;
  let stopped = false;

  function connect() {
    if (stopped) return;
    const ws = new WebSocket(wsUrl);

    ws.on('open', () => {
      retryMs = 1000;
      log(`[alerts] subscribed to ${wsUrl}`);
    });

    ws.on('message', async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg.type !== 'hello' && msg.type !== 'state') return;
      const active = msg.state?.alerts?.active || [];

      if (msg.type === 'hello' && first) {
        for (const a of active) known.add(a.id); // seed silently
        first = false;
        log(`[alerts] baseline: ${known.size} already-active alert(s) noted, watching for new ones`);
        return;
      }

      // announce brand-new alerts
      for (const alert of diffNewAlerts(known, active)) {
        known.add(alert.id);
        log(`[alerts] announcing ${alert.id}`);
        await sendToChannel(alertAnnouncement(alert), alert);
      }

      // note resolutions (and free the id so it can re-fire later)
      const activeIds = new Set(active.map((a) => a.id));
      for (const id of [...known]) {
        if (!activeIds.has(id)) {
          known.delete(id);
          const resolved = (msg.state.alerts.recentResolved || []).find((r) => r.id === id);
          if (resolved) {
            await sendToChannel(
              `\u2705 Resolved: **${resolved.room}** ${resolved.type === 'after_hours' ? 'after-hours' : 'continuous-use'} alert cleared at ${String(resolved.resolvedAt).slice(11, 16)}.`,
              resolved
            );
          }
        }
      }
    });

    const retry = () => {
      if (stopped) return;
      setTimeout(connect, retryMs);
      retryMs = Math.min(15000, retryMs * 1.8);
    };
    ws.on('close', () => {
      log('[alerts] socket closed — reconnecting…');
      retry();
    });
    ws.on('error', (err) => {
      log(`[alerts] socket error (${err.code || err.message}) — will retry`);
      ws.terminate();
    });
  }

  connect();
  return { stop: () => (stopped = true) };
}

module.exports = { startAlertWatcher };
