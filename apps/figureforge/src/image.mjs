// Pixel work on RGBA buffers: reading and writing PNG, box downscale, alpha threshold and a shared palette limit.
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

export function readPng(path) {
  const png = PNG.sync.read(readFileSync(path));
  return { width: png.width, height: png.height, data: png.data };
}

export function writePng(path, img) {
  writeFileSync(path, encodePng(img));
}

export function encodePng(img) {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length);
  return PNG.sync.write(png, { colorType: 6, deflateLevel: 9 });
}

export function blank(width, height) {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

/** Copies `src` into `dst` at (x, y). Pixels are replaced, not blended. */
export function paste(dst, src, x, y) {
  for (let row = 0; row < src.height; row++) {
    const from = row * src.width * 4;
    dst.data.set(src.data.subarray(from, from + src.width * 4), ((y + row) * dst.width + x) * 4);
  }
}

/**
 * Downscales by a whole factor with a box filter. Colour is averaged weighted by alpha, so transparent pixels do not
 * darken the edges; the result is not premultiplied.
 */
export function downscale(img, factor) {
  if (factor === 1) return img;
  const w = img.width / factor, h = img.height / factor;
  if (!Number.isInteger(w) || !Number.isInteger(h)) throw new Error('the picture size must be a multiple of the supersample factor');
  const out = blank(w, h);
  const n = factor * factor;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const i = ((y * factor + dy) * img.width + (x * factor + dx)) * 4;
          const al = img.data[i + 3];
          r += img.data[i] * al;
          g += img.data[i + 1] * al;
          b += img.data[i + 2] * al;
          a += al;
        }
      }
      const o = (y * w + x) * 4;
      if (a > 0) {
        out.data[o] = Math.round(r / a);
        out.data[o + 1] = Math.round(g / a);
        out.data[o + 2] = Math.round(b / a);
      }
      out.data[o + 3] = Math.round(a / n);
    }
  }
  return out;
}

/** Pixel art: every pixel is either fully opaque or fully transparent. */
export function thresholdAlpha(img, cut = 128) {
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] >= cut ? 255 : 0;
  return img;
}

// Median cut over the colours (weighted by how often they occur). Returns palette entries [r, g, b].
export function medianCut(histogram, count) {
  // histogram: Map key "r,g,b" -> occurrences
  let boxes = [{ items: [...histogram].map(([k, n]) => ({ c: k.split(',').map(Number), n })) }];
  while (boxes.length < count) {
    let pick = -1, best = -1;
    boxes.forEach((b, i) => {
      if (b.items.length < 2) return;
      const range = Math.max(...[0, 1, 2].map((ch) => spread(b.items, ch)));
      if (range > best) { best = range; pick = i; }
    });
    if (pick < 0) break;
    const box = boxes[pick];
    const ch = [0, 1, 2].reduce((a, c) => (spread(box.items, c) > spread(box.items, a) ? c : a), 0);
    const sorted = [...box.items].sort((p, q) => p.c[ch] - q.c[ch]);
    const total = sorted.reduce((s, it) => s + it.n, 0);
    let acc = 0, cut = 1;
    for (let i = 0; i < sorted.length - 1; i++) {
      acc += sorted[i].n;
      if (acc >= total / 2) { cut = i + 1; break; }
    }
    boxes.splice(pick, 1, { items: sorted.slice(0, cut) }, { items: sorted.slice(cut) });
  }
  return boxes.map((b) => {
    const total = b.items.reduce((s, it) => s + it.n, 0);
    return [0, 1, 2].map((ch) => Math.round(b.items.reduce((s, it) => s + it.c[ch] * it.n, 0) / total));
  });
}

function spread(items, ch) {
  let lo = 255, hi = 0;
  for (const it of items) { lo = Math.min(lo, it.c[ch]); hi = Math.max(hi, it.c[ch]); }
  return hi - lo;
}

/**
 * Limits the colours of several pictures to one palette of at most `count` colours (median cut over all of them).
 * Changes the pictures in place and returns the palette.
 */
export function limitPalette(images, count) {
  const histogram = new Map();
  for (const img of images) {
    for (let i = 0; i < img.data.length; i += 4) {
      if (img.data[i + 3] === 0) continue;
      const key = `${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`;
      histogram.set(key, (histogram.get(key) ?? 0) + 1);
    }
  }
  if (!histogram.size) return [];
  const palette = medianCut(histogram, Math.min(count, histogram.size));
  const cache = new Map();
  const nearest = (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    let hit = cache.get(key);
    if (hit === undefined) {
      let best = Infinity;
      hit = 0;
      palette.forEach((p, k) => {
        const d = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2;
        if (d < best) { best = d; hit = k; }
      });
      cache.set(key, hit);
    }
    return palette[hit];
  };
  for (const img of images) {
    for (let i = 0; i < img.data.length; i += 4) {
      if (img.data[i + 3] === 0) continue;
      const c = nearest(img.data[i], img.data[i + 1], img.data[i + 2]);
      img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2];
    }
  }
  return palette;
}

/** Nearest-neighbour scale to fit `maxWidth`, used for the preview. */
export function fitWidth(img, maxWidth) {
  if (img.width <= maxWidth) return img;
  const scale = img.width / maxWidth;
  const w = maxWidth, h = Math.max(1, Math.round(img.height / scale));
  const out = blank(w, h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1, Math.floor(y * scale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.floor(x * scale));
      const s = (sy * img.width + sx) * 4, d = (y * w + x) * 4;
      out.data[d] = img.data[s]; out.data[d + 1] = img.data[s + 1]; out.data[d + 2] = img.data[s + 2]; out.data[d + 3] = img.data[s + 3];
    }
  }
  return out;
}
