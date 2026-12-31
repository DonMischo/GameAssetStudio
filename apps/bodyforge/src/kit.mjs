// What the live view of the slider page draws from: MakeHuman's base mesh, its shape files and a skin
// picture, read straight from the MPFB install on this machine. Nothing of it is part of BodyForge.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const DRAWN = ['body', 'helper-l-eye', 'helper-r-eye'];

function pack(header, arrays) {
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
  let points = 0;
  DRAWN.forEach((g, gi) => {
    for (const face of faces[g]) {
      const ids = face.map(([v, t]) => {
        const key = v + '/' + (gi ? -1 : t);
        if (!seen.has(key)) {
          seen.set(key, vmap.length);
          vmap.push(v);
          uv.push(gi ? 0 : uvs[t * 2], gi ? 0 : uvs[t * 2 + 1]);
          kind.push(gi);
          points = Math.max(points, v + 1);
        }
        return seen.get(key);
      });
      for (let i = 2; i < ids.length; i++) tri.push(ids[0], ids[i - 1], ids[i]);
    }
  });
  if (vmap.length > 65535 || points > 65535) throw new Error('the base mesh is larger than BodyForge expects');
  const bodyPoints = Math.max(...faces.body.flat().map(([v]) => v)) + 1;

  // which part of the body a point belongs to, from MakeHuman's own bone weights: underwear must not reach the arms
  const trunk = new Float32Array(bodyPoints);
  const chest = new Float32Array(bodyPoints);
  const weightFile = join(dir, 'rigs', 'standard', 'weights.game_engine.json');
  if (existsSync(weightFile)) {
    const { weights } = JSON.parse(readFileSync(weightFile, 'utf8'));
    const sum = (to, bones) => bones.forEach((b) => (weights[b] ?? []).forEach(([v, w]) => v < bodyPoints && (to[v] += w)));
    const total = new Float32Array(bodyPoints);
    sum(total, Object.keys(weights));
    sum(trunk, ['Root', 'pelvis', 'spine_01', 'spine_02', 'thigh_l', 'thigh_r']);
    sum(chest, ['spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r']);
    for (let i = 0; i < bodyPoints; i++) {
      trunk[i] /= total[i] || 1;
      chest[i] /= total[i] || 1;
    }
  }
  // the joints the underwear and the hairline are measured from: MakeHuman marks each with a small cube of points
  const joints = {};
  const groupFile = join(dir, 'mesh_metadata', 'basemesh_vertex_groups.json');
  if (existsSync(groupFile)) {
    const groups = JSON.parse(readFileSync(groupFile, 'utf8'));
    for (const [name, cube] of Object.entries({ spine: 'joint-spine-4', chest: 'joint-spine-2', hip: 'joint-r-upper-leg', shoulder: 'joint-r-shoulder', head: 'joint-head' })) {
      const range = groups[cube]?.[0];
      if (range && range[1] < points) joints[name] = range;
    }
  }
  return pack(
    { points, bodyPoints, drawn: vmap.length, triangles: tri.length / 3, joints },
    { base: new Float32Array(position.slice(0, points * 3)), vmap: new Uint16Array(vmap), uv: new Float32Array(uv), kind: new Uint8Array(kind), tri: new Uint16Array(tri), trunk, chest },
  );
}

function listShapes(root, rel = '', out = new Map()) {
  for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
    if (e.isDirectory()) listShapes(root, rel ? `${rel}/${e.name}` : e.name, out);
    else if (/\.target(\.gz)?$/.test(e.name)) out.set((rel ? rel + '/' : '') + e.name.replace(/\.target(\.gz)?$/, ''), join(root, rel, e.name));
  }
  return out;
}

/**
 * dirs: the data folders of the MPFB install (the probe reports them). Returns null when the base mesh
 * is not among them, else { keys, macro, mesh(), shape(key), skin(name), eye(name) }: buffers for the page.
 */
export function openKit(dirs) {
  const dir = (dirs ?? []).find((d) => existsSync(join(d, '3dobjs', 'base.obj')) && existsSync(join(d, 'targets', 'macrodetails', 'macro.json')));
  if (!dir) return null;
  const shapes = listShapes(join(dir, 'targets'));
  let mesh = null;
  let points = 0;
  const picture = (folder, name, pick) => {
    if (!/^[\w .-]+$/.test(name ?? '')) return null;
    for (const d of dirs) {
      const file = pick(join(d, folder), name);
      if (file && existsSync(file)) return { file, type: { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' }[extname(file).toLowerCase()] ?? 'application/octet-stream' };
    }
    return null;
  };
  return {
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
  };
}
