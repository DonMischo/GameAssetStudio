// Hard pieces: a loudspeaker on a knee, headphones around the neck, the buckle of a belt. They are not cut
// from the skin like cloth: each is made as a small mesh of its own and set where it belongs on the body
// as it is shaped and dressed, on top of whatever is worn there. So they refit like the clothes do.
// A hard piece follows one bone and does not bend. Lengths are metres here; y is up and +z is the front.
// Runs in Node and the browser.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const across = (a, n) => unit(add(a, n, -dot(a, n)));      // a, turned until it stands at a right angle to n

/** What a hard piece is put together from: points, faces, and for the tailor where each lies on its part. */
function maker() {
  const pos = [], pv = [], tri = [], puv = [], chart = [], zone = [], bones = [];
  let charts = 0, bone = '';
  const point = (q, u, v) => { pos.push(q[0], q[1], q[2]); pv.push(u, v); bones.push(bone); return pos.length / 3 - 1; };
  const face = (a, b, c, ua, ub, uc, ch, zn) => { tri.push(a, b, c); puv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]); chart.push(ch); zone.push(zn); };
  /**
   * A round or cornered slab that lies on the body: its wall, a bevel, and its face.
   * c: the middle of its underside, n: where its face looks, up: about where the top of the face is,
   * rx, ry: half its width and height, depth, bevel, seg: corners around, turn: of the first corner,
   * wall, top: the zones of the wall and of the face, reach: the face's radius as the tailor is to count it.
   */
  const slab = ({ c, n, up, rx, ry, depth, bevel, seg, turn = 0, wall, top, reach, from = 0 }) => {
    const e1 = across(up, n), e2 = cross(n, e1), r = Math.min(rx, ry), inner = 1 - bevel / r, R = reach ?? r;
    const at = (k, scale, h) => { const a = turn + (k / seg) * Math.PI * 2; return add(add(add(c, e1, rx * scale * Math.cos(a)), e2, ry * scale * Math.sin(a)), n, h); };
    const round = Math.PI * (rx + ry), strip = charts++, rows = [[1, from, 0], [1, depth - bevel, depth - bevel - from], [inner, depth, depth - from + bevel * 0.4]];
    const ring = rows.map(([scale, h, v]) => Array.from({ length: seg + 1 }, (_, k) => ({ id: point(at(k, scale, h), (k / seg) * round, R), uv: [(k / seg) * round, v] })));
    for (let row = 0; row < 2; row++) for (let k = 0; k < seg; k++) {
      const a = ring[row][k], b = ring[row][k + 1], d = ring[row + 1][k], e = ring[row + 1][k + 1];
      face(a.id, b.id, e.id, a.uv, b.uv, e.uv, strip, wall);
      face(a.id, e.id, d.id, a.uv, e.uv, d.uv, strip, wall);
    }
    const flat = charts++, edge = [];
    for (let k = 0; k <= seg; k++) {
      const a = turn + (k / seg) * Math.PI * 2, x = rx * inner * Math.cos(a), y = ry * inner * Math.sin(a);
      edge.push({ id: point(at(k, inner, depth), (k / seg) * Math.PI * 2 * R, R), uv: [x, y] });
    }
    for (let k = 0; k < seg; k++) {
      const mid = point(add(c, n, depth), ((k + 0.5) / seg) * Math.PI * 2 * R, 0);
      face(mid, edge[k].id, edge[k + 1].id, [0, 0], edge[k].uv, edge[k + 1].uv, flat, top);
    }
  };
  /** A band along a line of points: path, out (where its flat side looks, per point), wide, thick, zone. */
  const band = ({ path, out, wide, thick, zn, reach }) => {
    const sides = 6, strip = charts++, rings = [];
    let along = 0;
    for (let i = 0; i < path.length; i++) {
      const T = unit(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)])), N = across(out[i], T), B = cross(T, N);
      if (i) along += Math.hypot(...sub(path[i], path[i - 1]));
      rings.push(Array.from({ length: sides + 1 }, (_, j) => {
        const a = (j / sides) * Math.PI * 2;
        return { id: point(add(add(path[i], N, (thick / 2) * Math.cos(a)), B, (wide / 2) * Math.sin(a)), along, reach), uv: [along, (j / sides) * 2 * (wide + thick)] };
      }));
    }
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < sides; j++) {
      const a = rings[i][j], b = rings[i][j + 1], d = rings[i + 1][j], e = rings[i + 1][j + 1];
      face(a.id, b.id, e.id, a.uv, b.uv, e.uv, strip, zn);
      face(a.id, e.id, d.id, a.uv, e.uv, d.uv, strip, zn);
    }
  };
  return {
    slab, band, follow: (name) => { bone = name; },
    done: () => ({ positions: new Float32Array(pos), pv: new Float32Array(pv), tri: new Uint32Array(tri), puv: new Float32Array(puv), chart: new Int32Array(chart), zone: new Uint8Array(zone), bones }),
  };
}

/**
 * The hard pieces there are. Each makes its mesh from the item (shape, colour, trim) and from the body:
 * body.J(name) is a joint, body.surface(from, towards, width, reach) how far from a point, in a direction, the
 * outside of body and clothes lies (looking no further than reach). Returns the mesh and its zones: how each part of it is painted.
 */
export const SHAPES = {
  // a round loudspeaker below each knee, looking forward
  speakers: (item, body) => {
    const make = maker(), R = item.shape.size, glow = item.trim;
    for (const s of ['L', 'R']) {
      const knee = body.J('knee' + s), shin = unit(sub(body.J('ankle' + s), knee)), n = across([0, 0, 1], shin);
      const from = add(knee, shin, item.shape.drop * 0.4 + R * 0.25), far = body.surface(from, n, R * 0.5);
      make.follow('calf_' + (knee[0] >= 0 ? 'l' : 'r'));
      make.slab({ c: add(from, n, far - R * 0.35), n, up: [0, 1, 0], rx: R, ry: R, depth: R * 0.35 + 0.02, bevel: R * 0.16, seg: 18, wall: 0, top: 1 });
    }
    return { ...make.done(), zones: [
      { colour: item.colour, fabric: 'plastic', roughness: 0.42 },
      { colour: '#2c2c33', fabric: 'plastic', roughness: 0.6, pattern: 'cone', ring: glow, emission: glow ? item.fabric.emission || 2.5 : 0 },
    ] };
  },
  // headphones worn around the neck: a cup at each side, the band behind
  headphones: (item, body) => {
    const make = maker(), R = item.shape.size, neck = body.J('neck'), glow = item.trim;
    const mid = [0, neck[1] + 0.005, neck[2]], side = 0.64, front = 0.77, reach = R * 0.9, near = 0.13;
    make.follow('spine_03');
    const cups = [1, -1].map((s) => {
      const n = unit([s * side, 0, front]), from = add(mid, [0, -0.045, 0]), far = body.surface(from, n, R * 0.6, near);
      const c = add(from, n, far - 0.006);
      make.slab({ c, n, up: [0, 1, 0], rx: R, ry: R * 1.12, depth: 0.024, bevel: 0.009, seg: 16, wall: 2, top: 2, reach });
      make.slab({ c, n, up: [0, 1, 0], rx: R * 0.9, ry: R * 1.02, from: 0.018, depth: 0.04, bevel: 0.007, seg: 16, wall: 0, top: 1, reach });
      return { c: add(c, n, 0.026), far: far + 0.02 };
    });
    // the band: around the back of the neck from cup to cup, outside whatever is worn there
    const steps = 14, from = Math.atan2(side, front), path = [], out = [];
    const far = Array.from({ length: steps + 1 }, (_, i) => {
      const a = from + (i / steps) * (Math.PI * 2 - 2 * from), n = [Math.sin(a), 0, Math.cos(a)];
      return body.surface(add(mid, [0, 0.02, 0]), n, 0.03, near) + 0.012;
    });
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, a = from + t * (Math.PI * 2 - 2 * from), n = [Math.sin(a), 0, Math.cos(a)];
      const even = (far[Math.max(i - 1, 0)] + far[i] + far[Math.min(i + 1, steps)]) / 3, ends = Math.min(t, 1 - t) * steps;
      const r = ends < 1 ? cups[t < 0.5 ? 0 : 1].far : Math.max(even, 0);
      path.push(add(add(mid, [0, -0.045 + 0.07 * Math.sin(Math.PI * t), 0]), n, r));
      out.push(n);
    }
    path[0] = cups[0].c; path[steps] = cups[1].c;
    make.band({ path, out, wide: 0.024, thick: 0.008, zn: 0, reach });
    return { ...make.done(), zones: [
      { colour: item.colour, fabric: 'plastic', roughness: 0.38 },
      { colour: glow ?? item.colour, fabric: 'plastic', roughness: 0.35, pattern: glow ? 'meter' : null, ring: glow, emission: glow ? item.fabric.emission || 2.5 : 0 },
      { colour: '#0e0e10', fabric: 'leather', roughness: 0.75 },
    ] };
  },
  // the buckle of a belt: a plate at the front
  buckle: (item, body) => {
    const make = maker(), w = item.shape.size, h = w * 0.72, hip = body.J('hipL'), neck = body.J('neck');
    const y = hip[1] + item.shape.at * (neck[1] - hip[1]), from = [0, y, hip[2]], n = [0, 0, 1], far = body.surface(from, n, 0.02);
    make.follow(item.shape.at > 0.3 ? 'spine_01' : 'pelvis');
    make.slab({ c: add(from, n, far - 0.003), n, up: [0, 1, 0], rx: (w / 2) * Math.SQRT2, ry: (h / 2) * Math.SQRT2, depth: 0.011, bevel: 0.004, seg: 4, turn: Math.PI / 4, wall: 0, top: 1, reach: w / 2 });
    return { ...make.done(), zones: [
      { colour: item.colour, fabric: 'metal', roughness: 0.32, metallic: 1 },
      { colour: item.colour, fabric: 'metal', roughness: 0.38, metallic: 1, pattern: 'plate' },
    ] };
  },
};
