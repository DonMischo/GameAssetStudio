// Runs a real build. Skipped when Blender or the MPFB add-on is missing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, probe } from '../src/build.mjs';

let ready = null;
try {
  const p = await probe({});
  ready = p.mpfb && p.lowPolyEyes && p.skins.length ? p : null;
} catch {
  ready = null;
}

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
