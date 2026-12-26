// The bake pipeline, with a fake Blender (test/fake_blender.mjs) that writes real PNG frames. The real Blender is
// covered by test/blender.integration.test.mjs, which is skipped when Blender is not installed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bake } from '../src/bake.mjs';
import { readPng } from '../src/image.mjs';
import { fixtures } from './helpers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fake = { exe: process.execPath, prefix: [join(here, 'fake_blender.mjs')] };

test('bake writes sheets, PixelWeave JSON, preview and manifest (fake Blender)', async () => {
  const f = fixtures();
  const result = await bake(
    {
      figure: f.figure,
      out: f.out,
      library: [{ glb: f.library, map: f.map }],
      directions: 4,
      presets: ['side', 'isometric'],
      size: '16x12',
      supersample: 2,
      colors: 4,
      pixelArt: true,
    },
    { launcher: fake },
  );
  assert.equal(result.directions, 4);
  assert.deepEqual(result.presets, ['side', 'isometric']);
  assert.equal(result.animations, 6);
  for (const preset of ['side', 'isometric']) {
    for (const anim of ['idle', 'walk', 'wave']) {
      assert.ok(existsSync(join(f.out, preset, `${anim}.png`)), `${preset}/${anim}.png`);
      const json = JSON.parse(readFileSync(join(f.out, preset, `${anim}.json`), 'utf8'));
      assert.deepEqual(Object.keys(json).sort(), ['animations', 'frames', 'image', 'note', 'size']);
      assert.equal(json.image, `${anim}.png`);
      assert.equal(json.animations.length, 4);
      assert.equal(json.animations[0].name, `${anim}_S`);
      assert.deepEqual(json.size, { w: 3 * 16, h: 4 * 12 });
      assert.deepEqual(json.frames[0].anchor, [8, 12 - 6 + (preset === 'side' ? 0 : 1)]);
      const sheet = readPng(join(f.out, preset, `${anim}.png`));
      assert.equal(sheet.width, 48);
      assert.equal(sheet.height, 48);
    }
  }
  assert.ok(existsSync(join(f.out, 'preview.png')));
  const manifest = JSON.parse(readFileSync(join(f.out, 'manifest.json'), 'utf8'));
  assert.equal(manifest.format, 'figureforge/1');
  assert.deepEqual(manifest.directions.map((d) => d.name), ['S', 'E', 'N', 'W']);
  assert.equal(manifest.palette.colors, 4);
  assert.equal(manifest.source.figure, 'figure.glb');
  assert.deepEqual(manifest.mapping[0].unmappedLibrary, []);
  assert.deepEqual(manifest.mapping[0].unmappedFigure, ['head']);
  assert.ok(!readFileSync(join(f.out, 'manifest.json'), 'utf8').includes(f.dir), 'no absolute input folder in the manifest');
  // pixel art: every pixel is opaque or transparent, and the whole figure uses at most four colours
  const colours = new Set();
  for (const preset of ['side', 'isometric']) {
    for (const anim of ['idle', 'walk', 'wave']) {
      const img = readPng(join(f.out, preset, `${anim}.png`));
      for (let i = 0; i < img.data.length; i += 4) {
        assert.ok(img.data[i + 3] === 0 || img.data[i + 3] === 255);
        if (img.data[i + 3]) colours.add(`${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`);
      }
    }
  }
  assert.ok(colours.size <= 4, `colours: ${colours.size}`);
});

test('bake refuses an output folder that has files unless overwrite is set', async () => {
  const f = fixtures();
  await bake({ figure: f.figure, out: f.out, directions: 2, size: 8 }, { launcher: fake });
  await assert.rejects(bake({ figure: f.figure, out: f.out, directions: 2, size: 8 }, { launcher: fake }), /already has files/);
  await bake({ figure: f.figure, out: f.out, directions: 2, size: 8, overwrite: true }, { launcher: fake });
});

test('a Blender failure is reported with its last lines', async () => {
  const f = fixtures();
  process.env.FAKE_BLENDER_MODE = 'fail';
  try {
    await assert.rejects(
      bake({ figure: f.figure, out: f.out, directions: 2, size: 8 }, { launcher: fake }),
      /Blender stopped with code 1.*RuntimeError: no armature/,
    );
  } finally {
    delete process.env.FAKE_BLENDER_MODE;
  }
});

test('a run without a manifest is an error, not an empty result', async () => {
  const f = fixtures();
  process.env.FAKE_BLENDER_MODE = 'nomanifest';
  try {
    await assert.rejects(bake({ figure: f.figure, out: f.out, directions: 2, size: 8 }, { launcher: fake }), /without a manifest/);
  } finally {
    delete process.env.FAKE_BLENDER_MODE;
  }
});

test('a mapping that names a missing figure bone stops the bake before Blender starts', async () => {
  const f = fixtures();
  writeFileSync(f.map, JSON.stringify({ bones: { pelvis: 'hipz' } }));
  await assert.rejects(
    bake({ figure: f.figure, out: f.out, library: [{ glb: f.library, map: f.map }] }, { launcher: fake }),
    /"hipz"/,
  );
  assert.equal(existsSync(f.out), false);
});
