import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsClearcoat, KHRMaterialsEmissiveStrength } from '@gltf-transform/extensions';
import { PNG } from 'pngjs';
import { extract, apply } from '../src/apply.mjs';

const dir = mkdtempSync(join(tmpdir(), 'palettekit-mat-'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const dot = (rgb) => { const p = new PNG({ width: 1, height: 1 }); p.data.set([...rgb, 255]); return PNG.sync.write(p); };

/** A model with one triangle per case; `order` is the primitive order. */
const order = ['wood', 'unnamed', 'twinA', 'twinB', 'glow', 'dim', 'glass', 'metal', 'picture', 'bumpy', 'none'];
async function synth(file) {
  const doc = new Document(), buf = doc.createBuffer(), mesh = doc.createMesh('ding');
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(new Float32Array(arr)).setBuffer(buf);
  const mat = (name, rgba) => doc.createMaterial(name).setBaseColorFactor(rgba);
  const tex = (name, rgb) => doc.createTexture(name).setMimeType('image/png').setImage(dot(rgb));
  const strength = doc.createExtension(KHRMaterialsEmissiveStrength);
  const mats = {
    wood: mat('wood', [1, 0, 0, 1]),
    unnamed: mat('', [0, 1, 0, 1]),
    twinA: mat('twin', [0, 0, 1, 1]),
    twinB: mat('twin', [1, 1, 0, 1]),
    glow: mat('glow', [1, 0, 1, 1]).setEmissiveFactor([1, 0.5, 0])
      .setExtension('KHR_materials_emissive_strength', strength.createEmissiveStrength().setEmissiveStrength(4)),
    dim: mat('dim', [1, 0, 1, 1]).setEmissiveFactor([1, 0.5, 0]) // as glow, only weaker
      .setExtension('KHR_materials_emissive_strength', strength.createEmissiveStrength().setEmissiveStrength(2)),
    glass: mat('glass', [0, 1, 1, 0.4]).setAlphaMode('BLEND').setDoubleSided(true),
    metal: mat('metal', [1, 1, 1, 1]).setMetallicFactor(0.9).setRoughnessFactor(0.25),
    picture: mat('picture', [1, 1, 1, 1]).setBaseColorTexture(tex('photo', [10, 20, 30])),
    bumpy: mat('bumpy', [0, 0, 0, 1]).setNormalTexture(tex('normal', [128, 128, 255])),
  };
  order.forEach((key, i) => {
    const prim = doc.createPrimitive().setAttribute('POSITION', acc('VEC3', [0, i, 0, 1, i, 0, 0, i + 1, 0]));
    if (mats[key]) prim.setMaterial(mats[key]);
    if (key === 'picture' || key === 'bumpy') prim.setAttribute('TEXCOORD_0', acc('VEC2', [0, 0, 1, 0, 0, 1]));
    mesh.addPrimitive(prim);
  });
  doc.createScene().addChild(doc.createNode('ding').setMesh(mesh));
  await io.write(file, doc);
  return file;
}

async function load(file) {
  const doc = await io.read(file);
  const prims = doc.getRoot().listMeshes()[0].listPrimitives();
  return { doc, prim: Object.fromEntries(order.map((key, i) => [key, prims[i]])) };
}

/** Colour a painted primitive shows at its first vertex. */
function shown(prim) {
  const m = prim.getMaterial(), png = PNG.sync.read(Buffer.from(m.getBaseColorTexture().getImage()));
  const uv = prim.getAttribute(`TEXCOORD_${m.getBaseColorTextureInfo().getTexCoord()}`).getElement(0, [0, 0]);
  const o = (Math.floor(uv[1] * png.height) * png.width + Math.floor(uv[0] * png.width)) * 4;
  return [...png.data.slice(o, o + 3)];
}

const src = await synth(join(dir, 'src.glb'));
const palette = await extract(src);
const out = join(dir, 'out.glb');
const result = await apply(src, palette, out);
const before = await load(src), after = await load(out);

test('extract names unnamed and same-named materials, and skips textured ones', () => {
  assert.deepEqual(palette.strips.map((s) => s.name), ['wood', 'material_1', 'twin', 'twin_2', 'glow', 'dim', 'glass', 'metal', 'bumpy']);
});

test('extract then apply keeps every colour', () => {
  const want = { wood: [255, 0, 0], unnamed: [0, 255, 0], twinA: [0, 0, 255], twinB: [255, 255, 0], glow: [255, 0, 255], dim: [255, 0, 255], glass: [0, 255, 255], metal: [255, 255, 255], bumpy: [0, 0, 0] };
  for (const [key, rgb] of Object.entries(want)) assert.deepEqual(shown(after.prim[key]), rgb, key);
});

test('glow, transparency and metal shine survive', () => {
  const glow = after.prim.glow.getMaterial();
  assert.deepEqual(glow.getEmissiveFactor(), [1, 0.5, 0]);
  assert.equal(glow.getExtension('KHR_materials_emissive_strength').getEmissiveStrength(), 4);
  assert.equal(after.prim.dim.getMaterial().getExtension('KHR_materials_emissive_strength').getEmissiveStrength(), 2);
  const glass = after.prim.glass.getMaterial();
  assert.equal(glass.getAlphaMode(), 'BLEND');
  assert.equal(glass.getDoubleSided(), true);
  assert.ok(Math.abs(glass.getBaseColorFactor()[3] - 0.4) < 1e-6);
  const metal = after.prim.metal.getMaterial();
  assert.ok(Math.abs(metal.getMetallicFactor() - 0.9) < 1e-6);
  assert.ok(Math.abs(metal.getRoughnessFactor() - 0.25) < 1e-6);
});

test('materials that only differ in colour are merged into one', () => {
  const plain = ['wood', 'unnamed', 'twinA', 'twinB'].map((k) => after.prim[k].getMaterial());
  assert.equal(new Set(plain).size, 1);
  assert.equal(plain[0].getName(), 'palette');
  // plain, glow, dim, glass, metal, bumpy, picture
  assert.equal(after.doc.getRoot().listMaterials().length, 7);
  assert.equal(result.materials, 7);
});

test('a material with its own colour texture is left alone', () => {
  const m = after.prim.picture.getMaterial();
  assert.equal(m.getName(), 'picture');
  assert.equal(m.getBaseColorTexture().getName(), 'photo');
  assert.deepEqual([...after.prim.picture.getAttribute('TEXCOORD_0').getArray()], [0, 0, 1, 0, 0, 1]);
  assert.equal(result.kept, 2); // the textured primitive and the one without a material
  assert.equal(after.prim.none.getMaterial(), null);
});

test('UVs of other textures stay, palette UVs go into the next set', () => {
  const prim = after.prim.bumpy, m = prim.getMaterial();
  assert.equal(m.getNormalTexture().getName(), 'normal');
  assert.equal(m.getNormalTextureInfo().getTexCoord(), 0);
  assert.equal(m.getBaseColorTextureInfo().getTexCoord(), 1);
  assert.deepEqual([...prim.getAttribute('TEXCOORD_0').getArray()], [...before.prim.bumpy.getAttribute('TEXCOORD_0').getArray()]);
});

test('"map" repaints a textured material and drops its old texture', async () => {
  const file = join(dir, 'mapped.glb');
  await apply(src, { ...palette, map: { picture: 'wood' } }, file);
  const m = await load(file);
  assert.deepEqual(shown(m.prim.picture), [255, 0, 0]);
  assert.ok(!m.doc.getRoot().listTextures().some((t) => t.getName() === 'photo'));
});

test('a hand-written strip named like two same-named materials covers both', async () => {
  const file = join(dir, 'shared.glb');
  await apply(src, { strips: palette.strips.filter((s) => s.name !== 'twin_2') }, file);
  const m = await load(file);
  assert.deepEqual(shown(m.prim.twinB), [0, 0, 255]);
});

test('emissive and extension textures keep their UV sets too', async () => {
  const doc = new Document(), buf = doc.createBuffer();
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(new Float32Array(arr)).setBuffer(buf);
  const tex = doc.createTexture('t').setMimeType('image/png').setImage(dot([1, 2, 3]));
  const coat = doc.createExtension(KHRMaterialsClearcoat).createClearcoat().setClearcoatFactor(1).setClearcoatTexture(tex);
  const mat = doc.createMaterial('coated').setEmissiveTexture(tex).setExtension('KHR_materials_clearcoat', coat);
  coat.getClearcoatTextureInfo().setTexCoord(1);
  const uvs = () => acc('VEC2', [0, 0, 1, 0, 0, 1]);
  const prim = doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', acc('VEC3', [0, 0, 0, 1, 0, 0, 0, 1, 0]))
    .setAttribute('TEXCOORD_0', uvs()).setAttribute('TEXCOORD_1', uvs());
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  const file = join(dir, 'coated.glb'), painted = join(dir, 'coated.out.glb');
  await io.write(file, doc);
  await apply(file, await extract(file), painted);
  const after = (await io.read(painted)).getRoot().listMeshes()[0].listPrimitives()[0];
  assert.equal(after.getMaterial().getBaseColorTextureInfo().getTexCoord(), 2);
  for (const set of [0, 1]) assert.deepEqual([...after.getAttribute(`TEXCOORD_${set}`).getArray()], [0, 0, 1, 0, 0, 1]);
});

test('no palette image is added when nothing is painted', async () => {
  const file = join(dir, 'kept.glb');
  const doc = new Document(), buf = doc.createBuffer();
  const pos = doc.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])).setBuffer(buf);
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION', pos))));
  await io.write(file, doc);
  const painted = join(dir, 'kept.out.glb');
  await apply(file, palette, painted);
  assert.equal((await io.read(painted)).getRoot().listTextures().length, 0);
});
