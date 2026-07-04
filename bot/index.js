'use strict';

/**
 * WattsUp Discord bot.
 *
 * Every command is a thin wrapper over the SAME REST API the dashboard
 * uses — the bot holds no state of its own, so chat and dashboard can
 * never disagree.
 *
 *   !status        office overview          → GET /api/state
 *   !room <name>   one room (aliases OK)    → GET /api/room/:name
 *   !usage         kWh + cost today         → GET /api/usage
 *   !alerts        active + recent alerts   → GET /api/alerts
 *   !help
 *
 * Plus: proactive alert posts via the backend WebSocket (alertWatcher).
 * Optional: LLM phrasing of replies when LLM_API_KEY is set (llm.js).
 *
 * Run:  cd bot && npm install && node index.js
 */

const path = require('path');
const { loadEnv } = require('../backend/lib/env');
loadEnv(path.join(__dirname, '..'));

const { Client, GatewayIntentBits, Events } = require('discord.js');
const fmt = require('./lib/format');
const { polish, llmEnabled } = require('./lib/llm');
const { startAlertWatcher } = require('./lib/alertWatcher');

const TOKEN = process.env.DISCORD_TOKEN;
const PREFIX = process.env.COMMAND_PREFIX || '!';
const BACKEND = (process.env.BACKEND_URL || 'http://localhost:3000').replace(/\/$/, '');
const ALERT_CHANNEL = process.env.DISCORD_ALERT_CHANNEL_ID;

if (!TOKEN) {
  console.error(
    '\n✖ DISCORD_TOKEN missing.\n' +
      '  1. Discord Developer Portal → New Application → Bot → Reset Token\n' +
      '  2. Copy the token into .env (see .env.example)\n' +
      '  3. Enable "MESSAGE CONTENT INTENT" on the Bot page\n' +
      '  4. Re-run: node bot/index.js\n'
  );
  process.exit(1);
}

// ── backend access ────────────────────────────────────────────────────

async function api(pathName) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${BACKEND}${pathName}`, { signal: controller.signal });
    const data = await res.json();
    if (!res.ok) return { error: data.error || `HTTP ${res.status}`, hint: data.hint };
    return { data };
  } catch {
    return { unreachable: true };
  } finally {
    clearTimeout(timer);
  }
}

const UNREACHABLE = `\u26A0\uFE0F Can't reach the WattsUp backend at \`${BACKEND}\` — is \`node backend/server.js\` running?`;

/** template → (optional) LLM polish → reply text */
async function speak(template, intent) {
  const polished = await polish(template, intent);
  return polished || template;
}

// ── commands ──────────────────────────────────────────────────────────

const commands = {
  async status() {
    const r = await api('/api/state');
    if (r.unreachable) return UNREACHABLE;
    return speak(fmt.statusMessage(r.data), 'office status summary');
  },

  async room(args) {
    if (!args.trim()) return `Which room? Try \`${PREFIX}room drawing\`, \`${PREFIX}room work1\` or \`${PREFIX}room wr2\`.`;
    const r = await api(`/api/room/${encodeURIComponent(args.trim())}`);
    if (r.unreachable) return UNREACHABLE;
    if (r.error) return `\u2753 ${r.error}. ${r.hint || ''}`;
    return speak(fmt.roomMessage(r.data), `status of ${r.data.room.name}`);
  },

  async usage() {
    const r = await api('/api/usage');
    if (r.unreachable) return UNREACHABLE;
    return speak(fmt.usageMessage(r.data), 'energy usage & cost summary');
  },

  async alerts() {
    const r = await api('/api/alerts');
    if (r.unreachable) return UNREACHABLE;
    return speak(fmt.alertsMessage(r.data), 'alerts summary');
  },

  async help() {
    return fmt.helpMessage(PREFIX);
  },
};
const ALIASES = { s: 'status', r: 'room', u: 'usage', a: 'alerts', h: 'help', rooms: 'status' };

// ── discord wiring ────────────────────────────────────────────────────

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

client.once(Events.ClientReady, async (c) => {
  console.log('──────────────────────────────────────────────');
  console.log(`\u26A1 WattsUp bot online as ${c.user.tag}`);
  console.log(`   backend   ${BACKEND}`);
  console.log(`   prefix    ${PREFIX}   (try ${PREFIX}status)`);
  console.log(`   LLM       ${llmEnabled() ? `ON (${process.env.LLM_MODEL || 'claude-haiku-4-5'})` : 'off — template replies'}`);

  if (ALERT_CHANNEL) {
    try {
      const channel = await c.channels.fetch(ALERT_CHANNEL);
      startAlertWatcher({
        backendUrl: BACKEND,
        sendToChannel: async (text) => {
          try {
            await channel.send(text);
          } catch (err) {
            console.error('[alerts] send failed:', err.message);
          }
        },
      });
      console.log(`   alerts    proactive → #${channel.name || ALERT_CHANNEL}`);
    } catch (err) {
      console.error(`   alerts    ✖ can't access channel ${ALERT_CHANNEL}: ${err.message}`);
    }
  } else {
    console.log('   alerts    off — set DISCORD_ALERT_CHANNEL_ID in .env for proactive posts');
  }
  console.log('──────────────────────────────────────────────');
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.content.startsWith(PREFIX)) return;

  const body = message.content.slice(PREFIX.length).trim();
  const [rawCmd, ...rest] = body.split(/\s+/);
  const cmd = ALIASES[rawCmd?.toLowerCase()] || rawCmd?.toLowerCase();
  const handler = commands[cmd];

  if (!handler) {
    if (cmd) await message.reply(`Unknown command \`${PREFIX}${rawCmd}\` — try \`${PREFIX}help\`.`);
    return;
  }

  try {
    await message.channel.sendTyping().catch(() => {});
    const reply = await handler(rest.join(' '));
    await message.reply(reply.slice(0, 1990)); // Discord hard limit 2000
  } catch (err) {
    console.error(`[cmd] ${cmd} failed:`, err);
    await message.reply('\u26A0\uFE0F Something went wrong handling that — check the bot logs.').catch(() => {});
  }
});

client.login(TOKEN).catch((err) => {
  console.error('\n✖ Discord login failed:', err.message);
  console.error('  Double-check DISCORD_TOKEN in .env (and that the token was not regenerated).\n');
  process.exit(1);
});
