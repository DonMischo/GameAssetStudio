// Dresses the body of a job for the build: shapes MakeHuman's mesh as the job says (as shape.mjs does
// for the live view), fits the garments and the hair, and hands Blender finished meshes with the bone
// weights of the skin they lie on. Blender then treats them like the body: pose, size, fewer bones.
import { pack } from './kit.mjs';
import { morph, readShape, shapeStack } from './shape.mjs';
import { dress, measure, pattern, unpack } from './wear.mjs';

/** MakeHuman's mesh as a job shapes it: { m: measure(), p: points in decimetres }. */
export function shapedBody(job, kit) {
  const { head, array } = unpack(kit.mesh());
  if (!head.parts.length) throw new Error('this MPFB install has no game_engine weights: clothes cannot be fitted');
  const mesh = { base: array('base'), bodyPoints: head.bodyPoints, parts: array('parts'), joints: head.joints, btri: array('btri') };
  const stack = shapeStack(job, kit.macro, kit.keys);
  const p = morph(mesh.base, stack.map(({ key, weight }) => ({ shape: readShape(kit.shape(key)), weight })));
  return { m: measure(mesh), p, points: head.points };
}

/**
 * What a job wears, for blender/build_body.py: one buffer (kit.mjs pack()), or null when it wears nothing.
 * Points are in Blender's frame (metres, z up, the figure looks along -y) as MPFB builds the body, before
 * it is posed; ref holds some points of the body itself, so the build can check that both agree.
 */
export function wardrobe(job, kit) {
  if (!job.wear?.length) return null;
  const wear = job.wear.map((w) => {
    if (w.kind !== 'asset') return w;
    const asset = kit.asset(w.folder, w.name);
    if (!asset) throw new Error(`no ${w.folder === 'hair' ? 'hair' : 'clothes'} named ${w.name} is installed`);
    return { ...w, asset };
  });
  const { m, p } = shapedBody(job, kit);
  const { pieces, hidden } = dress(m, p, wear);
  const weights = kit.weights();
  const bone = new Map(weights.bones.map((b, i) => [b, i]));
  const header = { bones: weights.bones, bodyPoints: m.n, pieces: [] };
  const arrays = {};
  const blender = (pos) => {
    const out = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) {
      out[i] = pos[i] / 10;
      out[i + 1] = -pos[i + 2] / 10;
      out[i + 2] = pos[i + 1] / 10;
    }
    return out;
  };
  const ref = Array.from({ length: 256 }, (_, k) => Math.floor((k * m.n) / 256));
  arrays.refIndex = new Uint32Array(ref);
  arrays.refPoint = blender(new Float32Array(ref.flatMap((v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]])));
  arrays.hide = new Uint32Array([...hidden.keys()].filter((v) => hidden[v]));
  pieces.forEach((piece, k) => {
    const { item, cut: c, positions, tri, cuv } = piece;
    if (!tri.length) return;
    // only the points that faces still use
    const used = new Int32Array(positions.length / 3).fill(-1);
    const from = [];
    const faces = new Uint32Array(tri.length);
    tri.forEach((v, i) => {
      if (used[v] < 0) {
        used[v] = from.length;
        from.push(v);
      }
      faces[i] = used[v];
    });
    const pos = new Float32Array(from.length * 3);
    const wv = [], wb = [], ww = [];
    from.forEach((v, i) => {
      for (let j = 0; j < 3; j++) pos[i * 3 + j] = positions[v * 3 + j];
      const sum = new Map();
      const add = (point, share) => {
        const row = weights.rows[point];
        for (let j = 0; j < row.length; j += 2) sum.set(row[j], (sum.get(row[j]) ?? 0) + row[j + 1] * share);
      };
      if (c) {
        if (item.rigid) sum.set(bone.get(`${item.rigid}_${positions[v * 3] >= 0 ? 'l' : 'r'}`), 1);
        else {
          add(c.a[v], 1 - c.t[v]);
          add(c.b[v], c.t[v]);
        }
      } else for (let j = 0; j < 3; j++) add(item.asset.v[v * 3 + j], item.asset.w[v * 3 + j]);
      for (const [b, w] of sum) {
        if (w > 0.003) {
          wv.push(i);
          wb.push(b);
          ww.push(w);
        }
      }
    });
    const entry = { name: c ? item.garment : item.name, kind: c ? 'garment' : item.folder === 'hair' ? 'hair' : 'clothes', points: from.length, triangles: faces.length / 3 };
    if (c) {
      const weave = pattern(item.fabric.pattern);
      arrays[`x${k}`] = weave.pixels;
      entry.material = { colour: item.colour, roughness: item.fabric.roughness, metallic: item.fabric.metallic, emission: item.fabric.emission ?? 0, weave: weave.size, fabric: item.fabricName };
    } else entry.material = { texture: item.asset.texture, transparent: item.asset.transparent, tint: item.tint ?? null, colour: item.asset.colour, roughness: item.folder === 'hair' ? 0.6 : 0.8, metallic: 0, emission: 0 };
    arrays[`p${k}`] = blender(pos);
    arrays[`t${k}`] = faces;
    arrays[`u${k}`] = cuv;
    arrays[`wv${k}`] = new Uint32Array(wv);
    arrays[`wb${k}`] = new Uint16Array(wb);
    arrays[`ww${k}`] = new Float32Array(ww);
    header.pieces.push({ ...entry, key: k });
  });
  return pack(header, arrays);
}

/** The credits of a build as text, one asset per line. */
export function creditsText(name, credits) {
  const lines = [`Credits for ${name}`, '', 'Built with BodyForge from assets made by others. Licences as stated by the asset packs installed with the MPFB add-on.', ''];
  for (const c of credits) lines.push(`${c.what}: ${c.name} - by ${c.author}, ${c.licence}${c.source ? `, ${c.source}` : ''}${c.licence === 'CC-BY' ? '  [must be credited where the game credits its assets]' : ''}`);
  return lines.join('\n') + '\n';
}
