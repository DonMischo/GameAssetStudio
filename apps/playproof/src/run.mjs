// Runs a shot list: one Godot process per shot, then frame statistics, baseline comparison, budgets and the sheet.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadShots } from './shots.mjs';
import { findGodot, godotVersion, runProcess, scriptErrors, shotArgv } from './godot.mjs';
import { frameStats } from './stats.mjs';
import { compareImages, contactSheet } from './image.mjs';

export const DEFAULT_MAX_CHANGED = 0.001;
export const DEFAULT_PIXEL_TOLERANCE = 8;

/** A fresh folder per run, next to the shot file: playproof-out/<UTC time>. */
export function defaultOutDir(shotsFile) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '').replace('T', '-');
  return path.join(path.dirname(path.resolve(shotsFile)), 'playproof-out', stamp);
}

/** An empty .gdignore tells Godot not to import the folder, so pictures written beside a game stay plain files. */
function ignoreByGodot(dir) {
  const marker = path.join(dir, '.gdignore');
  if (!existsSync(marker)) writeFileSync(marker, '');
}

const hasFiles = (dir) => existsSync(dir) && readdirSync(dir).length > 0;
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round2 = (n) => (n == null ? null : Math.round(n * 100) / 100);

function checkNumber(name, v, min, max) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Error(`${name} must be a number from ${min} to ${max}`);
}

/**
 * Runs every shot in `shotsFile` (or only `only`). Options: game, godot, out, overwrite, baseline, updateBaseline,
 * maxChanged, pixelTolerance, budgetP95Ms, failOnErrors, onProgress(event), launcherArgs (tests only: arguments put in
 * front of the Godot arguments, to run a stand-in program).
 * Returns the report; it is also written to <out>/report.json.
 */
export async function runShots(opts) {
  const spec = loadShots(opts.shotsFile);
  const game = opts.game ? path.resolve(opts.game) : spec.game;
  if (!game) throw new Error('no game folder: pass --game, or set "game" in the shot file');
  if (!existsSync(path.join(game, 'project.godot'))) throw new Error(`${game} is not a Godot project (no project.godot)`);
  const maxChanged = opts.maxChanged ?? DEFAULT_MAX_CHANGED;
  const tolerance = opts.pixelTolerance ?? DEFAULT_PIXEL_TOLERANCE;
  checkNumber('maxChanged', maxChanged, 0, 1);
  checkNumber('pixelTolerance', tolerance, 0, 255);
  if (opts.budgetP95Ms !== undefined) checkNumber('budgetP95Ms', opts.budgetP95Ms, 0.001, 10000);

  let shots = spec.shots;
  if (opts.only?.length) {
    const wanted = new Set(opts.only);
    const unknown = [...wanted].filter((n) => !spec.shots.some((s) => s.name === n));
    if (unknown.length) throw new Error(`no shot named ${unknown.join(', ')} in ${opts.shotsFile}`);
    shots = spec.shots.filter((s) => wanted.has(s.name));
  }
  const exe = findGodot({ godot: opts.godot });
  const prefix = opts.launcherArgs ?? [];
  const version = await godotVersion(exe, prefix);

  const out = path.resolve(opts.out ?? defaultOutDir(opts.shotsFile));
  if (hasFiles(out) && !opts.overwrite) throw new Error(`${out} is not empty; pass overwrite, or another out folder`);
  const baseline = opts.baseline ? path.resolve(opts.baseline) : null;
  if (opts.updateBaseline) {
    if (!baseline) throw new Error('updateBaseline needs a baseline folder');
    const existing = shots.map((s) => path.join(baseline, `${s.name}.png`)).filter((p) => existsSync(p));
    if (existing.length && !opts.overwrite) throw new Error(`baseline already has ${existing.length} picture(s), e.g. ${existing[0]}; pass overwrite to replace them`);
  }
  mkdirSync(out, { recursive: true });
  mkdirSync(path.join(out, 'diff'), { recursive: true });
  ignoreByGodot(out);

  const notes = [];
  if (!existsSync(path.join(game, '.godot', 'global_script_class_cache.cfg'))) {
    notes.push('the game has no Godot cache (.godot/global_script_class_cache.cfg): open the project once in the Godot editor, or class_name scripts and imported resources will fail to load');
  }
  const records = [];
  for (let i = 0; i < shots.length; i++) {
    const shot = shots[i];
    opts.onProgress?.({ type: 'shot', name: shot.name, index: i, total: shots.length });
    records.push(await runOne(shot, { exe, prefix, game, out, spec, baseline, tolerance, maxChanged, opts }));
  }

  const sheetItems = records.map((r) => ({
    name: r.name,
    png: r.png ? readFileSync(r.png) : null,
    status: r.compare?.new ? 'new' : r.status,
  }));
  const sheetPath = path.join(out, 'sheet.png');
  if (sheetItems.length) writeFileSync(sheetPath, contactSheet(sheetItems, { columns: Math.min(4, sheetItems.length) }));
  const count = (s) => records.filter((r) => r.status === s).length;
  const report = {
    created: new Date().toISOString(),
    game,
    godot: exe,
    godot_version: version,
    shots_file: path.resolve(opts.shotsFile),
    out,
    baseline,
    summary: { total: records.length, pass: count('pass'), fail: count('fail'), error: count('error') },
    ok: records.every((r) => r.status === 'pass'),
    sheet: sheetItems.length ? sheetPath : null,
    notes,
    shots: records,
  };
  writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  return report;
}

async function runOne(shot, ctx) {
  const { exe, prefix, game, out, spec, baseline, tolerance, maxChanged, opts } = ctx;
  const shotFile = path.join(out, `${shot.name}.shot.json`);
  const runnerSpec = { name: shot.name, wait: shot.wait, calls: shot.calls, input: shot.input, sample_seconds: shot.sample_seconds };
  if (shot.scene) runnerSpec.scene = shot.scene;
  writeFileSync(shotFile, JSON.stringify(runnerSpec, null, 2));
  for (const old of [`${shot.name}.png`, `${shot.name}.result.json`, `${shot.name}.log`]) rmSync(path.join(out, old), { force: true });
  const timeoutSec = shot.timeout ?? 120;
  const started = Date.now();
  const run = await runProcess(exe, shotArgv({ game, shotFile, out, window: spec.window, vsync: spec.vsync, userArgs: shot.args, prefix }), { cwd: game, timeoutMs: timeoutSec * 1000 });
  const logPath = path.join(out, `${shot.name}.log`);
  writeFileSync(logPath, run.out);
  const resultPath = path.join(out, `${shot.name}.result.json`);
  const pngPath = path.join(out, `${shot.name}.png`);
  let result = null;
  if (existsSync(resultPath)) {
    try { result = JSON.parse(readFileSync(resultPath, 'utf8')); } catch { result = null; }
  }
  const hasPng = existsSync(pngPath);
  const problems = [...(result?.problems ?? [])];
  if (run.error) problems.push(run.error);
  if (run.timedOut) problems.push(`timed out after ${timeoutSec} s`);
  if (!result) problems.push('no result file: Godot did not finish the shot');
  if (run.code !== null && run.code !== 0 && !problems.length) problems.push(`Godot exited with code ${run.code}`);
  if (result && !hasPng && !result.image) problems.push('no picture was saved (a window is needed)');
  const { errors, warnings, total: errorCount } = scriptErrors(run.out);

  const frames = result ? frameStats(result.frame_ms) : null;
  const monitors = result ? {
    process_ms_avg: round2(mean(result.process_ms ?? [])),
    physics_ms_avg: round2(mean(result.physics_ms ?? [])),
    draw_calls_max: result.draw_calls_max ?? null,
    objects_max: result.objects_max ?? null,
    static_memory_mb: result.static_memory_mb ?? null,
  } : null;

  const budget = { ...(shot.budget ?? {}) };
  if (opts.budgetP95Ms !== undefined && budget.p95_ms === undefined) budget.p95_ms = opts.budgetP95Ms;
  const violations = [];
  if (frames) {
    if (budget.p95_ms !== undefined && frames.p95_ms > budget.p95_ms) violations.push(`p95 ${frames.p95_ms} ms is over the budget of ${budget.p95_ms} ms`);
    if (budget.worst_ms !== undefined && frames.worst_ms > budget.worst_ms) violations.push(`worst frame ${frames.worst_ms} ms is over the budget of ${budget.worst_ms} ms`);
  }

  const errored = problems.length > 0 || !hasPng;
  let compare = null;
  if (baseline && !errored) {
    const basePath = path.join(baseline, `${shot.name}.png`);
    if (!existsSync(basePath)) {
      compare = { new: true, note: 'no baseline picture yet' };
    } else {
      const r = compareImages(readFileSync(basePath), readFileSync(pngPath), { tolerance, maxShare: maxChanged, diff: true });
      if (r.diff) {
        const diffPath = path.join(out, 'diff', `${shot.name}.png`);
        writeFileSync(diffPath, r.diff);
        compare = { ...r, diff: undefined, diff_png: diffPath };
      } else {
        compare = { ...r, diff: undefined };
      }
    }
    if (opts.updateBaseline && !errored) {
      mkdirSync(baseline, { recursive: true });
      ignoreByGodot(baseline);
      copyFileSync(pngPath, path.join(baseline, `${shot.name}.png`));
    }
  }

  let status = 'pass';
  if (errored) status = 'error';
  else if ((compare && !compare.new && !compare.pass) || violations.length || (opts.failOnErrors && errors.length)) status = 'fail';

  return {
    name: shot.name,
    status,
    png: hasPng ? pngPath : null,
    log: logPath,
    shot_file: shotFile,
    seconds: round2((Date.now() - started) / 1000),
    frames,
    monitors,
    errors,
    error_count: errorCount,
    warnings,
    problems,
    budget_violations: violations,
    compare,
  };
}

/** Compares every PNG in `baseDir` with the picture of the same name in `curDir`. Pure picture work, no Godot. */
export function compareFolders(baseDir, curDir, { maxChanged = DEFAULT_MAX_CHANGED, pixelTolerance = DEFAULT_PIXEL_TOLERANCE } = {}) {
  const names = readdirSync(baseDir).filter((f) => f.toLowerCase().endsWith('.png')).sort();
  return names.map((file) => {
    const cur = path.join(curDir, file);
    if (!existsSync(cur)) return { name: file, pass: false, note: 'missing in the current folder' };
    const r = compareImages(readFileSync(path.join(baseDir, file)), readFileSync(cur), { tolerance: pixelTolerance, maxShare: maxChanged });
    return { name: file, ...r };
  });
}
