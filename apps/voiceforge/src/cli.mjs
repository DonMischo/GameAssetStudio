#!/usr/bin/env node
// voiceforge start | status | setup [parts...] | render [compare.py options]
// The work is done in Python (py/). This starts it, and makes the small base environment first when it is missing.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { CODE, home, status, venvPython } from './status.mjs';

const [command, ...rest] = process.argv.slice(2);
const SCRIPTS = { start: 'studio.py', setup: 'setup.py', render: 'compare.py' };

if (command === 'status') {
  console.log(JSON.stringify(status(), null, 1));
  process.exit(0);
}
if (!Object.hasOwn(SCRIPTS, command)) {
  console.error('usage: voiceforge start [--port N] [--no-browser]\n       voiceforge status\n       voiceforge setup [qwen voxcpm chatterbox whisper]\n       voiceforge render [--speaker NAME] [--takes N] [--engines a,b]');
  process.exit(2);
}

const root = home();
const python = venvPython(root, 'base');
const env = { ...process.env, VOICEFORGE_HOME: root, UV_CACHE_DIR: path.join(root, '.cache', 'uv') };
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env });
  if (r.error) { console.error(r.error.code === 'ENOENT' ? `${cmd} is not installed${cmd === 'uv' ? ': https://docs.astral.sh/uv/' : ''}` : r.error.message); process.exit(1); }
  return r.status ?? 1;
};

if (process.platform !== 'win32') { console.error('voiceforge runs on Windows with an NVIDIA card for now'); process.exit(1); }
const base = path.join(root, 'venvs', 'base', 'Lib', 'site-packages');
if (!['numpy', 'soundfile', 'av', 'huggingface_hub'].every((p) => existsSync(path.join(base, p)))) {
  console.log(`Making the base environment in ${root} (once, small)`);
  mkdirSync(root, { recursive: true });
  if (!existsSync(python) && run('uv', ['venv', '--python', '3.12', path.join(root, 'venvs', 'base')])) process.exit(1);
  if (run('uv', ['pip', 'install', '--python', python, 'numpy', 'soundfile', 'av', 'huggingface_hub'])) process.exit(1);
}
// -X utf8: -I ignores PYTHONUTF8, and without it German texts would be read as cp1252
process.exit(run(python, ['-X', 'utf8', '-u', '-I', path.join(CODE, SCRIPTS[command]), ...rest]));
