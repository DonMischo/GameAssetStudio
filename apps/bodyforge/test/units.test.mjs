import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { colour, DETAIL, estimate, lint, resolve } from '../src/recipe.mjs';
import { ageToMacro, BY_ID, GROUPS, resolveSliders, SLIDERS } from '../src/sliders.mjs';
import { components, macroStack, morph, readShape, shapeStack } from '../src/shape.mjs';
import { TARGETS } from '../src/targets.mjs';
import { creditsText } from '../src/dress.mjs';
import { catalogue, describe as garment, EDGES, FABRICS, FITS, GARMENTS, pattern, PATTERNS, PLACES, SEAMS, STITCHES } from '../src/wear.mjs';
import { SHAPES } from '../src/props.mjs';
import { thin } from '../src/thin.mjs';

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

// MakeHuman's own description of its big sliders, cut down to what the test needs
const MACRO = { macrotargets: Object.fromEntries(Object.entries({
  gender: [[-0.01, 1.01, 'female', 'male']],
  age: [[-0.01, 0.1874998, 'baby', 'child'], [0.1874999, 0.49998, 'child', 'young'], [0.49999, 1.01, 'young', 'old']],
  muscle: [[-0.01, 0.49998, 'minmuscle', 'averagemuscle'], [0.49999, 1.01, 'averagemuscle', 'maxmuscle']],
  weight: [[-0.01, 0.49998, 'minweight', 'averageweight'], [0.49999, 1.01, 'averageweight', 'maxweight']],
  proportions: [[-0.01, 0.4999, 'uncommonproportions', ''], [0.5, 1.01, '', 'idealproportions']],
  height: [[-0.01, 0.49, 'minheight', ''], [0.51, 1.01, '', 'maxheight']],
  cupsize: [[-0.01, 0.49998, 'mincup', 'averagecup'], [0.49999, 1.01, 'averagecup', 'maxcup']],
  firmness: [[-0.01, 0.4998, 'minfirmness', 'averagefirmness'], [0.4999, 1.01, 'averagefirmness', 'maxfirmness']],
}).map(([k, parts]) => [k, { parts: parts.map(([lowest, highest, low, high]) => ({ lowest, highest, low, high })) }])) };

test('the live view weighs MakeHuman\'s macro shapes as MPFB does', () => {
  // the numbers are MPFB's own answers for these values (TargetService.calculate_target_stack_from_macro_info_dict)
  const near = (stack, key, weight) => assert.ok(Math.abs((stack.find((s) => s.key === key)?.weight ?? 0) - weight) < 2e-4, `${key}: ${stack.find((s) => s.key === key)?.weight} is not ${weight}`);
  const female = macroStack({ gender: 0, age: 0.5, muscle: 0.5, weight: 0.5, proportions: 0.5, height: 0.5, cupsize: 0.5, firmness: 0.5, race: { african: 0.3333, asian: 0.3333, caucasian: 0.3333 } }, MACRO, (k) => !k.endsWith('averagecup-averagefirmness'));
  assert.deepEqual(female.map((s) => s.key), ['macrodetails/african-female-young', 'macrodetails/asian-female-young', 'macrodetails/caucasian-female-young', 'macrodetails/universal-female-young-averagemuscle-averageweight']);
  near(female, 'macrodetails/universal-female-young-averagemuscle-averageweight', 0.9902);
  near(female, 'macrodetails/asian-female-young', 0.33);
  const old = macroStack({ gender: 1, age: 1, muscle: 1, weight: 0, proportions: 0, height: 1, cupsize: 1, firmness: 0, race: { african: 1, asian: 0, caucasian: 0 } }, MACRO);
  near(old, 'macrodetails/african-male-old', 0.9708);
  near(old, 'macrodetails/universal-male-old-maxmuscle-minweight', 0.9331);
  near(old, 'macrodetails/height/male-old-maxmuscle-minweight-maxheight', 0.9144);
  near(old, 'macrodetails/proportions/male-old-maxmuscle-minweight-uncommonproportions', 0.9148);
  near(old, 'breast/female-old-maxmuscle-minweight-maxcup-minfirmness', 0.9058); // not scaled by the sex slider
  assert.equal(old.length, 20);
  assert.deepEqual(components(MACRO, 'height', 0.5), [], 'between two parts there is no shape');
});

test('a job becomes shapes on the base mesh, both sides of a sided shape included', () => {
  const keys = ['nose/nose-hump-incr', 'arms/l-upperarm-fat-incr', 'arms/r-upperarm-fat-incr', 'macrodetails/universal-female-young-averagemuscle-averageweight'];
  const stack = shapeStack({ macro: { gender: 0, age: 0.5, race: {} }, targets: [{ name: 'nose-hump-incr', weight: 0.5 }, { name: 'upperarm-fat-incr', weight: 0.25 }, { name: 'not-installed', weight: 1 }] }, MACRO, keys);
  assert.deepEqual(stack.map((s) => [s.key, +s.weight.toFixed(3)]), [[keys[3], 0.99], [keys[0], 0.5], [keys[1], 0.25], [keys[2], 0.25]]);
  // a shape file as the page server sends it: count, points (padded to four bytes), x y z each
  const file = Buffer.alloc(4 + 8 + 36);
  file.writeUInt32LE(3);
  [0, 2, 3].forEach((p, i) => file.writeUInt16LE(p, 4 + i * 2));
  [1, 0, 0, 0, 2, 0, 0, 0, -4].forEach((x, i) => file.writeFloatLE(x, 12 + i * 4));
  const shape = readShape(file);
  assert.deepEqual([...shape.index], [0, 2, 3]);
  const base = new Float32Array(12).fill(1);
  assert.deepEqual([...morph(base, [{ shape, weight: 0.5 }, { shape, weight: 0.5 }])], [2, 1, 1, 1, 1, 1, 1, 3, 1, 1, 1, -3]);
  assert.deepEqual([...base], new Array(12).fill(1), 'the base mesh is left as it is');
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

// ---- clothes and hair -------------------------------------------------------------------------
const PACK = {
  clothes: [{ name: 'shoes04', licence: 'CC0', author: 'The MakeHuman team' }, { name: 'coat_by', licence: 'CC-BY', author: 'Someone' }, { name: 'coat_closed', licence: 'AGPL3', author: 'Someone' }],
  hair: [{ name: 'long01', licence: 'CC0', author: 'The MakeHuman team' }, { name: 'curls_by', licence: 'CC-BY', author: 'Someone' }, { name: 'bob_closed', licence: 'AGPL3', author: 'Someone' }],
};

test('every garment has a fit, a fabric, a colour and numbers that lie in their ranges', () => {
  const list = catalogue();
  assert.equal(list.length, Object.keys(GARMENTS).length);
  for (const name of ['pullover', 'tshirt', 'jeans', 'leggings', 'bra', 'briefs', 'jacket', 'cape', 'shoulderpads']) assert.ok(GARMENTS[name], name);
  for (const g of list) {
    assert.ok(FABRICS[g.fabric], `${g.name}: fabric`);
    assert.ok(g.fit === null || FITS[g.fit], `${g.name}: fit`);
    assert.ok(colour(g.colour), `${g.name}: colour`);
    for (const [p, r] of Object.entries(g.params)) assert.ok(r.min < r.max && r.default >= r.min && r.default <= r.max, `${g.name}.${p}: ${r.default} is not in ${r.min}..${r.max}`);
    assert.equal(lint({ wear: [g.name] }).ok, true, `${g.name} alone is a clean recipe`);
  }
  const order = Object.values(FITS).map((f) => f.ease);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'tight to oversized stand further and further off the skin');
});

test('a garment takes its own numbers, a fit, a fabric and a colour', () => {
  const g = garment({ garment: 'tshirt', sleeve: 0.5, fit: 'oversized', fabric: 'knit', colour: '#102030' });
  assert.equal(g.cover.arm[1], 0.5);
  assert.equal(g.fit.ease, FITS.oversized.ease);
  assert.equal(g.fabric.pattern, 'knit');
  assert.equal(garment({ garment: 'tshirt', ease: 0.05 }).fit.ease, 0.05);
  assert.equal(garment({ garment: 'cape', length: 0.4 }).drape.length, 0.4);
  assert.equal(garment({ garment: 'shoulderpads', size: 0.12 }).near.r, 0.12);
});

test('lint checks what is worn and says how to fix it', () => {
  const r = lint({ wear: ['tshrt', { garment: 'jeans', leg: 3 }, { garment: 'pullover', fit: 'huge' }, { garment: 'bra', sleeve: 1 }, { asset: 'shoes04', fit: 'tight' }, 7] });
  assert.equal(r.ok, false);
  assert.match(at(r, 'wear[0]').fix, /tshirt/);
  assert.match(at(r, 'wear[1].leg').message, /from 0\.15 to 1/);
  assert.match(at(r, 'wear[2].fit').message, /tight, regular, loose, oversized/);
  assert.match(at(r, 'wear[3].sleeve').message, /unknown key/);
  assert.match(at(r, 'wear[4].fit').message, /unknown key/);
  assert.ok(at(r, 'wear[5]'));
  assert.equal(lint({ wear: 'tshirt' }).ok, false);
  assert.ok(levels(lint({ wear: ['jeans', 'leggings'] }), 'warning').length, 'two pairs of trousers');
  assert.ok(levels(lint({ wear: ['tshirt', 'tshirt'] }), 'warning').length, 'the same piece twice');
  // worn underwear replaces the painted one
  assert.equal(lint({ sliders: { 'body.sex': 0 }, wear: ['bra', 'briefs'] }).recipe.look.underwear, 'none');
});

test('names of installed clothes and hair are checked when the list is at hand', () => {
  // without the list: a MakeHuman name is taken on trust, with a hint
  const blind = lint({ wear: ['shoes04'], look: { hair: 'long01' } });
  assert.equal(blind.ok, true);
  assert.deepEqual(blind.recipe.wear, [{ asset: 'shoes04' }]);
  assert.equal(levels(blind, 'hint').length, 2);
  const seen = lint({ wear: ['shoes04', { asset: 'shoes4' }], look: { hair: 'long1' } }, { assets: PACK });
  assert.equal(seen.ok, false);
  assert.match(at(seen, 'wear[1]').fix, /shoes04/);
  assert.match(at(seen, 'look.hair').fix, /long01/);
});

test('licences: CC0 is used, CC-BY must be credited, anything else is refused', () => {
  const free = lint({ wear: [{ asset: 'shoes04' }], look: { hair: 'long01' } }, { assets: PACK });
  assert.equal(free.findings.filter((f) => f.level !== 'hint').length, 0);
  const by = lint({ wear: [{ asset: 'coat_by' }], look: { hair: 'curls_by' } }, { assets: PACK });
  assert.equal(by.ok, true);
  assert.match(at(by, 'wear[0]').message, /CC-BY by Someone.*must credit/);
  assert.match(at(by, 'look.hair').message, /must credit/);
  const closed = lint({ wear: [{ asset: 'coat_closed' }], look: { hair: 'bob_closed' } }, { assets: PACK });
  assert.equal(closed.ok, false);
  assert.match(at(closed, 'wear[0]').message, /AGPL3/);
  assert.match(at(closed, 'look.hair').fix, /long01/);
  const text = creditsText('guard', [{ what: 'hair', name: 'curls_by', author: 'Someone', licence: 'CC-BY', source: 'http://example.org/curls' }, { what: 'body', name: 'base', author: 'The MakeHuman team', licence: 'CC0', source: null }]);
  assert.match(text, /hair: curls_by - by Someone, CC-BY, http:\/\/example\.org\/curls.*must be credited/);
  assert.match(text, /body: base - by The MakeHuman team, CC0\n/);
});

test('what is worn reaches the job: garments described, assets named, hair as an asset', () => {
  const r = lint({ wear: [{ garment: 'jeans', colour: '#ff0000' }, { asset: 'shoes04', colour: '#000000' }], look: { hair: 'long01', hairColour: '#102030' } }, { assets: PACK });
  const job = resolve(r.recipe, {});
  assert.equal(job.wear.length, 3);
  assert.equal(job.wear[0].kind, 'shell');
  assert.deepEqual(job.wear[0].colour.map((c) => +c.toFixed(2)), [1, 0, 0]);
  assert.equal(job.wear[0].fabric.pattern, 'twill');
  assert.deepEqual({ kind: job.wear[1].kind, folder: job.wear[1].folder, name: job.wear[1].name }, { kind: 'asset', folder: 'clothes', name: 'shoes04' });
  assert.deepEqual({ folder: job.wear[2].folder, name: job.wear[2].name }, { folder: 'hair', name: 'long01' });
  assert.ok(job.wear[2].tint, 'hairColour dyes a hair model');
  assert.equal(resolve(lint({}).recipe, {}).wear.length, 0);
});

test('every fabric has a weave picture that repeats', () => {
  for (const [name, f] of Object.entries(FABRICS)) {
    const w = pattern(f.pattern);
    assert.equal(w.pixels.length, w.size * w.size, name);
    assert.ok(w.pixels.every((x) => x >= 0 && x <= 255), name);
    assert.ok(f.roughness >= 0 && f.roughness <= 1 && f.tile > 0, name);
  }
  assert.ok(new Set(pattern('knit').pixels).size > 2, 'a weave is not one flat colour');
});

test('a garment carries its finish: edge, bands that grip, seams, a closure, lights', () => {
  const jacket = garment({ garment: 'jacket' });
  assert.equal(jacket.seams.find(([seam]) => seam === 'front')[1], 'zip');
  assert.ok(jacket.bands.some((b) => b.grips), 'a ribbed hem pulls the jacket in');
  assert.equal(garment({ garment: 'jacket', open: 0.1 }).seams.some(([seam]) => seam === 'front'), false, 'an open front has two edges and no seam');
  assert.equal(garment({ garment: 'jacket', closure: 'buttons' }).seams.find(([seam]) => seam === 'front')[1], 'buttons');
  for (const g of Object.keys(GARMENTS)) {
    const d = garment({ garment: g });
    assert.ok(EDGES[d.edge], g + ': edge');
    for (const [seam, style] of d.seams) assert.ok(SEAMS[seam] && STITCHES[style], g + ': seam ' + seam + ' ' + style);
    for (const b of d.bands) assert.ok(EDGES[b.style] && b.width > 0, g + ': band');
  }
  const lit = garment({ garment: 'tshirt', lights: [{ at: 'chest', pattern: 'bars', colour: '#ff0000' }] }).lights[0];
  assert.equal(lit.part, PLACES.chest.part);
  assert.ok(lit.to > lit.from && lit.emission > 0 && PATTERNS[lit.pattern]);
});

test('lint checks the finish of a piece', () => {
  const fine = lint({ wear: [{ garment: 'jeans', stitch: '#c58a3c', seams: ['outseam', ['inseam', 'double']], folds: 1.5, worn: 0.4, edge: 'hem' }, { garment: 'belt', studs: 2 }, { garment: 'tshirt', lights: [{ at: 'chest' }] }, { garment: 'jacket', open: 0.1, closure: 'buttons' }, 'buckle'] });
  assert.equal(fine.ok, true, JSON.stringify(fine.findings));
  assert.equal(fine.estimate.materials, 2, 'however many garments: the skin and one sheet of cloth');
  const r = lint({ wear: [{ garment: 'jeans', edge: 'frilly' }, { garment: 'tshirt', seams: ['nowhere'] }, { garment: 'pullover', closure: 'zip' }, { garment: 'gloves', lights: [{ at: 'chest' }] }, { garment: 'belt', studs: 9 }, { garment: 'jacket', lights: [{ at: 'moon' }] }] });
  assert.equal(r.ok, false);
  assert.match(at(r, 'wear[0].edge').fix, /hem/);
  assert.match(at(r, 'wear[1].seams').fix, /outseam/);
  assert.match(at(r, 'wear[2].closure').message, /no front that opens/);
  assert.match(at(r, 'wear[3].lights[0]').message, /does not cover the torso/);
  assert.ok(at(r, 'wear[4].studs'));
  assert.match(at(r, 'wear[5].lights[0]').fix, /chest/);
});

test('hard pieces are made on the body: points, faces, zones and a bone for each', () => {
  const J = { kneeL: [0.09, 0.5, 0], kneeR: [-0.09, 0.5, 0], ankleL: [0.09, 0.08, -0.02], ankleR: [-0.09, 0.08, -0.02], neck: [0, 1.45, -0.02], hipL: [0.09, 0.95, 0], hipR: [-0.09, 0.95, 0] };
  const body = { J: (name) => J[name], surface: () => 0.06 };
  const made = catalogue().filter((g) => g.made).map((g) => g.name);
  assert.deepEqual(made.sort(), Object.keys(SHAPES).sort());
  for (const name of made) {
    const item = garment({ garment: name, trim: '#9a45ff' }), part = SHAPES[item.shape.kind](item, body), points = part.positions.length / 3;
    assert.ok(points > 8 && part.positions.every(Number.isFinite), name);
    assert.ok(part.tri.every((v) => v < points), name);
    assert.equal(part.puv.length, part.tri.length * 2, name);
    assert.equal(part.pv.length, points * 2, name);
    assert.ok(part.zone.length === part.tri.length / 3 && part.zone.every((z) => part.zones[z]), name);
    assert.ok(part.bones.length === points && part.bones.every((b) => /^[a-z_0-9]+$/.test(b)), name);
  }
  // a pair is made on both sides, each side following its own bone
  const pair = SHAPES.speakers(garment({ garment: 'speakers' }), body);
  assert.deepEqual([...new Set(pair.bones)].sort(), ['calf_l', 'calf_r']);
  assert.ok(SHAPES.speakers(garment({ garment: 'speakers', size: 0.06 }), body).positions.some((x, i) => Math.abs(x - pair.positions[i]) > 0.005), 'size is taken');
});

test('thinning takes points away and moves none', () => {
  const n = 14, positions = [], puv = [], tri = [], at = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { positions.push(i, j, Math.sin(i * 0.4) * 0.3); at.push([i / n, j / n]); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
    for (const v of [a, b, d, a, d, c]) { tri.push(v); puv.push(...at[v]); }
  }
  const piece = { positions: new Float32Array(positions), tri: new Uint32Array(tri), puv: new Float32Array(puv) }, before = Float32Array.from(piece.positions);
  const left = thin(piece, 120);
  assert.ok(left <= 130 && left >= 100 && piece.tri.length === left * 3, left + ' faces');
  assert.deepEqual(piece.positions, before);
  piece.tri.forEach((v, k) => { assert.ok(Math.abs(piece.puv[k * 2] - at[v][0]) < 1e-6 && Math.abs(piece.puv[k * 2 + 1] - at[v][1]) < 1e-6, 'a corner keeps the place of its point on the sheet'); });
  const used = new Set(piece.tri);
  for (const corner of [0, n, n * (n + 1), (n + 1) * (n + 1) - 1]) assert.ok(used.has(corner), 'the corners of the cloth stay');
  assert.equal(thin(piece, 1000), left, 'nothing to do when there are few enough');
});
