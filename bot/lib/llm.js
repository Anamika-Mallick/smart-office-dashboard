'use strict';

/**
 * Optional LLM polish for bot replies (the brief's "may integrate free
 * AI APIs" line). If LLM_API_KEY is set, template messages get rephrased
 * into a short natural sentence; if the call fails, times out (6 s) or
 * the key is absent, the caller falls back to the template — the bot
 * NEVER depends on the LLM to function.
 *
 * Numbers/room names must survive verbatim, so the prompt is strict and
 * we sanity-check that key digits are preserved before accepting.
 */

const API_URL = 'https://api.anthropic.com/v1/messages';

function llmEnabled() {
  return Boolean(process.env.LLM_API_KEY);
}

/**
 * @param {string} template  the deterministic message
 * @param {string} intent    e.g. "office status summary"
 * @returns {Promise<string|null>}  polished text, or null → use template
 */
async function polish(template, intent) {
  if (!llmEnabled()) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.LLM_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: process.env.LLM_MODEL || 'claude-haiku-4-5',
        max_tokens: 300,
        system:
          'You rewrite office power-monitor updates for a Discord channel. ' +
          'Keep EVERY number, unit, room name and device name exactly as given. ' +
          'One short friendly paragraph, max 70 words, a couple of fitting emoji, ' +
          'no headers, no bullet lists.',
        messages: [{ role: 'user', content: `Rewrite this ${intent}:\n\n${template}` }],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = (data.content || [])
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(' ')
      .trim();
    if (!text) return null;

    // guard: the polished text must keep the headline numbers
    const digits = (template.match(/\d+(?:\.\d+)?/g) || []).slice(0, 3);
    if (!digits.every((d) => text.includes(d))) return null;
    return text;
  } catch {
    return null; // timeout / network / parse → template fallback
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { polish, llmEnabled };
