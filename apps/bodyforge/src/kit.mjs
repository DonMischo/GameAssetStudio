// What BodyForge reads straight from the MPFB install on this machine: MakeHuman's base mesh, its shape
// files, skin pictures, and the clothes, shoes and hair of the asset packs. Nothing of it is part of
// BodyForge; credits() says whose work a build used.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { PARTS } from './wear.mjs';

const DRAWN = ['body', 'helper-l-eye', 'helper-r-eye'];
// which of MakeHuman's bones make up a part of the body (wear.mjs measures garments along the parts)
const PART_BONES = {
  torso: ['Root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r'],
  neck: ['neck_01'],
  head: ['head'],
  armL: /^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky).*_l$/,
  armR: /^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky).*_r$/,
  legL: /^(thigh|calf|foot|ball)_l$/,
  legR: /^(thigh|calf|foot|ball)_r$/,
};
// MakeHuman marks each joint with a small cube of points
const JOINTS = { spine: 'joint-spine-4', chest: 'joint-spine-2', hip: 'joint-r-upper-leg', shoulder: 'joint-r-shoulder', head: 'joint-head', neck: 'joint-neck', crown: 'joint-head-2', ground: 'joint-ground' };
for (const [s, side] of [['l', 'L'], ['r', 'R']]) {
  Object.assign(JOINTS, { ['shoulder' + side]: `joint-${s}-shoulder`, ['elbow' + side]: `joint-${s}-elbow`, ['wrist' + side]: `joint-${s}-hand`, ['tip' + side]: `joint-${s}-finger-3-4`, ['hip' + side]: `joint-${s}-upper-leg`, ['knee' + side]: `joint-${s}-knee`, ['ankle' + side]: `joint-${s}-ankle` });
}
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
const SAFE = /^[\w .-]+$/;

/** One buffer for the page: uint32 length of a JSON header, the header, then the arrays it lists. */
export function pack(header, arrays) {
  const parts = [];
  let at = 0;
  header.arrays = {};
  for (const [name, a] of Object.entries(arrays)) {
    const bytes = Buffer.from(a.buffer, a.byteOffset, a.byteLength);
    header.arrays[name] = [at, a.length, a.constructor.name];
    parts.push(bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4));
    at += (bytes.length + 3) & ~3;
  }
  let head = Buffer.from(JSON.stringify(header), 'utf8');
  head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 0x20)]);
  const len = Buffer.alloc(4);
  len.writeUInt32LE(head.length);
  return Buffer.concat([len, head, ...parts]);
}

function readWeights(dir) {
  const file = join(dir, 'rigs', 'standard', 'weights.game_engine.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).weights : null;
}

function readMesh(dir) {
  const position = [];
  const uvs = [];
  const faces = { body: [], 'helper-l-eye': [], 'helper-r-eye': [] };
  let group = null;
  for (const line of readFileSync(join(dir, '3dobjs', 'base.obj'), 'utf8').split('\n')) {
    if (line.startsWith('v ')) {
      const p = line.split(/\s+/);
      position.push(+p[1], +p[2], +p[3]);
    } else if (line.startsWith('vt ')) {
      const p = line.split(/\s+/);
      uvs.push(+p[1], +p[2]);
    } else if (line.startsWith('g ')) group = line.slice(2).trim();
    else if (line.startsWith('f ') && faces[group]) faces[group].push(line.trim().split(/\s+/).slice(1).map((c) => c.split('/').map((n) => n - 1)));
  }
  // a point is drawn once per place it has in the picture's layout
  const seen = new Map();
  const vmap = [];
  const uv = [];
  const kind = [];
  const tri = [];
  DRAWN.forEach((g, gi) => {
    for (const face of faces[g]) {
      const ids = face.map(([v, t]) => {
        const key = v + '/' + (gi ? -1 : t);
        if (!seen.has(key)) {
          seen.set(key, vmap.length);
          vmap.push(v);
          uv.push(gi ? 0 : uvs[t * 2], gi ? 0 : uvs[t * 2 + 1]);
          kind.push(gi);
        }
        return seen.get(key);
      });
      for (let i = 2; i < ids.length; i++) tri.push(ids[0], ids[i - 1], ids[i]);
    }
  });
  // every point of the mesh is kept: clothes and hair hold on to MakeHuman's helper points as well
  const points = position.length / 3;
  if (vmap.length > 65535 || points > 65535) throw new Error('the base mesh is larger than BodyForge expects');
  const bodyPoints = Math.max(...faces.body.flat().map(([v]) => v)) + 1;
  // the body's faces by point, for the garments cut from them
  // and where each of their corners lies in MakeHuman's layout of the skin: garments are laid out the same way
  const btri = [], buv = [], bisl = [];
  const root = uvs.map((_, i) => i).slice(0, uvs.length / 2);
  const top = (x) => { while (root[x] !== x) x = root[x] = root[root[x]]; return x; };
  for (const face of faces.body) for (let i = 1; i < face.length; i++) root[top(face[i][1])] = top(face[0][1]);
  const islands = new Map();
  for (const face of faces.body) {
    const island = top(face[0][1]);
    if (!islands.has(island)) islands.set(island, islands.size);
    for (let i = 2; i < face.length; i++) {
      btri.push(face[0][0], face[i - 1][0], face[i][0]);
      for (const c of [face[0], face[i - 1], face[i]]) buv.push(uvs[c[1] * 2], uvs[c[1] * 2 + 1]);
      bisl.push(islands.get(island));
    }
  }

  // which part of the body a point belongs to, from MakeHuman's own bone weights
  const trunk = new Float32Array(bodyPoints);
  const chest = new Float32Array(bodyPoints);
  const parts = new Uint8Array(bodyPoints * PARTS.length);
  const weights = readWeights(dir);
  if (weights) {
    const sum = (to, bones) => bones.forEach((b) => (weights[b] ?? []).forEach(([v, w]) => v < bodyPoints && (to[v] += w)));
    const total = new Float32Array(bodyPoints);
    sum(total, Object.keys(weights));
    sum(trunk, ['Root', 'pelvis', 'spine_01', 'spine_02', 'thigh_l', 'thigh_r']);
    sum(chest, ['spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r']);
    for (let i = 0; i < bodyPoints; i++) {
      trunk[i] /= total[i] || 1;
      chest[i] /= total[i] || 1;
    }
    PARTS.forEach((part, pi) => {
      const rule = PART_BONES[part];
      const share = new Float32Array(bodyPoints);
      sum(share, Object.keys(weights).filter((b) => (Array.isArray(rule) ? rule.includes(b) : rule.test(b))));
      for (let i = 0; i < bodyPoints; i++) parts[i * PARTS.length + pi] = Math.round((255 * share[i]) / (total[i] || 1));
    });
  }
  const joints = {};
  const groupFile = join(dir, 'mesh_metadata', 'basemesh_vertex_groups.json');
  if (existsSync(groupFile)) {
    const groups = JSON.parse(readFileSync(groupFile, 'utf8'));
    for (const [name, cube] of Object.entries(JOINTS)) {
      const range = groups[cube]?.[0];
      if (range && range[1] < points) joints[name] = range;
    }
  }
  return pack(
    { points, bodyPoints, drawn: vmap.length, triangles: tri.length / 3, joints, parts: weights ? PARTS : [] },
    { base: new Float32Array(position), vmap: new Uint16Array(vmap), uv: new Float32Array(uv), kind: new Uint8Array(kind), tri: new Uint16Array(tri), trunk, chest, parts, btri: new Uint16Array(btri), buv: new Float32Array(buv), bisl: new Uint8Array(bisl) },
  );
}

function listShapes(root, rel = '', out = new Map()) {
  for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
    if (e.isDirectory()) listShapes(root, rel ? `${rel}/${e.name}` : e.name, out);
    else if (/\.target(\.gz)?$/.test(e.name)) out.set((rel ? rel + '/' : '') + e.name.replace(/\.target(\.gz)?$/, ''), join(root, rel, e.name));
  }
  return out;
}

/** "CC0", "CC-BY", "AGPL3" ... from whatever a file or a pack calls its licence; null when it names none. */
export function licenceName(text) {
  if (!text) return null;
  if (/\bCC[-_ ]?0\b/i.test(text)) return 'CC0';
  if (/\bCC[-_ ]?BY[-_ ]?(NC|ND|SA)/i.test(text)) return text.match(/CC[-_ ]?BY[-_ ]?[A-Z-]+/i)[0].toUpperCase().replace(/[_ ]/g, '-');
  if (/\bCC[-_ ]?BY\b/i.test(text)) return 'CC-BY';
  if (/AGPL/i.test(text)) return 'AGPL3';
  if (/\bGPL/i.test(text)) return 'GPL';
  return text.trim().slice(0, 40);
}
const STRICT = (l) => (l === 'CC0' ? 0 : l === 'CC-BY' ? 1 : 2);

/** A .mhclo file with its .obj: where each of its points sits on the body, its faces and its material. */
function readAsset(dir, file) {
  const text = readFileSync(join(dir, file), 'latin1');
  const out = { scale: [null, null, null], hide: [], material: null, obj: null, licence: null, author: null };
  const v = [], w = [], off = [];
  let mode = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line[0] === '#') {
      if (/licen[sc]e|CC0/i.test(line)) out.licence ??= licenceName(line.replace(/^#\s*licen[sc]e\s*:?/i, ''));
      const by = line.match(/^#\s*author\s*:?\s*(.+)$/i);
      if (by) out.author ??= by[1].trim();
      continue;
    }
    const p = line.split(/\s+/);
    if (/^[a-z_]+$/i.test(p[0])) {
      mode = p[0] === 'verts' ? 'verts' : p[0] === 'delete_verts' ? 'delete' : mode === 'verts' && ['material', 'vertexboneweights_file'].includes(p[0]) ? 'verts' : null;
      const axis = { x_scale: 0, y_scale: 1, z_scale: 2 }[p[0]];
      if (axis !== undefined) out.scale[axis] = [+p[1], +p[2], +p[3]];
      if (p[0] === 'material') out.material = p[1];
      if (p[0] === 'obj_file') out.obj = p[1];
      continue;
    }
    if (mode === 'verts') {
      if (p.length >= 9) {
        v.push(+p[0], +p[1], +p[2]);
        w.push(+p[3], +p[4], +p[5]);
        off.push(+p[6], +p[7], +p[8]);
      } else {
        v.push(+p[0], +p[0], +p[0]);
        w.push(1, 0, 0);
        off.push(0, 0, 0);
      }
    } else if (mode === 'delete') {
      for (let i = 0; i < p.length; i++) {
        if (p[i + 1] === '-') {
          for (let k = +p[i]; k <= +p[i + 2]; k++) out.hide.push(k);
          i += 2;
        } else out.hide.push(+p[i]);
      }
    }
  }
  if (!out.obj || !existsSync(join(dir, out.obj))) throw new Error(`${file} names no mesh`);
  const uvs = [];
  const tri = [], cuv = [];
  let count = 0;
  for (const line of readFileSync(join(dir, out.obj), 'latin1').split('\n')) {
    if (line.startsWith('v ')) count++;
    else if (line.startsWith('vt ')) {
      const p = line.split(/\s+/);
      uvs.push(+p[1], +p[2]);
    } else if (line.startsWith('f ')) {
      const c = line.trim().split(/\s+/).slice(1).map((x) => x.split('/').map((n) => n - 1));
      for (let i = 2; i < c.length; i++) {
        for (const [vi, ti] of [c[0], c[i - 1], c[i]]) {
          tri.push(vi);
          cuv.push(uvs[ti * 2] ?? 0, uvs[ti * 2 + 1] ?? 0);
        }
      }
    }
  }
  if (count !== v.length / 3) throw new Error(`${file}: ${v.length / 3} points are placed, the mesh has ${count}`);
  const look = { texture: null, transparent: false, colour: [1, 1, 1] };
  if (out.material && existsSync(join(dir, basename(out.material)))) {
    for (const line of readFileSync(join(dir, basename(out.material)), 'latin1').split('\n')) {
      const p = line.trim().split(/\s+/);
      if (p[0] === 'diffuseTexture' && existsSync(join(dir, basename(p[1])))) look.texture = join(dir, basename(p[1]));
      if (p[0] === 'transparent') look.transparent = /true/i.test(p[1]);
      if (p[0] === 'diffuseColor') look.colour = p.slice(1, 4).map(Number);
    }
  }
  return { points: count, v: new Uint16Array(v), w: new Float32Array(w), off: new Float32Array(off), scale: out.scale, hide: new Uint16Array(out.hide), tri: new Uint32Array(tri), cuv: new Float32Array(cuv), licence: out.licence, author: out.author, ...look };
}

/**
 * dirs: the data folders of the MPFB install (the probe reports them). Returns null when the base mesh
 * is not among them, else the kit: buffers for the page, and what a build needs to dress a body.
 */
export function openKit(dirs) {
  const dir = (dirs ?? []).find((d) => existsSync(join(d, '3dobjs', 'base.obj')) && existsSync(join(d, 'targets', 'macrodetails', 'macro.json')));
  if (!dir) return null;
  const shapes = listShapes(join(dir, 'targets'));
  let mesh = null;
  let points = 0;
  let catalog = null;
  const read = new Map();
  const picture = (folder, name, pick) => {
    if (!SAFE.test(name ?? '')) return null;
    for (const d of dirs) {
      const file = pick(join(d, folder), name);
      if (file && existsSync(file)) return { file, type: TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' };
    }
    return null;
  };
  const packs = () => {
    const all = {};
    for (const d of dirs) {
      if (!existsSync(join(d, 'packs'))) continue;
      for (const f of readdirSync(join(d, 'packs')).filter((n) => n.endsWith('.json'))) {
        try {
          for (const [name, entry] of Object.entries(JSON.parse(readFileSync(join(d, 'packs', f), 'utf8')))) all[name] ??= { ...entry, pack: f.replace(/\.json$/, '') };
        } catch {
          // a broken pack list only costs the credits of its assets
        }
      }
    }
    return all;
  };
  const kit = {
    keys: [...shapes.keys()],
    macro: JSON.parse(readFileSync(join(dir, 'targets', 'macrodetails', 'macro.json'), 'utf8')),
    mesh() {
      mesh ??= readMesh(dir);
      points = JSON.parse(mesh.subarray(4, 4 + mesh.readUInt32LE(0)).toString('utf8')).points;
      return mesh;
    },
    /** One shape file: uint32 count, uint16 point per entry (padded to 4 bytes), float32 x y z per entry. */
    shape(key) {
      const file = shapes.get(key);
      if (!file) return null;
      if (!points) this.mesh();
      const raw = readFileSync(file);
      const text = (file.endsWith('.gz') ? gunzipSync(raw) : raw).toString('latin1');
      const index = [];
      const delta = [];
      for (const line of text.split('\n')) {
        if (!line || line[0] === '#') continue;
        const p = line.trim().split(/\s+/);
        if (p.length < 4 || +p[0] >= points) continue;
        index.push(+p[0]);
        delta.push(+p[1], +p[2], +p[3]);
      }
      const out = Buffer.alloc(4 + ((index.length * 2 + 3) & ~3) + delta.length * 4);
      out.writeUInt32LE(index.length);
      Buffer.from(new Uint16Array(index).buffer).copy(out, 4);
      Buffer.from(new Float32Array(delta).buffer).copy(out, 4 + ((index.length * 2 + 3) & ~3));
      return out;
    },
    /** The colour picture of a skin, by the skin's name. */
    skin(name) {
      return picture('skins', name, (root, n) => {
        const mat = join(root, n, `${n}.mhmat`);
        if (!existsSync(mat)) return null;
        const line = readFileSync(mat, 'utf8').split('\n').find((l) => l.startsWith('diffuseTexture '));
        return line ? join(root, n, basename(line.slice(15).trim())) : null;
      });
    },
    eye(name) {
      return picture('eyes', name, (root, n) => join(root, 'materials', `${n}_eye.png`));
    },
    /** MakeHuman's bone weights for every point: { bones: [name], rows: [[bone index, weight, ...] per point] }. */
    weights() {
      if (!points) this.mesh();
      const weights = readWeights(dir);
      if (!weights) return null;
      const bones = Object.keys(weights);
      const rows = Array.from({ length: points }, () => []);
      bones.forEach((b, bi) => weights[b].forEach(([v, w]) => v < points && rows[v].push(bi, w)));
      return { bones, rows };
    },
    /** The clothes, shoes and hair that are installed: { clothes: [{ name, licence, author, source, pack }], hair: [...] }. */
    assets() {
      if (catalog) return catalog;
      const listed = packs();
      catalog = { clothes: [], hair: [] };
      for (const folder of Object.keys(catalog)) {
        const seen = new Set();
        for (const d of dirs) {
          if (!existsSync(join(d, folder))) continue;
          for (const name of readdirSync(join(d, folder))) {
            const at = join(d, folder, name);
            if (seen.has(name) || !SAFE.test(name) || !statSync(at).isDirectory()) continue;
            const file = readdirSync(at).find((f) => f.endsWith('.mhclo'));
            if (!file) continue;
            seen.add(name);
            let own = null;
            try {
              const head = readFileSync(join(at, file), 'latin1').split('\n').filter((l) => l.startsWith('#') && /licen[sc]e|CC0/i.test(l));
              own = head.length ? licenceName(head[0].replace(/^#\s*licen[sc]e\s*:?/i, '')) : null;
            } catch {
              own = null;
            }
            const pack = listed[name] ?? {};
            const fromPack = licenceName(pack.license);
            // where the file and the pack disagree, the stricter one counts
            const licence = own && fromPack ? (STRICT(own) >= STRICT(fromPack) ? own : fromPack) : own ?? fromPack ?? 'unknown';
            catalog[folder].push({ name, licence, author: (pack.author === 'makehuman_system' ? 'The MakeHuman team' : pack.author) ?? null, source: pack.original_source || pack.source || null, pack: pack.pack ?? null, dir: at, file });
          }
        }
        catalog[folder].sort((a, b) => a.name.localeCompare(b.name));
      }
      return catalog;
    },
    /** One piece of clothing or hair, read and ready to be fitted (wear.mjs fitAsset), or null. */
    asset(folder, name) {
      const key = folder + '/' + name;
      if (read.has(key)) return read.get(key);
      const entry = (this.assets()[folder] ?? []).find((a) => a.name === name);
      const value = entry ? { name, folder, ...readAsset(entry.dir, entry.file), licence: entry.licence, author: entry.author } : null;
      read.set(key, value);
      return value;
    },
    /** The same for the page: one buffer, see pack(). */
    assetBuffer(folder, name) {
      const a = this.asset(folder, name);
      if (!a) return null;
      return pack({ name, folder, points: a.points, scale: a.scale, transparent: a.transparent, colour: a.colour, texture: Boolean(a.texture) }, { v: a.v, w: a.w, off: a.off, hide: a.hide, tri: a.tri, cuv: a.cuv });
    },
    assetPicture(folder, name) {
      const a = this.asset(folder, name);
      return a?.texture ? { file: a.texture, type: TYPES[extname(a.texture).toLowerCase()] ?? 'application/octet-stream' } : null;
    },
    /** Whose work a job uses: [{ what, name, author, licence, source }]. */
    credits(job) {
      const listed = packs();
      const out = [{ what: 'body', name: 'MakeHuman base mesh, shapes, skeleton and weights (through the MPFB add-on)', author: 'The MakeHuman team', licence: 'CC0', source: 'http://www.makehumancommunity.org' }];
      const add = (what, name) => {
        const e = listed[name];
        const mine = [...this.assets().clothes, ...this.assets().hair].find((a) => a.name === name);
        out.push({ what, name, author: (e?.author === 'makehuman_system' ? 'The MakeHuman team' : e?.author) ?? 'unknown', licence: mine?.licence ?? licenceName(e?.license) ?? 'unknown', source: e?.original_source || e?.source || null });
      };
      if (job.skin) add('skin', job.skin);
      if (job.eyes) add('eyes', job.eyes);
      if (job.brows) add('eyebrows', job.brows);
      for (const w of job.wear ?? []) if (w.kind === 'asset') add(w.folder === 'hair' ? 'hair' : 'clothes', w.name);
      return out;
    },
  };
  return kit;
}
