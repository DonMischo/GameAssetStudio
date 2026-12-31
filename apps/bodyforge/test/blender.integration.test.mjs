// Runs a real build. Skipped when Blender or the MPFB add-on is missing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, probe } from '../src/build.mjs';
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
  assert.ok(head.bodyPoints > 10000 && head.points >= head.bodyPoints && head.drawn >= head.points - 2000 && head.triangles > 20000);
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
