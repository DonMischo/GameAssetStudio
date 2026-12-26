// Unit tests: options, GLB reading and mapping, pixel work, sheet JSON, Blender lookup. No Blender needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBakeOptions, parseSize, parsePresets, directionNames, slug } from '../src/options.mjs';
import { describeSkeleton, describeClips, checkMapping, parseMapping, readGlbJson, inspectGlb } from '../src/glb.mjs';
import { blank, downscale, limitPalette, thresholdAlpha, paste, medianCut } from '../src/image.mjs';
import { buildSheet } from '../src/sheet.mjs';
import { findBlender, renderArgs, RENDER_SCRIPT } from '../src/blender.mjs';
import { planClips } from '../src/bake.mjs';
import { tempDir, makeGlb } from './helpers.mjs';

test('sizes, presets and directions', () => {
  assert.deepEqual(parseSize('128'), [128, 128]);
  assert.deepEqual(parseSize('128x96'), [128, 96]);
  assert.throws(() => parseSize('big'), /size must look like/);
  assert.throws(() => parseSize('4'), /size width/);
  assert.deepEqual(parsePresets('side, isometric'), ['side', 'isometric']);
  assert.throws(() => parsePresets('bird'), /unknown camera preset "bird"/);
  assert.deepEqual(directionNames(4).map((d) => d.name), ['S', 'E', 'N', 'W']);
  assert.equal(directionNames(8)[1].name, 'SE');
  assert.equal(directionNames(16)[1].name, 'd22_5');
  assert.equal(slug('Walk Cycle: é/2'), 'Walk_Cycle_e_2');
});

test('bake options: defaults, absolute paths for MCP, limits', () => {
  const dir = tempDir();
  const o = parseBakeOptions({ figure: join(dir, 'a.glb'), out: join(dir, 'out') }, { mustBeAbsolute: true });
  assert.equal(o.directions, 8);
  assert.deepEqual(o.presets, ['side']);
  assert.deepEqual(o.size, [128, 128]);
  assert.equal(o.colors, 0);
  assert.throws(() => parseBakeOptions({ figure: 'a.glb', out: 'out' }, { mustBeAbsolute: true }), /absolute path/);
  assert.throws(() => parseBakeOptions({ figure: 'a.glb', out: 'o', colors: 1 }, { base: dir }), /colors must be/);
  assert.throws(() => parseBakeOptions({ figure: 'a.glb', out: 'o', directions: 0 }, { base: dir }), /directions/);
  assert.throws(() => parseBakeOptions({ figure: 'a.glb', out: 'o', supersample: 9 }, { base: dir }), /supersample/);
  assert.throws(() => parseBakeOptions({ figure: 'a.glb', out: 'o', turn: 900 }, { base: dir }), /turn/);
  assert.throws(() => parseBakeOptions({ out: 'o' }, { base: dir }), /figure/);
});

function glbFixture(dir) {
  const figure = makeGlb(dir, 'figure.glb', {
    bones: [
      { name: 'hips' },
      { name: 'spine', parent: 'hips' },
      { name: 'head', parent: 'spine' },
      { name: 'thigh_L', parent: 'hips' },
    ],
    clips: [{ name: 'idle', seconds: 0.5 }, { name: 'walk', seconds: 0.75 }],
  });
  return figure;
}

test('glb: skeleton, clips and inspect', () => {
  const dir = tempDir();
  const path = glbFixture(dir);
  const json = readGlbJson(path);
  const sk = describeSkeleton(json);
  assert.deepEqual(sk.names, ['hips', 'spine', 'head', 'thigh_L']);
  assert.equal(sk.bones.find((b) => b.name === 'head').parent, 'spine');
  assert.equal(sk.bones.find((b) => b.name === 'hips').parent, null);
  assert.deepEqual(describeClips(json), [{ name: 'idle', seconds: 0.5 }, { name: 'walk', seconds: 0.75 }]);
  const info = inspectGlb(path);
  assert.equal(info.clips[1].slug, 'walk');
  assert.equal(info.file, 'figure.glb');
  const bad = join(dir, 'bad.glb');
  writeFileSync(bad, Buffer.from('not a glb at all, just text'));
  assert.throws(() => readGlbJson(bad), /not a .glb file/);
});

test('mapping: parse, check names, report unmapped bones', () => {
  const dir = tempDir();
  const figure = describeSkeleton(readGlbJson(glbFixture(dir)));
  const lib = describeSkeleton({
    nodes: [{ name: 'pelvis', children: [1] }, { name: 'chest' }],
    skins: [{ joints: [0, 1] }],
  });
  const ok = checkMapping(parseMapping({ root: 'pelvis', bones: { pelvis: 'hips', chest: 'spine' } }), figure.bones, lib.bones);
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.unmappedFigure, ['head', 'thigh_L']);
  const wrong = checkMapping(parseMapping({ bones: { pelvis: 'hipz', ghost: 'head' } }), figure.bones, lib.bones);
  assert.ok(wrong.errors.some((e) => e.includes('"hipz"')));
  assert.ok(wrong.errors.some((e) => e.includes('"ghost"')));
  assert.throws(() => parseMapping({ bones: [] }), /"bones"/);
  assert.throws(() => parseMapping({ bones: { a: 5 } }), /figure bone/);
});

test('pixel work: downscale averages opaque colour, threshold, palette limit', () => {
  const img = blank(2, 2);
  img.data.set([255, 0, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0, 0, 0, 0, 0]);
  const small = downscale(img, 2);
  assert.equal(small.width, 1);
  assert.deepEqual([...small.data], [128, 0, 128, 128]);
  assert.throws(() => downscale(blank(3, 3), 2), /multiple/);

  const soft = blank(1, 2);
  soft.data.set([9, 9, 9, 100, 9, 9, 9, 200]);
  thresholdAlpha(soft);
  assert.deepEqual([soft.data[3], soft.data[7]], [0, 255]);

  const many = [];
  for (let n = 0; n < 4; n++) {
    const p = blank(16, 16);
    for (let i = 0; i < p.data.length; i += 4) {
      p.data[i] = (i * 7 + n * 40) % 256;
      p.data[i + 1] = (i * 3 + n * 90) % 256;
      p.data[i + 2] = (i * 11) % 256;
      p.data[i + 3] = 255;
    }
    many.push(p);
  }
  const palette = limitPalette(many, 4);
  assert.ok(palette.length <= 4 && palette.length >= 2);
  const used = new Set();
  for (const p of many) for (let i = 0; i < p.data.length; i += 4) used.add(`${p.data[i]},${p.data[i + 1]},${p.data[i + 2]}`);
  assert.ok(used.size <= 4, `colours left: ${used.size}`);
  assert.equal(medianCut(new Map([['0,0,0', 1], ['255,255,255', 1]]), 2).length, 2);
});

test('paste copies pixels into place', () => {
  const dst = blank(4, 2);
  const src = blank(2, 1);
  src.data.set([1, 2, 3, 255, 4, 5, 6, 255]);
  paste(dst, src, 2, 1);
  assert.deepEqual([...dst.data.subarray(24, 32)], [1, 2, 3, 255, 4, 5, 6, 255]);
});

test('sheet JSON has the PixelWeave JSON keys and rows per direction', () => {
  const frame = (v) => { const f = blank(4, 4); f.data.fill(v); return f; };
  const rows = [0, 1].map((k) => [frame(k), frame(k + 10), frame(k + 20)]);
  const sheet = buildSheet({ anim: 'walk', rows, dirs: [{ name: 'S' }, { name: 'E' }], width: 4, height: 4, fps: 12, anchor: [2, 3], tagPrefix: 'walk' });
  assert.deepEqual(Object.keys(sheet.json).sort(), ['animations', 'frames', 'image', 'note', 'size']);
  assert.deepEqual(Object.keys(sheet.json.frames[0]).sort(), ['anchor', 'duration', 'h', 'name', 'offsetX', 'offsetY', 'sourceH', 'sourceW', 'trimmed', 'w', 'x', 'y'].sort());
  assert.equal(sheet.json.image, 'walk.png');
  assert.deepEqual(sheet.json.size, { w: 12, h: 8 });
  assert.deepEqual(sheet.json.animations[1], { name: 'walk_E', frames: [3, 4, 5], loop: true });
  assert.equal(sheet.json.frames[4].y, 4);
  assert.equal(sheet.json.frames[0].duration, 83);
  assert.equal(sheet.image.data[(4 * 12 + 4) * 4], 11);
});

test('blender lookup: explicit path, BLENDER, PATH, install folders, and a clear error', () => {
  const dir = tempDir();
  const exe = join(dir, 'blender.exe');
  writeFileSync(exe, '');
  assert.equal(findBlender({ blender: exe, env: {} }), exe);
  assert.equal(findBlender({ env: { BLENDER: exe } }), exe);
  assert.equal(findBlender({ env: { PATH: dir }, platform: 'win32' }), exe);
  const pf = tempDir();
  for (const v of ['4.2', '5.3']) {
    mkdirSync(join(pf, 'Blender Foundation', `Blender ${v}`), { recursive: true });
    writeFileSync(join(pf, 'Blender Foundation', `Blender ${v}`, 'blender.exe'), '');
  }
  assert.equal(findBlender({ env: { ProgramFiles: pf, PATH: '' }, platform: 'win32' }), join(pf, 'Blender Foundation', 'Blender 5.3', 'blender.exe'));
  assert.throws(() => findBlender({ env: { PATH: '' }, platform: 'linux', blender: join(dir, 'missing') }), /is not a file/);
  const args = renderArgs('C:/job.json');
  assert.deepEqual(args.slice(0, 2), ['-b', '--factory-startup']);
  assert.equal(args[args.indexOf('--python') + 1], RENDER_SCRIPT);
  assert.equal(args[args.length - 1], 'C:/job.json');
});

test('planClips: names are slugs and unique, library clips are addressable', () => {
  const plan = planClips([{ name: 'Idle', seconds: 1 }], [{ clips: [{ name: 'Idle', seconds: 1 }, { name: 'wave', seconds: 1 }] }], null);
  assert.deepEqual(plan.map((c) => c.name), ['Idle', 'Idle_2', 'wave']);
  assert.equal(planClips([{ name: 'a', seconds: 1 }], [], ['a'])[0].from, 'figure');
  assert.throws(() => planClips([{ name: 'a', seconds: 1 }], [], ['zz']), /no clip "zz"/);
});
