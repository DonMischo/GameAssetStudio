// Pixel work on RGBA images (pngjs): background cut-out, trim, resize, PNG I/O.
// An image is { width, height, data } with data an RGBA Uint8Array, 4 bytes per pixel, row by row.
import { PNG } from 'pngjs';

export function decodePng(buf) {
  const png = PNG.sync.read(buf);
  return { width: png.width, height: png.height, data: new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.length) };
}

export function encodePng({ width, height, data }) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  return PNG.sync.write(png, { colorType: 6 });
}

export function parseHex(s) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(s));
  if (!m) throw new Error(`colour must look like #rrggbb, got ${s}`);
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

const median = (arr) => { arr.sort((a, b) => a - b); return arr[arr.length >> 1]; };

// Background colour = median of the opaque pixels on the border (not a fixed guess).
export function borderColor({ width: w, height: h, data }) {
  const r = [];
  const g = [];
  const b = [];
  const add = (x, y) => {
    const i = (y * w + x) * 4;
    if (data[i + 3] < 128) return;
    r.push(data[i]);
    g.push(data[i + 1]);
    b.push(data[i + 2]);
  };
  for (let x = 0; x < w; x++) { add(x, 0); add(x, h - 1); }
  for (let y = 1; y < h - 1; y++) { add(0, y); add(w - 1, y); }
  if (!r.length) throw new Error('no opaque pixels on the image border to take the background colour from');
  return [median(r), median(g), median(b)];
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// "flood": the background is the paper colour connected to the border, within `tolerance` (RGB distance).
// A feather of `feather` units softens the edge next to it. Enclosed paper inside the object stays opaque.
export function cutFlood(img, { bg = 'auto', tolerance = 48, feather = 24 } = {}) {
  const { width: w, height: h, data: src } = img;
  const n = w * h;
  const [br, bgG, bb] = bg === 'auto' ? borderColor(img) : bg;
  const dist = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const dr = src[i] - br;
    const dg = src[i + 1] - bgG;
    const db = src[i + 2] - bb;
    dist[p] = Math.sqrt(dr * dr + dg * dg + db * db);
  }
  const isBg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const push = (p) => {
    if (!isBg[p] && dist[p] <= tolerance) { isBg[p] = 1; queue[tail++] = p; }
  };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  const out = new Uint8Array(src);
  let removed = 0;
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (isBg[p]) { out[i + 3] = 0; removed++; continue; }
    let a = 255;
    if (feather > 0 && dist[p] < tolerance + feather) {
      const x = p % w;
      const y = (p - x) / w;
      const touches = (x > 0 && isBg[p - 1]) || (x < w - 1 && isBg[p + 1]) || (y > 0 && isBg[p - w]) || (y < h - 1 && isBg[p + w]);
      if (touches) a = Math.round(255 * clamp((dist[p] - tolerance) / feather, 0, 1));
    }
    out[i + 3] = Math.min(src[i + 3], a);
  }
  return { image: { width: w, height: h, data: out }, bg: [br, bgG, bb], removed: removed / n };
}

// "ink": paper mode for ink drawings on paper: transparency grows with how much darker than the paper a pixel is.
// Colours are kept; enclosed paper also turns transparent, which suits paintings on paper.
export function cutInk(img, { bg = 'auto' } = {}) {
  const { width: w, height: h, data: src } = img;
  const n = w * h;
  const [br, bgG, bb] = bg === 'auto' ? borderColor(img) : bg;
  const lbg = Math.max(1, 0.299 * br + 0.587 * bgG + 0.114 * bb);
  const out = new Uint8Array(src);
  let removed = 0;
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const l = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
    const ink = clamp(((lbg - l) / lbg) * 1.25 - 0.05, 0, 1);
    out[i + 3] = Math.round(src[i + 3] * ink);
    if (ink === 0) removed++;
  }
  return { image: { width: w, height: h, data: out }, bg: [br, bgG, bb], removed: removed / n };
}

export function trim({ width: w, height: h, data }, { pad = 0, threshold = 8 } = {}) {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) throw new Error('nothing left after the cut-out: the background colour or tolerance is probably wrong');
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  const out = new Uint8Array(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    out.set(data.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x0 + cw) * 4), y * cw * 4);
  }
  return { width: cw, height: ch, data: out };
}

// Weights from source to destination pixels on one axis: area average when shrinking, linear when growing.
function axisWeights(src, dst) {
  const ratio = src / dst;
  const out = [];
  for (let j = 0; j < dst; j++) {
    if (ratio > 1) {
      const s = j * ratio;
      const e = (j + 1) * ratio;
      const taps = [];
      let total = 0;
      for (let i = Math.floor(s); i < Math.min(src, Math.ceil(e)); i++) {
        const o = Math.min(e, i + 1) - Math.max(s, i);
        if (o > 0) { taps.push([i, o]); total += o; }
      }
      out.push(taps.map(([i, o]) => [i, o / total]));
    } else {
      const p = (j + 0.5) * ratio - 0.5;
      const i0 = Math.floor(p);
      const t = p - i0;
      const a = clamp(i0, 0, src - 1);
      const b = clamp(i0 + 1, 0, src - 1);
      out.push(a === b ? [[a, 1]] : [[a, 1 - t], [b, t]]);
    }
  }
  return out;
}

export function resize(img, { width, height, fit = 'contain', resample = 'smooth' } = {}) {
  const W = img.width;
  const H = img.height;
  let tw;
  let th;
  if (width && height) {
    if (fit === 'stretch') { tw = width; th = height; } else {
      const s = Math.min(width / W, height / H);
      tw = Math.max(1, Math.round(W * s));
      th = Math.max(1, Math.round(H * s));
    }
  } else if (width) { tw = width; th = Math.max(1, Math.round((H * width) / W)); } else if (height) {
    th = height; tw = Math.max(1, Math.round((W * height) / H));
  } else return img;
  const src = img.data;
  if (resample === 'nearest') {
    const out = new Uint8Array(tw * th * 4);
    for (let y = 0; y < th; y++) {
      const sy = Math.min(H - 1, Math.floor(((y + 0.5) * H) / th));
      for (let x = 0; x < tw; x++) {
        const sx = Math.min(W - 1, Math.floor(((x + 0.5) * W) / tw));
        out.set(src.subarray((sy * W + sx) * 4, (sy * W + sx) * 4 + 4), (y * tw + x) * 4);
      }
    }
    return { width: tw, height: th, data: out };
  }
  if (resample !== 'smooth') throw new Error(`resample must be "smooth" or "nearest", got ${resample}`);
  // Colour is averaged premultiplied by alpha, so transparent pixels cannot fringe the edges.
  const pre = new Float32Array(W * H * 4);
  for (let i = 0; i < W * H * 4; i += 4) {
    const a = src[i + 3] / 255;
    pre[i] = src[i] * a;
    pre[i + 1] = src[i + 1] * a;
    pre[i + 2] = src[i + 2] * a;
    pre[i + 3] = src[i + 3];
  }
  const wx = axisWeights(W, tw);
  const wy = axisWeights(H, th);
  const tmp = new Float32Array(H * tw * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < tw; x++) {
      for (const [i, w] of wx[x]) {
        const s = (y * W + i) * 4;
        const d = (y * tw + x) * 4;
        tmp[d] += pre[s] * w;
        tmp[d + 1] += pre[s + 1] * w;
        tmp[d + 2] += pre[s + 2] * w;
        tmp[d + 3] += pre[s + 3] * w;
      }
    }
  }
  const out = new Uint8Array(tw * th * 4);
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (const [j, w] of wy[y]) {
        const s = (j * tw + x) * 4;
        r += tmp[s] * w; g += tmp[s + 1] * w; b += tmp[s + 2] * w; a += tmp[s + 3] * w;
      }
      const d = (y * tw + x) * 4;
      const k = a > 0 ? 255 / a : 0;
      out[d] = clamp(Math.round(r * k), 0, 255);
      out[d + 1] = clamp(Math.round(g * k), 0, 255);
      out[d + 2] = clamp(Math.round(b * k), 0, 255);
      out[d + 3] = clamp(Math.round(a), 0, 255);
    }
  }
  return { width: tw, height: th, data: out };
}

export function hasCutout({ data }) {
  let transparent = 0;
  const n = data.length / 4;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128) transparent++;
  return transparent / n > 0.002;
}
