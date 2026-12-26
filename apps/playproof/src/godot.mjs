// Godot process for one shot: finds the executable, builds the command line, runs it with a timeout, keeps the log.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The runner that Godot executes with --script. It lives in this tool's folder, never in the game. */
export const RUNNER = fileURLToPath(new URL('../godot/playproof_runner.gd', import.meta.url));
const MAX_LOG = 4 * 1024 * 1024;

/** Godot executable: the explicit value, else the GODOT environment variable, else `godot` on PATH. */
export function findGodot({ godot, env = process.env } = {}) {
  const exe = godot || env.GODOT || 'godot';
  if (/[\\/]/.test(exe) && !existsSync(exe)) throw new Error(`Godot not found at ${exe} (check --godot or the GODOT variable)`);
  return exe;
}

/** Runs a process without a shell. Resolves with its exit code and combined output; never rejects. */
export function runProcess(exe, argv, { cwd, timeoutMs = 120000 } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let timedOut = false;
    let child;
    try {
      child = spawn(exe, argv, { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false });
    } catch (e) {
      return resolve({ code: null, out, timedOut, error: e.message });
    }
    const add = (chunk) => { if (out.length < MAX_LOG) out += chunk.toString('utf8'); };
    child.stdout.on('data', add);
    child.stderr.on('data', add);
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: null, out, timedOut, error: e.code === 'ENOENT' ? `executable not found: ${exe}` : e.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out, timedOut, error: null });
    });
  });
}

/** First line of `godot --version`. Throws when Godot does not start. */
export async function godotVersion(exe, prefix = []) {
  const r = await runProcess(exe, [...prefix, '--version'], { timeoutMs: 60000 });
  if (r.error || r.code !== 0) throw new Error(`cannot run Godot (${exe}): ${r.error || `exit ${r.code}`}`);
  return r.out.split(/\r?\n/).find((l) => l.trim())?.trim() ?? 'unknown';
}

/**
 * The command line for one shot: the game as project, the runner as script, the window size, then the shot's own
 * user args after `--`. The runner reads the --playproof- options; the game reads everything else.
 */
export function shotArgv({ game, shotFile, out, window, vsync = null, userArgs = [], prefix = [] }) {
  const argv = [...prefix, '--path', game, '--script', RUNNER];
  if (window) argv.push('--resolution', `${window[0]}x${window[1]}`);
  if (vsync === false) argv.push('--disable-vsync');
  argv.push('--', `--playproof-shot=${shotFile}`, `--playproof-out=${out}`, ...userArgs);
  return argv;
}

/**
 * Engine errors and warnings in a Godot log. An error keeps the first res:// location near it, which is where the game
 * failed. The same error repeated (one per frame, say) is listed once with a count. Warnings are only counted.
 */
export function scriptErrors(text) {
  const lines = text.split(/\r?\n/);
  const errors = [];
  const seen = new Map();
  let warnings = 0;
  lines.forEach((line, i) => {
    const m = /^(SCRIPT ERROR|ERROR|WARNING):\s*(.*)$/.exec(line);
    if (!m) return;
    if (m[1] === 'WARNING') { warnings++; return; }
    let where = '';
    for (let j = i + 1; j < Math.min(lines.length, i + 4) && !where; j++) {
      const loc = /\((res:\/\/[^)]+)\)/.exec(lines[j]);
      if (loc) where = loc[1];
    }
    const message = m[2].trim();
    const key = `${m[1]}|${message}|${where}`;
    if (seen.has(key)) { seen.get(key).count++; return; }
    const entry = { level: m[1], message, where, count: 1 };
    seen.set(key, entry);
    errors.push(entry);
  });
  return { errors, warnings, total: [...seen.values()].reduce((n, e) => n + e.count, 0) };
}
