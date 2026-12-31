// The tailor: what makes a cut-out shell look like a sewn garment. It lays every garment of an outfit
// out on one sheet (each piece where MakeHuman's own layout of the skin puts that part of the body, so
// nothing has to be unwrapped) and paints the sheet: the cloth with its weave, folds where cloth folds
// (elbow, knee, waist, bunched above a cuff), hems, ribbed bands, seams with their stitches, zips,
// laces, studs, scales, lights, the shadow one piece throws on the piece beneath, and light from above.
// Four pictures come out: colour, a normal map (the relief of all of the above), roughness with metal,
// and the light the outfit gives off. One sheet means one material and one draw for all clothes.
// Everything is computed from the body's measures; nothing is drawn by hand. Lengths are in metres.
// Runs in Node and in the browser.
import { DM, PARTS, SCALE, endDistance, meshNormals } from './wear.mjs';

const P = PARTS.length;
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const bump = (x, at, w) => Math.exp(-(((x - at) / w) ** 2));
const rgb = (c) => (typeof c === 'string' ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) : c);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function hash(x, y, z, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1) ^ Math.imul(s + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
/** Smooth noise, 0 to 1, the same for the same place every time. */
export function noise(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = hash(xi, yi, zi, s), b = hash(xi + 1, yi, zi, s), c = hash(xi, yi + 1, zi, s), d = hash(xi + 1, yi + 1, zi, s);
  const e = hash(xi, yi, zi + 1, s), f = hash(xi + 1, yi, zi + 1, s), g = hash(xi, yi + 1, zi + 1, s), h = hash(xi + 1, yi + 1, zi + 1, s);
  const lo = a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
  const hi = e + (f - e) * fx + (g - e + (e - f - g + h) * fx) * fy;
  return lo + (hi - lo) * fz;
}

/** The parts of the body as tubes, on MakeHuman's own mesh: where each begins, its axis, and where "around" starts. */
function tubes(m) {
  if (m.tubes) return m.tubes;
  const J = (n) => m.J[n].map((x) => x / DM);
  const seg = (o, to, ref) => {
    const ax = unit(sub(to, o)), k = dot(ref, ax);
    const e1 = unit([ref[0] - ax[0] * k, ref[1] - ax[1] * k, ref[2] - ax[2] * k]);
    return { o, ax, e1, e2: cross(ax, e1) };
  };
  const hip = [0, (J('hipL')[1] + J('hipR')[1]) / 2, (J('hipL')[2] + J('hipR')[2]) / 2], neck = J('neck');
  const T = { torso: [seg(hip, [hip[0], neck[1], hip[2]], [0, 0, 1])], neck: [seg(neck, [neck[0], neck[1] + 1, neck[2]], [0, 0, 1])] };
  T.head = T.neck;
  for (const s of ['L', 'R']) {
    T['arm' + s] = [seg(J('shoulder' + s), J('elbow' + s), [0, 1, 0]), seg(J('elbow' + s), J('wrist' + s), [0, 1, 0])];
    T['leg' + s] = [seg(J('hip' + s), J('knee' + s), [0, 0, 1]), seg(J('knee' + s), J('ankle' + s), [0, 0, 1])];
  }
  let lo = Infinity, hi = -Infinity;
  for (let v = 0; v < m.n; v++) { lo = Math.min(lo, m.base[v * 3 + 1]); hi = Math.max(hi, m.base[v * 3 + 1]); }
  const left = Math.sign(J('shoulderL')[0]) || 1;
  // the middle of the trunk from front to back, and the middle of a leg, at a given height
  const line = (pts, y, k) => {
    for (let i = 1; i < pts.length; i++) if (y >= pts[i][1] || i === pts.length - 1) { const t = clamp((y - pts[i - 1][1]) / (pts[i][1] - pts[i - 1][1] || 1), 0, 1); return pts[i - 1][k] + (pts[i][k] - pts[i - 1][k]) * t; }
    return pts[0][k];
  };
  const trunk = [J('shoulderL'), J('hipL')];
  const leg = { L: [J('hipL'), J('kneeL'), J('ankleL')], R: [J('hipR'), J('kneeR'), J('ankleR')] };
  m.tubes = { T, J, left, floor: lo / DM, top: hi / DM, zs: (y) => line(trunk, y, 2), xl: (s, y) => line(leg[s], y, 0), zl: (s, y) => line(leg[s], y, 2) };
  return m.tubes;
}

// Where the seams run on the body, as it stands in MakeHuman's own mesh: for a point, how far it lies from
// the seam (signed, metres), how far along the seam it is, and whether the seam exists there (0 to 1).
// q: the point, w: its shares { torso, neck, arm, leg } and measures { ft, fa, fl }, s: its side, G: tubes(), g: the garment.
const SEAM = {
  side: (q, w, s, G) => [q[2] - G.zs(q[1]), q[1], w.torso * smooth(0.05, 0.09, Math.abs(q[0])) * (1 - smooth(0.7, 0.78, w.ft))],
  shoulder: (q, w, s, G) => {
    const sh = G.J('shoulder' + s), far = Math.abs(q[0]) / Math.abs(sh[0]);
    return [q[2] - (G.J('neck')[2] + (sh[2] - G.J('neck')[2]) * clamp(far, 0, 1)), q[0], smooth(sh[1] - 0.03, sh[1] + 0.01, q[1]) * smooth(0.2, 0.3, far) * (1 - smooth(1.02, 1.12, far))];
  },
  armhole: (q, w, s, G) => {
    const t = G.T['arm' + s][0], rel = sub(q, t.o);
    return [dot(rel, t.ax) - 0.012, Math.atan2(dot(rel, t.e2), dot(rel, t.e1)) * 0.055, smooth(0.17, 0.13, Math.hypot(...rel))];
  },
  underarm: (q, w, s, G) => {
    const t = G.T['arm' + s][w.fa < 0.5 ? 0 : 1], rel = sub(q, t.o);
    return [dot(rel, t.e2), w.fa * SCALE.arm, w.arm * smooth(0.004, 0.02, -dot(rel, t.e1)) * smooth(0.04, 0.1, w.fa) * (1 - smooth(0.98, 1.03, w.fa))];
  },
  front: (q, w, s, G) => [q[0], q[1], (w.torso + w.neck) * smooth(0, 0.03, q[2] - G.zs(q[1]))],
  back: (q, w, s, G) => [q[0], q[1], (w.torso + w.neck) * smooth(0, 0.03, G.zs(q[1]) - q[2])],
  fly: (q, w, s, G, g) => [q[0], q[1], w.torso * smooth(0, 0.03, q[2] - G.zs(q[1])) * smooth(-0.17, -0.13, w.ft) * (1 - smooth((g.cover.torso?.[1] ?? 0.3) - 0.1, (g.cover.torso?.[1] ?? 0.3) - 0.07, w.ft))],
  outseam: (q, w, s, G) => {
    const out = (q[0] - G.xl(s, q[1])) * (s === 'L' ? G.left : -G.left);
    return [w.leg * (q[2] - G.zl(s, q[1])) + (1 - w.leg) * (q[2] - G.zs(q[1])), q[1], (w.leg * smooth(0, 0.02, out) + w.torso * smooth(0.07, 0.1, Math.abs(q[0])) * (1 - smooth(0.4, 0.5, w.ft))) * (1 - smooth(1, 1.05, w.fl))];
  },
  inseam: (q, w, s, G) => [q[2] - G.zl(s, q[1]), q[1], w.leg * smooth(0, 0.02, -(q[0] - G.xl(s, q[1])) * (s === 'L' ? G.left : -G.left)) * (1 - smooth(1, 1.05, w.fl))],
  knee: (q, w, s, G) => {
    const up = (w.fl - 0.41) * SCALE.leg, low = (w.fl - 0.6) * SCALE.leg;
    return [Math.abs(up) < Math.abs(low) ? up : low, Math.atan2(q[2] - G.zl(s, q[1]), q[0] - G.xl(s, q[1])) * 0.06, w.leg];
  },
  shin: (q, w, s, G, g) => {
    const ankle = G.J('ankle' + s), top = g.cover.leg?.[0] ?? 0.6;
    return [q[0] - G.xl(s, Math.max(q[1], ankle[1])), q[2] - q[1], w.leg * smooth(0, 0.02, q[2] - G.zl(s, q[1])) * smooth(top + 0.03, top + 0.06, w.fl) * (1 - smooth(ankle[2] + 0.09, ankle[2] + 0.11, q[2]))];
  },
  yoke: (q, w, s, G) => [(w.ft - 0.84) * SCALE.torso, q[0], w.torso * smooth(0, 0.02, G.zs(q[1]) - q[2])],
};

/** A seam on every point of the body: { d, c, k } as Float32Arrays. */
function seamField(m, name, g) {
  const G = tubes(m), fn = SEAM[name], { n, f, share, base } = m;
  const d = new Float32Array(n), c = new Float32Array(n), k = new Float32Array(n);
  const ix = Object.fromEntries(PARTS.map((p, i) => [p, i]));
  for (let v = 0; v < n; v++) {
    const q = [base[v * 3] / DM, base[v * 3 + 1] / DM, base[v * 3 + 2] / DM];
    const s = q[0] * G.left >= 0 ? 'L' : 'R', o = v * P;
    const w = { torso: share[o + ix.torso] / 255, neck: share[o + ix.neck] / 255, arm: (share[o + ix.armL] + share[o + ix.armR]) / 255, leg: (share[o + ix.legL] + share[o + ix.legR]) / 255, ft: f.torso[v], fa: f['arm' + s][v], fl: f['leg' + s][v] };
    const r = fn(q, w, s, G, g);
    d[v] = r[0]; c[v] = r[1]; k[v] = r[2];
  }
  return { d, c, k };
}

const WIDTH = { raw: 0, hem: 0.014, rib: 0.045, waistband: 0.035, elastic: 0.007, roll: 0.009, trim: 0.008, frame: 0.003 };
const BASE = 10;      // what every point of a garment carries: place 0-2, normal 3-5, edge 6, shade 7, folds 8-9

/** Everything the painter needs to know of one garment, per point. */
function prepare(piece, at, pieces, m, p) {
  const g = piece.item, c = piece.cut, G = tubes(m), nv = c.count;
  const bands = [], seams = [];
  for (const band of g.bands ?? []) {
    const far = endDistance(m, g.cover, band.part, band.end);
    if (far) bands.push({ ...band, far });
  }
  for (const [name, style] of g.seams ?? []) if (SEAM[name]) seams.push({ name, style, ...seamField(m, name, g) });
  const S = BASE + bands.length + seams.length * 3;
  const A = new Float32Array(nv * S);
  const nor = meshNormals(piece.positions, c.tri);
  // hollows: a point that lies below its neighbours is in shade (armpit, crotch, under the bust)
  const flat = Float32Array.from(piece.positions), next = new Float32Array(flat.length);
  for (let round = 0; round < 10; round++) {
    for (let i = 0; i < nv; i++) {
      const from = c.start[i], to = c.start[i + 1], o = i * 3;
      if (to === from) { next[o] = flat[o]; next[o + 1] = flat[o + 1]; next[o + 2] = flat[o + 2]; continue; }
      let x = 0, y = 0, z = 0;
      for (let j = from; j < to; j++) { const q = c.next[j] * 3; x += flat[q]; y += flat[q + 1]; z += flat[q + 2]; }
      next[o] = x / (to - from); next[o + 1] = y / (to - from); next[o + 2] = z / (to - from);
    }
    flat.set(next);
  }
  const above = pieces.slice(at + 1).filter((q) => q.cut?.field && q.cut !== c);
  const slack = clamp(0.25 + g.fit.ease * 40, 0.3, 1.25), deep = 0.0055 * slack * (g.fabric.crease ?? 1) * g.folds;
  const stack = clamp((g.fit.ease - 0.003) * 45, 0.08, 0.9);
  const grips = (part, end) => (g.bands ?? []).some((b) => b.part === part && b.end === end && b.grips) ? 0.5 : 0;
  const ix = Object.fromEntries(PARTS.map((n, i) => [n, i]));
  const arm = (f) => (0.25 + 0.9 * bump(f, 0.5, 0.11) + 0.35 * bump(f, 0.1, 0.08) + (stack + grips('arm', 1)) * smooth(0.6, 0.95, f)) * (1 - smooth(1, 1.08, f));
  const leg = (f) => (0.2 + 0.8 * bump(f, 0.5, 0.1) + 0.6 * bump(f, 0.03, 0.07) + (stack + grips('leg', 1)) * smooth(0.66, 0.97, f) + 0.9 * bump(f, 1, 0.06)) * (1 - smooth(1.08, 1.2, f));
  const fold = (v) => {
    const o = v * P, sh = (n) => m.share[o + ix[n]] / 255;
    const ft = m.f.torso[v];
    return [
      sh('armL') * arm(m.f.armL[v]) + sh('armR') * arm(m.f.armR[v]) + sh('legL') * leg(m.f.legL[v]) + sh('legR') * leg(m.f.legR[v]) + sh('torso') * (0.15 + 0.5 * bump(ft, 0.28, 0.1) + grips('torso', 0) * bump(ft, (g.cover.torso?.[0] ?? 0) + 0.12, 0.09)) + sh('neck') * 0.4,
      sh('torso') * clamp((slack - 0.55) * 1.6, 0, 1) * smooth(0.62, 0.3, ft),
    ];
  };
  for (let i = 0; i < nv; i++) {
    const a = c.a[i], b = c.b[i], t = c.t[i], o = i * S, mix = (arr) => arr[a] * (1 - t) + arr[b] * t;
    for (let k = 0; k < 3; k++) A[o + k] = (m.base[a * 3 + k] * (1 - t) + m.base[b * 3 + k] * t) / DM;
    const l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) A[o + 3 + k] = nor[i * 3 + k] / l;
    A[o + 6] = Math.max(0, mix(c.field));
    const hollow = ((flat[i * 3] - piece.positions[i * 3]) * A[o + 3] + (flat[i * 3 + 1] - piece.positions[i * 3 + 1]) * A[o + 4] + (flat[i * 3 + 2] - piece.positions[i * 3 + 2]) * A[o + 5]) / DM;
    let shade = clamp(hollow / 0.012, 0, 1) * 0.32;
    // the piece worn over this one throws a shadow along its edge
    for (const q of above) {
      const over = mix(q.cut.field);
      if (over > -0.04) shade = Math.max(shade, (q.item.rigid || q.item.fit.ease > g.fit.ease + 0.006 ? 0.5 : 0.36) * (1 - smooth(0, 0.04, -over)));
    }
    A[o + 7] = shade;
    const fa = fold(a), fb = fold(b);
    A[o + 8] = deep * (fa[0] * (1 - t) + fb[0] * t);
    A[o + 9] = deep * 1.6 * (fa[1] * (1 - t) + fb[1] * t);
    bands.forEach((band, k) => { A[o + BASE + k] = mix(band.far); });
    seams.forEach((seam, k) => { const q = o + BASE + bands.length + k * 3; A[q] = mix(seam.d); A[q + 1] = mix(seam.c); A[q + 2] = mix(seam.k); });
  }
  return { A, S, bands, seams };
}

/**
 * The part of the body each face of a piece lies on, and the pieces it falls into on the sheet: what hangs
 * together in MakeHuman's layout of the skin stays together, so the sheet has seams only where the skin's
 * own picture has them (inside the arm, inside the leg). Every seam is a place where thinning the mesh
 * can pull the picture askew, so there should be few.
 */
function sort(piece, m) {
  const nt = piece.tri.length / 3, c = piece.cut;
  const part = new Uint8Array(nt), groups = new Map();
  const root = Int32Array.from({ length: nt }, (_, k) => k);
  const top = (k) => { while (root[k] !== k) k = root[k] = root[root[k]]; return k; };
  if (piece.luv) {
    const first = new Map();
    for (let k = 0; k < nt; k++) for (let j = 0; j < 3; j++) {
      const o = (k * 3 + j) * 2, key = piece.tri[k * 3 + j] + '/' + piece.luv[o] + '/' + piece.luv[o + 1];
      if (first.has(key)) root[top(k)] = top(first.get(key));
      else first.set(key, k);
    }
  }
  for (let k = 0; k < nt; k++) {
    let best = 0;
    if (c) {
      const sum = new Float32Array(P);
      for (let j = 0; j < 3; j++) { const v = piece.tri[k * 3 + j]; for (let q = 0; q < P; q++) sum[q] += m.share[c.a[v] * P + q] + m.share[c.b[v] * P + q]; }
      for (let q = 1; q < P; q++) if (sum[q] > sum[best]) best = q;
    }
    part[k] = best;
    const key = piece.chart ? piece.chart[k] : piece.luv ? top(k) : best;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(k);
  }
  return { part, groups };
}

/**
 * Lays the pieces out on one square sheet. Each piece gets auv (its place on the sheet per corner, 0 to 1,
 * v up) and tpm (how many pixels of the sheet a metre of it takes, per face). Returns the side of the
 * sheet: the asked one, or a smaller one when the outfit is small enough to be drawn sharply on less.
 */
export function layout(pieces, m, asked, p = null) {
  const charts = [];
  for (const piece of pieces) {
    const { part, groups } = sort(piece, m);
    piece.part = part;
    const c = piece.cut;
    if (!(piece.luv ?? piece.puv)) throw new Error('this copy of MakeHuman\'s mesh has no layout of the skin: clothes cannot be laid out');
    const rest = (v, k) => (c && piece.item.kind !== 'prop' && !piece.item.drape ? (m.base[c.a[v] * 3 + k] * (1 - c.t[v]) + m.base[c.b[v] * 3 + k] * c.t[v]) : piece.positions[v * 3 + k]) / DM;
    // a band around a part (a belt, an armband) is laid out as the straight strip it is, with its seam at the
    // back: the skin's own layout is squeezed in places, and a row of studs on it would come out smeared
    if (piece.item.strip && c && piece.luv) {
      const G = tubes(m), nt = piece.tri.length / 3, strip = new Float32Array(nt * 6), mean = PARTS.map(() => [0, 0]);
      const around = (v, name) => {
        const f = m.f[name][c.a[v]] * (1 - c.t[v]) + m.f[name][c.b[v]] * c.t[v], t = G.T[name][G.T[name].length > 1 && f >= 0.5 ? 1 : 0];
        // by where the band lies on this body, unrolled around the part: true to scale along and around
        const rel = sub([0, 1, 2].map((k) => piece.positions[v * 3 + k] / DM), t.o), x = dot(rel, t.e1), y = dot(rel, t.e2);
        return [Math.atan2(y, x), dot(rel, t.ax), Math.hypot(x, y)];
      };
      for (let k = 0; k < nt; k++) for (let j = 0; j < 3; j++) { const at = mean[part[k]]; at[0] += around(piece.tri[k * 3 + j], PARTS[part[k]])[2]; at[1]++; }
      for (let k = 0; k < nt; k++) {
        const r = mean[part[k]][0] / mean[part[k]][1];
        let first = 0;
        for (let j = 0; j < 3; j++) {
          const [a, v] = around(piece.tri[k * 3 + j], PARTS[part[k]]);
          if (!j) first = a;
          strip[(k * 3 + j) * 2] = (first + (a - first) - 6.2832 * Math.round((a - first) / 6.2832)) * r;
          strip[(k * 3 + j) * 2 + 1] = v;
        }
      }
      piece.puv = strip;
      piece.luv = null;
    }
    const laid = piece.luv ?? piece.puv;
    for (const tris of groups.values()) {
      let a3 = 0, a2 = 0;
      for (const k of tris) {
        const [i, j, l] = [piece.tri[k * 3], piece.tri[k * 3 + 1], piece.tri[k * 3 + 2]];
        const worn = (v, q) => piece.positions[v * 3 + q] / DM;      // as large as it is on this body
        const u = [0, 1, 2].map((q) => worn(j, q) - worn(i, q)), w = [0, 1, 2].map((q) => worn(l, q) - worn(i, q));
        a3 += 0.5 * Math.hypot(...cross(u, w));
        const o = k * 6;
        a2 += 0.5 * Math.abs((laid[o + 2] - laid[o]) * (laid[o + 5] - laid[o + 1]) - (laid[o + 4] - laid[o]) * (laid[o + 3] - laid[o + 1]));
      }
      if (!(a2 > 0) || !(a3 > 0)) continue;
      const mpu = piece.puv ? 1 : Math.sqrt(a3 / a2);
      // turned so that it takes the least room
      let best = null;
      for (let deg = 0; deg < 180; deg += 5) {
        const cs = Math.cos((deg * Math.PI) / 180), sn = Math.sin((deg * Math.PI) / 180);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const k of tris) for (let j = 0; j < 3; j++) {
          const u = laid[(k * 3 + j) * 2], v = laid[(k * 3 + j) * 2 + 1];
          const x = u * cs - v * sn, y = u * sn + v * cs;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        if (!best || (x1 - x0) * (y1 - y0) < best.area) best = { area: (x1 - x0) * (y1 - y0), cs, sn, x0, y0, w: (x1 - x0) * mpu, h: (y1 - y0) * mpu };
      }
      charts.push({ piece, tris, mpu, detail: piece.item.detail ?? 1, ...best });
    }
  }
  charts.sort((a, b) => b.w * b.h * b.detail ** 2 - a.w * a.h * a.detail ** 2);
  // each piece goes where it comes to lie lowest on what is already there
  const fits = (size, dens) => {
    const pad = Math.max(2, Math.round(size / 256)), sky = new Int32Array(size);
    for (const ch of charts) {
      const w = Math.ceil(ch.w * dens * ch.detail) + 2 * pad, h = Math.ceil(ch.h * dens * ch.detail) + 2 * pad;
      if (w > size || h > size) return false;
      let best = -1, low = Infinity;
      for (let x = 0; x + w <= size; x += 4) {
        let top = 0;
        for (let i = x; i < x + w; i += 2) if (sky[i] > top) top = sky[i];
        if (sky[x + w - 1] > top) top = sky[x + w - 1];
        if (top < low) { low = top; best = x; }
      }
      if (best < 0 || low + h > size) return false;
      ch.x = best + pad; ch.y = low + pad;
      sky.fill(low + h, best, best + w);
    }
    return true;
  };
  const most = (size) => {
    let lo = 1, hi = 1400;
    if (fits(size, hi)) return hi;
    for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (fits(size, mid)) lo = mid; else hi = mid; }
    return lo;
  };
  // a small outfit does not need the whole sheet: half the side is enough while a pixel stays under 1.5 mm
  let size = asked, dens = most(size);
  while (size > 128 && most(size / 2) >= 650) { size /= 2; dens = most(size); }
  fits(size, dens);
  for (const piece of pieces) { piece.auv = new Float32Array(piece.tri.length * 2); piece.tpm = new Float32Array(piece.tri.length / 3); }
  for (const ch of charts) {
    const flatUv = ch.piece.luv ?? ch.piece.puv, k0 = ch.mpu * dens * ch.detail;
    for (const k of ch.tris) {
      ch.piece.tpm[k] = dens * ch.detail;
      for (let j = 0; j < 3; j++) {
        const o = (k * 3 + j) * 2, u = flatUv[o], v = flatUv[o + 1];
        ch.piece.auv[o] = ((u * ch.cs - v * ch.sn - ch.x0) * k0 + ch.x) / size;
        ch.piece.auv[o + 1] = ((u * ch.sn + v * ch.cs - ch.y0) * k0 + ch.y) / size;
      }
    }
  }
  return { size, density: dens, charts: charts.length };
}

const METAL = [0.66, 0.66, 0.7];

/**
 * Paints the sheet. pieces: what dress() returned, the cut garments and the cape (MakeHuman's own clothes
 * and hair keep their own pictures and are not passed). Returns { size, colour, normal, rough, light,
 * strength }: pictures as bytes, 4 per pixel, first row at the bottom; rough and light at half the side;
 * light is null when nothing shines; strength is how bright the light is to be.
 */
export function tailor(pieces, m, p, asked = 1024) {
  const { size, density, charts } = layout(pieces, m, asked, p);
  const G = tubes(m), N = size * size;
  const col = new Float32Array(N * 3), H = new Float32Array(N), rm = new Float32Array(N * 2), em = new Float32Array(N * 3), tpm = new Float32Array(N);
  const cover = new Uint8Array(N);
  let strength = 0;
  for (const piece of pieces) strength = Math.max(strength, piece.item.fabric?.emission ?? 0, ...(piece.item.zones ?? []).map((z) => z.emission ?? 0), ...(piece.item.lights ?? []).map((l) => l.emission ?? 2.5));
  const W = new Float32Array(64), out = { r: 0, g: 0, b: 0, h: 0, rough: 0, metal: 0, er: 0, eg: 0, eb: 0 };
  // four samples per pixel, so that thin lines (laces, stitches, the teeth of a zip) come out even and not jagged
  const samples = size <= 1024 ? [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]] : [[0, 0]];
  pieces.forEach((piece, at) => {
    const g = piece.item, c = piece.cut;
    const made = g.kind === 'prop' || g.shape, draped = Boolean(g.drape);
    const prep = made || draped ? loose(piece, m) : prepare(piece, at, pieces, m, p);
    const { A, S } = prep;
    // per part of the body: how thick the garment is there and from where to where it reaches
    const span = PARTS.map((name) => ({ name: name.replace(/[LR]$/, ''), side: name.endsWith('R') ? -1 : 1, lo: new Float32Array(48).fill(Infinity), hi: new Float32Array(48).fill(-Infinity), r: 0, n: 0, u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity }));
    const wrap = (v, part, segment) => {
      if (made) return [piece.pv[v * 2 + 1], 1, 0, 1, piece.pv[v * 2]];
      const name = PARTS[part], o = v * S, q = [A[o], A[o + 1], A[o + 2]];
      let f;
      if (draped) f = (q[1] - G.T.torso[0].o[1]) / (G.J('neck')[1] - G.T.torso[0].o[1]);
      else f = m.f[name][c.a[v]] * (1 - c.t[v]) + m.f[name][c.b[v]] * c.t[v];
      const t = G.T[name][segment ?? (G.T[name].length > 1 && f >= 0.5 ? 1 : 0)], rel = sub(q, t.o);
      // cloth under tension slides on the skin: the point is no longer over the skin it was cut from, and what is
      // painted has to go by where it lies now, or it is pulled long where the cloth has slid
      if (g.strip && c) {
        // a band is painted as it is laid out: by where it lies on this body
        const at = sub([0, 1, 2].map((k) => piece.positions[v * 3 + k] / DM), t.o), bx = dot(at, t.e1), by = dot(at, t.e2), br = Math.hypot(bx, by) || 1e-6;
        return [dot(at, t.ax), bx / br, by / br, br];
      }
      let slid = [0, 0, 0];
      if (c && !draped) slid = [0, 1, 2].map((k) => (piece.positions[v * 3 + k] - (p[c.a[v] * 3 + k] * (1 - c.t[v]) + p[c.b[v] * 3 + k] * c.t[v])) / DM);
      const x = dot(rel, t.e1) + dot(slid, t.e1), y = dot(rel, t.e2) + dot(slid, t.e2), r = Math.hypot(x, y) || 1e-6;
      // [5]: how much further from the middle of the part the cloth lies than the skin: a boot stands off the leg
      return [f * SCALE[name.replace(/[LR]$/, '')] + dot(slid, t.ax), x / r, y / r, r, 0, clamp(r / (Math.hypot(dot(rel, t.e1), dot(rel, t.e2)) || 1e-6), 0.6, 3)];
    };
    const nt = piece.tri.length / 3;
    const seg = new Int8Array(nt);
    for (let k = 0; k < nt; k++) {
      const part = piece.part[k], name = PARTS[part];
      let f = 0;
      if (c && !made && !draped) for (let j = 0; j < 3; j++) { const v = piece.tri[k * 3 + j]; f += (m.f[name][c.a[v]] * (1 - c.t[v]) + m.f[name][c.b[v]] * c.t[v]) / 3; }
      seg[k] = G.T[name].length > 1 && f >= 0.5 ? 1 : 0;
      for (let j = 0; j < 3; j++) {
        const w = wrap(piece.tri[k * 3 + j], part, seg[k]), sp = span[part];
        if (!made && w[0] > (name.startsWith('arm') ? 1.05 * SCALE.arm : 9)) continue;      // a hand is not as thick as it is far from the arm's axis
        sp.r += w[3]; sp.n++;
      }
    }
    for (const sp of span) sp.r = sp.n ? sp.r / sp.n : 0.05;
    for (let k = 0; k < nt; k++) for (let j = 0; j < 3; j++) {
      const w = wrap(piece.tri[k * 3 + j], piece.part[k], seg[k]), sp = span[piece.part[k]];
      const u = made ? w[4] : Math.atan2(w[2], w[1]) * sp.r;
      sp.u0 = Math.min(sp.u0, u); sp.u1 = Math.max(sp.u1, u); sp.v0 = Math.min(sp.v0, w[0]); sp.v1 = Math.max(sp.v1, w[0]);
      if (!made) { const bin = Math.min(47, Math.floor(((Math.atan2(w[2], w[1]) + Math.PI) / 6.2832) * 48)); sp.lo[bin] = Math.min(sp.lo[bin], w[0]); sp.hi[bin] = Math.max(sp.hi[bin], w[0]); }
    }
    // from where to where the piece reaches along the part, looking around it: a belt does not sit level
    for (const sp of span) {
      const lo = Float32Array.from(sp.lo), hi = Float32Array.from(sp.hi);
      for (let b = 0; b < 48; b++) {
        sp.lo[b] = Math.min(lo[(b + 47) % 48], lo[b], lo[(b + 1) % 48]); sp.hi[b] = Math.max(hi[(b + 47) % 48], hi[b], hi[(b + 1) % 48]);
        if (!(sp.hi[b] > sp.lo[b])) { sp.lo[b] = sp.v0; sp.hi[b] = sp.v1; }
      }
    }
    // how many metres of the garment, as this body wears it, one metre along u (around the part) and along v
    // is: the painter works on MakeHuman's unshaped mesh, where every body is the same, and this body is
    // wider here and longer there. What is drawn round should come out round on it.
    for (const sp of span) sp.su = sp.sv = sp.sw = 0;
    const stretch = (k) => {
      const sp = span[piece.part[k]], i = [0, 1, 2].map((j) => piece.tri[k * 3 + j]), w = i.map((v) => wrap(v, piece.part[k], seg[k]));
      const turn = (a) => a - 6.2832 * Math.round(a / 6.2832), a0 = Math.atan2(w[0][2], w[0][1]);
      const du1 = turn(Math.atan2(w[1][2], w[1][1]) - a0) * sp.r, du2 = turn(Math.atan2(w[2][2], w[2][1]) - a0) * sp.r, dv1 = w[1][0] - w[0][0], dv2 = w[2][0] - w[0][0];
      const det = du1 * dv2 - du2 * dv1;
      if (Math.abs(det) < 1e-9) return null;
      const e = (j, q) => (piece.positions[i[j] * 3 + q] - piece.positions[i[0] * 3 + q]) / DM;
      const pu = [0, 1, 2].map((q) => (e(1, q) * dv2 - e(2, q) * dv1) / det), pv = [0, 1, 2].map((q) => (e(2, q) * du1 - e(1, q) * du2) / det);
      return [clamp(Math.hypot(...pu), 0.4, 2.5), clamp(Math.hypot(...pv), 0.4, 2.5), Math.abs(det)];
    };
    if (!made) for (let k = 0; k < nt; k++) {
      const s = stretch(k), sp = span[piece.part[k]];
      if (s) { sp.su += s[0] * s[2]; sp.sv += s[1] * s[2]; sp.sw += s[2]; }
    }
    for (const sp of span) { sp.su = sp.sw ? sp.su / sp.sw : 1; sp.sv = sp.sw ? sp.sv / sp.sw : 1; }
    const look = brush(piece, prep, G, made, strength);
    for (let k = 0; k < nt; k++) {
      const i0 = piece.tri[k * 3], i1 = piece.tri[k * 3 + 1], i2 = piece.tri[k * 3 + 2];
      const part = piece.part[k], sp = span[part];
      const w0 = wrap(i0, part, seg[k]), w1 = wrap(i1, part, seg[k]), w2 = wrap(i2, part, seg[k]);
      const ax = piece.auv[k * 6] * size, ay = piece.auv[k * 6 + 1] * size, bx = piece.auv[k * 6 + 2] * size, by = piece.auv[k * 6 + 3] * size, cx = piece.auv[k * 6 + 4] * size, cy = piece.auv[k * 6 + 5] * size;
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(det) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 1)), x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx) + 1));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - 1)), y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy) + 1));
      const px = 1 / piece.tpm[k];
      const zone = piece.zone ? piece.zone[k] : 0, here = [sp.su, sp.sv];
      // how far outside a face a pixel may lie and still be painted from it: one pixel
      const ea = Math.hypot(bx - cx, by - cy) / Math.abs(det), eb = Math.hypot(ax - cx, ay - cy) / Math.abs(det), ed = Math.hypot(ax - bx, ay - by) / Math.abs(det);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const sx = x + 0.5, sy = y + 0.5;
          const a0 = ((by - cy) * (sx - cx) + (cx - bx) * (sy - cy)) / det, b0 = ((cy - ay) * (sx - cx) + (ax - cx) * (sy - cy)) / det, d0 = 1 - a0 - b0;
          const inside = a0 >= 0 && b0 >= 0 && d0 >= 0, at2 = y * size + x;
          if (!inside && (cover[at2] || a0 < -ea || b0 < -eb || d0 < -ed)) continue;
          if (inside && cover[at2] === 2) continue;
          const o0 = i0 * S, o1 = i1 * S, o2 = i2 * S, n = samples.length;
          let r = 0, gr = 0, bl = 0, hh = 0, ro = 0, me = 0, e0 = 0, e1 = 0, e2 = 0;
          for (const [ox, oy] of samples) {
            let a = ((by - cy) * (sx + ox - cx) + (cx - bx) * (sy + oy - cy)) / det, b = ((cy - ay) * (sx + ox - cx) + (ax - cx) * (sy + oy - cy)) / det, d = 1 - a - b;
            if (a < 0 || b < 0 || d < 0) { a = clamp(a, 0, 1); b = clamp(b, 0, 1 - a); d = 1 - a - b; }
            for (let q = 0; q < S; q++) W[q] = A[o0 + q] * a + A[o1 + q] * b + A[o2 + q] * d;
            W[S] = w0[0] * a + w1[0] * b + w2[0] * d;
            W[S + 1] = w0[1] * a + w1[1] * b + w2[1] * d;
            W[S + 2] = w0[2] * a + w1[2] * b + w2[2] * d;
            if (made) W[S + 3] = w0[4] * a + w1[4] * b + w2[4] * d;
            W[S + 4] = here[0]; W[S + 5] = here[1];
            W[S + 6] = made ? 1 : (w0[5] ?? 1) * a + (w1[5] ?? 1) * b + (w2[5] ?? 1) * d;
            look(W, out, sp, px, zone);
            r += out.r; gr += out.g; bl += out.b; hh += out.h; ro += out.rough; me += out.metal; e0 += out.er; e1 += out.eg; e2 += out.eb;
          }
          col[at2 * 3] = r / n; col[at2 * 3 + 1] = gr / n; col[at2 * 3 + 2] = bl / n;
          H[at2] = hh / n; rm[at2 * 2] = ro / n; rm[at2 * 2 + 1] = me / n;
          em[at2 * 3] = e0 / n; em[at2 * 3 + 1] = e1 / n; em[at2 * 3 + 2] = e2 / n;
          tpm[at2] = piece.tpm[k];
          cover[at2] = inside ? 2 : 1;
        }
      }
    }
  });
  // the colours run on a little past the edge of every piece, or the gaps of the layout would show along them
  const pad = Math.max(2, Math.round(size / 256));
  for (let round = 0; round < pad + 1; round++) {
    const fresh = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const at = y * size + x;
      if (cover[at]) continue;
      let n = 0, r = 0, g = 0, b = 0, h = 0, ro = 0, me = 0, t = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= size || Y >= size || !cover[Y * size + X]) continue;
        const q = Y * size + X;
        r += col[q * 3]; g += col[q * 3 + 1]; b += col[q * 3 + 2]; h += H[q]; ro += rm[q * 2]; me += rm[q * 2 + 1]; t += tpm[q]; n++;
      }
      if (n) fresh.push(at, r / n, g / n, b / n, h / n, ro / n, me / n, t / n);
    }
    for (let i = 0; i < fresh.length; i += 8) {
      const at = fresh[i];
      col[at * 3] = fresh[i + 1]; col[at * 3 + 1] = fresh[i + 2]; col[at * 3 + 2] = fresh[i + 3]; H[at] = fresh[i + 4]; rm[at * 2] = fresh[i + 5]; rm[at * 2 + 1] = fresh[i + 6]; tpm[at] = fresh[i + 7];
      cover[at] = 3;
    }
  }
  // and the rest of the sheet takes the colour of whatever is nearest: a thinned mesh reaches a little past the edges
  const line = new Int32Array(N);
  let count = 0;
  for (let at = 0; at < N; at++) if (cover[at]) line[count++] = at;
  for (let i = 0; i < count; i++) {
    const at = line[i], x = at % size;
    for (const to of [x > 0 ? at - 1 : -1, x < size - 1 ? at + 1 : -1, at - size, at + size]) {
      if (to < 0 || to >= N || cover[to]) continue;
      col[to * 3] = col[at * 3]; col[to * 3 + 1] = col[at * 3 + 1]; col[to * 3 + 2] = col[at * 3 + 2]; H[to] = H[at]; rm[to * 2] = rm[at * 2]; rm[to * 2 + 1] = rm[at * 2 + 1]; tpm[to] = tpm[at];
      cover[to] = 4;
      line[count++] = to;
    }
  }
  const byte = (x) => Math.round(clamp(x, 0, 1) * 255);
  const colour = new Uint8Array(N * 4), normal = new Uint8Array(N * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = y * size + x, o = at * 4;
    colour[o] = byte(col[at * 3]); colour[o + 1] = byte(col[at * 3 + 1]); colour[o + 2] = byte(col[at * 3 + 2]); colour[o + 3] = 255;
    let sx = 0, sy = 0;
    if (cover[at] && cover[at] < 4) {
      // the relief as a slope: how much higher the cloth lies one pixel on
      const l = x > 0 && cover[at - 1] ? H[at - 1] : null, r = x < size - 1 && cover[at + 1] ? H[at + 1] : null;
      const dn = y > 0 && cover[at - size] ? H[at - size] : null, up = y < size - 1 && cover[at + size] ? H[at + size] : null;
      sx = (l !== null && r !== null ? (r - l) / 2 : r !== null ? r - H[at] : l !== null ? H[at] - l : 0) * tpm[at];
      sy = (dn !== null && up !== null ? (up - dn) / 2 : up !== null ? up - H[at] : dn !== null ? H[at] - dn : 0) * tpm[at];
      sx = clamp(sx, -1.6, 1.6); sy = clamp(sy, -1.6, 1.6);
    }
    const l = Math.hypot(sx, sy, 1);
    normal[o] = byte(0.5 - (0.5 * sx) / l); normal[o + 1] = byte(0.5 - (0.5 * sy) / l); normal[o + 2] = byte(0.5 + 0.5 / l); normal[o + 3] = 255;
  }
  const half = size / 2, rough = new Uint8Array(half * half * 4);
  const light = strength ? new Uint8Array(half * half * 4) : null;
  for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) {
    let ro = 0, me = 0, r = 0, g = 0, b = 0, n = 0;
    for (const at of [y * 2 * size + x * 2, y * 2 * size + x * 2 + 1, (y * 2 + 1) * size + x * 2, (y * 2 + 1) * size + x * 2 + 1]) {
      if (!cover[at] || cover[at] > 3) continue;
      ro += rm[at * 2]; me += rm[at * 2 + 1]; r += em[at * 3]; g += em[at * 3 + 1]; b += em[at * 3 + 2]; n++;
    }
    const o = (y * half + x) * 4;
    rough[o] = 255; rough[o + 1] = n ? byte(ro / n) : 204; rough[o + 2] = n ? byte(me / n) : 0; rough[o + 3] = 255;
    if (light) { light[o] = n ? byte(r / n) : 0; light[o + 1] = n ? byte(g / n) : 0; light[o + 2] = n ? byte(b / n) : 0; light[o + 3] = 255; }
  }
  let used = 0;
  for (let i = 0; i < N; i++) if (cover[i] === 2) used++;
  return { size, colour, normal, rough, light, strength: strength || 0, density: Math.round(density), charts, filled: used / N };
}

/** A piece that is not cut from the skin (a cape, a made part): the same list per point, with what can be known. */
function loose(piece, m) {
  const nv = piece.positions.length / 3, S = BASE, A = new Float32Array(nv * S);
  const nor = meshNormals(piece.positions, piece.tri);
  const far = piece.item.drape ? rims(piece) : null;
  const deep = 0.0055 * (piece.item.fabric?.crease ?? 0) * (piece.item.folds ?? 0);
  for (let i = 0; i < nv; i++) {
    const o = i * S, l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) { A[o + k] = piece.positions[i * 3 + k] / DM; A[o + 3 + k] = nor[i * 3 + k] / l; }
    A[o + 6] = far ? far[i] : 1;
    A[o + 7] = piece.shade ? piece.shade[i] : 0;
    A[o + 8] = 0; A[o + 9] = deep * 2.2;
  }
  return { A, S, bands: [], seams: [] };
}

/** How far each point of a sheet lies from its rim, in metres, along the sheet. */
function rims(piece) {
  const nv = piece.positions.length / 3, far = new Float32Array(nv).fill(9), tri = piece.tri, pos = piece.positions;
  const count = new Map(), key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
  for (let k = 0; k < tri.length; k += 3) for (let j = 0; j < 3; j++) { const e = key(tri[k + j], tri[k + ((j + 1) % 3)]); count.set(e, (count.get(e) ?? 0) + 1); }
  for (const [e, n] of count) if (n === 1) { far[Math.floor(e / 65536)] = 0; far[e % 65536] = 0; }
  const len = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]) / DM;
  for (let round = 0; round < 12; round++) for (let k = 0; k < tri.length; k += 3) for (let j = 0; j < 3; j++) {
    const a = tri[k + j], b = tri[k + ((j + 1) % 3)], l = len(a, b);
    if (far[a] + l < far[b]) far[b] = far[a] + l;
    if (far[b] + l < far[a]) far[a] = far[b] + l;
  }
  return far;
}

/**
 * The look of one piece: a function that, for one pixel, turns what the piece carries there into colour,
 * height, roughness, metal and light. W holds the piece's values, then how far along its part the pixel
 * lies and where around it (cosine, sine). sp: the piece's reach on that part, px: metres a pixel covers.
 */
function brush(piece, prep, G, made, total) {
  const g = piece.item, { S, bands, seams } = prep;
  const fabricName = g.fabricName ?? 'plastic', fabric = g.fabric ?? {};
  const base = rgb(g.colour ?? '#808080');
  const stitch = g.stitch ? rgb(g.stitch) : base.map((x) => clamp(x * 1.5 + 0.09, 0, 1));
  const trim = g.trim ? rgb(g.trim) : fabric.metallic ? base.map((x) => clamp(x * 0.55, 0, 1)) : base.map((x) => clamp(x * 1.35 + 0.06, 0, 1));
  const lit = Boolean(fabric.emission), strength = lit ? fabric.emission : 0;
  const pattern = g.pattern ?? (lit ? 'bars' : null);
  const foldAt = fabric.fold ?? 0.03, worn = g.worn ?? 0, foldShade = fabric.metallic ? 0 : 0.26;
  const lights = g.lights ?? [];

  // a field of small lights: how brightly the place (pu, pv) of a field wide x high shines, 0 to 1
  const lamps = (kind, pu, pv, wide, high, px, size = 0.0085) => {
    const pitch = Math.max(size, 4 * px), cols = Math.max(1, Math.floor(wide / pitch)), rows = Math.max(1, Math.floor(high / pitch));
    const cu = (pu / (wide || 1)) * cols, cv = (pv / (high || 1)) * rows, ci = Math.floor(cu), ri = Math.floor(cv);
    let on = 1, spot = smooth(0.48, 0.2, Math.hypot(cu - ci - 0.5, cv - ri - 0.5));
    if (kind === 'bars') on = (ri + 0.5) / rows < 0.22 + 0.78 * Math.abs(Math.sin(ci * 2.4 + 1)) ? 1 : 0.06;
    else if (kind === 'dots') on = hash(ci, ri, 0, 4) > 0.14 ? 0.75 + 0.25 * hash(ci, ri, 1, 4) : 0.08;
    else if (kind === 'lines') { on = cv - ri < 0.45 ? 1 : 0.05; spot = 1; }
    else spot = 1;
    return [on * spot, spot];
  };
  const edge = g.edge ?? 'raw';
  const dome = g.near && fabricName === 'pearl' ? ['L', 'R'].map((s) => {
    const at = G.J(g.near.joint + s).map((x, k) => x + (g.near.lift?.[k] ?? 0) * (k === 0 && s === 'R' ? -1 : 1));
    const axis = unit([-Math.sign(at[0]) * 0.55, 1, 0]), b1 = unit(cross(axis, [0, 0, 1]));
    return { at, axis, b1, b2: cross(axis, b1) };
  }) : null;
  const zones = g.zones ?? null;
  return (W, o, sp, px, zone) => {
    const x = W[0], y = W[1], z = W[2], hem = W[6];
    const cs = W[S + 1], sn = W[S + 2], v = W[S];
    const u = made ? W[S + 3] : Math.atan2(sn, cs) * sp.r, theta = made ? u / (sp.v1 || 1) : Math.atan2(sn, cs);
    const fine = (period) => clamp(period / (2.2 * px) - 0.5, 0, 1);      // nothing is drawn finer than the picture can hold
    let cr = base[0], cg = base[1], cb = base[2], alb = 1, h = 0, rough = fabric.roughness ?? 0.5, metal = fabric.metallic ?? 0;
    let er = 0, eg = 0, eb = 0, name = fabricName, patt = pattern, shine = strength, ring = null;
    if (zones) {
      const zn = zones[zone] ?? zones[0], zc = rgb(zn.colour);
      ring = zn.ring ? rgb(zn.ring) : null;
      cr = zc[0]; cg = zc[1]; cb = zc[2]; rough = zn.roughness ?? 0.45; metal = zn.metallic ?? 0; name = zn.fabric ?? 'plastic'; patt = zn.pattern ?? null; shine = zn.emission ?? 0;
    }
    const mix = (c, k) => { cr += (c[0] - cr) * k; cg += (c[1] - cg) * k; cb += (c[2] - cb) * k; };
    const cloud = noise(x * 9, y * 9, z * 9, 1) * 0.6 + noise(x * 31, y * 31, z * 31, 2) * 0.4;
    alb *= (name === 'plastic' || name === 'metal' || name === 'light' ? 0.96 : 0.9) + (name === 'plastic' || name === 'metal' || name === 'light' ? 0.08 : 0.2) * cloud;
    // ---- the cloth itself
    if (name === 'cotton') {
      const k = fine(0.004), w = Math.sin(u * 1570.8) * Math.sin(v * 1570.8);
      alb *= 0.96 + 0.06 * noise(x * 700, y * 700, z * 700, 5) + 0.04 * k * w; h += 0.00006 * k * w;
    } else if (name === 'jersey') alb *= 0.97 + 0.05 * noise(x * 500, y * 500, z * 500, 5);
    else if (name === 'knit') {
      const k = fine(0.007), t = u / 0.007, ft = t - Math.floor(t), rib = Math.sin(Math.PI * ft);
      const w = rib * (0.8 + 0.2 * Math.sin(6.283 * (v / 0.006) + (ft < 0.5 ? ft : 1 - ft) * 5));
      alb *= 1 - k * 0.32 * (1 - w); h += 0.0007 * k * (w - 0.5);
    } else if (name === 'denim') {
      const k = fine(0.005), tw = Math.sin((6.283 * (u + v)) / 0.005);
      alb *= 0.95 + 0.05 * k * tw + 0.12 * (noise(x * 1100, y * 1100, z * 1100, 5) - 0.5) + 0.1 * (noise(u * 900, v * 25, 0, 6) - 0.5); h += 0.00008 * k * tw;
    } else if (name === 'satin') rough += 0.1 * (cloud - 0.5);
    else if (name === 'lace') {
      const k = fine(0.006), a = u / 0.006, b = v / 0.0052, row = Math.floor(b), fx = a + (row & 1) * 0.5;
      const hole = Math.hypot(fx - Math.floor(fx) - 0.5, b - row - 0.5) < 0.3 ? 1 : 0;
      alb *= 1 - 0.5 * k * hole; h -= 0.0003 * k * hole;
    } else if (name === 'leather') {
      const g1 = Math.sqrt(Math.abs(2 * noise(x * 260, y * 260, z * 260, 5) - 1)), g2 = Math.abs(2 * noise(x * 90, y * 90, z * 90, 6) - 1), k = fine(0.0077);
      alb *= 0.9 + 0.1 * k * g1 + 0.08 * (g2 - 0.5); h += 0.00022 * k * (g1 - 0.6) + 0.0003 * (g2 - 0.5); rough += 0.12 * (0.5 - g2);
    } else if (name === 'rubber' || name === 'plastic') alb *= 0.98 + 0.04 * noise(x * 200, y * 200, z * 200, 5);
    else if (name === 'metal') {
      const br = noise(u * 60, v * 1800, 0, 5);
      alb *= 0.9 + 0.14 * br; rough += 0.12 * (br - 0.5);
      if (noise(x * 150, y * 150, z * 150, 6) > 0.78) { alb *= 1.12; rough -= 0.05; }
    }
    // ---- folds: tight creases with rounded cloth between them, around the part; and long ones that hang
    let crest = 0, folded = 0;
    if (W[8] > 1e-5 || W[9] > 1e-5) {
      const kr = sp.r / 0.11, a1 = v / foldAt;
      const bend = noise(cs * kr * 0.6 + 7, sn * kr * 0.6, a1 * 0.3, 11) - 0.5;
      const v1 = Math.abs(2 * noise(a1 + bend * 1.8, cs * kr, sn * kr, 3) - 1), v2 = Math.abs(2 * noise(a1 * 2.3 + 5, cs * kr * 1.9, sn * kr * 1.9, 4) - 1);
      const kh = sp.r / 0.045;
      const f = W[8] * (Math.pow(v1, 0.6) - 0.62 + 0.5 * (Math.pow(v2, 0.7) - 0.55)) + W[9] * (2 * noise(cs * kh, sn * kh, v / 0.5, 5) - 1);
      h += f; folded = f;
      crest = clamp(f / (0.45 * (W[8] + W[9]) + 1e-6), -1, 1);
      alb *= 1 + foldShade * crest * clamp((W[8] + W[9]) / 0.0028, 0, 1);      // shallow folds shade little
    }
    // ---- what is printed, set or lit on it
    if (name === 'pearl') {
      // scales in rows; on a plate around a joint the rows run around the plate
      let row, fr, fc, col;
      if (dome) {
        const d = x * G.left >= 0 ? dome[0] : dome[1], rel = [x - d.at[0], y - d.at[1], z - d.at[2]], R = Math.hypot(...rel) || 1e-6, R0 = g.near.r;
        const phi = Math.acos(clamp(dot(rel, d.axis) / R, -1, 1)), az = Math.atan2(dot(rel, d.b2), dot(rel, d.b1));
        const rowAt = (phi * R0) / 0.024;
        row = Math.floor(rowAt); fr = rowAt - row;
        const n = Math.max(5, Math.round((6.283 * R0 * Math.sin(((row + 0.5) * 0.024) / R0)) / 0.026));
        const cu = (az / 6.283 + 0.5) * n + (row & 1) * 0.5;
        col = Math.floor(cu); fc = cu - col - 0.5; col = ((col % n) + n) % n;
      } else {
        const rowAt = v / 0.024, cu = u / 0.026;
        row = Math.floor(rowAt); fr = rowAt - row;
        const shifted = cu + (row & 1) * 0.5;
        col = Math.floor(shifted); fc = shifted - col - 0.5;
      }
      const tip = (fc / 0.5) ** 2 + (Math.max(0, fr - 0.4) / 0.6) ** 2;      // below 1: on the scale; above: in the gap beside its round tip
      const on = tip < 1, tone = hash(row, col, 7, 3), hue = hash(row, col, 3, 9);
      if (on) {
        mix(hue < 0.3 ? [1, 0.72, 0.9] : hue < 0.6 ? [0.68, 0.95, 1] : hue < 0.82 ? [0.8, 0.74, 1] : [1, 1, 1], 0.32);
        alb *= 0.8 + 0.2 * tone + 0.22 * fr - 0.25 * smooth(0.8, 1, tip);
        h += 0.0017 * fr * (1 - 0.6 * smooth(0.75, 1, tip));
        rough += 0.1 * (tone - 0.5);
      } else { alb *= 0.45; h -= 0.0003; rough += 0.2; }
    } else if (shine && patt && !made) {
      const inFrame = edge === 'frame' && hem < WIDTH.frame ? 0 : 1;
      const [glow, spot] = lamps(patt, u - sp.u0, v - sp.v0, sp.u1 - sp.u0, sp.v1 - sp.v0, px), k = glow * inFrame;
      er = cr * k; eg = cg * k; eb = cb * k;
      const dark = 0.07 + 0.5 * k;
      cr *= dark; cg *= dark; cb *= dark; rough = 0.35; h += 0.0002 * spot * inFrame;
    } else if (made && v < (sp.v1 || 0.05) * 0.999 && (patt || ring)) {
      // made parts: v is the distance from the middle of a face, u runs around it
      const R = sp.v1 || 0.05, t = v / R;
      if (patt === 'cone') {
        const ridge = Math.sin(t * 34);
        h += 0.004 * (smooth(0.18, 0.3, t) - smooth(0.62, 0.95, t) * 0.6) + 0.0004 * ridge * smooth(0.3, 0.4, t) * (1 - smooth(0.7, 0.8, t)) + 0.003 * (1 - smooth(0.1, 0.24, t));
        alb *= 0.75 + 0.2 * smooth(0.2, 0.26, t) * (1 - smooth(0.26, 0.3, t)) + 0.08 * ridge * (t > 0.32 && t < 0.78 ? 1 : 0) + 0.5 * (1 - smooth(0.12, 0.2, t));
        rough += t < 0.2 ? -0.2 : 0.1;
      } else if (patt === 'grille') {
        const a = (u / 0.005), b = v / 0.0044, row = Math.floor(b), fx = a + (row & 1) * 0.5;
        const hole = Math.hypot(fx - Math.floor(fx) - 0.5, b - row - 0.5) < 0.3 * fine(0.005) + 0.001 ? 1 : 0;
        alb *= 1 - 0.75 * hole; h -= 0.0006 * hole;
      } else if (patt === 'plate') {
        const groove = smooth(0.5, 0.56, t) * (1 - smooth(0.7, 0.76, t)), bar = Math.abs(Math.cos(theta)) > 0.94 && t < 0.56 ? 1 : 0;
        h += 0.0012 * bar - 0.0014 * groove * (1 - bar);
        alb *= 1 - 0.55 * groove * (1 - bar) + 0.1 * bar; rough += 0.15 * groove;
      } else if (patt === 'meter') {
        // a small level display: bars around the middle
        const bars = 12, bi = Math.floor(((theta / 6.283) + 0.5) * bars), level = 0.35 + 0.6 * Math.abs(Math.sin(bi * 1.7 + 0.5));
        const inBar = Math.abs(((theta / 6.283 + 0.5) * bars) % 1 - 0.5) < 0.32 && t > 0.3 && t < 0.3 + 0.55 * level ? 1 : 0;
        const k = inBar * (shine ? 1 : 0);
        er = cr * k; eg = cg * k; eb = cb * k;
        const dark = 0.1 + 0.5 * k;
        cr *= dark; cg *= dark; cb *= dark; rough = 0.3;
      }
      if (ring) {
        // a lit ring near the rim
        const k = smooth(0.76, 0.8, t) * (1 - smooth(0.9, 0.94, t)), dark = 0.25 + 0.75 * k;
        if (k > 0) { cr = ring[0] * dark; cg = ring[1] * dark; cb = ring[2] * dark; alb = 1; er = ring[0] * k; eg = ring[1] * k; eb = ring[2] * k; rough = 0.3; h += 0.0004 * k; }
      }
    }
    // lights set into the garment itself: a field on the chest, on a sleeve
    let lamp = 0;
    for (const light of lights) {
      if (light.part !== sp.name) continue;
      let turn = theta * sp.side - light.around;
      turn -= 6.2832 * Math.round(turn / 6.2832);
      const pu = (turn + light.half) * sp.r * sp.su, pv = (v - light.from * SCALE[sp.name]) * sp.sv, wide = 2 * light.half * sp.r * sp.su, high = (light.to - light.from) * SCALE[sp.name] * sp.sv;
      if (pu < 0 || pv < 0 || pu > wide || pv > high) continue;
      const rimAt = Math.min(pu, pv, wide - pu, high - pv), tone = rgb(light.colour);
      const [glow, spot] = rimAt < 0.003 ? [0, 0] : lamps(light.pattern ?? 'dots', pu - 0.003, pv - 0.003, wide - 0.006, high - 0.006, px, light.pitch);
      const dark = 0.06 + 0.5 * glow;
      cr = tone[0] * dark; cg = tone[1] * dark; cb = tone[2] * dark; alb = 1; rough = 0.35; metal = 0;
      h = 0.0006 + 0.0002 * spot - 0.0006 * smooth(0.0015, 0, rimAt);
      er = tone[0] * glow; eg = tone[1] * glow; eb = tone[2] * glow;
      shine = light.emission ?? 2.5; lamp = 1;
    }
    if (g.studs > 0 && !made) {
      // rows of studs run along the band between its edges, wherever the band goes around the part
      const turn = ((theta + Math.PI) / 6.2832) * 48 - 0.5, b0 = ((Math.floor(turn) % 48) + 48) % 48, b1 = (b0 + 1) % 48, bt = turn - Math.floor(turn);
      const lo = sp.lo[b0] * (1 - bt) + sp.lo[b1] * bt, hi = sp.hi[b0] * (1 - bt) + sp.hi[b1] * bt;
      const across = (v - lo) / (hi - lo || 1), rows = g.studs, at = across * (rows + 1), ri = Math.round(at);
      if (ri >= 1 && ri <= rows) {
        const gap = 0.017 / sp.su, cu = u / gap + (ri & 1) * 0.5, r = Math.hypot((cu - Math.floor(cu) - 0.5) * gap * W[S + 4], ((at - ri) / (rows + 1)) * (hi - lo) * W[S + 5]), R = 0.0048;
        if (r < R) { const k = Math.sqrt(1 - (r / R) ** 2); cr = METAL[0]; cg = METAL[1]; cb = METAL[2]; alb = 0.62 + 0.5 * k * k; metal = 0.45; rough = 0.36; h += 0.0022 * k; }      // painted with its own light: as pure metal so small a part shows only a streak of the lamp
        else if (r < R + 0.0012) alb *= 0.6;
      }
    }
    // ---- the edge: how the garment ends here
    let style = edge, far = hem, wide = WIDTH[edge] ?? 0;
    for (let k = 0; k < bands.length; k++) {
      const d = W[BASE + k];
      if (d < bands[k].width + 0.004 && d > -0.01) { style = bands[k].style; far = Math.max(0, d); wide = bands[k].width; break; }
    }
    const line = Math.max(0.0008, 0.6 * px), row = (at) => Math.exp(-(((far - at) / line) ** 2));
    const thread = (k) => { mix(stitch, 0.8 * k * (0.75 + 0.25 * noise(x * 420, y * 420, z * 420, 8))); h += 0.00015 * k; };
    if (style === 'hem' && far < wide + 0.004) {
      h += 0.0005 * smooth(wide + 0.0012, wide - 0.0012, far);
      thread(row(wide - 0.002));
      alb *= 1 - 0.35 * smooth(0.0022, 0, far);
    } else if (style === 'rib' && far < wide + 0.004) {
      const inBand = smooth(wide + 0.001, wide - 0.001, far), n = Math.max(8, Math.round((6.283 * sp.r) / 0.0065)), k = fine((6.283 * sp.r) / n) * inBand;
      const rib = 0.5 + 0.5 * Math.cos(theta * n);
      alb *= 1 - 0.34 * k * (1 - rib); h += 0.0007 * k * (rib - 0.5) + 0.0004 * inBand;
      alb *= 1 - 0.3 * row(wide); h -= 0.0004 * row(wide);
      alb *= 1 - 0.3 * smooth(0.002, 0, far);
    } else if (style === 'waistband' && far < wide + 0.004) {
      h += 0.0008 * smooth(wide + 0.0012, wide - 0.0012, far);
      thread(row(0.004)); thread(row(wide - 0.004));
      alb *= 1 - 0.3 * row(wide) - 0.3 * smooth(0.002, 0, far);
    } else if (style === 'elastic' && far < wide) { alb *= 1.14; h += 0.0003; }
    else if ((style === 'roll' || style === 'trim') && far < wide + 0.002) {
      const t = far / wide, round = t < 1 ? Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) : 0;
      if (style === 'trim' && t < 1) mix(trim, 1);
      h += (style === 'trim' ? 0.0018 : 0.0022) * round;
      alb *= 0.82 + 0.34 * round - 0.3 * row(wide);
      if (t < 1) rough -= 0.08 * round;
    }
    // ---- seams
    for (let k = 0; k < seams.length; k++) {
      const q = BASE + bands.length + k * 3, sd = W[q] * W[S + 6], along = W[q + 1];      // seams are measured on the skin; the cloth lies further out
      if (W[q + 2] < 0.5) continue;
      const a = Math.abs(sd);
      if (a > 0.03) continue;
      const kind = seams[k].style, groove = Math.exp(-((a / Math.max(0.0009, 0.7 * px)) ** 2));
      const sewn = (at, side) => { if (side && sd * side < 0) return; const dash = 1 - fine(0.0045) * (along / 0.0045 - Math.floor(along / 0.0045) > 0.68 ? 1 : 0); thread(Math.exp(-(((a - at) / line) ** 2)) * dash); };
      if (kind === 'zip') {
        if (a < 0.011) alb *= 0.82;
        if (a < 0.0038) { const tooth = 0.75 + 0.25 * (1 - fine(0.0032) * (along / 0.0032 - Math.floor(along / 0.0032) > 0.55 ? 1 : 0)); cr = METAL[0]; cg = METAL[1]; cb = METAL[2]; alb = tooth * (1 - 0.6 * groove); metal = 0.6; rough = 0.34; h += 0.0009 * (1 - groove); }
        sewn(0.0095, 0);
      } else if (kind === 'piping') {
        if (a < 0.003) { mix(trim, 1); const k2 = Math.sqrt(1 - (a / 0.003) ** 2); h += 0.0016 * k2; alb *= 0.85 + 0.3 * k2; }
      } else if (kind === 'buttons') {
        if (a < 0.015) h += 0.0004;
        sewn(0.013, 0);
        const cell = along / 0.075, r = Math.hypot(sd, (cell - Math.floor(cell) - 0.5) * 0.075);
        if (r < 0.0062) { mix(trim, 1); const k2 = Math.sqrt(1 - (r / 0.0062) ** 2); h += 0.0016 * (0.6 + 0.4 * k2); alb *= 0.8 + 0.35 * k2 - (r < 0.0014 ? 0.3 : 0); rough -= 0.15; }
      } else if (kind === 'lacing') {
        h -= folded * smooth(0.034, 0.018, a);      // laced tight, the leather does not crease here
        if (a < 0.013) { alb *= 0.72; h -= 0.0006; }
        const cell = along / 0.02, cy = cell - Math.floor(cell), er2 = Math.hypot(a - 0.015, (cy - 0.5) * 0.02);
        const lace = Math.min(Math.abs(sd - (-0.015 + 0.03 * cy)), Math.abs(sd - (0.015 - 0.03 * cy))) * 0.55;
        const on = a < 0.016 ? smooth(0.0017 + 0.3 * px, 0.0017 - 0.3 * px, lace) : 0;
        if (on > 0) { mix(stitch, on); alb += (0.95 - alb) * on; h += 0.0014 * on; }
        if (er2 < 0.0036) { cr = METAL[0]; cg = METAL[1]; cb = METAL[2]; alb = er2 < 0.0014 ? 0.25 : 1; metal = 0.5; rough = 0.34; h += 0.0008; }
      } else {
        alb *= 1 - 0.4 * groove; h -= 0.0005 * groove;
        h += 0.00028 * Math.exp(-a / 0.006) * Math.sin(along * 520) * (1 - groove);      // cloth puckers a little along a seam
        if (kind === 'top') sewn(0.0045, 1);
        else if (kind === 'double') { sewn(0.003, 1); sewn(0.0088, 1); }
      }
    }
    // ---- wear: edges, seams' ridges and the crests of folds are rubbed light
    if (worn > 0 && !lamp) {
      const rub = worn * (0.55 * Math.max(0, crest) + 0.7 * smooth(0.018, 0.002, hem)) * (0.35 + 0.65 * noise(x * 130, y * 130, z * 130, 12));
      if (rub > 0) { mix([clamp(cr * 1.7 + 0.16, 0, 1), clamp(cg * 1.7 + 0.16, 0, 1), clamp(cb * 1.7 + 0.16, 0, 1)], clamp(rub, 0, 0.75)); rough += 0.1 * rub; }
    }
    // ---- light and shade that do not change: from above, in the hollows, under what is worn on top
    const ny = W[4] / (Math.hypot(W[3], W[4], W[5]) || 1);
    alb *= (1 - W[7]) * (1 + (ny > 0 ? 0.09 : 0.16) * ny) * (0.93 + 0.1 * clamp((y - G.floor) / (G.top - G.floor), 0, 1));
    o.r = cr * alb; o.g = cg * alb; o.b = cb * alb; o.h = h; o.rough = clamp(rough, 0.05, 1); o.metal = metal;
    const k = total ? shine / total : 0;
    o.er = er * k; o.eg = eg * k; o.eb = eb * k;
  };
}
