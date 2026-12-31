import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { colour, DETAIL, estimate, lint, resolve } from '../src/recipe.mjs';
import { ageToMacro, BY_ID, GROUPS, resolveSliders, SLIDERS } from '../src/sliders.mjs';
import { TARGETS } from '../src/targets.mjs';

const levels = (r, level) => r.findings.filter((f) => f.level === level);
const at = (r, path) => r.findings.find((f) => f.path === path);

test('every slider has a unique id, a group, a sane range and a shape behind it', () => {
  const all = new Set(Object.values(TARGETS).flat());
  assert.equal(new Set(SLIDERS.map((s) => s.id)).size, SLIDERS.length);
  for (const s of SLIDERS) {
    assert.ok(GROUPS.includes(s.group), s.id);
    assert.ok(s.min < s.max && s.default >= s.min && s.default <= s.max, s.id);
    if (s.macro || s.shapes) continue;
    assert.ok(all.has(s.high), `${s.id} has no shape for its positive end`);
    assert.equal(s.min < 0, Boolean(s.low), `${s.id}: a negative range needs a shape for the negative end`);
  }
  for (const id of ['fat.belly', 'muscle.chest', 'breasts.size', 'nose.hump', 'eyes.bag-out', 'chin.triangle', 'ears.wing', 'mouth.upperlip-volume']) assert.ok(BY_ID.has(id), id);
});

test('BodyForge builds adults only', () => {
  assert.equal(BY_ID.get('body.age').min, 18);
  assert.equal(BY_ID.get('head.age').min, 0);
  const r = lint({ sliders: { 'body.age': 12 } });
  assert.equal(r.ok, false);
  assert.match(at(r, 'sliders.body.age').message, /adults only/);
  assert.ok(ageToMacro(18) > 0.35 && Math.abs(ageToMacro(25) - 0.5) < 1e-9 && Math.abs(ageToMacro(90) - 1) < 1e-9);
});

test('sliders resolve to MakeHuman macros and shape files', () => {
  const r = resolveSliders({ 'body.sex': 1, 'fat.overall': 0.8, 'fat.belly': 0.5, 'nose.hump': -0.3, 'head.square': 0.4, 'nose.trans-up': -0.5 });
  assert.deepEqual(r.macro, { gender: 1, weight: 0.8 });
  const byName = Object.fromEntries(r.targets.map((t) => [t.name, t.weight]));
  assert.equal(byName['stomach-pregnant-incr'], 0.35);
  assert.equal(byName['measure-waist-circ-incr'], 0.25);
  assert.equal(byName['nose-hump-decr'], 0.3);
  assert.equal(byName['head-square'], 0.4);
  assert.equal(byName['nose-trans-down'], 0.5);
  assert.deepEqual(resolveSliders({ 'fat.waist': 0.8, 'torso.measure-waist-circ': 0.6 }).cut, [{ id: 'torso.measure-waist-circ', wanted: 1.4, got: 1 }]);
  assert.throws(() => resolveSliders({ nope: 1 }), /no such slider/);
});

test('lint explains what is wrong and how to fix it', () => {
  const r = lint({ name: 'Bad Name', height: 3, sliders: { 'nose.humpp': 0.4, 'fat.belly': 2, 'muscle.chest': 'big' }, look: { hairColor: '#fff', hair: 'long', underwearColour: 'grey' }, detail: 'huge', skin: 'x', triangles: 5 });
  assert.equal(r.ok, false);
  assert.match(at(r, 'sliders.nose.humpp').fix, /"nose\.hump"/);
  assert.match(at(r, 'sliders.fat.belly').message, /out of range/);
  assert.match(at(r, 'sliders.muscle.chest').message, /number/);
  assert.match(at(r, 'look.hairColor').fix, /hairColour/);
  assert.ok(at(r, 'look.hair') && at(r, 'look.underwearColour') && at(r, 'detail') && at(r, 'name') && at(r, 'height'));
  assert.match(at(r, 'skin').fix, /under "look"/);
  assert.match(at(r, 'triangles').fix, /under "detail"/);
  assert.equal(lint('x').ok, false);
});

test('lint warns about recipes that build but are probably not meant', () => {
  const r = lint({ sliders: { 'body.sex': 1, 'breasts.size': 0.9, 'muscle.abs': 0.8, 'fat.belly': 0.8, 'fat.waist': 0.8, 'torso.measure-waist-circ': 0.9 }, detail: { triangles: 1000, texture: 128, influences: 1 } });
  assert.equal(r.ok, true);
  const text = levels(r, 'warning').map((f) => f.message).join('\n');
  for (const part of [/breast sliders/, /pull against each other/, /cut off/, /fingers and face/, /eyes and brows/, /creases sharply/]) assert.match(text, part);
  assert.match(levels(lint({ sliders: { 'body.age': 30 } }), 'hint')[0].message, /body\.sex is not set/);
});

test('lint checks asset names only when it knows what is installed', () => {
  const assets = { skins: ['young_asian_female', 'old_caucasian_male'], eyes: ['brown', 'green'], brows: ['eyebrow001'] };
  assert.equal(lint({ look: { skin: 'young_asian_femal', eyes: 'purple' } }).ok, true);
  const r = lint({ look: { skin: 'young_asian_femal', eyes: 'purple' } }, { assets });
  assert.equal(r.ok, false);
  assert.match(at(r, 'look.skin').fix, /young_asian_female/);
  assert.ok(at(r, 'look.eyes'));
});

test('defaults: skin by sex, age and ethnicity; underwear by sex; detail levels', () => {
  const a = lint({ sliders: { 'body.sex': 0, 'body.age': 70 }, ethnicity: { asian: 3, caucasian: 1 } }).recipe;
  assert.equal(a.look.skin, 'old_asian_female');
  assert.equal(a.look.underwear, 'briefs+top');
  assert.deepEqual(a.ethnicity, { african: 0, asian: 0.75, caucasian: 0.25 });
  assert.equal(lint({ sliders: { 'body.sex': 1 } }).recipe.look.underwear, 'briefs');
  assert.deepEqual(lint({ detail: 'tiny' }).recipe.detail, DETAIL.tiny);
  assert.equal(lint({ detail: { triangles: 4000 } }).recipe.detail.texture, DETAIL.game.texture);
  assert.equal(estimate(lint({ detail: 'full' }).recipe).triangles, 26928);
  assert.ok(estimate(lint({ detail: 'tiny' }).recipe).approxKB < estimate(lint({ detail: 'game' }).recipe).approxKB);
  assert.deepEqual(colour('#ff0080'), [1, 0, 0.502]);
  assert.equal(colour('red'), null);
});

test('a checked recipe resolves to the job the Blender script reads', () => {
  const job = resolve(lint({ name: 'x', height: 2.05, sliders: { 'body.sex': 0, 'body.age': 25, 'breasts.size': 0.7, 'nose.hump': 0.5 }, look: { underwear: 'none', brows: 'none', skinTone: 0.6 }, detail: 'tiny' }).recipe, { out: 'o.glb', preview: 'p.png', report: 'r.json' });
  assert.deepEqual(job.macro, { gender: 0, muscle: 0.5, weight: 0.5, proportions: 0.5, cupsize: 0.7, firmness: 0.5, age: 0.5, height: 1, race: { african: 0.3333, asian: 0.3333, caucasian: 0.3333 } });
  assert.deepEqual(job.targets, [{ name: 'nose-hump-incr', weight: 0.5 }]);
  assert.equal(job.briefs, null);
  assert.equal(job.top, null);
  assert.equal(job.brows, null);
  assert.deepEqual(job.skinGain, [0.6, 0.6, 0.6]);
  assert.deepEqual([job.triangles, job.texture, job.bones, job.influences, job.out], [2500, 256, 'tiny', 2, 'o.glb']);
});

test('the example recipes are clean', () => {
  const dir = new URL('../recipes/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 5);
  for (const f of files) {
    const r = lint(JSON.parse(readFileSync(new URL(f, dir), 'utf8')));
    assert.deepEqual(r.findings.filter((x) => x.level !== 'hint'), [], f);
  }
});
