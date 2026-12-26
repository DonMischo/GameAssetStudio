#!/usr/bin/env node
// PlayProof MCP server (stdio, newline-delimited JSON-RPC). Node 20+.
//   { "mcpServers": { "playproof": { "command": "node", "args": ["<path>/src/mcp.mjs"] } } }
// Godot comes from the GODOT environment variable or PATH (no executable path in tool arguments).
// A run takes minutes: playproof_run starts it and returns a job id; playproof_status reports it.
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import readline from 'node:readline';
import { runShots } from './run.mjs';

const VERSION = '0.1.0';
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const abs = (p, what) => {
  if (typeof p !== 'string' || !isAbsolute(p)) throw new Error(`${what} must be an absolute path`);
  return resolve(p);
};
const jobs = new Map();
let running = null;

const RUN_PROPS = {
  shots: { type: 'string', description: 'Absolute path to the shot list JSON' },
  game: { type: 'string', description: 'Absolute path to the Godot project folder (default: "game" in the shot file)' },
  out: { type: 'string', description: 'Absolute output folder. Default: playproof-out/<time> next to the shot file' },
  overwrite: { type: 'boolean', description: 'Allow files in an existing out or baseline folder to be replaced' },
  only: { type: 'array', items: { type: 'string' }, description: 'Run only these shot names' },
  baseline: { type: 'string', description: 'Absolute folder of baseline pictures, <name>.png' },
  update_baseline: { type: 'boolean', description: 'Copy the new pictures into the baseline folder (needs baseline; overwrite if they exist)' },
  max_changed: { type: 'number', description: 'Largest share of changed pixels that passes, 0 to 1 (default 0.001)' },
  pixel_tolerance: { type: 'number', description: 'Per-channel difference, 0 to 255, that counts as a changed pixel (default 8)' },
  budget_p95_ms: { type: 'number', description: 'Frame-time budget for shots that set none' },
  fail_on_errors: { type: 'boolean', description: 'A shot whose log has ERROR lines fails' },
};

const TOOLS = [
  { name: 'playproof_run', description: 'Start a screenshot and frame-time run of a shot list against a Godot 4 game. Each shot opens the game in a window, so the run takes minutes. Returns a job id: poll playproof_status. Nothing is written into the game folder.',
    inputSchema: obj(RUN_PROPS, ['shots']),
    run: (a) => startJob(a) },
  { name: 'playproof_status', description: 'State of a run: running (with the shot in progress), done (with the per-shot results and status counts) or failed (with the reason).',
    inputSchema: obj({ job: { type: 'string', description: 'Job id from playproof_run' } }, ['job']),
    run: async (a) => jobStatus(a.job) },
  { name: 'playproof_view', description: 'Show a picture of a finished run: the shot as it was taken, its diff against the baseline (changed pixels in magenta), or the contact sheet of all shots. Returns the image so it can be looked at.',
    inputSchema: obj({ job: { type: 'string' }, shot: { type: 'string', description: 'A shot name (not needed for kind sheet)' }, kind: { type: 'string', enum: ['shot', 'diff', 'sheet'], description: 'Default shot' } }, ['job']),
    run: async (a) => viewImage(a.job, a.shot, a.kind ?? 'shot') },
];

function options(a) {
  const shotsFile = abs(a.shots, 'shots');
  if (!shotsFile.toLowerCase().endsWith('.json')) throw new Error('shots must be a .json file');
  const num = (v, name) => {
    if (v === undefined) return undefined;
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${name} must be a number`);
    return v;
  };
  const only = a.only === undefined ? undefined : (Array.isArray(a.only) && a.only.every((s) => typeof s === 'string') ? a.only : (() => { throw new Error('only must be a list of shot names'); })());
  return {
    shotsFile,
    game: a.game === undefined ? undefined : abs(a.game, 'game'),
    out: a.out === undefined ? undefined : abs(a.out, 'out'),
    overwrite: a.overwrite === true,
    only,
    baseline: a.baseline === undefined ? undefined : abs(a.baseline, 'baseline'),
    updateBaseline: a.update_baseline === true,
    maxChanged: num(a.max_changed, 'max_changed'),
    pixelTolerance: num(a.pixel_tolerance, 'pixel_tolerance'),
    budgetP95Ms: num(a.budget_p95_ms, 'budget_p95_ms'),
    failOnErrors: a.fail_on_errors === true,
  };
}

function startJob(a) {
  const opts = options(a);
  if (opts.updateBaseline && !opts.baseline) throw new Error('update_baseline needs baseline');
  if (running) throw new Error(`job ${running} is still running; one run at a time (poll playproof_status)`);
  const id = `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const job = { id, state: 'running', progress: null, report: null, error: null, started: new Date().toISOString() };
  jobs.set(id, job);
  running = id;
  runShots({ ...opts, onProgress: (e) => { job.progress = { shot: e.name, index: e.index + 1, total: e.total }; } })
    .then((report) => { job.report = report; job.state = 'done'; })
    .catch((e) => { job.error = e.message; job.state = 'failed'; })
    .finally(() => { if (running === id) running = null; });
  return { job: id, state: 'running', shots: opts.shotsFile, note: 'poll playproof_status with this job id' };
}

function getJob(id) {
  const job = jobs.get(String(id));
  if (!job) throw new Error(`no job ${id}`);
  return job;
}

function jobStatus(id) {
  const job = getJob(id);
  if (job.state === 'running') return { job: job.id, state: 'running', started: job.started, progress: job.progress };
  if (job.state === 'failed') return { job: job.id, state: 'failed', error: job.error };
  const r = job.report;
  return {
    job: job.id,
    state: 'done',
    ok: r.ok,
    summary: r.summary,
    godot_version: r.godot_version,
    out: r.out,
    report: join(r.out, 'report.json'),
    shots: r.shots.map((s) => ({
      name: s.name,
      status: s.status,
      p95_ms: s.frames?.p95_ms ?? null,
      changed_share: s.compare?.changed_share ?? null,
      compare: s.compare ? (s.compare.new ? 'new' : s.compare.pass ? 'pass' : 'fail') : null,
      errors: s.errors.map((e) => `${e.level}: ${e.message}${e.where ? ` (${e.where})` : ''}${e.count > 1 ? ` x${e.count}` : ''}`),
      error_count: s.error_count,
      problems: [...s.problems, ...s.budget_violations],
    })),
  };
}

function viewImage(id, shot, kind) {
  const job = getJob(id);
  if (job.state !== 'done') throw new Error(`job ${job.id} is ${job.state}; pictures exist when it is done`);
  const { out, shots } = job.report;
  if (kind === 'sheet') {
    const sheet = join(out, 'sheet.png');
    if (!existsSync(sheet)) throw new Error(`no sheet in job ${job.id}`);
    return { __image: readFileSync(sheet).toString('base64') };
  }
  if (!['shot', 'diff'].includes(kind)) throw new Error('kind must be shot, diff or sheet');
  const s = shots.find((x) => x.name === String(shot));
  if (!s) throw new Error(`no shot ${shot} in job ${job.id}`);
  const file = kind === 'diff' ? s.compare?.diff_png : s.png;
  if (!file || !existsSync(file)) throw new Error(`no ${kind} picture for ${shot} in job ${job.id}${kind === 'diff' ? ' (diff exists only when a baseline was compared)' : ''}`);
  return { __image: readFileSync(file).toString('base64') };
}

const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
async function handle({ id, method, params }) {
  const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result });
  const error = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize': return reply({
      protocolVersion: params?.protocolVersion || '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'playproof', version: VERSION },
      instructions: 'PlayProof checks a Godot 4 game: each shot in a list opens the game in a window, presses actions, saves a picture and samples frame times, then compares pictures with a saved baseline. playproof_run starts a run and returns a job id, playproof_status reports it, playproof_view shows a picture. Godot must be on PATH or in GODOT. The runner never writes into the game folder, though Godot creates its .godot cache folder there.',
    });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS.map(({ run, ...t }) => t) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return error(-32602, `Unknown tool ${params?.name}`);
      try {
        const out = await tool.run(params.arguments ?? {});
        return reply(out?.__image ? { content: [{ type: 'image', data: out.__image, mimeType: 'image/png' }] } : { content: [{ type: 'text', text: JSON.stringify(out, null, 1) }] });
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
rl.on('line', (l) => {
  if (!l.trim()) return;
  let m;
  try { m = JSON.parse(l); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  void handle(m);
});
rl.on('close', () => process.exit(0));
