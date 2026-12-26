// Tick engine. One run = initial states, then per tick: rules in order (each assignment is visible
// to the next rule), recording, marks, stop check. Runs are seeded from (seed, run index), so the
// same run index sees the same random stream in every strategy and variant (paired comparisons).
import { ModelError } from './expr.mjs';
import { resolveVariant, resolveSpec, PROFILES } from './model.mjs';

export function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// murmur-style mix of (seed, run index) into a 32-bit stream seed
export function seedFor(seed, index) {
  let x = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca77)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

const chk = (v, where) => {
  if (!Number.isFinite(v)) throw new ModelError(`${where} gave ${v} (check for division by zero, overflow or a bad power)`);
  return v;
};

// Runs one seeded run of one variant. Returns typed arrays, NaN where a mark or sample never happened.
export const MAX_REPEAT = 10000; // statements per rule per tick, the most a "repeat" can ask for
export function runOnce(prep, variant, index, seed, { post = null, deadline = Infinity } = {}) {
  const R = { p: variant.p, s: new Float64Array(prep.states.length), tick: 0, hour: 0, day: 0, rng: mulberry32(seedFor(seed, index)) };
  prep.states.forEach((st, k) => { R.s[k] = chk(st.fn(R), `state "${st.name}" (initial value)`); });
  const { ticks, perDay, startHour, hoursPerTick } = variant.time;
  const every = prep.recordEvery;
  const markTime = new Float64Array(prep.marks.length).fill(NaN);
  const markValue = new Float64Array(prep.marks.length).fill(NaN);
  const series = prep.record.map(() => new Float32Array(Math.ceil(ticks / every)).fill(NaN));
  const snaps = new Float64Array(prep.snapshots.length).fill(NaN);
  const snapAt = new Map();
  prep.snapshots.forEach((s, k) => { if (!snapAt.has(s.tick)) snapAt.set(s.tick, []); snapAt.get(s.tick).push(k); });

  let ticksRun = ticks, ops = 0;
  for (let t = 0; t < ticks; t++) {
    R.tick = t;
    const h = t + startHour;
    R.hour = h % perDay;
    R.day = Math.floor(h / perDay);
    if ((t & 255) === 0 && Date.now() > deadline) throw new ModelError(`wall-clock deadline reached at tick ${t} of ${ticks}`);
    for (const r of prep.rules) {
      if (r.when && r.when(R) === 0) continue;
      if (r.chance && !(R.rng() < chk(r.chance(R), `rule "${r.name}": chance`))) continue;
      const n = r.repeat ? Math.floor(chk(r.repeat(R), `rule "${r.name}": repeat`)) : 1;
      if (n > MAX_REPEAT) throw new ModelError(`rule "${r.name}": repeat ${n} is above ${MAX_REPEAT} per tick`);
      for (let k = 0; k < n; k++) {
        if (k > 0 && r.when && r.when(R) === 0) break; // "when" is checked again for each repetition
        for (const st of r.stmts) {
          if ((++ops & 1023) === 0 && Date.now() > deadline) throw new ModelError(`wall-clock deadline reached at tick ${t} of ${ticks}`);
          const v = chk(st.fn(R), `rule "${r.name}" (${st.src})`);
          const name = prep.states[st.target].name;
          if (st.op === '=') R.s[st.target] = v;
          else if (st.op === '+=') R.s[st.target] += v;
          else R.s[st.target] -= v;
          chk(R.s[st.target], `rule "${r.name}" (${st.src}) state "${name}"`);
        }
      }
    }
    if (t % every === 0) {
      for (let k = 0; k < prep.record.length; k++) series[k][t / every] = chk(prep.record[k].fn(R), `record "${prep.record[k].name}"`);
    }
    if (snapAt.has(t)) for (const k of snapAt.get(t)) snaps[k] = chk(prep.snapshots[k].fn(R), `at expression "${prep.snapshots[k].expr}"`);
    for (let m = 0; m < prep.marks.length; m++) {
      const mk = prep.marks[m];
      if (!Number.isNaN(markTime[m])) continue;
      const from = mk.from ? chk(mk.from(R), `mark "${mk.name}": from`) : 0;
      if (t < from) continue;
      if (mk.when(R) === 0) continue;
      markTime[m] = (t - from) * hoursPerTick;
      markValue[m] = mk.value ? chk(mk.value(R), `mark "${mk.name}": value`) : NaN;
    }
    if (prep.stop && prep.stop(R) !== 0) { ticksRun = t + 1; break; }
  }

  R.tick = ticksRun - 1;
  const measures = Object.create(null);
  for (const m of prep.measures) measures[m.name] = chk(m.fn(R), `measure "${m.name}"`);
  const marks = Object.create(null);
  prep.marks.forEach((mk, i) => { marks[mk.name] = { time: markTime[i], value: markValue[i] }; });
  const out = { marks, measures, series, every, ticks: ticksRun, snaps, params: variant.p };
  if (post) {
    const params = Object.fromEntries(prep.params.map((p, i) => [p.name, variant.p[i]]));
    Object.assign(out.measures, post({ marks, measures: { ...measures }, series: Object.fromEntries(prep.record.map((r, k) => [r.name, series[k]])), every, ticks: ticksRun, params, rng: R.rng }) ?? {});
  }
  return out;
}

// Budget check before any run starts. Caps runs, ticks, total work and recorded samples.
export function checkBudget(prep, { runs, ticks, variants, profile = 'mcp' }) {
  const lim = PROFILES[profile];
  if (!Number.isInteger(runs) || runs < 1) throw new ModelError('runs must be a whole number of at least 1');
  if (runs > lim.maxRuns) throw new ModelError(`runs ${runs} is above the ${profile} limit of ${lim.maxRuns}`);
  if (ticks > lim.maxTicks) throw new ModelError(`ticks ${ticks} is above the ${profile} limit of ${lim.maxTicks}`);
  const work = runs * ticks * variants;
  if (work > lim.maxWork) throw new ModelError(`work ${work} (runs x ticks x variants) is above the ${profile} limit of ${lim.maxWork}`);
  const samples = runs * Math.ceil(ticks / prep.recordEvery) * prep.record.length * variants;
  if (samples > lim.maxSamples) throw new ModelError(`recorded samples ${samples} are above the ${profile} limit of ${lim.maxSamples}; raise recordEvery or lower runs`);
  return { work, samples };
}

export const specKey = (overrides) => JSON.stringify(Object.entries(overrides).sort(([a], [b]) => (a < b ? -1 : 1)));

// Runs one variant (strategy plus overrides) for N seeded runs and collects per-run columns.
export function labelOf(spec) {
  const base = spec.strategy && spec.strategy !== 'default' ? spec.strategy : 'default';
  const extra = Object.entries(spec.set ?? {}).map(([k, v]) => `${k}=${v}`).join(' ');
  return extra ? `${base} (${extra})` : base;
}

export function runVariant(prep, spec, { runs, seed, profile = 'mcp', post = null, deadline = Infinity, label = null }) {
  const overrides = resolveSpec(prep, spec);
  const variant = resolveVariant(prep, overrides);
  checkBudget(prep, { runs, ticks: variant.time.ticks, variants: 1, profile });
  const cols = { marks: Object.create(null), values: Object.create(null), measures: Object.create(null), snaps: Object.create(null), series: Object.create(null) };
  const ticks = variant.time.ticks;
  for (const m of prep.marks) { cols.marks[m.name] = new Float64Array(runs).fill(NaN); cols.values[m.name] = new Float64Array(runs).fill(NaN); }
  for (const r of prep.record) cols.series[r.name] = { every: prep.recordEvery, samples: Math.ceil(ticks / prep.recordEvery), data: new Float32Array(runs * Math.ceil(ticks / prep.recordEvery)).fill(NaN) };
  for (const s of prep.snapshots) cols.snaps[s.key] = new Float64Array(runs).fill(NaN);
  let runsDone = 0, measureNames = null;
  for (let i = 0; i < runs; i++) {
    if (Date.now() > deadline) throw new ModelError(`wall-clock deadline reached after ${i} of ${runs} runs`);
    const r = runOnce(prep, variant, i, seed, { post, deadline });
    for (const m of prep.marks) { cols.marks[m.name][i] = r.marks[m.name].time; cols.values[m.name][i] = r.marks[m.name].value; }
    for (const [name, v] of Object.entries(r.measures)) {
      if (!cols.measures[name]) cols.measures[name] = new Float64Array(runs).fill(NaN);
      cols.measures[name][i] = v;
    }
    measureNames ??= Object.keys(r.measures);
    prep.record.forEach((rec, k) => { cols.series[rec.name].data.set(r.series[k], i * cols.series[rec.name].samples); });
    prep.snapshots.forEach((s, k) => { cols.snaps[s.key][i] = r.snaps[k]; });
    runsDone++;
  }
  return { label: label ?? labelOf(spec), overrides, runs: runsDone, ticks, ...cols, measureNames: measureNames ?? [] };
}
