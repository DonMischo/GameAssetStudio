#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createComfy, DEFAULT_URL } from './comfy.mjs';
import { loadPreset, builtinPreset } from './preset.mjs';
import { renderRun, parseJobs } from './run.mjs';
import { readManifest, readPicks, setPick, exists } from './store.mjs';
import { finishRun, checkFinishOptions } from './finish.mjs';
import { createPickServer } from './pick.mjs';
import { decodePng } from './image.mjs';
import { contactSheet, paginate } from './sheet.mjs';

const usage = `dreamweave: batch game-art on a local ComfyUI (default ${DEFAULT_URL}, or DREAMWEAVE_COMFY_URL)

  dreamweave info [--url URL]
      ComfyUI up? checkpoints, LoRAs, samplers, queue.
  dreamweave run <jobs.json> <outDir> [--preset preset.json] [--seeds N] [--refresh-stale] [--inflight N] [--url URL]
      Renders every job x seeds into outDir as <name>_<k>.png plus manifest.json. Rerun = render only what is missing.
  dreamweave status <outDir>
  dreamweave pick <outDir> [--port N]
      Serves the pick page on 127.0.0.1 until Ctrl+C. Picks are saved to picks.json.
  dreamweave mark <outDir> <id>... (--pick | --reject | --clear)
  dreamweave sheet <outDir> [--page N] [--per-page N] [--picked] [--out file.png]
      Numbered contact sheet PNG (green = picked, red = rejected) and its legend.
  dreamweave finish <outDir> <destDir> [--ids a,b] [--cut auto|flood|ink|off] [--bg auto|#rrggbb]
      [--tolerance N] [--feather N] [--no-trim] [--pad N] [--width N] [--height N] [--fit contain|stretch]
      [--resample smooth|nearest] [--overwrite]
      Picked images -> destDir/<name>.png (cut-out, trim, resize).
`;

const BOOL = new Set(['refresh-stale', 'picked', 'pick', 'reject', 'clear', 'no-trim', 'overwrite', 'help']);

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { pos.push(...argv.slice(i + 1)); break; }
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (BOOL.has(k)) flags[k] = true;
      else {
        const val = v ?? argv[++i];
        if (val === undefined) throw new Error(`--${k} needs a value`);
        flags[k] = val;
      }
    } else pos.push(a);
  }
  return { pos, flags };
}

const num = (v, name) => {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`--${name} must be a number`);
  return n;
};

function comfyOf(flags) {
  return createComfy({ url: flags.url ?? process.env.DREAMWEAVE_COMFY_URL ?? DEFAULT_URL });
}

async function cmdInfo(flags) {
  console.log(JSON.stringify(await comfyOf(flags).info(), null, 1));
}

async function cmdRun([jobsFile, out], flags) {
  if (!jobsFile || !out) throw new Error('run needs <jobs.json> <outDir>');
  const jobs = parseJobs(JSON.parse(await readFile(jobsFile, 'utf8')));
  const preset = flags.preset ? await loadPreset(flags.preset) : builtinPreset();
  const comfy = comfyOf(flags);
  const controller = new AbortController();
  const onInt = () => { console.error('stopping after the current image (removing unstarted prompts)...'); controller.abort(); };
  process.once('SIGINT', onInt);
  const seeds = flags.seeds ? num(flags.seeds, 'seeds') : 1;
  const summary = await renderRun({
    comfy, preset, jobs, dir: path.resolve(out), seeds,
    refreshStale: flags['refresh-stale'] === true,
    inflight: flags.inflight ? num(flags.inflight, 'inflight') : 2,
    signal: controller.signal,
    log: (line) => console.error(line),
  });
  for (const w of summary.warnings) console.error(`note: ${w}`);
  for (const s of summary.stale) console.error(`stale, left alone: ${s.id}: ${s.reason}`);
  console.log(JSON.stringify({ ...summary, failed: summary.failed.length, stale: summary.stale.length }, null, 1));
  if (summary.failed.length) process.exitCode = 2;
  if (summary.cancelled) process.exitCode = 130;
}

async function cmdStatus([out]) {
  const m = await readManifest(path.resolve(out));
  if (!m) throw new Error(`${out} has no manifest.json`);
  const items = Object.values(m.items);
  const picks = await readPicks(path.resolve(out));
  const count = (f) => items.filter(f).length;
  console.log(JSON.stringify({
    preset: m.preset,
    images: { done: count((i) => i.status === 'done'), failed: count((i) => i.status === 'failed'), total: items.length },
    picked: count((i) => picks[i.id] === 'pick'),
    rejected: count((i) => picks[i.id] === 'reject'),
  }, null, 1));
}

async function cmdPick([out], flags) {
  const ps = createPickServer({ dir: path.resolve(out) });
  const { url } = await ps.start(flags.port ? num(flags.port, 'port') : 0);
  console.log(`pick page: ${url}  (Ctrl+C to stop)`);
  process.on('SIGINT', async () => { await ps.close(); process.exit(0); });
  await new Promise(() => {});
}

async function cmdMark([out, ...ids], flags) {
  if (!ids.length) throw new Error('mark needs at least one id');
  const value = flags.pick ? 'pick' : flags.reject ? 'reject' : flags.clear ? null : undefined;
  if (value === undefined) throw new Error('mark needs --pick, --reject or --clear');
  for (const id of ids) await setPick(path.resolve(out), id, value);
  console.log(`${ids.length} marked ${value ?? 'cleared'}`);
}

async function cmdSheet([out], flags) {
  const dir = path.resolve(out);
  const m = await readManifest(dir);
  if (!m) throw new Error(`${out} has no manifest.json`);
  const picks = await readPicks(dir);
  const all = Object.values(m.items).map((it, i) => ({ it, n: i + 1 })).filter(({ it }) => !flags.picked || picks[it.id] === 'pick');
  if (!all.length) throw new Error('nothing to show');
  const { items, page, pages } = paginate(all, flags.page ? num(flags.page, 'page') : 1, flags['per-page'] ? num(flags['per-page'], 'per-page') : 24);
  const entries = [];
  for (const { it, n } of items) {
    const file = path.join(dir, it.file);
    const img = it.status === 'done' && (await exists(file)) ? decodePng(await readFile(file)) : null;
    entries.push({ label: String(n), img, border: picks[it.id] ?? null });
  }
  const target = flags.out ? path.resolve(flags.out) : path.join(dir, `contact-sheet-${page}.png`);
  await writeFile(target, contactSheet(entries, { cols: 6, cell: 200 }));
  console.log(`page ${page} of ${pages}: ${target}`);
  for (const { it, n } of items) console.log(`${n}  ${it.id}  seed ${it.seed}  ${picks[it.id] ?? '-'}  ${it.status}`);
}

async function cmdFinish([out, dest], flags) {
  if (!out || !dest) throw new Error('finish needs <outDir> <destDir>');
  const options = {};
  if (flags.cut) options.cut = flags.cut;
  if (flags.bg) options.bg = flags.bg;
  if (flags.tolerance) options.tolerance = num(flags.tolerance, 'tolerance');
  if (flags.feather) options.feather = num(flags.feather, 'feather');
  if (flags['no-trim']) options.trim = false;
  if (flags.pad) options.pad = num(flags.pad, 'pad');
  if (flags.width) options.width = num(flags.width, 'width');
  if (flags.height) options.height = num(flags.height, 'height');
  if (flags.fit) options.fit = flags.fit;
  if (flags.resample) options.resample = flags.resample;
  const ids = flags.ids ? flags.ids.split(',').map((s) => s.trim()).filter(Boolean) : null;
  const results = await finishRun({
    dir: path.resolve(out), dest: path.resolve(dest), ids, options: checkFinishOptions(options), overwrite: flags.overwrite === true,
  });
  for (const r of results) console.log(`${r.file}  ${r.width}x${r.height}  ${r.notes.join('; ')}`);
}

const commands = {
  info: cmdInfo, run: cmdRun, status: cmdStatus, pick: cmdPick, mark: cmdMark, sheet: cmdSheet, finish: cmdFinish,
};

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') { console.log(usage); return; }
  const fn = commands[cmd];
  if (!fn) { console.error(`unknown command: ${cmd}\n`); console.error(usage); process.exitCode = 1; return; }
  const { pos, flags } = parseArgs(rest);
  if (flags.help) { console.log(usage); return; }
  await fn(pos, flags);
}

main().catch((e) => {
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
});
