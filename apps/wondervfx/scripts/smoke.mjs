// Runs the built app in Electron with WONDERVFX_SMOKE=1 and checks the exit code.
// On Linux CI, run under xvfb-run. Usage: node scripts/smoke.mjs [path-to-packaged-exe]
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

const require = createRequire(import.meta.url);
const exe = process.argv[2] || require('electron');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'wondervfx-smoke-'));
const args = process.argv[2] ? [] : ['.'];
args.push(`--user-data-dir=${userData}`);
// CI machines have no GPU: use software WebGL there (this only affects the test run)
if (process.platform === 'linux') args.push('--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist');

const p = spawn(exe, args, { env: { ...process.env, WONDERVFX_SMOKE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
p.stdout.on('data', (d) => { out += d; process.stdout.write(d); });
p.stderr.on('data', (d) => { out += d; });
const timer = setTimeout(() => { console.error('SMOKE TIMEOUT'); p.kill(); }, 60_000);
p.on('exit', (code) => {
  clearTimeout(timer);
  fs.rmSync(userData, { recursive: true, force: true });
  if (code === 0 && out.includes('SMOKE OK')) process.exit(0);
  console.error(out.split('\n').filter((l) => /SMOKE|Error|error/.test(l)).slice(0, 10).join('\n'));
  process.exit(code || 1);
});
