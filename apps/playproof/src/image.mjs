// Pictures: comparison against a baseline, the diff picture and the contact sheet. PNG only, via pngjs.
import { PNG } from 'pngjs';
import { drawText } from './font.mjs';

export const decode = (buf) => PNG.sync.read(buf);
export const encode = (png) => PNG.sync.write(png);

const STATUS_COLOUR = { pass: [60, 170, 90], fail: [210, 60, 60], error: [220, 150, 40], new: [90, 140, 220] };
const DEFAULT_COLOUR = [90, 90, 100];

/**
 * Compares two PNG buffers pixel by pixel. A pixel counts as changed when one channel (alpha included) differs by more
 * than `tolerance` (0-255). The share is changed pixels divided by all pixels. Different sizes never pass.
 * With `diff: true` the result also has `diff`: a PNG buffer with changed pixels in magenta and the rest dimmed.
 */
export function compareImages(baseBuf, curBuf, { tolerance = 8, maxShare = 0.001, diff = false } = {}) {
  const base = decode(baseBuf);
  const cur = decode(curBuf);
  const size = { base_size: [base.width, base.height], cur_size: [cur.width, cur.height] };
  if (base.width !== cur.width || base.height !== cur.height) {
    return { size_match: false, ...size, changed_pixels: null, total_pixels: null, changed_share: null, max_share: maxShare, pass: false };
  }
  const total = base.width * base.height;
  const mask = new Uint8Array(total);
  let changed = 0;
  for (let i = 0, p = 0; i < total; i++, p += 4) {
    const d = Math.max(
      Math.abs(base.data[p] - cur.data[p]), Math.abs(base.data[p + 1] - cur.data[p + 1]),
      Math.abs(base.data[p + 2] - cur.data[p + 2]), Math.abs(base.data[p + 3] - cur.data[p + 3]));
    if (d > tolerance) { mask[i] = 1; changed++; }
  }
  const share = total ? changed / total : 0;
  const out = { size_match: true, ...size, changed_pixels: changed, total_pixels: total, changed_share: Math.round(share * 1e6) / 1e6, max_share: maxShare, pass: share <= maxShare };
  if (diff) out.diff = encode(diffPicture(cur, mask));
  return out;
}

function diffPicture(cur, mask) {
  const png = new PNG({ width: cur.width, height: cur.height });
  for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
    if (mask[i]) {
      png.data[p] = 255; png.data[p + 1] = 0; png.data[p + 2] = 255; png.data[p + 3] = 255;
    } else {
      const v = Math.round((0.3 * cur.data[p] + 0.59 * cur.data[p + 1] + 0.11 * cur.data[p + 2]) * 0.35 + 25);
      png.data[p] = v; png.data[p + 1] = v; png.data[p + 2] = v; png.data[p + 3] = 255;
    }
  }
  return png;
}

/** Box-filter resize of an RGBA PNG to tw x th. */
export function resizePng(png, tw, th) {
  const out = Buffer.alloc(tw * th * 4);
  for (let y = 0; y < th; y++) {
    const y0 = Math.floor((y * png.height) / th);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * png.height) / th));
    for (let x = 0; x < tw; x++) {
      const x0 = Math.floor((x * png.width) / tw);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * png.width) / tw));
      const sum = [0, 0, 0, 0];
      let n = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const p = (sy * png.width + sx) * 4;
          sum[0] += png.data[p]; sum[1] += png.data[p + 1]; sum[2] += png.data[p + 2]; sum[3] += png.data[p + 3];
          n++;
        }
      }
      const o = (y * tw + x) * 4;
      for (let c = 0; c < 4; c++) out[o + c] = Math.round(sum[c] / n);
    }
  }
  return { width: tw, height: th, data: out };
}

/**
 * One picture with many: each cell has the shot's name on top and a border coloured by status
 * (pass, fail, error, new). items: [{ name, png: Buffer | null, status }]. Returns a PNG buffer.
 */
export function contactSheet(items, { columns = 4, cellWidth = 480 } = {}) {
  const pad = 8;
  const labelH = 22;
  const border = 3;
  const cells = items.map((it) => {
    if (!it.png) return { ...it, img: null, w: cellWidth - 2 * border, h: 60 };
    const src = decode(it.png);
    const scale = Math.min(1, (cellWidth - 2 * border) / src.width, (cellWidth - 2 * border) / src.height);
    const w = Math.max(1, Math.round(src.width * scale));
    const h = Math.max(1, Math.round(src.height * scale));
    return { ...it, img: resizePng(src, w, h), w, h };
  });
  const cellH = Math.max(...cells.map((c) => c.h)) + labelH + 2 * border;
  const rows = Math.ceil(cells.length / columns);
  const width = columns * (cellWidth + pad) + pad;
  const height = Math.max(1, rows) * (cellH + pad) + pad;
  const sheet = new PNG({ width, height });
  for (let p = 0; p < sheet.data.length; p += 4) {
    sheet.data[p] = 24; sheet.data[p + 1] = 24; sheet.data[p + 2] = 28; sheet.data[p + 3] = 255;
  }
  cells.forEach((cell, i) => {
    const x0 = pad + (i % columns) * (cellWidth + pad);
    const y0 = pad + Math.floor(i / columns) * (cellH + pad);
    const colour = STATUS_COLOUR[cell.status] ?? DEFAULT_COLOUR;
    for (let y = 0; y < cellH; y++) {
      for (let x = 0; x < cellWidth; x++) {
        const edge = x < border || y < border || x >= cellWidth - border || y >= cellH - border;
        if (!edge) continue;
        const p = ((y0 + y) * width + (x0 + x)) * 4;
        sheet.data[p] = colour[0]; sheet.data[p + 1] = colour[1]; sheet.data[p + 2] = colour[2]; sheet.data[p + 3] = 255;
      }
    }
    const maxChars = Math.floor((cellWidth - 2 * border - 8) / 6);
    const label = cell.name.length > maxChars ? cell.name.slice(0, maxChars - 1) + '~' : cell.name;
    drawText(sheet.data, width, height, x0 + border + 4, y0 + border + 5, label, [235, 235, 235], 2);
    const ix = x0 + border + Math.floor((cellWidth - 2 * border - cell.w) / 2);
    const iy = y0 + border + labelH;
    if (!cell.img) {
      drawText(sheet.data, width, height, ix + 4, iy + 14, 'NO PICTURE', [200, 120, 120], 2);
      return;
    }
    for (let y = 0; y < cell.h; y++) {
      for (let x = 0; x < cell.w; x++) {
        const s = (y * cell.w + x) * 4;
        const d = ((iy + y) * width + (ix + x)) * 4;
        sheet.data[d] = cell.img.data[s]; sheet.data[d + 1] = cell.img.data[s + 1]; sheet.data[d + 2] = cell.img.data[s + 2]; sheet.data[d + 3] = 255;
      }
    }
  });
  return encode(sheet);
}

