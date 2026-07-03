// Turns raw backend data into friendly, human answers. All facts come from the
// snapshot (never hardcoded/random). If ANTHROPIC_API_KEY is set, an LLM
// rephrases the factual summary conversationally; otherwise we use warm
// templates so the bot still sounds human with zero extra setup.

import { ROOMS } from './rooms.js';

function countByType(devices, type) {
  return devices.filter((d) => d.type === type && d.status === 'on').length;
}

// "1 fan ON, 2 lights ON" | "all off"
function roomLine(devices) {
  const fans = countByType(devices, 'fan');
  const lights = countByType(devices, 'light');
  const parts = [];
  if (fans > 0) parts.push(`${fans} fan${fans > 1 ? 's' : ''} ON`);
  if (lights > 0) parts.push(`${lights} light${lights > 1 ? 's' : ''} ON`);
  return parts.length ? parts.join(', ') : 'all off';
}

// --- Factual cores (exact numbers) -----------------------------------------

export function statusFacts(snapshot) {
  return ROOMS.map((room) => {
    const devices = snapshot.devices.filter((d) => d.room === room);
    return `${room}: ${roomLine(devices)}.`;
  }).join(' ');
}

export function roomFacts(roomPayload) {
  const { room, devices, power } = roomPayload;
  const on = devices.filter((d) => d.status === 'on');
  const detail = on.length
    ? on.map((d) => d.name).join(', ')
    : 'nothing';
  return `${room}: ${roomLine(devices)} (${power}W). On now: ${detail}.`;
}

export function usageFacts(snapshot) {
  const kwh = (snapshot.energyWh / 1000).toFixed(1);
  return `Total power right now: ${snapshot.power.total}W. Today's estimated usage: ${kwh} kWh.`;
}

// --- Friendly templates (fallback, no LLM) ---------------------------------

export function friendlyStatus(snapshot) {
  const lines = ROOMS.map((room) => {
    const devices = snapshot.devices.filter((d) => d.room === room);
    return `• **${room}** — ${roomLine(devices)}`;
  });
  return `Here's what's happening in the office right now 👀\n${lines.join('\n')}\n\n${snapshot.power.devicesOn} of ${snapshot.devices.length} devices are on, pulling **${snapshot.power.total}W**.`;
}

export function friendlyRoom(roomPayload) {
  const { room, devices, power } = roomPayload;
  const on = devices.filter((d) => d.status === 'on');
  if (!on.length) return `**${room}** is all quiet — everything's off. Nice and efficient! ✅`;
  return `**${room}** right now:\n• ${on.map((d) => d.name).join('\n• ')}\n\nThat's ${on.length} device${on.length > 1 ? 's' : ''} on, drawing **${power}W**.`;
}

export function friendlyUsage(snapshot) {
  const kwh = (snapshot.energyWh / 1000).toFixed(1);
  return `Right now the office is drawing **${snapshot.power.total}W** ⚡\nEstimated usage so far today: **${kwh} kWh**.`;
}

// --- Optional LLM humanizer -------------------------------------------------

let client = null;
let triedInit = false;

async function getClient() {
  if (triedInit) return client;
  triedInit = true;
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    client = new Anthropic();
  } catch {
    client = null; // SDK not installed — fall back to templates
  }
  return client;
}

// Rephrase exact facts in a warm, concise voice. Facts must not change.
export async function humanize(facts, fallback) {
  const anthropic = await getClient();
  if (!anthropic) return fallback;
  try {
    const msg = await anthropic.messages.create({
      model: process.env.BOT_MODEL || 'claude-haiku-4-5-20251001',
      max_tokens: 220,
      system:
        "You are a friendly office assistant bot in Discord. Rephrase the given facts " +
        "in one short, warm, conversational message (1-3 sentences, a little personality, " +
        "at most one emoji). Keep every number and device state EXACTLY as given. " +
        "Never invent devices, people, or values.",
      messages: [{ role: 'user', content: facts }],
    });
    const text = msg.content?.[0]?.text?.trim();
    return text || fallback;
  } catch {
    return fallback;
  }
}
