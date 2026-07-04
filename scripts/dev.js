'use strict';

/**
 * Run backend + bot together with prefixed logs:
 *
 *   node scripts/dev.js          (or: npm run dev)
 *
 * The backend needs nothing installed; the bot needs `cd bot && npm i`
 * and a DISCORD_TOKEN in .env — if either is missing, the bot half
 * explains itself and exits while the backend keeps running.
 */

const { spawn } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');

function run(name, color, cmd, args, cwd) {
  const child = spawn(cmd, args, { cwd, env: process.env });
  const tag = `\x1b[${color}m[${name}]\x1b[0m`;
  const pipe = (stream, out) =>
    stream.on('data', (chunk) =>
      String(chunk)
        .split('\n')
        .filter(Boolean)
        .forEach((line) => out.write(`${tag} ${line}\n`))
    );
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => console.log(`${tag} exited (${code})`));
  return child;
}

const backend = run('backend', '33', process.execPath, ['backend/server.js'], root);
// give the backend a beat to bind the port before the bot connects
setTimeout(() => run('bot', '36', process.execPath, ['index.js'], path.join(root, 'bot')), 1200);

process.on('SIGINT', () => {
  backend.kill('SIGINT');
  process.exit(0);
});
