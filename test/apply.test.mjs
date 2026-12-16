import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { PNG } from 'pngjs';
import { extract, apply } from '../src/apply.mjs';

const dir = mkdtempSync(join(tmpdir(), 'palettekit-'));
const fx = (n) => new URL(`../fixtures/${n}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

/** Colour the output model shows at vertex k of a primitive: palette texel under its UV. */
function texel(png, uv) {
  const x = Math.floor(uv[0] * png.width), y = Math.floor(uv[1] * png.height), o = (y * png.width + x) * 4;
  return [...png.data.slice(o, o + 3)];
}
const hexOf = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));

test('every vertex samples the colour of its original material', async () => {
  for (const name of ['tarn_fass', 'mimik_fass', 'truhe', 'burg']) {
    const src = fx(`${name}.glb`), out = join(dir, `${name}.glb`);
    const pal = await extract(src);
    await apply(src, pal, out);
    const before = await new NodeIO().read(src), after = await new NodeIO().read(out);
    const png = PNG.sync.read(Buffer.from(after.getRoot().listTextures()[0].getImage()));
    const colour = new Map(pal.strips.map((s) => [s.name, hexOf(s.color)]));
    const mats = before.getRoot().listMeshes().flatMap((m) => m.listPrimitives().map((p) => p.getMaterial().getName()));
    const prims = after.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
    assert.equal(prims.length, mats.length);
    prims.forEach((p, i) => {
      const uv = p.getAttribute('TEXCOORD_0'), n = p.getAttribute('POSITION').getCount();
      assert.equal(uv.getCount(), n);
      for (let k = 0; k < n; k++) assert.deepEqual(texel(png, uv.getElement(k, [0, 0])), colour.get(mats[i]), `${name} prim ${i} vertex ${k}`);
    });
    assert.equal(after.getRoot().listMaterials().length, 1);
  }
});

test('gradient strip: lowest vertex gets the first colour, highest the last', async () => {
  const src = fx('truhe.glb'), out = join(dir, 'grad.glb');
  const pal = await extract(src);
  const first = pal.strips[0];
  first.gradient = ['#000000', '#ffffff']; delete first.color;
  await apply(src, pal, out);
  const doc = await new NodeIO().read(out);
  const png = PNG.sync.read(Buffer.from(doc.getRoot().listTextures()[0].getImage()));
  const before = await new NodeIO().read(src);
  const idx = before.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).findIndex((p) => p.getMaterial().getName() === first.name);
  const prim = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())[idx];
  const pos = prim.getAttribute('POSITION'), uv = prim.getAttribute('TEXCOORD_0');
  let lo = 0, hi = 0;
  for (let k = 0; k < pos.getCount(); k++) { if (pos.getElement(k, [0, 0, 0])[1] < pos.getElement(lo, [0, 0, 0])[1]) lo = k; if (pos.getElement(k, [0, 0, 0])[1] > pos.getElement(hi, [0, 0, 0])[1]) hi = k; }
  assert.ok(texel(png, uv.getElement(lo, [0, 0]))[0] < 20, 'bottom is dark');
  assert.ok(texel(png, uv.getElement(hi, [0, 0]))[0] > 235, 'top is light');
});

test('map redirects a material to another strip', async () => {
  const src = fx('mimik_fass.glb'), out = join(dir, 'map.glb');
  const pal = await extract(src);
  pal.map = { eisen: 'zunge' };
  await apply(src, pal, out);   // must not throw
});

test('missing strip is an error naming the material', async () => {
  const src = fx('truhe.glb');
  const pal = await extract(src);
  const gone = pal.strips.pop().name;
  await assert.rejects(apply(src, pal, join(dir, 'x.glb')), (e) => e.message.includes(gone));
});

test('colourways command writes one glb per palette', async () => {
  const { execFileSync } = await import('node:child_process');
  const { existsSync } = await import('node:fs');
  const out = join(dir, 'cw');
  const alt = join(dir, 'truhe.nacht.palette.json');
  writeFileSync(alt, JSON.stringify(await extract(fx('truhe.glb'))));
  execFileSync('node', [new URL('../src/cli.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), 'colourways', fx('truhe.glb'), out, fx('truhe.palette.json'), alt]);
  assert.ok(existsSync(join(out, 'truhe.default.glb')));
  assert.ok(existsSync(join(out, 'truhe.nacht.glb')));
});
