// Runs a real build. Skipped when Blender or the MPFB add-on is missing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, probe } from '../src/build.mjs';
import { shapedBody } from '../src/dress.mjs';
import { lint, resolve } from '../src/recipe.mjs';
import { dress, GARMENTS } from '../src/wear.mjs';
import { openKit } from '../src/kit.mjs';
import { macroStack, morph, readShape } from '../src/shape.mjs';

let ready = null;
try {
  const p = await probe({});
  ready = p.mpfb && p.lowPolyEyes && p.skins.length ? p : null;
} catch {
  ready = null;
}

test('the live view reads mesh, shapes and skin from the MPFB install', { skip: ready ? false : 'needs Blender with the MPFB add-on and its asset packs' }, () => {
  const kit = openKit(ready.data);
  assert.ok(kit, 'the probe names the folder with MakeHuman\'s base mesh');
  const mesh = kit.mesh();
  const head = JSON.parse(mesh.subarray(4, 4 + mesh.readUInt32LE(0)).toString('utf8'));
  assert.ok(head.bodyPoints > 10000 && head.points >= head.bodyPoints && head.drawn >= head.bodyPoints - 2000 && head.triangles > 20000);
  for (const j of ['spine', 'chest', 'hip', 'shoulder', 'head']) assert.ok(head.joints[j], `no joint ${j}`);
  const stack = macroStack({ gender: 1, age: 0.6, muscle: 0.7, weight: 0.6, proportions: 0.5, height: 0.5, cupsize: 0.5, firmness: 0.5, race: { caucasian: 1 } }, kit.macro, (k) => kit.keys.includes(k));
  assert.ok(stack.length >= 8 && stack.every((s) => kit.keys.includes(s.key)));
  const [at, length] = head.arrays.base;
  const start = 4 + mesh.readUInt32LE(0) + at;
  const base = new Float32Array(mesh.buffer.slice(mesh.byteOffset + start, mesh.byteOffset + start + length * 4));
  const out = morph(base, stack.map(({ key, weight }) => ({ shape: readShape(kit.shape(key)), weight })));
  let moved = 0;
  for (let i = 0; i < out.length; i++) moved = Math.max(moved, Math.abs(out[i] - base[i]));
  assert.ok(moved > 0.05 && moved < 5, `the male shape moves points by up to ${moved} dm`);
  assert.equal(kit.shape('../../etc/passwd'), null);
  assert.equal(kit.skin('../x'), null);
  assert.ok(kit.skin(ready.skins[0])?.type.startsWith('image/'));
});

test('a recipe becomes a small rigged .glb at the tiny level', { skip: ready ? false : 'needs Blender with the MPFB add-on and its asset packs', timeout: 300000 }, async () => {
  const out = mkdtempSync(join(tmpdir(), 'bodyforge-test-'));
  try {
    const { report, files } = await build({ name: 'probe', height: 1.7, sliders: { 'body.sex': 0, 'body.age': 40, 'fat.belly': 0.4, 'nose.hump': 0.5, 'breasts.size': 0.6 }, look: { skin: ready.skins.includes('middleage_caucasian_female') ? 'auto' : ready.skins[0], eyes: ready.eyes[0], brows: ready.brows[0] ?? 'none' }, detail: 'tiny' }, { out });
    assert.equal(readFileSync(files.glb).subarray(0, 4).toString('latin1'), 'glTF');
    assert.ok(existsSync(files.preview) && existsSync(files.recipe));
    assert.ok(report.triangles <= 2500 && report.triangles > 2000, `triangles ${report.triangles}`);
    assert.equal(report.bones, 19);
    assert.equal(report.texture, 256);
    assert.ok(Math.abs(report.height - 1.7) < 0.005);
    assert.ok(report.bytes < 200 * 1024, `bytes ${report.bytes}`);
    assert.ok(report.joints.head[1] > 1.4 && report.joints['knee.l'][0] > 0, 'y is up and the left side is +x');
    await assert.rejects(build({ sliders: { 'body.age': 5 } }, { out }), /adults only/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('every garment is cut from a shaped body and stands off its skin', { skip: ready ? false : 'needs Blender with the MPFB add-on and its asset packs' }, () => {
  const kit = openKit(ready.data);
  for (const sliders of [{ 'body.sex': 0, 'fat.overall': 0.85, 'breasts.size': 0.8 }, { 'body.sex': 1, 'muscle.overall': 0.9 }]) {
    const { m, p } = shapedBody(resolve(lint({ sliders }).recipe, {}), kit);
    const cuts = new Map();
    for (const name of Object.keys(GARMENTS)) {
      const alone = dress(m, p, resolve(lint({ sliders, wear: [name] }).recipe, {}).wear, cuts);
      assert.equal(alone.pieces.length, 1, name);
      const { item, cut, positions, tri, cuv } = alone.pieces[0];
      assert.ok(positions.every(Number.isFinite), `${item.garment}: a point is not a number`);
      if (item.shape) {
        // a hard piece: a small mesh of its own with a place on the sheet, a zone and a bone for every part of it
        const q = alone.pieces[0];
        assert.ok(tri.length >= 12 * 3 && q.puv.length === tri.length * 2 && q.zone.length === tri.length / 3 && q.bones.length === positions.length / 3, item.garment);
        assert.ok(q.zone.every((z) => item.zones[z]) && q.bones.every((b) => typeof b === 'string' && b), item.garment);
        continue;
      }
      assert.ok(tri.length >= 60 * 3, `${item.garment}: ${tri.length / 3} triangles`);
      assert.equal(cuv.length, tri.length * 2, item.garment);
      if (item.drape) continue;
      assert.equal(alone.pieces[0].luv.length, tri.length * 2, `${item.garment}: a place on the skin's layout per corner`);
      // away from its hem, the cloth lies at least its ease off the skin it was cut from
      let inner = 0, close = 0;
      for (let i = 0; i < cut.count; i++) {
        if (cut.t[i] !== 0 || cut.grip[i] < 0.99) continue;      // a ribbed cuff grips: there the cloth lies on the skin
        inner++;
        const a = cut.a[i] * 3;
        if (Math.hypot(positions[i * 3] - p[a], positions[i * 3 + 1] - p[a + 1], positions[i * 3 + 2] - p[a + 2]) < item.fit.ease * 10 * 0.9) close++;
      }
      assert.ok(inner > 20 && close <= inner * 0.02, `${item.garment}: ${close} of ${inner} points lie closer to the skin than its ease`);
    }
    // worn together: skin under the clothes is left out, and so is cloth under other cloth
    const { pieces, hidden } = dress(m, p, resolve(lint({ sliders, wear: ['briefs', 'tshirt', 'jeans', 'pullover'] }).recipe, {}).wear, cuts);
    const covered = hidden.reduce((n, x) => n + x, 0);
    assert.ok(covered > m.n * 0.2 && covered < m.n * 0.6, `${covered} of ${m.n} skin points are covered`);
    const size = Object.fromEntries(pieces.map((q) => [q.item.garment, q.tri.length / 3]));
    assert.equal(size.briefs, 0, 'briefs under jeans are not built');
    assert.ok(size.tshirt < dress(m, p, resolve(lint({ sliders, wear: ['tshirt'] }).recipe, {}).wear, cuts).pieces[0].tri.length / 3, 'most of a T-shirt under a pullover is not built');
  }
  // a looser fit stands further off
  const far = (fit) => {
    const job = resolve(lint({ wear: [{ garment: 'pullover', fit }] }).recipe, {});
    const { m, p } = shapedBody(job, kit);
    const { cut, positions } = dress(m, p, job.wear).pieces[0];
    let sum = 0;
    for (let i = 0; i < cut.count; i++) sum += Math.hypot(positions[i * 3] - p[cut.a[i] * 3], positions[i * 3 + 1] - p[cut.a[i] * 3 + 1], positions[i * 3 + 2] - p[cut.a[i] * 3 + 2]);
    return sum / cut.count;
  };
  assert.ok(far('tight') < far('regular') && far('regular') < far('oversized'));
});

test('a dressed recipe builds: clothes and hair in the file, the budget kept, the credits written', { skip: ready ? false : 'needs Blender with the MPFB add-on and its asset packs', timeout: 300000 }, async () => {
  const out = mkdtempSync(join(tmpdir(), 'bodyforge-test-'));
  const shoes = ready.clothes.find((c) => c.name === 'shoes04' && c.licence === 'CC0');
  const hair = ready.hair.find((h) => h.name === 'long01' && h.licence === 'CC0');
  try {
    const wear = ['tshirt', { garment: 'jeans', fit: 'loose' }, 'belt', ...(shoes ? ['shoes04'] : [])];
    const { report, files } = await build({ name: 'dressed', sliders: { 'body.sex': 0, 'fat.overall': 0.6 }, look: { eyes: ready.eyes[0], brows: 'none', ...(hair ? { hair: 'long01' } : {}) }, wear, detail: 'small' }, { out });
    assert.deepEqual(report.wear.map((w) => w.name), ['jeans', 'tshirt', 'belt', ...(shoes ? ['shoes04'] : []), ...(hair ? ['long01'] : [])]);
    assert.ok(report.wear.every((w) => w.triangles > 20), JSON.stringify(report.wear));
    assert.ok(report.triangles <= 5000, `${report.triangles} triangles`);
    assert.ok(report.skinFacesLeftOut > 2000, 'skin under the clothes is left out');
    // all garments share one painted sheet and one material; a piece from the packs and a hair model have their own
    assert.equal(report.materials, 2 + (shoes ? 1 : 0) + (hair ? 1 : 0));
    assert.ok(report.sheet.size >= 256 && report.sheet.density > 200, JSON.stringify(report.sheet));
    const glb = readFileSync(files.glb);
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
    assert.equal(json.meshes.length, 1);
    assert.equal(json.skins.length, 1);
    if (hair) assert.equal(json.materials.find((x) => x.name.endsWith('long01')).alphaMode, 'MASK', 'hair is cut out along its strands');
    const credits = readFileSync(files.credits, 'utf8');
    assert.match(credits, /body: .*CC0/);
    if (hair) assert.match(credits, /hair: long01 - by .*CC0/);
    if (shoes) assert.ok(report.credits.some((c) => c.what === 'clothes' && c.name === 'shoes04' && c.licence === 'CC0'));
    await assert.rejects(build({ wear: [{ asset: 'no_such_coat' }] }, { out }), /no clothes "no_such_coat"/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
