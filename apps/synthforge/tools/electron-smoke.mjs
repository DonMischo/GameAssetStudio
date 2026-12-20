// Starts the Electron shell headless against dist/ and fails if the UI logs an error or does not load.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const electron = createRequire(import.meta.url)('electron');
const args = process.platform === 'linux' ? ['--no-sandbox', '.'] : ['.'];
const child = spawn(electron, args, { env: { ...process.env, SYNTHFORGE_SMOKE: '1' }, stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 1));
