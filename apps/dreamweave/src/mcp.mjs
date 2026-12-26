#!/usr/bin/env node
// dreamweave MCP server (stdio, newline-delimited JSON-RPC, Node 20+).
//   { "mcpServers": { "dreamweave": { "command": "node", "args": ["<path>/src/mcp.mjs"] } } }
// Env: DREAMWEAVE_COMFY_URL (default http://127.0.0.1:8188). Runs go in the background: dreamweave_run returns at once,
// dreamweave_status reports progress. Runs are identified by their absolute folder, so status works after a restart too.
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import readline from 'node:readline';
import { createComfy, DEFAULT_URL } from './comfy.mjs';
import { loadPreset, builtinPreset, resolvePreset } from './preset.mjs';
import { renderRun, parseJobs, planItems } from './run.mjs';
import { readManifest, readPicks, setPick, exists, writeFileAtomic } from './store.mjs';
import { finishRun, checkFinishOptions } from './finish.mjs';
import { createPickServer } from './pick.mjs';
import { decodePng } from './image.mjs';
import { contactSheet, paginate } from './sheet.mjs';

const VERSION = '0.1.0';
const DEFAULT = process.env.DREAMWEAVE_COMFY_URL || DEFAULT_URL;
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const abs = (p, what) => {
  if (typeof p !== 'string' || !isAbsolute(p)) throw new Error(`${what} must be an absolute path`);
  return p;
};
const pickSchema = { type: 'string', enum: ['pick', 'reject'] };
const FINISH_SCHEMA = obj({
  cut: { type: 'string', enum: ['auto', 'flood', 'ink', 'off'], description: 'auto: cut out only if the image has no transparency yet' },
  bg: { type: 'string', description: 'auto, or the paper colour as #rrggbb' },
  tolerance: { type: 'number', description: 'flood: colour distance that still counts as background (default 48)' },
  feather: { type: 'number', description: 'flood: soft edge width (default 24)' },
  trim: { type: 'boolean', description: 'crop to the visible part (default true)' },
  pad: { type: 'integer', description: 'pixels kept around the trimmed image (default 2)' },
  width: { type: 'integer' },
  height: { type: 'integer' },
  fit: { type: 'string', enum: ['contain', 'stretch'] },
  resample: { type: 'string', enum: ['smooth', 'nearest'] },
});

const TOOLS = [
  {
    name: 'dreamweave_info',
    description: 'Check the ComfyUI server: is it up, which checkpoints, LoRAs, samplers and schedulers it has, and how busy its queue is.',
    inputSchema: obj({ url: { type: 'string', description: 'ComfyUI URL (default: DREAMWEAVE_COMFY_URL or http://127.0.0.1:8188)' } }),
    run: async (a) => createComfy({ url: a.url ?? DEFAULT }).info(),
  },
  {
    name: 'dreamweave_run',
    description: 'Start a batch render in the background: every job x seeds becomes <name>_<k>.png in the folder, with manifest.json. '
      + 'Resumable: rerunning renders only what is missing. Returns at once; poll dreamweave_status. Pass exactly one of items or jobs.',
    inputSchema: obj({
      out: { type: 'string', description: 'Absolute folder for the images and manifest' },
      items: { type: 'array', description: 'Inline job list: [{name, prompt, negative?, seeds?, seed_start?, width?, height?, steps?, cfg?, finish?}]' },
      jobs: { type: 'string', description: 'Absolute path to a job list JSON file (same format)' },
      preset: { type: 'string', description: 'Absolute path to a preset JSON file (default: built-in generic preset)' },
      seeds: { type: 'integer', description: 'Seeds per item when an item does not set its own (default 1)' },
      refresh_stale: { type: 'boolean', description: 'Re-render images whose settings changed since they were made' },
      url: { type: 'string', description: 'ComfyUI URL' },
    }, ['out']),
    run: async (a) => startRun(a),
  },
  {
    name: 'dreamweave_status',
    description: 'Progress of a run folder: state, counts of done / failed / picked / rejected images, last error. cancel: true stops after the current image and removes this run\'s own unstarted prompts from the ComfyUI queue.',
    inputSchema: obj({ out: { type: 'string' }, cancel: { type: 'boolean' } }, ['out']),
    run: async (a) => runStatus(abs(a.out, 'out'), a.cancel === true),
  },
  {
    name: 'dreamweave_pick',
    description: 'Set pick / reject / clear per image (marks), and/or open the local pick page (page: true, returns its URL; it stays on 127.0.0.1 until this server exits).',
    inputSchema: obj({
      out: { type: 'string' },
      marks: {
        type: 'array',
        items: obj({ id: { type: 'string' }, pick: { anyOf: [pickSchema, { type: 'null' }] } }, ['id', 'pick']),
      },
      page: { type: 'boolean' },
    }, ['out']),
    run: async (a) => pickTool(abs(a.out, 'out'), a),
  },
  {
    name: 'dreamweave_contact_sheet',
    description: 'A numbered contact sheet PNG of the run (green border = picked, red = rejected), with a legend of number, image id, seed and pick. Paginated.',
    inputSchema: obj({
      out: { type: 'string' },
      page: { type: 'integer', description: 'page number, from 1 (default 1)' },
      picked_only: { type: 'boolean' },
      per_page: { type: 'integer', description: '1-48 (default 24)' },
    }, ['out']),
    run: async (a) => sheetTool(abs(a.out, 'out'), a),
  },
  {
    name: 'dreamweave_finish',
    description: 'Write the picked images (or the given ids) to dest as <name>.png: background cut-out, trim, resize. Existing files are refused unless overwrite: true.',
    inputSchema: obj({
      out: { type: 'string', description: 'Run folder' },
      dest: { type: 'string', description: 'Absolute folder for the finished PNGs' },
      ids: { type: 'array', items: { type: 'string' } },
      options: FINISH_SCHEMA,
      overwrite: { type: 'boolean' },
    }, ['out', 'dest']),
    run: async (a) => finishRun({
      dir: abs(a.out, 'out'),
      dest: abs(a.dest, 'dest'),
      ids: Array.isArray(a.ids) ? a.ids.map(String) : null,
      options: checkFinishOptions(a.options ?? {}),
      overwrite: a.overwrite === true,
    }),
  },
];

// ---------------------------------------------------------------- runs (in this process)
const runs = new Map(); // folder -> { state, progress, summary, error, controller, startedAt }
const pickServers = new Map(); // folder -> { url }

async function startRun(a) {
  const dir = abs(a.out, 'out');
  if (runs.get(dir)?.state === 'running') throw new Error(`a run is already going in ${dir}: wait for it or cancel it`);
  if (Boolean(a.items) === Boolean(a.jobs)) throw new Error('pass exactly one of items (inline list) or jobs (path to a JSON file)');
  const jobs = parseJobs(a.items ?? JSON.parse(await readFile(abs(a.jobs, 'jobs'), 'utf8')));
  const preset = a.preset ? await loadPreset(abs(a.preset, 'preset')) : builtinPreset();
  const comfy = createComfy({ url: a.url ?? DEFAULT });
  const seeds = a.seeds ?? 1;
  const resolved = await resolvePreset(preset, comfy); // preflight: fails now, not later in the background
  const total = planItems(jobs, resolved, { seeds }).length;
  const entry = { state: 'running', dir, startedAt: new Date().toISOString(), progress: null, summary: null, error: null, controller: new AbortController() };
  runs.set(dir, entry);
  renderRun({
    comfy, preset, jobs, dir, seeds, refreshStale: a.refresh_stale === true, signal: entry.controller.signal,
    onProgress: (p) => { entry.progress = p; },
  }).then((summary) => {
    entry.summary = summary;
    entry.state = summary.cancelled ? 'cancelled' : 'done';
  }, (err) => {
    entry.error = String(err?.message ?? err).slice(0, 1000);
    entry.state = 'failed';
  });
  return { state: 'running', out: dir, total, notes: resolved.notes };
}

async function runStatus(dir, cancel) {
  const entry = runs.get(dir);
  if (cancel && entry?.state === 'running') entry.controller.abort();
  const m = await readManifest(dir);
  const picks = await readPicks(dir);
  const items = Object.values(m?.items ?? {});
  const vals = Object.values(picks);
  return {
    out: dir,
    state: entry?.state ?? (m ? 'idle' : 'no run'),
    progress: entry?.state === 'running' ? entry.progress : null,
    error: entry?.error ?? null,
    images: { done: items.filter((i) => i.status === 'done').length, failed: items.filter((i) => i.status === 'failed').length, total: items.length },
    picks: { picked: vals.filter((v) => v === 'pick').length, rejected: vals.filter((v) => v === 'reject').length },
    last_summary: entry?.summary ? { rendered: entry.summary.rendered, skipped: entry.summary.skipped, failed: entry.summary.failed, stale: entry.summary.stale, warnings: entry.summary.warnings } : null,
  };
}

async function pickTool(dir, a) {
  for (const mk of a.marks ?? []) {
    if (!mk || typeof mk.id !== 'string') throw new Error('each mark needs an id');
    await setPick(dir, mk.id, mk.pick ?? null);
  }
  const m = await readManifest(dir);
  if (!m) throw new Error(`${dir} has no manifest.json`);
  const picks = await readPicks(dir);
  const out = { items: Object.values(m.items).map((it) => ({ id: it.id, status: it.status, seed: it.seed, pick: picks[it.id] ?? null })) };
  if (a.page) {
    if (!pickServers.has(dir)) {
      const ps = createPickServer({ dir });
      const { url } = await ps.start(0);
      pickServers.set(dir, { url, close: ps.close });
    }
    out.url = pickServers.get(dir).url;
  }
  return out;
}

async function sheetTool(dir, a) {
  const m = await readManifest(dir);
  if (!m) throw new Error(`${dir} has no manifest.json`);
  const picks = await readPicks(dir);
  const all = Object.values(m.items).map((it, i) => ({ it, n: i + 1 })).filter(({ it }) => !a.picked_only || picks[it.id] === 'pick');
  if (!all.length) throw new Error('nothing to show');
  const perPage = a.per_page ?? 24;
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > 48) throw new Error('per_page must be 1-48');
  const { items, page, pages } = paginate(all, a.page ?? 1, perPage);
  const entries = [];
  for (const { it, n } of items) {
    const img = it.status === 'done' && (await exists(join(dir, it.file)))
      ? decodePng(await readFile(join(dir, it.file))) : null;
    entries.push({ label: String(n), img, border: picks[it.id] ?? null });
  }
  const png = contactSheet(entries, { cols: 6, cell: 200 });
  const file = join(dir, `contact-sheet-${page}.png`);
  await writeFileAtomic(file, png);
  const legend = items.map(({ it, n }) => `${n}  ${it.id}  seed ${it.seed}  ${picks[it.id] ?? '-'}  ${it.status}`).join('\n');
  return { __image: png.toString('base64'), text: `page ${page} of ${pages}, saved to ${file}\n${legend}` };
}

// ---------------------------------------------------------------- stdio JSON-RPC
const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
async function handle({ id, method, params }) {
  const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result });
  const error = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: params?.protocolVersion || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'dreamweave', version: VERSION },
        instructions: 'dreamweave: batch game-art on a local ComfyUI. info (is it up?), run (background, returns at once), status (poll), '
          + 'pick (marks or the local pick page), contact_sheet (look at a run), finish (cut out, trim, resize picked images under their names).',
      });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS.map(({ run, ...t }) => t) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return error(-32602, `Unknown tool ${params?.name}`);
      try {
        const out = await tool.run(params.arguments ?? {});
        if (out?.__image) {
          return reply({
            content: [
              { type: 'text', text: out.text },
              { type: 'image', data: out.__image, mimeType: 'image/png' },
            ],
          });
        }
        return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 1) }] });
      } catch (e) {
        return reply({ isError: true, content: [{ type: 'text', text: String(e?.message ?? e) }] });
      }
    }
    default:
      if (method?.startsWith('notifications/')) return;
      return error(-32601, `Method not found: ${method}`);
  }
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let m;
  try { m = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  void handle(m);
});
rl.on('close', () => {
  for (const r of runs.values()) if (r.state === 'running') r.controller.abort();
  for (const p of pickServers.values()) p.close().catch(() => {});
  // give an aborted run a moment to remove its own unstarted prompts from the ComfyUI queue
  setTimeout(() => process.exit(0), 2000).unref();
  if (![...runs.values()].some((r) => r.state === 'running')) process.exit(0);
});
