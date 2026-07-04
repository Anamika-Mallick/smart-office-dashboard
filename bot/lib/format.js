'use strict';

/**
 * Message formatting for the Discord bot — PURE functions from API JSON
 * to Discord-ready strings, so scripts/verify.js can test the bot's
 * logic against a live backend without ever logging into Discord.
 *
 * Every number shown comes straight from the shared backend, which is
 * the whole point: dashboard and bot always agree.
 */

const IC = { fan: '\u{1F300}', light: '\u{1F4A1}', on: '\u{1F7E2}', off: '\u26AB' }; // 🌀 💡 🟢 ⚫

function hhmm(iso) {
  return typeof iso === 'string' ? iso.slice(11, 16) : '';
}

/** !status — whole-office overview */
function statusMessage(state) {
  const t = state.totals;
  const lines = [
    `\u26A1 **WattsUp \u00b7 office status** \u2014 ${hhmm(state.simNowIso)} ${state.officeHours.active ? '(office hours)' : '(after hours)'}`,
    `**${Math.round(t.watts)} W** right now \u00b7 ${t.devicesOn}/${t.deviceCount} devices on \u00b7 ${t.energyKwhToday.toFixed(2)} kWh today`,
    '',
  ];
  for (const r of state.rooms) {
    lines.push(`${r.devicesOn ? IC.on : IC.off} **${r.name}** \u2014 ${r.devicesOn}/${r.deviceCount} on, ${Math.round(r.watts)} W`);
  }
  const n = state.alerts ? state.alerts.active.length : 0;
  lines.push('', n ? `\u{1F6A8} ${n} active alert${n > 1 ? 's' : ''} \u2014 try \`!alerts\`` : '\u2705 no active alerts');
  return lines.join('\n');
}

/** !room <name> — one room in detail */
function roomMessage(payload) {
  const r = payload.room;
  const lines = [
    `\u{1F3E0} **${r.name}** \u2014 ${Math.round(r.watts)} W \u00b7 ${r.devicesOn}/${r.deviceCount} on \u00b7 ${r.energyKwhToday.toFixed(2)} kWh today`,
    '',
  ];
  const sorted = [...r.devices].sort((a, b) =>
    a.type === b.type ? a.label.localeCompare(b.label) : a.type === 'fan' ? -1 : 1
  );
  for (const d of sorted) {
    const on = d.status === 'on';
    lines.push(
      `${on ? IC.on : IC.off} ${IC[d.type]} **${d.label}** \u2014 ${on ? `ON \u00b7 ${d.powerWatts} W` : 'off'} \u00b7 since ${hhmm(d.lastChanged)}`
    );
  }
  if (payload.alerts && payload.alerts.length) {
    lines.push('', ...payload.alerts.map((a) => `\u{1F6A8} ${a.message}`));
  }
  return lines.join('\n');
}

/** !usage — energy + cost */
function usageMessage(payload) {
  const t = payload.totals;
  const lines = [
    `\u{1F50C} **Energy today** \u2014 ${t.energyKwhToday.toFixed(2)} kWh \u2248 \u09F3${t.estCostBdtToday.toFixed(2)} (@ ${t.costPerKwhBdt}/kWh)`,
    `Load right now: **${Math.round(t.watts)} W** (${t.devicesOn}/${t.deviceCount} devices on).`,
    '',
  ];
  for (const r of payload.perRoom) {
    lines.push(`\u2022 **${r.name}**: ${r.energyKwhToday.toFixed(2)} kWh \u00b7 ${Math.round(r.watts)} W now`);
  }
  return lines.join('\n');
}

/** !alerts — active + recently cleared */
function alertsMessage(payload) {
  const { active = [], recentResolved = [] } = payload;
  if (!active.length) {
    let msg = `\u2705 **All clear** \u2014 no active alerts at ${hhmm(payload.simNowIso)}.`;
    if (recentResolved.length) {
      msg += `\nRecently cleared: ${recentResolved
        .slice(0, 2)
        .map((a) => `${a.room} (${a.type === 'after_hours' ? 'after-hours' : '>2 h on'})`)
        .join(', ')}.`;
    }
    return msg;
  }
  const lines = [`\u{1F6A8} **${active.length} active alert${active.length > 1 ? 's' : ''}**`, ''];
  for (const a of active) {
    lines.push(`\u2022 **[${a.type === 'after_hours' ? 'AFTER HOURS' : 'ON > 2 H'}]** ${a.message} _(since ${hhmm(a.firstDetectedAt)})_`);
  }
  return lines.join('\n');
}

/** Proactive channel post when a new alert fires. */
function alertAnnouncement(alert) {
  const tag = alert.type === 'after_hours' ? '\u{1F319} AFTER-HOURS ALERT' : '\u23F1\uFE0F CONTINUOUS-USE ALERT';
  return `\u{1F6A8} **${tag}**\n${alert.message}\n_Detected ${hhmm(alert.firstDetectedAt)} \u00b7 dashboard has live view._`;
}

function helpMessage(prefix) {
  return [
    '\u26A1 **WattsUp bot** \u2014 same data as the dashboard, in chat.',
    '',
    `\`${prefix}status\` \u2014 whole-office overview`,
    `\`${prefix}room <name>\` \u2014 one room (try \`drawing\`, \`work1\`/\`wr1\`, \`work2\`)`,
    `\`${prefix}usage\` \u2014 kWh + cost today`,
    `\`${prefix}alerts\` \u2014 anomaly alerts`,
    `\`${prefix}help\` \u2014 this message`,
    '',
    '_I also post alerts here automatically the moment they fire._',
  ].join('\n');
}

/** Which active alerts are new relative to a set of known ids? */
function diffNewAlerts(knownIds, active) {
  return (active || []).filter((a) => !knownIds.has(a.id));
}

module.exports = {
  statusMessage,
  roomMessage,
  usageMessage,
  alertsMessage,
  alertAnnouncement,
  helpMessage,
  diffNewAlerts,
};
