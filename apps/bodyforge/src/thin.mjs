// Fewer faces for a garment, before it is painted. Points are only taken away, never moved: each face
// that goes hands its corner to a neighbouring point. So every point that stays keeps its exact place
// on the body and on the sheet, and what the tailor paints (a zip, a row of stitches, a grid of lights)
// stays straight. A general thinning tool moves points and pulls the picture askew with them.
// Points where the sheet has a seam stay; a hem is only thinned along itself. Runs in Node and the browser.

/**
 * piece: { positions, tri, luv | puv } as dress() makes it. target: how many faces to keep.
 * Changes piece.tri and the layout of its corners; returns how many faces are left.
 */
export function thin(piece, target) {
  const pos = piece.positions, uv = piece.luv ?? piece.puv, nt = piece.tri.length / 3, nv = pos.length / 3;
  if (!uv || nt <= target) return nt;
  // a corner's place on the sheet: a point that lies at two places has a seam running through it
  const place = new Map(), placeUv = [], placeOf = new Int32Array(nt * 3), places = new Uint8Array(nv), firstPlace = new Int32Array(nv).fill(-1);
  for (let k = 0; k < nt * 3; k++) {
    const v = piece.tri[k], key = v + '/' + uv[k * 2] + '/' + uv[k * 2 + 1];
    let id = place.get(key);
    if (id === undefined) {
      id = placeUv.length / 2;
      place.set(key, id);
      placeUv.push(uv[k * 2], uv[k * 2 + 1]);
      if (firstPlace[v] !== id) { places[v]++; if (firstPlace[v] < 0) firstPlace[v] = id; }
    }
    placeOf[k] = id;
  }
  const fv = Int32Array.from(piece.tri), alive = new Uint8Array(nt).fill(1);
  const around = Array.from({ length: nv }, () => []);
  for (let f = 0; f < nt; f++) for (let j = 0; j < 3; j++) around[fv[f * 3 + j]].push(f);
  const has = (f, v) => fv[f * 3] === v || fv[f * 3 + 1] === v || fv[f * 3 + 2] === v;
  // how far a point may stray from the faces it stood on: the sum of the squared distances to their planes
  const Q = new Float64Array(nv * 10);
  const plane = (v, a, b, c, d, w) => {
    const o = v * 10;
    Q[o] += w * a * a; Q[o + 1] += w * a * b; Q[o + 2] += w * a * c; Q[o + 3] += w * a * d; Q[o + 4] += w * b * b;
    Q[o + 5] += w * b * c; Q[o + 6] += w * b * d; Q[o + 7] += w * c * c; Q[o + 8] += w * c * d; Q[o + 9] += w * d * d;
  };
  const normal = (a, b, c) => {
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const wx = pos[c * 3] - pos[a * 3], wy = pos[c * 3 + 1] - pos[a * 3 + 1], wz = pos[c * 3 + 2] - pos[a * 3 + 2];
    return [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
  };
  const edges = new Map();
  for (let f = 0; f < nt; f++) {
    const a = fv[f * 3], b = fv[f * 3 + 1], c = fv[f * 3 + 2], n = normal(a, b, c), l = Math.hypot(n[0], n[1], n[2]);
    if (l > 0) {
      const d = -(n[0] * pos[a * 3] + n[1] * pos[a * 3 + 1] + n[2] * pos[a * 3 + 2]) / l;
      for (const v of [a, b, c]) plane(v, n[0] / l, n[1] / l, n[2] / l, d, l / 2);
    }
    for (let j = 0; j < 3; j++) {
      const p = fv[f * 3 + j], q = fv[f * 3 + ((j + 1) % 3)], key = p < q ? p * 65536 + q : q * 65536 + p;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  // the rim: a hem keeps its line, so its points may only move along it
  const rim = new Uint8Array(nv);
  for (let f = 0; f < nt; f++) for (let j = 0; j < 3; j++) {
    const p = fv[f * 3 + j], q = fv[f * 3 + ((j + 1) % 3)];
    if (edges.get(p < q ? p * 65536 + q : q * 65536 + p) !== 1) continue;
    rim[p] = rim[q] = 1;
    const n = normal(fv[f * 3], fv[f * 3 + 1], fv[f * 3 + 2]);
    const e = [pos[q * 3] - pos[p * 3], pos[q * 3 + 1] - pos[p * 3 + 1], pos[q * 3 + 2] - pos[p * 3 + 2]];
    const m = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]], l = Math.hypot(m[0], m[1], m[2]);
    if (!l) continue;
    const d = -(m[0] * pos[p * 3] + m[1] * pos[p * 3 + 1] + m[2] * pos[p * 3 + 2]) / l, w = 8 * (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]);
    plane(p, m[0] / l, m[1] / l, m[2] / l, d, w);
    plane(q, m[0] / l, m[1] / l, m[2] / l, d, w);
  }
  const cost = (u, v) => {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], a = u * 10, b = v * 10, q = (k) => Q[a + k] + Q[b + k];
    return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9);
  };
  // the cheapest move first
  const heap = [], hu = [], hv = [], hs = [], hc = [], stamp = new Int32Array(nv), gone = new Uint8Array(nv);
  const push = (u, v) => {
    if (places[u] > 1) return;
    const id = hu.length;
    hu.push(u); hv.push(v); hs.push(stamp[u] + stamp[v] * 4096); hc.push(cost(u, v));
    let i = heap.length;
    heap.push(id);
    while (i > 0) { const up = (i - 1) >> 1; if (hc[heap[up]] <= hc[id]) break; heap[i] = heap[up]; i = up; }
    heap[i] = id;
  };
  const pop = () => {
    const first = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let down = i * 2 + 1;
        if (down >= heap.length) break;
        if (down + 1 < heap.length && hc[heap[down + 1]] < hc[heap[down]]) down++;
        if (hc[heap[down]] >= hc[last]) break;
        heap[i] = heap[down]; i = down;
      }
      heap[i] = last;
    }
    return first;
  };
  const near = (v) => { const out = new Set(); for (const f of around[v]) for (let j = 0; j < 3; j++) if (fv[f * 3 + j] !== v) out.add(fv[f * 3 + j]); return out; };
  for (let v = 0; v < nv; v++) if (around[v].length) for (const n of near(v)) push(v, n);
  let left = nt;
  while (left > target && heap.length) {
    const id = pop(), u = hu[id], v = hv[id];
    if (gone[u] || gone[v] || hs[id] !== stamp[u] + stamp[v] * 4096) continue;
    const shared = around[u].filter((f) => has(f, v));
    if (!shared.length || shared.length > 2) continue;
    if (rim[u] && (shared.length !== 1 || !rim[v])) continue;
    if (!rim[u] && shared.length !== 2) continue;
    // the corner the moved faces take at v: the one the faces between the two points have there
    let to = -1, same = true;
    for (const f of shared) for (let j = 0; j < 3; j++) if (fv[f * 3 + j] === v) { if (to >= 0 && placeOf[f * 3 + j] !== to) same = false; to = placeOf[f * 3 + j]; }
    if (!same) continue;
    // the two points may share no neighbours but those of the faces between them, or the cloth would pinch
    const nu = near(u), nvs = near(v);
    let common = 0;
    for (const n of nu) if (nvs.has(n)) common++;
    if (common !== shared.length) continue;
    // and no face may turn over or shrink to a line
    let ok = true;
    for (const f of around[u]) {
      if (has(f, v)) continue;
      const c = [fv[f * 3], fv[f * 3 + 1], fv[f * 3 + 2]], was = normal(c[0], c[1], c[2]);
      const now = normal(c[0] === u ? v : c[0], c[1] === u ? v : c[1], c[2] === u ? v : c[2]);
      const lw = Math.hypot(was[0], was[1], was[2]), ln = Math.hypot(now[0], now[1], now[2]);
      if (ln < 1e-9 || was[0] * now[0] + was[1] * now[1] + was[2] * now[2] < 0.3 * lw * ln) { ok = false; break; }
    }
    if (!ok) continue;
    for (const f of around[u]) {
      if (has(f, v)) {
        alive[f] = 0; left--;
        for (let j = 0; j < 3; j++) { const w = fv[f * 3 + j]; if (w !== u) around[w] = around[w].filter((g) => g !== f); }
      } else {
        for (let j = 0; j < 3; j++) if (fv[f * 3 + j] === u) { fv[f * 3 + j] = v; placeOf[f * 3 + j] = to; }
        around[v].push(f);
      }
    }
    around[u] = [];
    gone[u] = 1;
    for (let k = 0; k < 10; k++) Q[v * 10 + k] += Q[u * 10 + k];
    stamp[v]++;
    for (const n of near(v)) { push(v, n); push(n, v); }
  }
  const tri = new Uint32Array(left * 3), out = new Float32Array(left * 6);
  let at = 0;
  for (let f = 0; f < nt; f++) {
    if (!alive[f]) continue;
    for (let j = 0; j < 3; j++) { tri[at] = fv[f * 3 + j]; out[at * 2] = placeUv[placeOf[f * 3 + j] * 2]; out[at * 2 + 1] = placeUv[placeOf[f * 3 + j] * 2 + 1]; at++; }
  }
  piece.tri = tri;
  if (piece.luv) piece.luv = out; else piece.puv = out;
  piece.cuv = null;
  piece.tb = null;
  return left;
}
