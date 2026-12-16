// Read a .glb, move the UVs of every untextured material onto palette strips, write a .glb with one embedded palette texture.
// Only the base colour is replaced: all other material settings and textures are kept.
import { NodeIO, TextureInfo } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { checkPalette, renderPalette, uv, hex } from './palette.mjs';

const AXES = { x: 0, y: 1, z: 2 };

const io = () => new NodeIO().registerExtensions(ALL_EXTENSIONS);   // unregistered extensions would be dropped
const colourOf = (m) => hex(...m.getBaseColorFactor().slice(0, 3));
const textured = (m) => m.getBaseColorTexture() !== null;

/**
 * Strip name of every material. extract and apply both use this, so their names always match.
 * The material's own name; "material_<index>" if it has none; "_2", "_3" ... if a same-named material has another colour.
 */
function stripNames(materials) {
  const real = new Set(materials.map((m) => m.getName()));
  const taken = new Map(), names = new Map();
  const claim = (m, base) => {
    const colour = colourOf(m);
    let key = base;
    for (let n = 2; (taken.has(key) && taken.get(key) !== colour) || (key !== base && real.has(key)); n++) key = `${base}_${n}`;
    taken.set(key, colour);
    names.set(m, key);
  };
  // untextured materials first, so they get the plain names
  for (const wantTextured of [false, true]) {
    for (const m of materials) if (textured(m) === wantTextured && m.getName()) claim(m, m.getName());
    materials.forEach((m, i) => { if (textured(m) === wantTextured && !m.getName()) claim(m, `material_${i}`); });
  }
  return names;
}

/** UV sets read by the material's textures other than the base colour, extension textures included. */
function usedUvSets(material) {
  const used = new Set();
  for (const owner of [material, ...material.listExtensions()]) {
    for (const method of Object.getOwnPropertyNames(Object.getPrototypeOf(owner))) {
      const slot = /^get(\w+Texture)Info$/.exec(method)?.[1];
      if (!slot || slot === 'BaseColorTexture' || !owner[`get${slot}`]()) continue;
      const info = owner[method]();
      used.add(info.getExtension('KHR_texture_transform')?.getTexCoord() ?? info.getTexCoord());
    }
  }
  return used;
}

/** Palette with one flat strip per untextured material of the model (colours from baseColorFactor). */
export async function extract(glbPath) {
  const materials = (await io().read(glbPath)).getRoot().listMaterials();
  const names = stripNames(materials);
  const strips = new Map();
  for (const m of materials) if (!textured(m)) strips.set(names.get(m), { name: names.get(m), color: colourOf(m) });
  if (!strips.size) throw new Error('nothing to extract: the model has no material without a colour texture');
  return { strips: [...strips.values()] };
}

/**
 * palette.map: strip name or material name of the model -> strip of the palette (default: strip with the material's name).
 * A material with its own colour texture is left alone unless "map" names it.
 * A strip with a gradient follows the vertex position along strip.axis (default "y") over the primitive's bounds.
 */
export async function apply(glbPath, palette, outPath) {
  const p = checkPalette(palette);
  const index = new Map(p.strips.map((s, i) => [s.name, i]));
  const doc = await io().read(glbPath);
  const root = doc.getRoot();
  const buf = root.listBuffers()[0] ?? doc.createBuffer();
  const originals = root.listMaterials();
  const names = stripNames(originals);
  const tex = doc.createTexture(p.name ?? 'palette').setMimeType('image/png').setImage(renderPalette(p));

  const replaced = new Map();   // original material -> painted material
  const painted = [];           // distinct painted materials; they differ in more than their colour
  const paint = (material) => {
    if (replaced.has(material)) return replaced.get(material);
    const used = usedUvSets(material);
    let set = 0;
    while (used.has(set)) set++;
    const alpha = material.getBaseColorFactor()[3];
    const copy = material.clone().setBaseColorFactor([1, 1, 1, alpha]).setBaseColorTexture(tex);
    const info = copy.getBaseColorTextureInfo();
    info.setTexCoord(set).setExtension('KHR_texture_transform', null)
      .setMagFilter(TextureInfo.MagFilter.NEAREST).setMinFilter(TextureInfo.MinFilter.NEAREST)
      .setWrapS(TextureInfo.WrapMode.CLAMP_TO_EDGE).setWrapT(TextureInfo.WrapMode.CLAMP_TO_EDGE);
    let same = painted.find((m) => m.getBaseColorFactor()[3] === alpha && m.getBaseColorTextureInfo().getTexCoord() === set
      && m.equals(copy, new Set(['name', 'baseColorFactor', 'baseColorTextureInfo'])));
    if (same) copy.dispose();
    else {
      same = copy.setName(`${p.name ?? 'palette'}${painted.length ? `_${painted.length + 1}` : ''}`);
      painted.push(same);
    }
    replaced.set(material, same);
    return same;
  };

  const missing = new Set();
  const seen = new Set();                                   // shared meshes are visited once
  let kept = 0;
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    if (seen.has(prim)) continue; seen.add(prim);
    const material = prim.getMaterial();
    const key = material && names.get(material);
    const mapped = material && (p.map[key] ?? p.map[material.getName()]);
    if (!material || (textured(material) && mapped === undefined)) { kept++; continue; }
    const i = index.get(mapped ?? (index.has(key) ? key : material.getName()));
    if (i === undefined) { missing.add(key); continue; }
    const strip = p.strips[i], pos = prim.getAttribute('POSITION'), n = pos.getCount();
    const ax = AXES[strip.axis ?? 'y'];
    let lo = Infinity, hi = -Infinity;
    const v = [0, 0, 0];
    if (strip.gradient) for (let k = 0; k < n; k++) { pos.getElement(k, v); lo = Math.min(lo, v[ax]); hi = Math.max(hi, v[ax]); }
    const out = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) {
      let t = 0;
      if (strip.gradient && hi > lo) { pos.getElement(k, v); t = (v[ax] - lo) / (hi - lo); }
      out.set(uv(p, i, t), k * 2);
    }
    const copy = paint(material);
    prim.setAttribute(`TEXCOORD_${copy.getBaseColorTextureInfo().getTexCoord()}`, doc.createAccessor().setType('VEC2').setArray(out).setBuffer(buf));
    prim.setMaterial(copy);
  }
  if (missing.size) throw new Error(`no strip for material(s): ${[...missing].join(', ')} (add strips or "map" entries)`);

  if (!painted.length) tex.dispose();
  // drop the materials nothing uses any more, and colour textures that only they used
  for (const m of originals) {
    if (m.listParents().some((parent) => parent !== root)) continue;
    const old = m.getBaseColorTexture();
    m.dispose();
    if (old && old.listParents().every((parent) => parent === root)) old.dispose();
  }
  await io().write(outPath, doc);
  return { primitives: seen.size, strips: p.strips.length, materials: root.listMaterials().length, kept };
}
