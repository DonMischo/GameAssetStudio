import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareModel } from '../src/model.mjs';
import { simulate, check, sweepRun, compareRun } from '../src/run.mjs';
import { ModelError } from '../src/expr.mjs';
import { seedFor, mulberry32 } from '../src/engine.mjs';
import { statOf } from '../src/analysis.mjs';
import { runVariant, runOnce } from '../src/engine.mjs';
import { resolveVariant } from '../src/model.mjs';

// Invented model: a store that leaks each tick (keep / 1000 of its charge survives) and gets a fixed
// kick every `gap` ticks, with integer flooring. The reference is a plain loop written here.
const store = (ticks = 500) => ({
  params: { gap: 5, keep: 700, kick: 3000, limit: 9000 },
  time: { ticks },
  state: { charge: 0, sparks: 0 },
  rules: [
    { name: 'leak', do: ['charge = floor(charge * keep / 1000)'] },
    { name: 'kick', when: 'tick % gap == 0', do: ['charge += kick', 'sparks += 1'] },
  ],
  marks: { full: { when: 'charge >= limit', value: 'sparks' } },
});
const reference = (gap, { keep = 700, kick = 3000, limit = 9000, ticks = 500 } = {}) => {
  let charge = 0, sparks = 0;
  for (let t = 0; t < ticks; t++) {
    charge = Math.floor((charge * keep) / 1000);
    if (t % gap === 0) {
      charge += kick;
      sparks++;
      if (charge >= limit) return sparks;
    }
  }
  return null;
};

test('integer store: sparks until full, matching a plain reference loop, including never', () => {
  const prep = prepareModel(store());
  for (const gap of [1, 2, 3, 5, 7, 50]) {
    const r = simulate(prep, { runs: 1, seed: 1, profile: 'cli', set: { gap } });
    const got = Number.isFinite(r.res.values.full[0]) ? r.res.values.full[0] : null;
    assert.equal(got, reference(gap), `gap ${gap}`);
  }
  assert.equal(reference(50), null); // the reference itself says "never" for this gap
});

test('a counter that repeats a rule per repetition re-checks "when" each time', () => {
  const prep = prepareModel({
    time: { ticks: 1 },
    state: { x: 0 },
    rules: [{ name: 'fill', when: 'x < 3', repeat: '10', do: ['x += 1'] }],
  });
  const r = simulate(prep, { runs: 1 });
  assert.equal(r.res.measures.x ?? null, null); // no measure defined, so none in the result
  const prep2 = prepareModel({ time: { ticks: 1 }, state: { x: 0 }, rules: [{ name: 'fill', when: 'x < 3', repeat: '10', do: ['x += 1'] }], measures: { final: 'x' } });
  assert.equal(simulate(prep2, { runs: 1 }).res.measures.final[0], 3);
});

test('rules run in order and each assignment is visible to the next rule', () => {
  const prep = prepareModel({
    time: { ticks: 1 },
    state: { a: 1, b: 0 },
    rules: [{ name: 'one', do: ['a = a + 1'] }, { name: 'two', do: ['b = a * 10'] }],
    measures: { b: 'b' },
  });
  assert.equal(simulate(prep, { runs: 1 }).res.measures.b[0], 20);
});

test('never-reached marks are NaN, left out of percentiles, and counted in "reached"', () => {
  const prep = prepareModel({
    time: { ticks: 10 },
    state: { x: 0 },
    rules: [{ name: 'grow', do: ['x += 1'] }],
    marks: { big: { when: 'x >= 5' }, huge: { when: 'x >= 50' } },
  });
  const r = simulate(prep, { runs: 3 });
  assert.equal(statOf(r.res.marks.big, 'reached'), 1);
  assert.equal(statOf(r.res.marks.huge, 'reached'), 0);
  assert.equal(statOf(r.res.marks.huge, 'median'), null);
  assert.equal(statOf(r.res.marks.big, 'median'), 4); // hour 4 is the tick where x reaches 5 (t = 4)
});

test('from-relative marks report time since their start', () => {
  const prep = prepareModel({
    time: { ticks: 50, hoursPerTick: 2 },
    state: { x: 0 },
    rules: [{ name: 'grow', do: ['x += 1'] }],
    marks: { after: { when: 'x >= 30', from: '10' } },
  });
  // reached at tick 29 (x = 30 after tick 29), measured from tick 10 at 2 hours per tick
  assert.equal(simulate(prep, { runs: 1 }).res.marks.after[0], (29 - 10) * 2);
});

test('same seed gives the same runs; the run index picks the stream, not the strategy', () => {
  const model = {
    time: { ticks: 20 },
    params: { p: 0.5 },
    state: { x: 0 },
    rules: [{ name: 'coin', chance: 'p', do: ['x += 1'] }],
    measures: { x: 'x' },
    strategies: { biased: { set: { p: 0.9 } } },
  };
  const prep = prepareModel(model);
  const a = simulate(prep, { runs: 50, seed: 7 }).res.measures.x;
  const b = simulate(prep, { runs: 50, seed: 7 }).res.measures.x;
  assert.deepEqual(Array.from(a), Array.from(b));
  const c = simulate(prep, { runs: 50, seed: 8 }).res.measures.x;
  assert.notDeepEqual(Array.from(a), Array.from(c));
  assert.notEqual(seedFor(7, 0), seedFor(7, 1));
  assert.equal(mulberry32(seedFor(7, 3))(), mulberry32(seedFor(7, 3))());
});

test('NaN and infinity are errors that name the rule', () => {
  const prep = prepareModel({ time: { ticks: 2 }, state: { x: 1 }, rules: [{ name: 'split', do: ['x = x / (x - 1)'] }] });
  assert.throws(() => simulate(prep, { runs: 1 }), (e) => e instanceof ModelError && /rule "split"/.test(e.message));
});

test('stop condition ends a run early; series after the stop stay NaN', () => {
  const prep = prepareModel({
    time: { ticks: 100 },
    state: { x: 0 },
    rules: [{ name: 'grow', do: ['x += 1'] }],
    stop: 'x >= 3',
    record: { x: 'x' },
    measures: { ticks: 'tick' },
  });
  const r = simulate(prep, { runs: 1 });
  assert.equal(r.res.measures.ticks[0], 2);
  assert.ok(Number.isNaN(r.res.series.x.data[5]));
});

test('targets: strategy plus overrides, pass and miss, and a never-reached median', () => {
  const prep = prepareModel({
    time: { ticks: 10 },
    params: { rate: 1 },
    state: { x: 0 },
    rules: [{ name: 'grow', do: ['x += rate'] }],
    marks: { ten: { when: 'x >= 10' } },
    strategies: { fast: { set: { rate: 2 } } },
    targets: [
      { name: 'fast reaches 10 by median hour 5', strategy: 'fast', metric: 'mark:ten', stat: 'median', between: [0, 5] },
      { name: 'default reaches 10 in every run', metric: 'mark:ten', stat: 'reached', between: [1, 1] },
      { name: 'default misses', metric: 'at:x', at: 3, stat: 'median', between: [100, 200] },
      { name: 'x after 3 ticks is 4', metric: 'at:x', at: 3, stat: 'median', between: [4, 4] },
    ],
  });
  const r = check(prep, { runs: 4, seed: 1, profile: 'cli' });
  assert.deepEqual(r.rows.map((x) => x.pass), [true, true, false, true]);
  assert.equal(r.miss, 1);
});

test('budget limits refuse oversized calls before any run starts', () => {
  const prep = prepareModel(store(30000));
  assert.throws(() => simulate(prep, { runs: 2001, seed: 1, profile: 'mcp' }), /above the mcp limit/);
  assert.throws(() => simulate(prep, { runs: 2, seed: 1, profile: 'mcp', set: {} }), /ticks 30000 is above/);
});

test('sweep and compare return consistent tables', () => {
  const prep = prepareModel({
    time: { ticks: 5 },
    params: { rate: 1 },
    state: { x: 0 },
    rules: [{ name: 'grow', do: ['x += rate'] }],
    measures: { x: 'x' },
  });
  const s = sweepRun(prep, { param: 'rate', values: [1, 2], metric: 'measure:x', stat: 'median', runs: 3, profile: 'cli' });
  assert.match(s.text, /rate = 1/);
  assert.match(s.text, /\b10\b/);
  const c = compareRun(prep, { a: {}, b: { set: { rate: 3 } }, metrics: ['measure:x'], runs: 3, profile: 'cli' });
  assert.equal(c.cmp.rows[0].paired.meanDiff, 10);
});

test('unknown names and bad params are model errors', () => {
  assert.throws(() => prepareModel({ time: { ticks: 1 }, state: { x: 0 }, rules: [{ name: 'r', do: ['y = 1'] }] }), /"y" is not a state/);
  assert.throws(() => prepareModel({ time: { ticks: 1 }, state: { x: 0 }, rules: [{ name: 'r', do: ['x * 2'] }] }), /statement must look like/);
  assert.throws(() => prepareModel({ time: { ticks: 1 }, state: { x: 0 }, bogus: 1 }), /unknown top-level key/);
  assert.throws(() => prepareModel({ time: { ticks: 1 }, params: { a: 1 }, state: { tick: 0 } }), /built-in name/);
});

test('a target with a bad stat or missing name is rejected at load time', () => {
  assert.throws(() => prepareModel({
    time: { ticks: 1 }, state: { x: 0 }, measures: { x: 'x' },
    targets: [{ metric: 'measure:x', stat: 'mode', between: [0, 1] }],
  }), /stat must be one of/);
  assert.throws(() => prepareModel({
    time: { ticks: 1 }, state: { x: 0 },
    targets: [{ metric: 'mark:nope', stat: 'median', between: [0, 1] }],
  }), /no mark named/);
});

test('a huge repeat is refused in its tick, so one rule cannot hang a call', () => {
  const prep = prepareModel({ time: { ticks: 5 }, state: { x: 0 }, rules: [{ name: 'flood', repeat: '1e300', do: ['x += 1'] }] });
  const t0 = Date.now();
  assert.throws(() => simulate(prep, { runs: 1, profile: 'cli' }), /repeat .* is above 10000 per tick/);
  assert.ok(Date.now() - t0 < 2000);
});

test('the deadline is checked inside a run, not only between runs', () => {
  const prep = prepareModel({ time: { ticks: 1000 }, state: { x: 0 }, rules: [{ name: 'g', do: ['x += 1'] }] });
  const variant = resolveVariant(prep, {});
  assert.throws(() => runOnce(prep, variant, 0, 1, { deadline: Date.now() - 1 }), /wall-clock deadline reached at tick 0/);
  assert.throws(() => runVariant(prep, {}, { runs: 1, seed: 1, profile: 'cli', deadline: Date.now() - 1 }), /wall-clock deadline/);
});

test('result labels name the strategy and its overrides', () => {
  const prep = prepareModel({ time: { ticks: 2 }, params: { k: 1 }, state: { x: 0 }, rules: [{ name: 'g', do: ['x += k'] }], strategies: { fast: { set: { k: 2 } } } });
  assert.equal(simulate(prep, { runs: 1 }).res.label, 'default');
  assert.equal(simulate(prep, { runs: 1, strategy: 'fast' }).res.label, 'fast');
  assert.equal(simulate(prep, { runs: 1, set: { k: 3 } }).res.label, 'default (k=3)');
});

test('a doubling chain of derived values is refused at load time, not at run time', () => {
  const derived = { d0: 'x' };
  for (let i = 1; i <= 50; i++) derived[`d${i}`] = `d${i - 1} + d${i - 1}`;
  const t0 = Date.now();
  assert.throws(() => prepareModel({ time: { ticks: 2 }, state: { x: 1 }, derived }), /steps, above 5000/);
  assert.ok(Date.now() - t0 < 2000);
});

test('names that look like object members are safe as strategies, marks and measures', () => {
  const prep = prepareModel({
    time: { ticks: 2 }, state: { x: 0 }, rules: [{ name: 'g', do: ['x += 1'] }],
    measures: { final: 'x' }, marks: { ten: { when: 'x >= 1' } },
  });
  assert.throws(() => simulate(prep, { runs: 1, strategy: 'constructor' }), /unknown strategy "constructor"/);
  const protoMark = JSON.parse('{"marks":{"__proto__":{"when":"x >= 1"}}}');
  assert.throws(() => prepareModel({ time: { ticks: 1 }, state: { x: 0 }, ...protoMark }), /mark name/);
  const pc = prepareModel({ time: { ticks: 1 }, state: { x: 0 }, rules: [{ name: 'g', do: ['x += 1'] }], measures: { constructor: 'x' } });
  assert.equal(simulate(pc, { runs: 1 }).res.measures.constructor[0], 1);
});
