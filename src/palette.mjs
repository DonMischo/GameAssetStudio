// Palette: strips (flat or gradient) -> PNG, plus colour helpers.
import { PNG } from 'pngjs';

export const STRIP_W = 8;    // texels per strip column
export const STRIP_H = 32;   // texels per strip column (gradient resolution)

const lin2srgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
export const hex = (r, g, b) => '#' + [r, g, b].map((c) => Math.round(Math.min(1, Math.max(0, lin2srgb(c))) * 255).toString(16).padStart(2, '0')).join('');
export const parseHex = (s) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(s);
  if (!m) throw new Error(`bad colour "${s}" (expected #rrggbb)`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Validate a palette object and return it with defaults. */
export function checkPalette(p) {
  if (!p || !Array.isArray(p.strips) || !p.strips.length) throw new Error('palette needs a non-empty "strips" array');
  const names = new Set();
  for (const s of p.strips) {
    if (!s.name || names.has(s.name)) throw new Error(`strip name missing or duplicated: ${s.name}`);
    names.add(s.name);
    if (s.color) parseHex(s.color);
    else if (Array.isArray(s.gradient) && s.gradient.length >= 2) s.gradient.forEach(parseHex);
    else throw new Error(`strip "${s.name}" needs "color" or "gradient" (2+ colours)`);
  }
  return { map: {}, ...p };
}

/** Colour of a strip at v in 0..1 (0 = bottom of the gradient). */
export function stripColor(s, v) {
  if (s.color) return parseHex(s.color);
  const g = s.gradient.map(parseHex), t = Math.min(1, Math.max(0, v)) * (g.length - 1);
  const i = Math.min(g.length - 2, Math.floor(t)), f = t - i;
  return g[i].map((c, k) => Math.round(c + (g[i + 1][k] - c) * f));
}

/** Render the palette to a PNG buffer (one column per strip, v=0 at the image bottom). */
export function renderPalette(p) {
  const png = new PNG({ width: p.strips.length * STRIP_W, height: STRIP_H });
  p.strips.forEach((s, i) => {
    for (let y = 0; y < STRIP_H; y++) {
      const v = 1 - (y + 0.5) / STRIP_H;               // image row 0 is v=1 (glTF UV origin is top-left, handled in uv())
      const [r, g, b] = stripColor(s, 1 - v);
      for (let x = 0; x < STRIP_W; x++) {
        const o = ((y * png.width) + i * STRIP_W + x) * 4;
        png.data[o] = r; png.data[o + 1] = g; png.data[o + 2] = b; png.data[o + 3] = 255;
      }
    }
  });
  return PNG.sync.write(png);
}

/** UV for strip index i at gradient position t (0..1, 0 = start colour). glTF UV origin is top-left. */
export function uv(p, i, t) {
  const row = Math.min(STRIP_H - 1, Math.max(0, Math.round(t * (STRIP_H - 1))));
  return [(i + 0.5) / p.strips.length, (row + 0.5) / STRIP_H];
}
