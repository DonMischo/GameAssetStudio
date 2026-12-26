// Shared entry points for the CLI and the MCP server: simulate, check targets, sweep, compare.
import { prepareModel, describeModel } from './model.mjs';
import { runPlan, resultFor, evaluateTargets, sweep as doSweep, compare as doCompare } from './analysis.mjs';
import { ModelError } from './expr.mjs';
import { textVariant, textTargets, textSweep, textCompare, htmlReport } from './report.mjs';
import { STAT_NAMES } from './analysis.mjs';

const DEFAULT_RUNS = 200;

export function integerOpt(v, name, fallback) {
  if (v === undefined || v === null) return fallback;
  if (!Number.isInteger(v)) throw new ModelError(`${name} must be a whole number`);
  return v;
}

export function allTargetSpecs(prep) {
  return prep.targets.map((t) => ({ strategy: t.strategy, set: t.set }));
}

// Plain simulation of one spec (default: the model's default strategy).
export function simulate(prep, { runs = DEFAULT_RUNS, seed = 1, strategy = 'default', set = {}, profile = 'mcp', post = null } = {}) {
  const spec = { strategy, set };
  const results = runPlan(prep, [spec], { runs, seed, profile, post });
  const res = resultFor(results, prep, spec);
  return { res, text: textVariant(prep, res), spec, runs, seed };
}

export function check(prep, { runs = DEFAULT_RUNS, seed = 1, profile = 'mcp', post = null } = {}) {
  const specs = prep.targets.length ? allTargetSpecs(prep) : [{}];
  const results = runPlan(prep, specs, { runs, seed, profile, post });
  const rows = evaluateTargets(prep, results);
  const miss = rows.filter((r) => !r.pass).length;
  return { rows, miss, text: textTargets(rows), runs, seed, results };
}

export function sweepRun(prep, { param, values, metric, stat = 'median', runs = DEFAULT_RUNS, seed = 1, strategy = 'default', set = {}, profile = 'mcp', post = null }) {
  if (!STAT_NAMES.includes(stat)) throw new ModelError(`stat must be one of ${STAT_NAMES.join(', ')}`);
  if (!Array.isArray(values) || values.length === 0 || values.length > 200) throw new ModelError('values must be a list of 1 to 200 numbers');
  for (const v of values) if (typeof v !== 'number' || !Number.isFinite(v)) throw new ModelError('every sweep value must be a finite number');
  const rows = doSweep(prep, { strategy, set }, param, values, { runs, seed, profile, post });
  return { rows, param, metric, stat, text: textSweep(param, metric, stat, rows), runs, seed };
}

export function compareRun(prep, { a = {}, b = {}, metrics, runs = DEFAULT_RUNS, seed = 1, profile = 'mcp', post = null }) {
  if (!Array.isArray(metrics) || metrics.length === 0) throw new ModelError('metrics must list at least one of "mark:NAME", "value:NAME", "measure:NAME"');
  const cmp = doCompare(prep, a, b, metrics, { runs, seed, profile, post });
  return { cmp, text: textCompare(cmp, [a.strategy ?? 'default', b.strategy ?? 'default']), runs, seed };
}

export function reportHtml(prep, { title, runs, seed, variants = [], targetRows = [], sweeps = [], compares = [] }) {
  return htmlReport({ title: title ?? prep.name, modelName: prep.name, description: prep.description, runs, seed, variants, prep, targetRows, sweeps, compares });
}

export function validate(raw, opts = {}) {
  const prep = prepareModel(raw, opts);
  return describeModel(prep);
}

export { prepareModel, describeModel };
