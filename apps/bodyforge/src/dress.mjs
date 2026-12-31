// Dresses the body of a job for the build: shapes MakeHuman's mesh as the job says (as shape.mjs does
// for the live view), fits the garments and the hair, and hands Blender finished meshes with the bone
// weights of the skin they lie on. Blender then treats them like the body: pose, size, fewer bones.
import { pack } from './kit.mjs';
import { morph, readShape, shapeStack } from './shape.mjs';
import { tailor } from './tailor.mjs';
import { thin } from './thin.mjs';
import { dress, measure, unpack } from './wear.mjs';

/** MakeHuman's mesh as a job shapes it: { m: measure(), p: points in decimetres }. */
export function shapedBody(job, kit) {
  const { head, array } = unpack(kit.mesh());
  if (!head.parts.length) throw new Error('this MPFB install has no game_engine weights: clothes cannot be fitted');
  const mesh = { base: array('base'), bodyPoints: head.bodyPoints, parts: array('parts'), joints: head.joints, btri: array('btri'), buv: array('buv'), bisl: array('bisl') };
  const stack = shapeStack(job, kit.macro, kit.keys);
  const p = morph(mesh.base, stack.map(({ key, weight }) => ({ shape: readShape(kit.shape(key)), weight })));
  return { m: measure(mesh), p, points: head.points, drawn: head.triangles };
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
  const { m, p, drawn } = shapedBody(job, kit);
  const { pieces, hidden } = dress(m, p, wear);
  // the figure's faces are shared out evenly: every garment gives up the same share as the body. Garments are
  // thinned here, before they are painted (thin.mjs says why). Small pieces (a belt, a plate) stay as they are:
  // thinned, they cut into what lies under them and what is painted on them is pulled askew.
  if (job.triangles) {
    let skin = drawn;
    for (let i = 0; i < m.btri.length; i += 3) if (hidden[m.btri[i]] && hidden[m.btri[i + 1]] && hidden[m.btri[i + 2]]) skin--;
    const all = skin + pieces.reduce((sum, q) => sum + q.tri.length / 3, 0), share = Math.min(1, job.triangles / all);
    for (const q of pieces) if (q.item.kind === 'shell' && !q.item.shape && q.tri.length / 3 >= 500) thin(q, Math.max(240, Math.round((q.tri.length / 3) * share)));
  }
  // all that is cut and sewn here shares one sheet; MakeHuman's own clothes and hair keep their pictures
  const sewn = pieces.filter((q) => q.item.kind === 'shell' && q.tri.length);
  const sheet = sewn.length ? tailor(sewn, m, p, job.texture ?? 1024) : null;
  const weights = kit.weights();
  const bone = new Map(weights.bones.map((b, i) => [b, i]));
  const header = { bones: weights.bones, bodyPoints: m.n, pieces: [], sheet: sheet ? { size: sheet.size, strength: sheet.strength, density: sheet.density, filled: +sheet.filled.toFixed(3) } : null };
  const arrays = {};
  if (sheet) {
    arrays.sheetColour = sheet.colour;
    arrays.sheetNormal = sheet.normal;
    arrays.sheetRough = sheet.rough;
    if (sheet.light) arrays.sheetLight = sheet.light;
  }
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
    const { item, cut: c, positions, tri } = piece;
    const cuv = piece.auv ?? piece.cuv;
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
      if (piece.bones) sum.set(bone.get(piece.bones[v]) ?? bone.get('pelvis'), 1);
      else if (c) {
        if (item.rigid) sum.set(bone.get(`${item.rigid}_${positions[v * 3] >= 0 ? 'l' : 'r'}`) ?? bone.get(item.rigid), 1);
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
    const entry = { name: item.kind === 'shell' ? item.garment : item.name, kind: item.kind === 'shell' ? 'garment' : item.folder === 'hair' ? 'hair' : 'clothes', points: from.length, triangles: faces.length / 3 };
    if (item.kind === 'shell') entry.material = { sheet: true, fabric: item.fabricName };
    else entry.material = { texture: item.asset.texture, transparent: item.asset.transparent, tint: item.tint ?? null, colour: item.asset.colour, roughness: item.folder === 'hair' ? 0.6 : 0.8, metallic: 0, emission: 0 };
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
