/**
 * Texture-atlas packer: trims transparent borders, removes duplicate frames, packs with MaxRects
 * (best short side fit), adds padding and edge extrusion (stops texture bleeding when sprites are scaled
 * or filtered), optional power-of-two / square output. Pure functions, no DOM.
 */
export interface AtlasInput { name: string; w: number; h: number; rgba: Uint8ClampedArray | Uint8Array }
export interface AtlasOptions {
  /** empty pixels between frames (default 2) */
  padding?: number;
  /** edge pixels repeated around every frame (default 1; needs padding >= 2 * extrude to be fully clean) */
  extrude?: number;
  /** cut transparent borders (default true) */
  trim?: boolean;
  /** share the pixels of identical frames (default true) */
  dedupe?: boolean;
  /** power-of-two width and height (default false) */
  pot?: boolean;
  square?: boolean;
  /** largest allowed side (default 4096) */
  maxSize?: number;
}
export interface PackedFrame {
  name: string;
  /** rectangle of the (trimmed) pixels inside the atlas */
  x: number; y: number; w: number; h: number;
  /** where the trimmed pixels sit inside the original frame */
  offsetX: number; offsetY: number;
  sourceW: number; sourceH: number;
  trimmed: boolean;
  /** index of the first frame with identical pixels (itself when unique) */
  sameAs: number;
}
export interface Atlas { width: number; height: number; rgba: Uint8Array; frames: PackedFrame[]; unique: number }

interface R { x: number; y: number; w: number; h: number }

export function trimBounds(rgba: ArrayLike<number>, w: number, h: number): R | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rgba[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

class MaxRects {
  free: R[];
  used: R[] = [];
  constructor(readonly W: number, readonly H: number) { this.free = [{ x: 0, y: 0, w: W, h: H }]; }
  place(w: number, h: number): R | null {
    let best: R | null = null, s1 = Infinity, s2 = Infinity;
    for (const f of this.free) {
      if (f.w < w || f.h < h) continue;
      const a = Math.min(f.w - w, f.h - h), b = Math.max(f.w - w, f.h - h);
      if (a < s1 || (a === s1 && b < s2)) { best = { x: f.x, y: f.y, w, h }; s1 = a; s2 = b; }
    }
    if (!best) return null;
    const next: R[] = [];
    for (const f of this.free) {
      if (best.x >= f.x + f.w || best.x + best.w <= f.x || best.y >= f.y + f.h || best.y + best.h <= f.y) { next.push(f); continue; }
      if (best.x > f.x) next.push({ x: f.x, y: f.y, w: best.x - f.x, h: f.h });
      if (best.x + best.w < f.x + f.w) next.push({ x: best.x + best.w, y: f.y, w: f.x + f.w - best.x - best.w, h: f.h });
      if (best.y > f.y) next.push({ x: f.x, y: f.y, w: f.w, h: best.y - f.y });
      if (best.y + best.h < f.y + f.h) next.push({ x: f.x, y: best.y + best.h, w: f.w, h: f.y + f.h - best.y - best.h });
    }
    this.free = next.filter((a, i) => !next.some((b, j) => i !== j && b.x <= a.x && b.y <= a.y && b.x + b.w >= a.x + a.w && b.y + b.h >= a.y + a.h && (i > j || a.w !== b.w || a.h !== b.h || a.x !== b.x || a.y !== b.y)));
    this.used.push(best);
    return best;
  }
}

const pow2 = (n: number) => { let p = 1; while (p < n) p *= 2; return p; };

interface Piece { w: number; h: number; sw: number; sh: number; id: number; slot?: R }

/** tries to fit all pieces into W×H; returns false when something does not fit */
function tryPack(pieces: Piece[], W: number, H: number): boolean {
  const m = new MaxRects(W, H);
  for (const p of pieces) { const r = m.place(p.sw, p.sh); if (!r) return false; p.slot = r; }
  return true;
}

export function packAtlas(inputs: AtlasInput[], o: AtlasOptions = {}): Atlas {
  const pad = Math.max(0, Math.floor(o.padding ?? 2)), ext = Math.max(0, Math.floor(o.extrude ?? 1));
  const trim = o.trim !== false, dedupe = o.dedupe !== false, maxSize = o.maxSize ?? 4096;
  const frames: PackedFrame[] = [], pieces: Piece[] = [], crops: { rgba: Uint8Array; w: number; h: number }[] = [], seen = new Map<string, number>();
  inputs.forEach((f, i) => {
    if (f.rgba.length !== f.w * f.h * 4) throw new Error(`frame "${f.name}": pixel data does not match its size`);
    const b = trim ? trimBounds(f.rgba, f.w, f.h) ?? { x: 0, y: 0, w: 1, h: 1 } : { x: 0, y: 0, w: f.w, h: f.h };
    const crop = new Uint8Array(b.w * b.h * 4);
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) { const s = ((b.y + y) * f.w + b.x + x) * 4, d = (y * b.w + x) * 4; crop[d] = f.rgba[s]; crop[d + 1] = f.rgba[s + 1]; crop[d + 2] = f.rgba[s + 2]; crop[d + 3] = f.rgba[s + 3]; }
    let sameAs = i;
    if (dedupe) {
      let h = 2166136261; for (let k = 0; k < crop.length; k++) h = Math.imul(h ^ crop[k], 16777619);
      const key = `${b.w}x${b.h}:${h >>> 0}`, prev = seen.get(key);
      if (prev !== undefined && crops[prev].w === b.w && crops[prev].h === b.h && crops[prev].rgba.every((v, k) => v === crop[k])) sameAs = prev; else seen.set(key, i);
    }
    crops.push({ rgba: crop, w: b.w, h: b.h });
    frames.push({ name: f.name, x: 0, y: 0, w: b.w, h: b.h, offsetX: b.x, offsetY: b.y, sourceW: f.w, sourceH: f.h, trimmed: b.w !== f.w || b.h !== f.h, sameAs });
    if (sameAs === i) pieces.push({ id: i, w: b.w, h: b.h, sw: b.w + 2 * ext + pad, sh: b.h + 2 * ext + pad });
  });
  if (!pieces.length) return { width: 1, height: 1, rgba: new Uint8Array(4), frames, unique: 0 };
  for (const p of pieces) if (p.sw > maxSize || p.sh > maxSize) throw new Error(`frame "${frames[p.id].name}" (${p.w}×${p.h}) does not fit into a ${maxSize}px atlas`);
  pieces.sort((a, b) => Math.max(b.sw, b.sh) - Math.max(a.sw, a.sh) || b.sw * b.sh - a.sw * a.sh);

  // choose the atlas size
  const area = pieces.reduce((n, p) => n + p.sw * p.sh, 0), widest = Math.max(...pieces.map(p => p.sw)), tallest = Math.max(...pieces.map(p => p.sh));
  let W = 0, H = 0;
  if (o.pot) {
    const cands: [number, number][] = [];
    for (let w = pow2(widest); w <= maxSize; w *= 2) for (let h = pow2(tallest); h <= maxSize; h *= 2) if (w * h >= area && (!o.square || w === h)) cands.push([w, h]);
    cands.sort((a, b) => a[0] * a[1] - b[0] * b[1] || Math.abs(a[0] - a[1]) - Math.abs(b[0] - b[1]));
    for (const [w, h] of cands) if (tryPack(pieces, w, h)) { W = w; H = h; break; }
  } else {
    const lo = Math.max(widest, Math.ceil(Math.sqrt(area))), step = Math.max(1, Math.ceil(lo / 48));
    let bestArea = Infinity;
    for (let w = lo; w <= maxSize; w += step) {
      if (W && w > W * 1.4) break;
      if (!tryPack(pieces, w, o.square ? w : maxSize)) continue;
      const used = o.square ? w : Math.max(...pieces.map(p => p.slot!.y + p.slot!.h)), a = w * used;
      if (a < bestArea) { bestArea = a; W = w; H = used; }
    }
    if (W) tryPack(pieces, W, o.square ? W : maxSize); // restore the slots of the best size
  }
  if (!W) throw new Error(`the frames do not fit into a ${maxSize}×${maxSize} atlas`);
  if (o.pot || o.square) { /* H already final */ } else { H = Math.max(1, H - pad); W = Math.max(1, Math.min(W, Math.max(...pieces.map(p => p.slot!.x + p.slot!.w)) - pad)); }
  if (o.pot) { W = pow2(W); H = pow2(H); }

  const out = new Uint8Array(W * H * 4);
  for (const p of pieces) {
    const c = crops[p.id], f = frames[p.id], ox = p.slot!.x + ext, oy = p.slot!.y + ext;
    f.x = ox; f.y = oy;
    for (let dy = -ext; dy < c.h + ext; dy++) for (let dx = -ext; dx < c.w + ext; dx++) {
      const sx = Math.min(c.w - 1, Math.max(0, dx)), sy = Math.min(c.h - 1, Math.max(0, dy)), s = (sy * c.w + sx) * 4, d = ((oy + dy) * W + ox + dx) * 4;
      out[d] = c.rgba[s]; out[d + 1] = c.rgba[s + 1]; out[d + 2] = c.rgba[s + 2]; out[d + 3] = c.rgba[s + 3];
    }
  }
  for (const f of frames) if (f.sameAs !== frames.indexOf(f)) { const s = frames[f.sameAs]; f.x = s.x; f.y = s.y; }
  return { width: W, height: H, rgba: out, frames, unique: pieces.length };
}
