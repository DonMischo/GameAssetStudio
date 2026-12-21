// Runs the built app headless against throw-away data folders. `--packed` tests release/win-unpacked instead of the dev build.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const tmp = mkdtempSync(path.join(tmpdir(), 'gas-smoke-'));
const packed = process.argv.includes('--packed');
const exe = packed ? path.resolve('release', 'win-unpacked', 'GameAssetStudio.exe') : createRequire(import.meta.url)('electron');
if (!existsSync(exe)) throw new Error('not found: ' + exe);
const r = spawnSync(exe, packed ? [`--user-data-dir=${path.join(tmp, 'user')}`] : ['.', `--user-data-dir=${path.join(tmp, 'user')}`], {
  stdio: 'inherit', cwd: path.resolve('.'),
  env: { ...process.env, STUDIO_SMOKE: '1', STUDIO_SMOKE_OUT: path.join(tmp, 'shots'), STUDIO_WONDERVFX_DIR: path.join(tmp, 'wondervfx'), PIXELWEAVE_PROJECTS: path.join(tmp, 'projects') },
});
console.log('screenshots:', path.join(tmp, 'shots'));
process.exit(r.status ?? 1);
