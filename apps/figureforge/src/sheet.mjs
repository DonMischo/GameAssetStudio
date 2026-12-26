// One sheet per animation: a row per direction, a column per frame. The JSON is PixelWeave's "PixelWeave JSON" export
// (the richJson of apps/pixelweave/src/pixel/engines.ts), so a sheet loads wherever a PixelWeave export does.
import { blank, paste } from './image.mjs';

export const SHEET_NOTE =
  'x/y/w/h are pixels in the sheet; offsetX/offsetY locate them inside the sourceW×sourceH frame; anchor, anchors (by name) and boxes are in source-frame pixels.';

/**
 * frames: rows[k][i] = RGBA image of direction k, frame i (all of one size). Returns { image, json }.
 * dirs: [{ name }] per row. tagPrefix: the name stem of the tags ("walk" gives "walk_S", "walk_E", ...).
 */
export function buildSheet({ anim, rows, dirs, width, height, fps, anchor, tagPrefix }) {
  const cols = rows[0].length;
  const sheet = blank(cols * width, rows.length * height);
  rows.forEach((row, k) => row.forEach((img, i) => paste(sheet, img, i * width, k * height)));
  const duration = Math.round(1000 / fps);
  const frames = [];
  const animations = [];
  rows.forEach((row, k) => {
    const indices = [];
    row.forEach((_, i) => {
      const index = k * cols + i;
      indices.push(index);
      frames.push({
        name: `${dirs[k].name}_${i}`,
        x: i * width, y: k * height, w: width, h: height,
        offsetX: 0, offsetY: 0, sourceW: width, sourceH: height, trimmed: false,
        duration,
        anchor: [anchor[0], anchor[1]],
      });
    });
    animations.push({ name: `${tagPrefix}_${dirs[k].name}`, frames: indices, loop: true });
  });
  return {
    image: sheet,
    json: { image: `${anim}.png`, size: { w: sheet.width, h: sheet.height }, frames, animations, note: SHEET_NOTE },
  };
}
