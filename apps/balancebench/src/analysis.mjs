// Statistics over runs, target checks, parameter sweeps and paired comparisons.
// Never-reached marks are NaN: percentiles, mean, min and max use only the runs that reached
// the mark; the "reached" stat gives the share of runs that did. Nothing is ever counted as a time.
import { ModelError } from './expr.mjs';
import { runVariant, specKey, labelOf } from './engine.mjs';
import { resolveSpec, resolveVariant, PROFILES } from './model.mjs';

export function percentile(sorted, p) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export const STAT_NAMES = ['median', 'mean', 'p10', 'p90', 'min', 'max', 'reached'];

// arr: numbers where NaN means "never" (marks) or "no value"
export function statOf(arr, stat) {
  if (stat === 'reached') {
    let n = 0;
    for (const v of arr) if (Number.isFinite(v)) n++;
    return arr.length ? n / arr.length : null;
  }
  const vals = [];
  for (const v of arr) if (Number.isFinite(v)) vals.push(v);
  if (!vals.length) return null;
  vals.sort((a, b) => a - b);
  switch (stat) {
    case 'median': return percentile(vals, 0.5);
    case 'mean': return vals.reduce((a, b) => a + b, 0) / vals.length;
    case 'p10': return percentile(vals, 0.1);
    case 'p90': return percentile(vals, 0.9);
    case 'min': return vals[0];
    case 'max': return vals[vals.length - 1];
    default: throw new ModelError(`unknown stat "${stat}"`);
  }
}

export function columnSummary(arr) {
  const out = {};
  for (const s of STAT_NAMES) out[s] = statOf(arr, s);
  return out;
}

// Parses "mark:NAME", "value:NAME", "measure:NAME" or "at:EXPR" for a result column.
export function columnOf(res, metric) {
  const m = /^(mark|value|measure)(?::(.+))$/s.exec(metric);
  if (!m) throw new ModelError(`metric "${metric}" must start with mark:, value: or measure:`);
  const table = m[1] === 'mark' ? res.marks : m[1] === 'value' ? res.values : res.measures;
  if (!Object.hasOwn(table, m[2])) throw new ModelError(`no ${m[1]} named "${m[2]}" in this result (measures from a post hook appear after the first run)`);
  return table[m[2]];
}

// Runs every distinct variant needed by the given specs once, sharing the budget.
export function runPlan(prep, specs, { runs, seed = 1, profile = 'mcp', post = null, timeoutMs = PROFILES[profile].deadlineMs } = {}) {
  const lim = PROFILES[profile];
  const seen = new Map();
  for (const spec of specs) {
    const overrides = resolveSpec(prep, spec);
    const key = specKey(overrides);
    if (!seen.has(key)) seen.set(key, { spec: { set: overrides }, overrides, label: labelOf(spec) });
  }
  let work = 0, samples = 0;
  for (const { overrides } of seen.values()) {
    const ticks = resolveVariant(prep, overrides).time.ticks;
    work += runs * ticks;
    samples += runs * Math.ceil(ticks / prep.recordEvery) * prep.record.length;
  }
  if (work > lim.maxWork) throw new ModelError(`total work ${work} (runs x ticks over ${seen.size} variants) is above the ${profile} limit of ${lim.maxWork}`);
  if (samples > lim.maxSamples) throw new ModelError(`recorded samples ${samples} over ${seen.size} variants are above the ${profile} limit of ${lim.maxSamples}`);
  const deadline = Date.now() + timeoutMs;
  const results = new Map();
  for (const [key, { spec, label }] of seen) results.set(key, runVariant(prep, spec, { runs, seed, profile, post, deadline, label }));
  return results;
}

export function resultFor(results, prep, spec) {
  return results.get(specKey(resolveSpec(prep, spec)));
}

export function evaluateTargets(prep, results) {
  return prep.targets.map((t) => {
    const res = resultFor(results, prep, { strategy: t.strategy, set: t.set });
    let col, metric;
    if (t.kind === 'mark') { col = res.marks[t.ref]; metric = `mark:${t.ref}`; }
    else if (t.kind === 'value') { col = res.values[t.ref]; metric = `value:${t.ref}`; }
    else if (t.kind === 'measure') { col = columnOf(res, `measure:${t.ref}`); metric = `measure:${t.ref}`; }
    else { col = res.snaps[t.snapKey]; metric = `at:${t.expr}@${t.at}`; }
    const value = statOf(col, t.stat);
    const pass = value !== null && value >= t.between[0] && value <= t.between[1];
    let note = '';
    if (value === null) note = t.stat === 'reached' ? 'no run finished' : 'never reached in any run';
    else if (t.kind === 'mark' || t.kind === 'value') {
      const reached = statOf(col, 'reached');
      if (reached < 1) note = `reached in ${(reached * 100).toFixed(0)}% of runs`;
    }
    return { name: t.name, strategy: t.strategy, metric, stat: t.stat, between: t.between, value, pass, note, runs: res.runs };
  });
}

// Percentile bands of a recorded series across runs, one point per sample.
export function seriesBands(res, name) {
  const s = res.series[name];
  if (!s) throw new ModelError(`no recorded series "${name}"`);
  const points = [];
  for (let j = 0; j < s.samples; j++) {
    const vals = [];
    for (let i = 0; i < res.runs; i++) { const v = s.data[i * s.samples + j]; if (Number.isFinite(v)) vals.push(v); }
    if (!vals.length) continue;
    vals.sort((a, b) => a - b);
    points.push({ tick: j * s.every, p10: percentile(vals, 0.1), p50: percentile(vals, 0.5), p90: percentile(vals, 0.9), n: vals.length });
  }
  return points;
}

// Sweep one param over several values (the base strategy and overrides stay in place).
export function sweep(prep, base, param, values, opts) {
  if (!prep.paramIdx.has(param)) throw new ModelError(`"${param}" is not a param`);
  const specs = values.map((v) => ({ strategy: base.strategy ?? 'default', set: { ...(base.set ?? {}), [param]: v } }));
  const results = runPlan(prep, specs, opts);
  return values.map((v, i) => ({ value: v, res: resultFor(results, prep, specs[i]) }));
}

// Paired comparison of two specs on the same seeds: per run difference B - A.
export function compare(prep, a, b, metrics, opts) {
  const results = runPlan(prep, [a, b], opts);
  const ra = resultFor(results, prep, a), rb = resultFor(results, prep, b);
  const rows = metrics.map((metric) => {
    const ca = columnOf(ra, metric), cb = columnOf(rb, metric);
    const diffs = [];
    let bigger = 0, both = 0;
    for (let i = 0; i < ca.length; i++) {
      if (Number.isFinite(ca[i]) && Number.isFinite(cb[i])) {
        both++;
        diffs.push(cb[i] - ca[i]);
        if (cb[i] > ca[i]) bigger++;
      }
    }
    return {
      metric,
      a: columnSummary(ca),
      b: columnSummary(cb),
      paired: { runs: both, meanDiff: both ? diffs.reduce((x, y) => x + y, 0) / both : null, medianDiff: statOf(diffs, 'median'), shareBIsHigher: both ? bigger / both : null },
    };
  });
  return { a: ra, b: rb, rows };
}
