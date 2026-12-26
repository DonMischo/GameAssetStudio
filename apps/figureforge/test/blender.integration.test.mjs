// The real thing: builds the invented test figure with Blender (blender/make_test_figure.py), bakes it with the
// library and the mapping, and checks the sheets. Skipped when Blender cannot be found (set BLENDER or pass nothing
// and install Blender 4.2+ in the usual place).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bake } from '../src/bake.mjs';
import { findBlender, runProcess, blenderVersion } from '../src/blender.mjs';
import { readPng } from '../src/image.mjs';
import { tempDir } from './helpers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const MAKER = join(here, '..', 'blender', 'make_test_figure.py');

let blender = null;
try {
  blender = findBlender({});
} catch {
  blender = null;
}

test('real Blender: invented figure, shared walk-and-wave clips, two presets', { skip: blender ? false : 'Blender not found' }, async () => {
  const fixtures = tempDir('ff-real-');
  const made = await runProcess(blender, ['-b', '--factory-startup', '--python-exit-code', '1', '--python', MAKER, '--', fixtures]);
  assert.equal(made.code, 0, made.tail.slice(-5).join(' | '));
  const figure = join(fixtures, 'test_figure.glb');
  const library = join(fixtures, 'library.glb');
  const map = join(fixtures, 'library.map.json');
  assert.ok(existsSync(figure) && existsSync(library) && existsSync(map));

  const out = join(fixtures, 'sheets');
  const result = await bake(
    { figure, out, library: [{ glb: library, map }], directions: 8, presets: ['side', 'three-quarter'], size: 48, fps: 12, samples: 8, supersample: 2 },
    { launcher: { exe: blender, prefix: [] } },
  );
  assert.equal(result.animations, 8, 'idle, walk, wave, dance, two presets');
  const sheet = readPng(join(out, 'side', 'walk.png'));
  assert.equal(sheet.width % 48, 0);
  assert.equal(sheet.height, 8 * 48);
  // rows differ (the figure turns) and frames differ (it moves)
  const cell = (img, k, i) => {
    let h = 0;
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
      const o = (((k * 48 + y) * img.width) + i * 48 + x) * 4;
      h = (h * 31 + img.data[o] + img.data[o + 1] * 3 + img.data[o + 2] * 7 + img.data[o + 3] * 11) >>> 0;
    }
    return h;
  };
  assert.notEqual(cell(sheet, 0, 0), cell(sheet, 2, 0), 'directions differ');
  assert.notEqual(cell(sheet, 0, 0), cell(sheet, 0, 2), 'frames differ');
  assert.ok(readdirSync(out).includes('preview.png'));
  const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest.mapping[0].unmappedLibrary, []);
  assert.equal(typeof (await blenderVersion(blender)), 'string');
});
