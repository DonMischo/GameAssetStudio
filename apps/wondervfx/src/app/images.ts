// Turning an uploaded file into a small, safe picture for fills.
// The file is decoded by the browser, drawn onto a canvas and re-encoded from scratch,
// so whatever the original contained (metadata, scripts in an SVG, huge sizes) is gone.

import { LIMITS } from '../core/types';

const OK_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_FILE = 12_000_000;
const TARGET = 120_000; // characters of data URL we aim for (limit is LIMITS.assetBytes)

export async function fileToAsset(file: File): Promise<string> {
  if (!OK_TYPES.includes(file.type)) throw new Error('Please pick a PNG, JPEG, WebP or GIF picture.');
  if (file.size > MAX_FILE) throw new Error('That picture is huge! Try one under 12 MB.');
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('I could not open that picture.'); }
  try {
    for (const side of [256, 192, 144, 112, 80, 56]) {
      const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
      const cvs = document.createElement('canvas');
      cvs.width = w; cvs.height = h;
      const g = cvs.getContext('2d')!;
      g.drawImage(bmp, 0, 0, w, h);
      // PNG keeps cut-out shapes see-through; fall back to WebP/JPEG when it is too big
      const tries = [cvs.toDataURL('image/png'), cvs.toDataURL('image/webp', 0.8), cvs.toDataURL('image/jpeg', 0.8)];
      for (const url of tries) {
        if (/^data:image\/(png|jpeg|webp);base64,/.test(url) && url.length <= Math.min(TARGET, LIMITS.assetBytes)) return url;
      }
    }
  } finally { bmp.close(); }
  throw new Error('That picture is too detailed to squeeze in. Try a simpler one.');
}
