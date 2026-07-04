'use strict';

/**
 * Tiny .env loader (so the zero-dependency backend doesn't need dotenv).
 * Reads KEY=VALUE lines from the repo-root .env, ignoring comments and
 * blank lines. Existing process.env values are NOT overridden, so
 * `PORT=4000 node backend/server.js` still wins.
 */

const fs = require('fs');
const path = require('path');

function loadEnv(startDir) {
  // Walk up from startDir looking for a .env (repo root when run from
  // /backend, /bot or the root itself).
  let dir = startDir;
  for (let i = 0; i < 4; i++) {
    const file = path.join(dir, '.env');
    if (fs.existsSync(file)) {
      parseInto(fs.readFileSync(file, 'utf8'));
      return file;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function parseInto(text) {
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    // strip optional surrounding quotes
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && !(key in process.env)) process.env[key] = value;
  }
}

module.exports = { loadEnv };
