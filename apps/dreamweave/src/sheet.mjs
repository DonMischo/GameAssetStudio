// Contact sheet: a grid of numbered thumbnails (PNG) that an AI or a person can look at.
// Numbers are drawn with a small built-in 3x5 digit font, so no font file is needed.
import { encodePng, resize } from './image.mjs';

const GLYPHS = {
  0: ['111', '101', '101', '101', '111'],
  1: ['010', '110', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'],
  3: ['111', '001', '111', '001', '111'],
  4: ['101', '101', '111', '001', '001'],
  5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'],
  7: ['111', '001', '010', '010', '010'],
  8: ['111', '101', '111', '101', '111'],
  9: ['111', '101', '111', '001', '111'],
};

const BORDER = { pick: [40, 200, 90], reject: [220, 50, 50] };

// entries: [{ label: '12', img: decoded RGBA image or null, border: 'pick' | 'reject' | null }]
export function contactSheet(entries, { cols = 6, cell = 200, bg = [88, 88, 88] } = {}) {
  const rows = Math.max(1, Math.ceil(entries.length / cols));
  const W = cols * cell;
  const H = rows * cell;
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < out.length; i += 4) { out[i] = bg[0]; out[i + 1] = bg[1]; out[i + 2] = bg[2]; out[i + 3] = 255; }
  const put = (x, y, r, g, b) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const d = (y * W + x) * 4;
    out[d] = r; out[d + 1] = g; out[d + 2] = b; out[d + 3] = 255;
  };
  const rect = (x0, y0, w, h, c) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(x, y, c[0], c[1], c[2]); };
  entries.forEach((e, k) => {
    const cx = (k % cols) * cell;
    const cy = Math.floor(k / cols) * cell;
    const pad = 12;
    if (e.img) {
      const t = resize(e.img, { width: cell - 2 * pad, height: cell - 2 * pad, fit: 'contain', resample: 'smooth' });
      const ox = cx + Math.floor((cell - t.width) / 2);
      const oy = cy + Math.floor((cell - t.height) / 2);
      for (let y = 0; y < t.height; y++) {
        for (let x = 0; x < t.width; x++) {
          const s = (y * t.width + x) * 4;
          const a = t.data[s + 3] / 255;
          const px = ox + x;
          const py = oy + y;
          if (px < cx || py < cy || px >= cx + cell || py >= cy + cell) continue;
          const d = (py * W + px) * 4;
          out[d] = Math.round(t.data[s] * a + out[d] * (1 - a));
          out[d + 1] = Math.round(t.data[s + 1] * a + out[d + 1] * (1 - a));
          out[d + 2] = Math.round(t.data[s + 2] * a + out[d + 2] * (1 - a));
        }
      }
    }
    if (e.border && BORDER[e.border]) {
      const c = BORDER[e.border];
      rect(cx, cy, cell, 5, c); rect(cx, cy + cell - 5, cell, 5, c);
      rect(cx, cy, 5, cell, c); rect(cx + cell - 5, cy, 5, cell, c);
    }
    // label: white digits on black, scale 3
    const text = String(e.label);
    const s = 3;
    const w = text.length * 4 * s + 2 * s;
    const h = 5 * s + 2 * s;
    rect(cx + 6, cy + 6, w, h, [0, 0, 0]);
    [...text].forEach((ch, j) => {
      const g = GLYPHS[ch];
      if (!g) return;
      g.forEach((row, ry) => [...row].forEach((bit, rx) => {
        if (bit !== '1') return;
        rect(cx + 6 + s + (j * 4 + rx) * s, cy + 6 + s + ry * s, s, s, [255, 255, 255]);
      }));
    });
  });
  return encodePng({ width: W, height: H, data: out });
}

export function paginate(list, page = 1, perPage = 24) {
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  if (!Number.isInteger(page) || page < 1 || page > pages) throw new Error(`page must be 1-${pages}`);
  return { items: list.slice((page - 1) * perPage, page * perPage), page, pages };
}
