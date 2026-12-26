// Shared test helpers: a tiny .glb written from a JSON document (no mesh, no binary data), temp folders.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function tempDir(prefix = 'ff-test-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

// A glb with one skin (the given joints) and the given animations: [{ name, seconds }].
export function makeGlb(dir, file, { bones = [], clips = [] }) {
  const nodes = [];
  const index = new Map();
  for (const b of bones) {
    index.set(b.name, nodes.length);
    nodes.push({ name: b.name, children: [] });
  }
  for (const b of bones) {
    if (b.parent) nodes[index.get(b.parent)].children.push(index.get(b.name));
  }
  const accessors = clips.map((c) => ({ componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [c.seconds] }));
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    skins: bones.length ? [{ joints: bones.map((b) => index.get(b.name)) }] : [],
    accessors,
    animations: clips.map((c, i) => ({ name: c.name, channels: [], samplers: [{ input: i, output: i, interpolation: 'LINEAR' }] })),
    meshes: [],
  };
  const body = Buffer.from(JSON.stringify(json), 'utf8');
  const pad = (4 - (body.length % 4)) % 4;
  const jsonChunk = Buffer.concat([body, Buffer.alloc(pad, 0x20)]);
  const header = Buffer.alloc(20);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + jsonChunk.length, 8);
  header.writeUInt32LE(jsonChunk.length, 12);
  header.write('JSON', 16, 'ascii');
  const path = join(dir, file);
  writeFileSync(path, Buffer.concat([header, jsonChunk]));
  return path;
}

export function fixtures() {
  const dir = tempDir();
  const figure = makeGlb(dir, 'figure.glb', {
    bones: [{ name: 'hips' }, { name: 'spine', parent: 'hips' }, { name: 'head', parent: 'spine' }],
    clips: [{ name: 'idle', seconds: 0.5 }, { name: 'walk', seconds: 0.75 }],
  });
  const library = makeGlb(dir, 'library.glb', {
    bones: [{ name: 'pelvis' }, { name: 'chest', parent: 'pelvis' }],
    clips: [{ name: 'wave', seconds: 1 }],
  });
  const map = join(dir, 'map.json');
  writeFileSync(map, JSON.stringify({ root: 'pelvis', bones: { pelvis: 'hips', chest: 'spine' } }));
  return { dir, figure, library, map, out: join(dir, 'out') };
}

