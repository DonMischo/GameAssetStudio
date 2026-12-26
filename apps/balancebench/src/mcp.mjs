#!/usr/bin/env node
// balancebench MCP server (stdio, newline-delimited JSON-RPC, Node 20+). Same handshake as PaletteKit.
//   { "mcpServers": { "balancebench": { "command": "node", "args": ["<path>/src/mcp.mjs"] } } }
// The server never imports a model module: models come inline as JSON or from an absolute .json path.
// Every call is bounded (runs, ticks, total work, samples and a wall-clock deadline), so it returns in seconds.
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { isAbsolute, extname, resolve } from 'node:path';
import readline from 'node:readline';
import { ModelError } from './expr.mjs';
import { prepareModel, describeModel, PROFILES } from './model.mjs';
import { simulate, check, sweepRun, compareRun, reportHtml, integerOpt } from './run.mjs';

const VERSION = '0.1.0';
const MAX_MODEL_BYTES = 2 * 1024 * 1024;
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const abs = (p, ext, what) => {
  if (typeof p !== 'string' || !isAbsolute(p)) throw new ModelError(`${what} must be an absolute path`);
  if (ext && extname(p).toLowerCase() !== ext) throw new ModelError(`${what} must end with ${ext}`);
  return resolve(p);
};
const noClobber = (p, over) => { if (existsSync(p) && !over) throw new ModelError(`${p} exists; pass overwrite: true to replace it`); return p; };

const MODEL_PROPS = {
  model: { type: 'object', description: 'The model as a JSON object (see the README for the format)' },
  modelPath: { type: 'string', description: 'Absolute path to a .json model file (.mjs modules are not loaded by the MCP server)' },
};
const RUN_PROPS = {
  runs: { type: 'integer', description: `Runs per variant (1 to ${PROFILES.mcp.maxRuns}, default 200)` },
  seed: { type: 'integer', description: 'Base seed (default 1)' },
  strategy: { type: 'string', description: 'Named strategy from the model (default: none)' },
  set: { type: 'object', description: 'Param overrides, name to number', additionalProperties: { type: 'number' } },
};

const TOOLS = [
  { name: 'balancebench_validate', description: 'Check a model file or object: compile every expression and list its params, states, rules, marks, targets and the limits.',
    inputSchema: obj({ ...MODEL_PROPS }) },
  { name: 'balancebench_simulate', description: 'Run one strategy many times with a seed and report percentiles over time, mark times (with how many runs reached them), and measures. Optional html: an absolute .html path for a self-contained report.',
    inputSchema: obj({ ...MODEL_PROPS, ...RUN_PROPS, html: { type: 'string' }, overwrite: { type: 'boolean' } }) },
  { name: 'balancebench_check', description: 'Run every target of the model (each with its own strategy and overrides) and report pass or miss per target. Optional html report.',
    inputSchema: obj({ ...MODEL_PROPS, runs: RUN_PROPS.runs, seed: RUN_PROPS.seed, html: { type: 'string' }, overwrite: { type: 'boolean' } }) },
  { name: 'balancebench_sweep', description: 'Sweep one param over a list of values and report one stat of one metric per value (metric: mark:NAME, value:NAME or measure:NAME).',
    inputSchema: obj({ ...MODEL_PROPS, ...RUN_PROPS, param: { type: 'string' }, values: { type: 'array', items: { type: 'number' }, maxItems: 200 }, metric: { type: 'string' }, stat: { type: 'string', enum: ['median', 'mean', 'p10', 'p90', 'min', 'max', 'reached'] } }, ['param', 'values', 'metric']) },
  { name: 'balancebench_compare', description: 'Compare two variants (strategy plus overrides) on the same seeds: stats of each side and the paired difference B minus A per run.',
    inputSchema: obj({ ...MODEL_PROPS, runs: RUN_PROPS.runs, seed: RUN_PROPS.seed, a: { type: 'object', properties: { strategy: { type: 'string' }, set: { type: 'object', additionalProperties: { type: 'number' } } } }, b: { type: 'object', properties: { strategy: { type: 'string' }, set: { type: 'object', additionalProperties: { type: 'number' } } } }, metrics: { type: 'array', items: { type: 'string' }, maxItems: 20 } }, ['metrics']) },
];

function loadRaw(args) {
  if (args.model !== undefined && args.modelPath !== undefined) throw new ModelError('give either model or modelPath, not both');
  if (args.model !== undefined) {
    if (!args.model || typeof args.model !== 'object' || Array.isArray(args.model)) throw new ModelError('model must be a JSON object');
    if (JSON.stringify(args.model).length > MAX_MODEL_BYTES) throw new ModelError('inline model is larger than 2 MB');
    return args.model;
  }
  if (args.modelPath === undefined) throw new ModelError('give model (object) or modelPath (absolute .json path)');
  const p = abs(args.modelPath, '.json', 'modelPath');
  if (!existsSync(p)) throw new ModelError(`no such file: ${p}`);
  if (statSync(p).size > MAX_MODEL_BYTES) throw new ModelError('model file is larger than 2 MB');
  return JSON.parse(readFileSync(p, 'utf8'));
}

const runArgs = (a) => ({
  runs: integerOpt(a.runs, 'runs', 200),
  seed: integerOpt(a.seed, 'seed', 1),
  profile: 'mcp',
});

function writeHtml(a, html) {
  if (a.html === undefined) return null;
  const p = noClobber(abs(a.html, '.html', 'html'), a.overwrite);
  writeFileSync(p, html);
  return p;
}

const HANDLERS = {
  balancebench_validate: (a) => {
    const prep = prepareModel(loadRaw(a));
    return { ...describeModel(prep), limits: PROFILES.mcp };
  },
  balancebench_simulate: (a) => {
    const prep = prepareModel(loadRaw(a));
    const r = runArgs(a);
    const sim = simulate(prep, { ...r, strategy: a.strategy ?? 'default', set: a.set ?? {} });
    const out = { text: sim.text, runs: r.runs, seed: r.seed, strategy: a.strategy ?? 'default' };
    const html = writeHtml(a, reportHtml(prep, { runs: r.runs, seed: r.seed, variants: [{ label: sim.res.label, res: sim.res }] }));
    if (html) out.html = html;
    return out;
  },
  balancebench_check: (a) => {
    const prep = prepareModel(loadRaw(a));
    const r = runArgs(a);
    const c = check(prep, r);
    const out = { text: c.text, targets: c.rows, met: c.rows.length - c.miss, missed: c.miss, runs: r.runs, seed: r.seed };
    const html = writeHtml(a, reportHtml(prep, { runs: r.runs, seed: r.seed, targetRows: c.rows, variants: [...c.results.values()].map((res) => ({ label: res.label, res })) }));
    if (html) out.html = html;
    return out;
  },
  balancebench_sweep: (a) => {
    const prep = prepareModel(loadRaw(a));
    const r = runArgs(a);
    const s = sweepRun(prep, { ...r, param: a.param, values: a.values, metric: a.metric, stat: a.stat ?? 'median', strategy: a.strategy ?? 'default', set: a.set ?? {} });
    return { text: s.text, param: a.param, metric: a.metric, stat: s.stat, runs: r.runs, seed: r.seed };
  },
  balancebench_compare: (a) => {
    const prep = prepareModel(loadRaw(a));
    const r = runArgs(a);
    if (!Array.isArray(a.metrics) || a.metrics.length > 20) throw new ModelError('metrics must be a list of at most 20 names');
    const c = compareRun(prep, { ...r, a: a.a ?? {}, b: a.b ?? {}, metrics: a.metrics });
    return { text: c.text, rows: c.cmp.rows, runs: r.runs, seed: r.seed };
  },
};

const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
async function handle({ id, method, params }) {
  const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result });
  const error = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize': return reply({
      protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'balancebench', version: VERSION },
      instructions: 'balancebench simulates a game economy or rule set with seeded runs and checks it against design targets. Start with validate, then check (targets) or simulate (percentiles). Bounded: at most 2000 runs and 20000 ticks per run per call.',
    });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS });
    case 'tools/call': {
      const handler = Object.hasOwn(HANDLERS, params?.name) ? HANDLERS[params.name] : null;
      if (!handler) return error(-32602, `Unknown tool ${params?.name}`);
      try {
        const out = handler(params.arguments ?? {});
        const text = out.text ? `${out.text}\n\n${JSON.stringify(stripText(out), null, 1)}` : JSON.stringify(out, null, 1);
        return reply({ content: [{ type: 'text', text }] });
      } catch (e) {
        return reply({ isError: true, content: [{ type: 'text', text: String(e?.message ?? e) }] });
      }
    }
    default:
      if (method?.startsWith('notifications/')) return;
      return error(-32601, `Method not found: ${method}`);
  }
}
const stripText = ({ text, ...rest }) => rest;

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (l) => {
  if (!l.trim()) return;
  let m;
  try { m = JSON.parse(l); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  void handle(m);
});
rl.on('close', () => process.exit(0));
