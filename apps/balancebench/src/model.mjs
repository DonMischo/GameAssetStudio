// Model loading: checks the JSON shape, compiles every expression once, and resolves parameter
// overrides (strategies, sweep values) into a fresh set of constants per variant.
import { parse, compileAst, costOf, ModelError, LIMITS, MAX_COST } from './expr.mjs';

// Hard limits. The MCP profile is tighter, so one tool call stays in seconds.
export const PROFILES = {
  mcp: { maxRuns: 2000, maxTicks: 20000, maxWork: 5e6, maxSamples: 2e6, deadlineMs: 20000 },
  cli: { maxRuns: 20000, maxTicks: 500000, maxWork: 1e8, maxSamples: 2e7, deadlineMs: Infinity },
};

const TOP_KEYS = new Set(['name', 'description', 'params', 'time', 'state', 'derived', 'rules', 'marks', 'measures',
  'record', 'recordEvery', 'stop', 'strategies', 'targets']);
const BUILTIN = new Set(['tick', 'hour', 'day']);
const STATEMENT = /^\s*([A-Za-z]\w*)\s*(\+=|-=|=)(?!=)\s*(.+)$/s;
const NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const LIMIT_COUNT = { params: 500, states: 500, derived: 200, rules: 500, statements: 20, marks: 100, measures: 100, record: 100, strategies: 100, targets: 200 };
const countCheck = (n, key, what) => { if (n > LIMIT_COUNT[key]) throw new ModelError(`${what}: ${n} is above the limit of ${LIMIT_COUNT[key]}`); };
const checkName = (name, what) => { if (!NAME.test(name)) throw new ModelError(`${what} name "${name}" must start with a letter and use letters, digits or _ (up to 64)`); };

const obj = (v, what) => {
  if (v === undefined) return {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new ModelError(`${what} must be an object`);
  return v;
};

export function prepareModel(raw, { externalFuncs = {} } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ModelError('model must be a JSON object');
  for (const k of Object.keys(raw)) if (!TOP_KEYS.has(k)) throw new ModelError(`unknown top-level key "${k}" (allowed: ${[...TOP_KEYS].join(', ')})`);
  const params = obj(raw.params, 'params');
  const state = obj(raw.state, 'state');
  const derived = obj(raw.derived, 'derived');
  const time = obj(raw.time, 'time');
  const names = { param: new Map(), state: new Map(), derived: new Map() };
  for (const n of [...Object.keys(params), ...Object.keys(state), ...Object.keys(derived)]) {
    if (BUILTIN.has(n)) throw new ModelError(`"${n}" is a built-in name and cannot be used for a param, state or derived value`);
  }
  const env = { paramIdx: new Map(), stateIdx: new Map(), derivedFns: new Map(), derivedCost: new Map() };
  countCheck(Object.keys(params).length, 'params', 'params');
  countCheck(Object.keys(state).length, 'states', 'state');
  countCheck(Object.keys(derived).length, 'derived', 'derived');
  const funcs = externalFuncs;
  // what a place may read: params always; states, derived and the clock only where the run has them
  const scope = ({ random, states, derived, clock }) => ({
    funcs,
    random,
    derivedCost: env.derivedCost,
    lookup(name) {
      if (clock && name === 'tick') return (R) => R.tick;
      if (clock && name === 'hour') return (R) => R.hour;
      if (clock && name === 'day') return (R) => R.day;
      if (env.paramIdx.has(name)) { const i = env.paramIdx.get(name); return (R) => R.p[i]; }
      if (states && env.stateIdx.has(name)) { const i = env.stateIdx.get(name); return (R) => R.s[i]; }
      if (derived && env.derivedFns.has(name)) return env.derivedFns.get(name);
      return undefined;
    },
  });
  const sc = {
    params: scope({ random: false, states: false, derived: false, clock: false }), // params and time: constants only
    init: scope({ random: true, states: true, derived: false, clock: true }), // initial states: earlier states only
    derived: scope({ random: false, states: true, derived: true, clock: true }), // pure, lazily read
    rule: scope({ random: true, states: true, derived: true, clock: true }),
  };

  // params (in order, each may use earlier ones)
  const paramList = [];
  for (const [name, v] of Object.entries(params)) {
    checkName(name, 'param');
    if (typeof v !== 'number' && typeof v !== 'string') throw new ModelError(`param "${name}" must be a number or an expression string`);
    const fnc = typeof v === 'number' ? (() => { const c = v; return () => c; })() : compileOrFail(v, sc.params, `param "${name}"`);
    env.paramIdx.set(name, paramList.length);
    paramList.push({ name, fn: fnc, expr: typeof v === 'string' ? v : null, value: typeof v === 'number' ? v : null });
  }
  // time settings: constants over params
  const timeFns = {};
  const timeSpec = { ticks: time.ticks ?? null, perDay: time.perDay ?? 1, startHour: time.startHour ?? 0, hoursPerTick: time.hoursPerTick ?? 1 };
  if (time.ticks === undefined) throw new ModelError('time.ticks is required (a number or an expression over params)');
  for (const k of Object.keys(timeSpec)) {
    const v = timeSpec[k];
    if (typeof v === 'number') timeFns[k] = () => v;
    else if (typeof v === 'string') timeFns[k] = compileOrFail(v, sc.params, `time.${k}`);
    else throw new ModelError(`time.${k} must be a number or an expression string`);
  }

  // states (initial values, in order)
  const stateList = [];
  for (const [name, v] of Object.entries(state)) {
    checkName(name, 'state');
    const fnc = typeof v === 'number' ? (() => { const c = v; return () => c; })() : typeof v === 'string' ? compileOrFail(v, sc.init, `state "${name}"`) : null;
    if (!fnc) throw new ModelError(`state "${name}" must be a number or an expression string`);
    env.stateIdx.set(name, stateList.length);
    stateList.push({ name, fn: fnc });
  }
  // derived (lazy, earlier ones only)
  const derivedList = [];
  for (const [name, src] of Object.entries(derived)) {
    if (typeof src !== 'string') throw new ModelError(`derived "${name}" must be an expression string`);
    checkName(name, 'derived');
    const fnc = compileOrFail(src, sc.derived, `derived "${name}"`);
    env.derivedCost.set(name, costOf(parse(src), env.derivedCost));
    env.derivedFns.set(name, fnc);
    derivedList.push({ name, fn: fnc });
  }

  // rules
  const rules = [];
  if (raw.rules !== undefined && !Array.isArray(raw.rules)) throw new ModelError('rules must be an array');
  countCheck((raw.rules ?? []).length, 'rules', 'rules');
  for (const [ri, r] of (raw.rules ?? []).entries()) {
    const label = r?.name ?? `rule ${ri + 1}`;
    if (!r || typeof r !== 'object') throw new ModelError(`rule ${ri + 1} must be an object`);
    for (const k of Object.keys(r)) if (!['name', 'when', 'chance', 'repeat', 'do'].includes(k)) throw new ModelError(`${label}: unknown key "${k}"`);
    if (!Array.isArray(r.do) || r.do.length === 0) throw new ModelError(`${label}: "do" must be a non-empty array of statements`);
    countCheck(r.do.length, 'statements', `${label}: do`);
    const stmts = r.do.map((src) => {
      const m = typeof src === 'string' ? STATEMENT.exec(src) : null;
      if (!m) throw new ModelError(`${label}: statement must look like "name = expr", "name += expr" or "name -= expr": ${JSON.stringify(src)}`);
      if (!env.stateIdx.has(m[1])) throw new ModelError(`${label}: "${m[1]}" is not a state variable`);
      return { target: env.stateIdx.get(m[1]), op: m[2], fn: compileOrFail(m[3], sc.rule, `${label}: ${src}`), src };
    });
    rules.push({
      name: label,
      when: r.when === undefined ? null : compileOrFail(String(r.when), sc.rule, `${label}: when`),
      chance: r.chance === undefined ? null : compileOrFail(String(r.chance), sc.rule, `${label}: chance`),
      repeat: r.repeat === undefined ? null : compileOrFail(String(r.repeat), sc.rule, `${label}: repeat`),
      stmts,
    });
  }

  // marks, measures, record, stop
  countCheck(Object.keys(obj(raw.marks, 'marks')).length, 'marks', 'marks');
  countCheck(Object.keys(obj(raw.measures, 'measures')).length, 'measures', 'measures');
  countCheck(Object.keys(obj(raw.record, 'record')).length, 'record', 'record');
  const marks = Object.entries(obj(raw.marks, 'marks')).map(([name, m]) => {
    checkName(name, 'mark');
    if (!m || typeof m !== 'object' || typeof m.when !== 'string') throw new ModelError(`mark "${name}" needs a "when" expression`);
    return {
      name,
      when: compileOrFail(m.when, sc.rule, `mark "${name}": when`),
      from: m.from === undefined ? null : compileOrFail(String(m.from), sc.rule, `mark "${name}": from`),
      value: m.value === undefined ? null : compileOrFail(String(m.value), sc.rule, `mark "${name}": value`),
    };
  });
  const measures = Object.entries(obj(raw.measures, 'measures')).map(([name, src]) => {
    checkName(name, 'measure');
    return { name, fn: compileOrFail(String(src), sc.rule, `measure "${name}"`) };
  });
  const record = Object.entries(obj(raw.record, 'record')).map(([name, src]) => {
    checkName(name, 'record');
    return { name, fn: compileOrFail(String(src), sc.rule, `record "${name}"`) };
  });
  const recordEvery = raw.recordEvery ?? 1;
  if (!Number.isInteger(recordEvery) || recordEvery < 1) throw new ModelError('recordEvery must be a whole number of at least 1');
  const stop = raw.stop === undefined ? null : compileOrFail(String(raw.stop), sc.rule, 'stop');

  // strategies: named sets of param overrides
  const strategies = Object.create(null);
  countCheck(Object.keys(obj(raw.strategies, 'strategies')).length, 'strategies', 'strategies');
  for (const [name, s] of Object.entries(obj(raw.strategies, 'strategies'))) {
    const set = obj(s?.set, `strategy "${name}".set`);
    strategies[name] = { set: checkOverrides(set, env, `strategy "${name}"`) };
  }
  // targets
  countCheck((raw.targets ?? []).length, 'targets', 'targets');
  const targets = (raw.targets ?? []).map((t, i) => normalizeTarget(t, i, strategies, env, sc, markNames(marks), measures.map((m) => m.name)));
  const snapshots = [];
  for (const t of targets) if (t.at !== null) {
    const key = `${t.expr}@${t.at}`;
    if (!snapshots.some((s) => s.key === key)) snapshots.push({ key, tick: t.at, fn: t.fn });
    t.snapKey = key;
  }

  return {
    name: String(raw.name ?? 'unnamed model'),
    description: String(raw.description ?? ''),
    params: paramList,
    paramIdx: env.paramIdx,
    timeFns,
    states: stateList,
    derived: derivedList,
    rules,
    marks,
    measures,
    record,
    recordEvery,
    stop,
    strategies,
    targets,
    snapshots,
  };
}

// name -> whether the mark has a value expression (value: targets need one)
function markNames(marks) { return new Map(marks.map((m) => [m.name, m.value !== null])); }

function compileOrFail(src, scope, what) {
  try {
    const ast = parse(src);
    const cost = costOf(ast, scope.derivedCost);
    if (cost > MAX_COST) throw new ModelError(`evaluates to ${cost} steps, above ${MAX_COST}: derived values are re-read on every use, so shorten or split the expression`);
    return compileAst(ast, scope);
  } catch (e) {
    if (e instanceof ModelError) throw new ModelError(`${what}: ${e.message}`);
    throw e;
  }
}

function checkOverrides(set, env, what) {
  const out = {};
  for (const [k, v] of Object.entries(set)) {
    if (!env.paramIdx.has(k)) throw new ModelError(`${what}: "${k}" is not a param`);
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new ModelError(`${what}: "${k}" must be a finite number`);
    out[k] = v;
  }
  return out;
}

const STATS = ['median', 'mean', 'p10', 'p90', 'min', 'max', 'reached'];

function normalizeTarget(t, i, strategies, env, sc, marks, measures) {
  const label = t?.name ?? `target ${i + 1}`;
  if (!t || typeof t !== 'object') throw new ModelError(`${label}: must be an object`);
  const strategy = t.strategy ?? 'default';
  if (strategy !== 'default' && !strategies[strategy]) throw new ModelError(`${label}: unknown strategy "${strategy}"`);
  const set = checkOverrides(obj(t.set, `${label}.set`), env, label);
  const stat = t.stat ?? 'median';
  if (!STATS.includes(stat)) throw new ModelError(`${label}: stat must be one of ${STATS.join(', ')}`);
  if (!Array.isArray(t.between) || t.between.length !== 2 || !t.between.every(Number.isFinite) || t.between[0] > t.between[1]) {
    throw new ModelError(`${label}: between must be [low, high]`);
  }
  const metric = String(t.metric ?? '');
  const m = /^(mark|value|measure|at):(.+)$/s.exec(metric);
  if (!m) throw new ModelError(`${label}: metric must start with mark:, value:, measure: or at:`);
  const out = { name: label, strategy, set, stat, between: t.between, kind: m[1], ref: m[2], at: null, expr: null, fn: null };
  if (m[1] === 'mark' || m[1] === 'value') {
    if (!marks.has(m[2])) throw new ModelError(`${label}: no mark named "${m[2]}"`);
    if (m[1] === 'value' && !marks.get(m[2])) throw new ModelError(`${label}: mark "${m[2]}" has no "value" expression`);
  } else if (m[1] === 'measure') {
    // measure names are checked when results exist, because a post hook can add measures
    if (stat === 'reached') throw new ModelError(`${label}: "reached" applies to mark: targets only`);
  } else {
    if (!Number.isInteger(t.at) || t.at < 0) throw new ModelError(`${label}: at: needs "at" as a tick index (0 or more)`);
    if (stat === 'reached') throw new ModelError(`${label}: "reached" applies to mark: targets only`);
    out.at = t.at;
    out.expr = m[2];
    out.fn = compileOrFail(m[2], sc.rule, `${label}: at expression`);
  }
  return out;
}

// Resolve one variant: params with overrides applied, in order, so derived params follow overrides.
export function resolveVariant(prep, overrides = {}) {
  for (const k of Object.keys(overrides)) if (!prep.paramIdx.has(k)) throw new ModelError(`"${k}" is not a param`);
  const R = { p: new Float64Array(prep.params.length), s: null, tick: 0, hour: 0, day: 0, rng: null };
  prep.params.forEach((p, i) => {
    let v;
    if (Object.prototype.hasOwnProperty.call(overrides, p.name)) v = overrides[p.name];
    else { v = p.fn(R); }
    if (!Number.isFinite(v)) throw new ModelError(`param "${p.name}" is ${v}`);
    R.p[i] = v;
  });
  const time = {};
  for (const k of ['ticks', 'perDay', 'startHour', 'hoursPerTick']) {
    time[k] = prep.timeFns[k](R);
    if (!Number.isFinite(time[k])) throw new ModelError(`time.${k} is ${time[k]}`);
  }
  time.ticks = Math.floor(time.ticks);
  if (time.ticks < 1) throw new ModelError('time.ticks must be at least 1');
  if (!(time.perDay > 0)) throw new ModelError('time.perDay must be above 0');
  return { p: R.p, time };
}

export function resolveSpec(prep, spec = {}) {
  const strategy = spec.strategy ?? 'default';
  if (strategy !== 'default' && !prep.strategies[strategy]) throw new ModelError(`unknown strategy "${strategy}"`);
  const base = strategy === 'default' ? {} : prep.strategies[strategy].set;
  return { ...base, ...(spec.set ?? {}) };
}

export function paramsOf(prep) { return prep.params.map((p) => p.name); }

export function describeModel(prep) {
  return {
    name: prep.name,
    params: prep.params.length,
    states: prep.states.map((s) => s.name),
    derived: prep.derived.map((d) => d.name),
    rules: prep.rules.length,
    marks: prep.marks.map((m) => m.name),
    measures: prep.measures.map((m) => m.name),
    record: prep.record.map((r) => r.name),
    strategies: Object.keys(prep.strategies),
    targets: prep.targets.length,
  };
}

export { LIMITS, parse };
