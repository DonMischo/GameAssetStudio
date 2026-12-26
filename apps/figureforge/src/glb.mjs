// Reads what a .glb says about its skeleton and clips, without Blender, and checks a bone mapping file against it.
import { readFileSync } from 'node:fs';
import { slug } from './options.mjs';

export function readGlbJson(path) {
  const buf = readFileSync(path);
  if (buf.length < 20 || buf.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${path} is not a .glb file`);
  const version = buf.readUInt32LE(4);
  if (version !== 2) throw new Error(`${path} is glTF ${version}; only glTF 2.0 (.glb) is read`);
  const length = Math.min(buf.readUInt32LE(8), buf.length);
  let at = 12;
  while (at + 8 <= length) {
    const chunkLength = buf.readUInt32LE(at);
    const chunkType = buf.toString('ascii', at + 4, at + 8);
    if (chunkType === 'JSON') return JSON.parse(buf.toString('utf8', at + 8, at + 8 + chunkLength));
    at += 8 + chunkLength;
  }
  throw new Error(`${path} has no JSON chunk`);
}

// Bones = the joints of the skins. A bone's parent is the node that holds it, if that is a joint too.
export function describeSkeleton(json) {
  const nodes = json.nodes ?? [];
  const joints = new Set();
  for (const skin of json.skins ?? []) for (const j of skin.joints ?? []) joints.add(j);
  const parentOf = new Map();
  nodes.forEach((node, i) => {
    for (const c of node.children ?? []) if (joints.has(c)) parentOf.set(c, i);
  });
  const bones = [...joints].map((j) => ({
    name: nodes[j].name ?? `node${j}`,
    parent: parentOf.has(j) && joints.has(parentOf.get(j)) ? nodes[parentOf.get(j)].name ?? null : null,
  }));
  return { bones, names: bones.map((b) => b.name) };
}

// Clip name and duration (seconds) of every animation in the file.
export function describeClips(json) {
  return (json.animations ?? []).map((a, i) => {
    let seconds = 0;
    for (const s of a.samplers ?? []) {
      const acc = json.accessors?.[s.input];
      const max = acc?.max?.[0];
      if (typeof max === 'number') seconds = Math.max(seconds, max);
    }
    return { name: a.name || `clip${i}`, seconds };
  });
}

export function inspectGlb(path) {
  const json = readGlbJson(path);
  const skeleton = describeSkeleton(json);
  const clips = describeClips(json);
  return {
    file: path.split(/[\\/]/).pop(),
    bones: skeleton.bones,
    clips: clips.map((c) => ({ ...c, slug: slug(c.name) })),
    meshes: (json.meshes ?? []).length,
  };
}

// The mapping file: { "root": "<library root bone>" (optional), "bones": { "<library bone>": "<figure bone>" } }.
export function parseMapping(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.bones !== 'object' || Array.isArray(raw.bones)) {
    throw new Error('a mapping file is an object with "bones": { "<library bone>": "<figure bone>" }');
  }
  const bones = {};
  for (const [from, to] of Object.entries(raw.bones)) {
    if (typeof to !== 'string' || !to) throw new Error(`mapping "${from}" needs the name of a figure bone`);
    bones[from] = to;
  }
  if (raw.root !== undefined && typeof raw.root !== 'string') throw new Error('"root" must be a bone name');
  if (!Object.keys(bones).length) throw new Error('the mapping file maps no bones');
  return { root: raw.root ?? null, bones };
}

// Checks names against the two skeletons. Missing names are errors; library bones that stay unmapped are reported.
export function checkMapping(mapping, figureBones, libraryBones) {
  const figure = new Set(figureBones.map((b) => b.name));
  const library = new Set(libraryBones.map((b) => b.name));
  const errors = [];
  for (const [from, to] of Object.entries(mapping.bones)) {
    if (!library.has(from)) errors.push(`library bone "${from}" is not in the library file`);
    if (!figure.has(to)) errors.push(`figure bone "${to}" (for "${from}") is not in the figure`);
  }
  if (mapping.root && !(mapping.root in mapping.bones)) errors.push(`root "${mapping.root}" is not one of the mapped bones`);
  const unmapped = [...library].filter((n) => !(n in mapping.bones));
  const unmappedFigure = [...figure].filter((n) => !Object.values(mapping.bones).includes(n));
  return { errors, unmappedLibrary: unmapped, unmappedFigure };
}
