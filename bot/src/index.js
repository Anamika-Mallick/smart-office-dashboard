// Discord bot entry point.
//   Commands: !status, !room <name>, !usage, !help
//   Bonus:    proactively posts to ALERT_CHANNEL_ID when an alert fires.
// All answers derive from the shared backend (see api.js).

import 'dotenv/config';
import { Client, GatewayIntentBits, Events } from 'discord.js';
import { api } from './api.js';
import {
  statusFacts, roomFacts, usageFacts,
  friendlyStatus, friendlyRoom, friendlyUsage,
  humanize,
} from './format.js';

const PREFIX = process.env.COMMAND_PREFIX || '!';
const ALERT_CHANNEL_ID = process.env.ALERT_CHANNEL_ID;

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

client.once(Events.ClientReady, (c) => {
  console.log(`[bot] Logged in as ${c.user.tag}`);
  console.log(`[bot] Backend: ${api.url}  ·  Prefix: "${PREFIX}"`);
  const guilds = [...c.guilds.cache.values()];
  if (guilds.length === 0) {
    console.log('[bot] ⚠ Not in any server yet. Open the OAuth2 invite URL and add me to a server.');
  } else {
    console.log(`[bot] In ${guilds.length} server(s): ${guilds.map((g) => g.name).join(', ')}`);
  }
  if (ALERT_CHANNEL_ID) startAlertWatcher();
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.content.startsWith(PREFIX)) return;

  const [command, ...args] = message.content.slice(PREFIX.length).trim().split(/\s+/);
  const cmd = command.toLowerCase();

  try {
    if (cmd === 'status') {
      const snap = await api.state();
      await message.reply(await humanize(statusFacts(snap), friendlyStatus(snap)));
    } else if (cmd === 'room') {
      if (!args.length) return void message.reply('Which room? Try `!room work1`, `!room work2`, or `!room drawing`.');
      const payload = await api.room(args.join(' '));
      await message.reply(await humanize(roomFacts(payload), friendlyRoom(payload)));
    } else if (cmd === 'usage') {
      const snap = await api.state();
      await message.reply(await humanize(usageFacts(snap), friendlyUsage(snap)));
    } else if (cmd === 'help') {
      await message.reply(
        `Here's what I can do:\n` +
        `• \`${PREFIX}status\` — every room at a glance\n` +
        `• \`${PREFIX}room <name>\` — one room (e.g. \`${PREFIX}room work1\`)\n` +
        `• \`${PREFIX}usage\` — current power + today's kWh`,
      );
    }
  } catch (err) {
    await message.reply(`Couldn't reach the office data right now (${err.message}). Is the backend running?`);
  }
});

// --- Bonus: proactive alerts ------------------------------------------------
// Polls the backend and posts to the alert channel when a NEW alert appears.
// Clears an alert from memory once it resolves, so it can fire again later.

function startAlertWatcher() {
  const seen = new Set();
  const POLL_MS = Number(process.env.ALERT_POLL_MS || 30000);

  setInterval(async () => {
    try {
      const snap = await api.state();
      const active = new Set(snap.alerts.map((a) => a.id));

      for (const id of seen) if (!active.has(id)) seen.delete(id);

      const fresh = snap.alerts.filter((a) => !seen.has(a.id));
      if (!fresh.length) return;

      const channel = await client.channels.fetch(ALERT_CHANNEL_ID).catch(() => null);
      if (!channel?.isTextBased()) return;

      for (const alert of fresh) {
        seen.add(alert.id);
        const facts = `Alert: ${alert.title}. ${alert.detail}`;
        const fallback = `⚠️ Heads up! ${alert.title}. ${alert.detail}`;
        await channel.send(await humanize(facts, fallback));
      }
    } catch {
      /* backend unreachable — try again next poll */
    }
  }, POLL_MS);

  console.log(`[bot] Proactive alerts on for channel ${ALERT_CHANNEL_ID} (every ${POLL_MS / 1000}s)`);
}

if (!process.env.DISCORD_TOKEN) {
  console.error('[bot] Missing DISCORD_TOKEN. Copy .env.example to .env and fill it in.');
  process.exit(1);
}
client.login(process.env.DISCORD_TOKEN);
