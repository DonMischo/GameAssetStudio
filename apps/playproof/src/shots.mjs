// Shot list: read, check and normalise a PlayProof JSON file. Everything a shot does comes from this file.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const NAME = /^[A-Za-z0-9_-]{1,64}$/;
const METHOD = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_SECONDS = 600;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Reads a shot file. Relative `game` paths are resolved against the folder of the shot file. */
export function loadShots(file) {
  const abs = path.resolve(file);
  let data;
  try { data = JSON.parse(readFileSync(abs, 'utf8')); } catch (e) { throw new Error(`${abs}: ${e.message}`); }
  return parseShots(data, path.dirname(abs), abs);
}

export function parseShots(data, baseDir = process.cwd(), source = 'shots') {
  const fail = (msg) => { throw new Error(`${source}: ${msg}`); };
  if (!data || typeof data !== 'object' || !Array.isArray(data.shots) || data.shots.length === 0) fail('needs a non-empty "shots" array');
  const names = new Set();
  const shots = data.shots.map((raw, i) => normaliseShot(raw, i, names, fail));
  let window = null;
  if (data.window !== undefined) {
    if (!Array.isArray(data.window) || data.window.length !== 2 || !data.window.every((n) => Number.isInteger(n) && n >= 16 && n <= 8192)) fail('"window" must be [width, height]');
    window = data.window;
  }
  if (data.vsync !== undefined && typeof data.vsync !== 'boolean') fail('"vsync" must be true or false');
  const game = data.game === undefined ? null : (typeof data.game === 'string' && data.game ? path.resolve(baseDir, data.game) : fail('"game" must be a path'));
  return { game, window, vsync: data.vsync ?? null, shots };
}

function normaliseShot(raw, i, names, fail) {
  const where = `shot ${i + 1}`;
  if (!raw || typeof raw !== 'object') fail(`${where} is not an object`);
  if (typeof raw.name !== 'string' || !NAME.test(raw.name)) fail(`${where}: "name" must be 1-64 letters, digits, "_" or "-"`);
  const s = raw.name;
  if (names.has(s)) fail(`${where}: duplicate name ${s}`);
  names.add(s);
  const bad = (msg) => fail(`shot ${s}: ${msg}`);
  const shot = { name: s, scene: null, args: [], wait: { frames: 30, seconds: 0 }, calls: [], input: [], sample_seconds: 1, budget: null, timeout: null };

  if (raw.scene !== undefined) {
    if (typeof raw.scene !== 'string' || !raw.scene.startsWith('res://')) bad('"scene" must be a res:// path');
    shot.scene = raw.scene;
  }
  if (raw.args !== undefined) {
    if (!Array.isArray(raw.args) || !raw.args.every((a) => typeof a === 'string')) bad('"args" must be a list of strings');
    if (raw.args.some((a) => a.startsWith('--playproof-'))) bad('"args" may not use the --playproof- prefix');
    shot.args = raw.args;
  }
  if (raw.wait !== undefined) {
    const w = raw.wait;
    if (!w || typeof w !== 'object') bad('"wait" must be an object');
    if (w.frames !== undefined && (!Number.isInteger(w.frames) || w.frames < 0)) bad('"wait.frames" must be a whole number, 0 or more');
    if (w.seconds !== undefined && (!isNum(w.seconds) || w.seconds < 0 || w.seconds > MAX_SECONDS)) bad('"wait.seconds" must be 0 to 600');
    shot.wait = { frames: w.frames ?? 30, seconds: w.seconds ?? 0 };
  }
  if (raw.calls !== undefined) {
    if (!Array.isArray(raw.calls)) bad('"calls" must be a list');
    shot.calls = raw.calls.map((c) => {
      if (!c || typeof c.node !== 'string' || !c.node) bad('each call needs a "node" path');
      if (typeof c.method !== 'string' || !METHOD.test(c.method)) bad(`call on ${c.node}: "method" must be a plain method name`);
      if (c.args !== undefined && !Array.isArray(c.args)) bad(`call ${c.method}: "args" must be a list`);
      return { node: c.node, method: c.method, args: c.args ?? [] };
    });
  }
  if (raw.input !== undefined) {
    if (!Array.isArray(raw.input)) bad('"input" must be a list');
    shot.input = raw.input.map((e) => {
      if (!e || typeof e.action !== 'string' || !e.action) bad('each input needs an "action" name');
      const at = e.at ?? 0;
      const hold = e.hold ?? 0.1;
      if (!isNum(at) || at < 0 || at > MAX_SECONDS) bad(`input ${e.action}: "at" must be 0 to 600 seconds`);
      if (!isNum(hold) || hold < 0 || hold > MAX_SECONDS) bad(`input ${e.action}: "hold" must be 0 to 600 seconds (default 0.1, a tap)`);
      return { action: e.action, at, hold };
    });
  }
  if (raw.sample_seconds !== undefined) {
    if (!isNum(raw.sample_seconds) || raw.sample_seconds < 0 || raw.sample_seconds > MAX_SECONDS) bad('"sample_seconds" must be 0 to 600');
    shot.sample_seconds = raw.sample_seconds;
  }
  if (raw.budget !== undefined) {
    const b = raw.budget;
    if (!b || typeof b !== 'object') bad('"budget" must be an object');
    for (const k of ['p95_ms', 'worst_ms']) if (b[k] !== undefined && (!isNum(b[k]) || b[k] <= 0)) bad(`"budget.${k}" must be a positive number`);
    shot.budget = { ...(b.p95_ms !== undefined ? { p95_ms: b.p95_ms } : {}), ...(b.worst_ms !== undefined ? { worst_ms: b.worst_ms } : {}) };
  }
  if (raw.timeout !== undefined) {
    if (!isNum(raw.timeout) || raw.timeout <= 0 || raw.timeout > 3600) bad('"timeout" must be seconds, 1 to 3600');
    shot.timeout = raw.timeout;
  }
  return shot;
}
