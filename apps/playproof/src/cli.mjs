#!/usr/bin/env node
// PlayProof command line. Exit codes: 0 all checks pass, 1 a check failed, 2 usage or setup error.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runShots, compareFolders, DEFAULT_MAX_CHANGED, DEFAULT_PIXEL_TOLERANCE } from './run.mjs';

const HELP = `playproof: screenshots and frame times for Godot 4 games, checked against a saved baseline

  playproof run <shots.json> [options]
      Runs each shot in its own Godot window, saves <name>.png, frame-time statistics, the log and a contact sheet.
      --game DIR              the Godot project (default: "game" in the shot file, relative to it)
      --godot EXE             Godot executable (default: env GODOT, else "godot" on PATH)
      --out DIR               output folder (default: playproof-out/<UTC time> next to the shot file)
      --only a,b              run only these shots
      --baseline DIR          compare each picture with DIR/<name>.png
      --update-baseline       copy the new pictures into the baseline folder (needs --baseline)
      --overwrite             allow replacing files in an existing out or baseline folder
      --max-changed F         largest changed share of pixels that still passes (default ${DEFAULT_MAX_CHANGED})
      --pixel-tolerance N     per-channel difference (0-255) that counts as changed (default ${DEFAULT_PIXEL_TOLERANCE})
      --budget-p95-ms N       frame-time budget for shots that do not set their own
      --fail-on-errors        a shot whose log has ERROR lines fails
      --json                  print the report as JSON

  playproof compare <baseline-dir> <current-dir> [--max-changed F] [--pixel-tolerance N] [--json]
      Compares two folders of pictures by name. No Godot needed.

  playproof mcp                 start the MCP server on stdio (same as the playproof-mcp command)

Godot needs a window: do not pass --headless. Nothing is written into the game folder by the runner.
`;

function parse(argv) {
  const flags = {};
  const pos = [];
  const valued = new Set(['game', 'godot', 'out', 'only', 'baseline', 'max-changed', 'pixel-tolerance', 'budget-p95-ms']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const key = a.slice(2);
    if (valued.has(key)) {
      if (i + 1 >= argv.length) throw new Error(`--${key} needs a value`);
      flags[key] = argv[++i];
    } else {
      flags[key] = true;
    }
  }
  return { flags, pos };
}

const num = (v, name) => {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`--${name} must be a number`);
  return n;
};

function printRun(report) {
  const lines = [`PlayProof  ${report.godot_version}  game ${report.game}`];
  for (const s of report.shots) {
    const f = s.frames ? `frames ${s.frames.frames}  p95 ${s.frames.p95_ms} ms  worst ${s.frames.worst_ms} ms` : 'no frames';
    const c = s.compare ? (s.compare.new ? '  new (no baseline)' : s.compare.size_match === false ? '  size differs' : `  changed ${(s.compare.changed_share * 100).toFixed(3)}%`) : '';
    const e = s.error_count ? `  errors ${s.error_count}` : '';
    lines.push(`  ${s.status.padEnd(5)} ${s.name.padEnd(24)} ${f}${c}${e}`);
    for (const p of [...s.problems, ...s.budget_violations]) lines.push(`        ${p}`);
    for (const err of s.errors.slice(0, 5)) lines.push(`        ${err.level}: ${err.message}${err.where ? ` (${err.where})` : ''}${err.count > 1 ? ` x${err.count}` : ''}`);
  }
  for (const note of report.notes) lines.push(`note: ${note}`);
  lines.push(`${report.summary.pass} pass, ${report.summary.fail} fail, ${report.summary.error} error of ${report.summary.total}`);
  lines.push(`out: ${report.out}${report.sheet ? `\nsheet: ${report.sheet}` : ''}`);
  return lines.join('\n');
}

export async function main(argv) {
  const { flags, pos } = parse(argv);
  if (flags.help || (!pos.length && !flags.help)) { process.stdout.write(HELP); return flags.help ? 0 : 2; }
  const [cmd, ...rest] = pos;
  if (cmd === 'mcp') {
    await import('./mcp.mjs');
    return null;
  }
  if (cmd === 'run') {
    if (!rest[0]) throw new Error('run needs a shot file');
    const report = await runShots({
      shotsFile: rest[0],
      game: flags.game, godot: flags.godot, out: flags.out, overwrite: !!flags.overwrite,
      only: flags.only ? String(flags.only).split(',').map((s) => s.trim()).filter(Boolean) : undefined,
      baseline: flags.baseline, updateBaseline: !!flags['update-baseline'],
      maxChanged: num(flags['max-changed'], 'max-changed'), pixelTolerance: num(flags['pixel-tolerance'], 'pixel-tolerance'),
      budgetP95Ms: num(flags['budget-p95-ms'], 'budget-p95-ms'), failOnErrors: !!flags['fail-on-errors'],
      onProgress: flags.json ? undefined : (e) => process.stderr.write(`  [${e.index + 1}/${e.total}] ${e.name}\n`),
    });
    process.stdout.write(flags.json ? JSON.stringify(report, null, 2) + '\n' : printRun(report) + '\n');
    return report.ok ? 0 : 1;
  }
  if (cmd === 'compare') {
    if (!rest[0] || !rest[1]) throw new Error('compare needs a baseline folder and a current folder');
    const rows = compareFolders(path.resolve(rest[0]), path.resolve(rest[1]), {
      maxChanged: num(flags['max-changed'], 'max-changed') ?? DEFAULT_MAX_CHANGED,
      pixelTolerance: num(flags['pixel-tolerance'], 'pixel-tolerance') ?? DEFAULT_PIXEL_TOLERANCE,
    });
    if (flags.json) process.stdout.write(JSON.stringify(rows.map(({ name, pass, changed_share, note, size_match }) => ({ name, pass, changed_share, note, size_match })), null, 2) + '\n');
    else for (const r of rows) process.stdout.write(`${r.pass ? 'pass' : 'fail'}  ${r.name}  ${r.note ?? (r.size_match === false ? 'size differs' : `changed ${(r.changed_share * 100).toFixed(3)}%`)}\n`);
    return rows.every((r) => r.pass) ? 0 : 1;
  }
  throw new Error(`unknown command ${cmd}. Try --help`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main(process.argv.slice(2)).then((code) => { if (code !== null) process.exitCode = code; }, (e) => {
    process.stderr.write(`playproof: ${e.message}\n`);
    process.exitCode = 2;
  });
}
