#!/usr/bin/env node
// balancebench command line. Exit codes: 0 ok, 1 a target missed, 2 usage or model error.
//   balancebench validate <model>
//   balancebench run <model> [--runs N] [--seed S] [--strategy NAME] [--set k=v]... [--html F] [--json F] [--force]
//   balancebench check <model> [--runs N] [--seed S] [--html F] [--json F] [--force]   (targets; exit 1 on a miss)
//   balancebench sweep <model> --param NAME --values a,b,c --metric mark:x|value:x|measure:x [--stat median]
//   balancebench compare <model> --a NAME --b NAME --metric m1,m2 [--seta k=v]... [--setb k=v]... [--runs N]
// <model> is a .json file, or a .mjs module that default-exports { model, functions?, post? } (CLI only).
// Its `functions` add whitelisted expression functions; its `post(run)` adds per-run measures.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ModelError } from './expr.mjs';
import { prepareModel, describeModel } from './model.mjs';
import { simulate, check, sweepRun, compareRun, reportHtml, integerOpt } from './run.mjs';
import { PROFILES } from './model.mjs';
import { columnSummary } from './analysis.mjs';

const USAGE = `balancebench <validate|run|check|sweep|compare> <model.json|model.mjs> [options]
  --runs N          runs per variant (default 200, cli limit ${PROFILES.cli.maxRuns})
  --seed S          base seed (default 1); run i always uses the same stream
  --strategy NAME   strategy from the model (run)
  --set k=v         param override, repeatable (run)
  --param P --values a,b,c --metric M [--stat S]   sweep
  --a NAME --b NAME --seta k=v --setb k=v --metric m1,m2   compare
  --html FILE --json FILE   outputs (absolute or relative paths), --force to replace existing files
  --help`;

function parseArgs(argv) {
  const pos = [], opts = { set: {}, seta: {}, setb: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const key = a.slice(2);
    if (key === 'help' || key === 'force') { opts[key] = true; continue; }
    const v = argv[++i];
    if (v === undefined) throw new ModelError(`--${key} needs a value`);
    if (key === 'set' || key === 'seta' || key === 'setb') {
      const m = /^([A-Za-z_]\w*)=(.+)$/.exec(v);
      if (!m) throw new ModelError(`--${key} needs name=value`);
      const n = Number(m[2]);
      if (!Number.isFinite(n)) throw new ModelError(`--${key} ${m[1]} needs a number`);
      opts[key][m[1]] = n;
    } else opts[key] = v;
  }
  return { cmd: pos[0], file: pos[1], opts };
}

async function loadModel(file) {
  const abs = path.resolve(file);
  if (!existsSync(abs)) throw new ModelError(`no such file: ${file}`);
  if (abs.endsWith('.mjs')) {
    const mod = await import(pathToFileURL(abs).href);
    const d = mod.default ?? {};
    const raw = d.model ?? d;
    return { raw, funcs: normalizeFuncs(d.functions), post: typeof d.post === 'function' ? d.post : null };
  }
  if (abs.endsWith('.json')) return { raw: JSON.parse(readFileSync(abs, 'utf8')), funcs: {}, post: null };
  throw new ModelError('model must be a .json or .mjs file');
}

function normalizeFuncs(fns = {}) {
  const out = {};
  for (const [name, f] of Object.entries(fns)) {
    if (typeof f !== 'function') throw new ModelError(`function "${name}" must be a JavaScript function`);
    out[name] = { min: f.length, max: f.length, f };
  }
  return out;
}

function writeOut(file, text, force) {
  const abs = path.resolve(file);
  if (existsSync(abs) && !force) throw new ModelError(`${file} exists; pass --force to replace it`);
  writeFileSync(abs, text);
  return abs;
}

async function main(argv) {
  const { cmd, file, opts } = parseArgs(argv);
  if (opts.help || !cmd) { process.stdout.write(USAGE + '\n'); return 0; }
  if (!file) throw new ModelError('give a model file');
  const { raw, funcs, post } = await loadModel(file);
  const prep = prepareModel(raw, { externalFuncs: funcs });
  const profile = 'cli';
  const runs = integerOpt(opts.runs !== undefined ? Number(opts.runs) : undefined, '--runs', 200);
  const seed = integerOpt(opts.seed !== undefined ? Number(opts.seed) : undefined, '--seed', 1);
  const outs = [];

  if (cmd === 'validate') {
    process.stdout.write(JSON.stringify(describeModel(prep), null, 1) + '\n');
    return 0;
  }
  if (cmd === 'run') {
    const sim = simulate(prep, { runs, seed, strategy: opts.strategy ?? 'default', set: opts.set, profile, post });
    process.stdout.write(sim.text + '\n');
    if (opts.html) outs.push(writeOut(opts.html, reportHtml(prep, { runs, seed, variants: [{ label: sim.res.label, res: sim.res }] }), opts.force));
    if (opts.json) outs.push(writeOut(opts.json, JSON.stringify(summaryJson(sim.res, runs, seed), null, 1) + "\n", opts.force));
    return finish(outs);
  }
  if (cmd === 'check') {
    const r = check(prep, { runs, seed, profile, post });
    process.stdout.write(r.text + '\n');
    if (opts.html) outs.push(writeOut(opts.html, reportHtml(prep, { runs, seed, targetRows: r.rows, variants: [...r.results.values()].map((res) => ({ label: res.label, res })) }), opts.force));
    if (opts.json) outs.push(writeOut(opts.json, JSON.stringify({ runs, seed, targets: r.rows }, null, 1), opts.force));
    finish(outs);
    return r.miss ? 1 : 0;
  }
  if (cmd === 'sweep') {
    if (!opts.param || !opts.values || !opts.metric) throw new ModelError('sweep needs --param, --values and --metric');
    const values = opts.values.split(',').map((s) => Number(s.trim()));
    const r = sweepRun(prep, { param: opts.param, values, metric: opts.metric, stat: opts.stat ?? 'median', runs, seed, strategy: opts.strategy ?? 'default', set: opts.set, profile, post });
    process.stdout.write(r.text + '\n');
    if (opts.html) outs.push(writeOut(opts.html, reportHtml(prep, { runs, seed, sweeps: [{ param: r.param, metric: r.metric, stat: r.stat, rows: r.rows }] }), opts.force));
    return finish(outs);
  }
  if (cmd === 'compare') {
    if (!opts.metric) throw new ModelError('compare needs --metric (comma separated)');
    const metrics = opts.metric.split(',').map((s) => s.trim());
    const a = { strategy: opts.a ?? 'default', set: opts.seta }, b = { strategy: opts.b ?? 'default', set: opts.setb };
    const r = compareRun(prep, { a, b, metrics, runs, seed, profile, post });
    process.stdout.write(r.text + '\n');
    if (opts.html) outs.push(writeOut(opts.html, reportHtml(prep, { runs, seed, variants: [{ label: r.cmp.a.label, res: r.cmp.a }, { label: r.cmp.b.label, res: r.cmp.b }], compares: [{ labels: [r.cmp.a.label, r.cmp.b.label], cmp: r.cmp }] }), opts.force));
    return finish(outs);
  }
  throw new ModelError(`unknown command "${cmd}"`);
}

function summaryJson(res, runs, seed) {
  const sum = (table) => Object.fromEntries(Object.entries(table).map(([k, col]) => [k, columnSummary(col)]));
  return { label: res.label, runs, seed, ticks: res.ticks, marks: sum(res.marks), values: sum(res.values), measures: sum(res.measures) };
}

function finish(outs) {
  for (const o of outs) process.stdout.write(`wrote ${o}\n`);
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => { process.exitCode = code; },
  (e) => {
    process.stderr.write(`balancebench: ${e.message}\n`);
    process.exitCode = 2;
  },
);
