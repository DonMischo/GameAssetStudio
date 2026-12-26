import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { compareImages, contactSheet, decode, encode } from '../src/image.mjs';
import { drawText, textWidth } from '../src/font.mjs';

function solid(w, h, [r, g, b] = [0, 0, 0]) {
  const png = new PNG({ width: w, height: h });
  for (let p = 0; p < png.data.length; p += 4) { png.data[p] = r; png.data[p + 1] = g; png.data[p + 2] = b; png.data[p + 3] = 255; }
  return png;
}
function paint(png, x0, y0, w, h, [r, g, b]) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const p = (y * png.width + x) * 4;
    png.data[p] = r; png.data[p + 1] = g; png.data[p + 2] = b;
  }
}

test('identical pictures pass with no changed pixels', () => {
  const buf = encode(solid(20, 10, [9, 9, 9]));
  const r = compareImages(buf, buf);
  assert.equal(r.pass, true);
  assert.equal(r.changed_pixels, 0);
  assert.equal(r.total_pixels, 200);
});

test('changed share counts pixels past the tolerance, and the diff marks them', () => {
  const base = solid(10, 10, [100, 100, 100]);
  const cur = solid(10, 10, [100, 100, 100]);
  paint(cur, 0, 0, 5, 2, [200, 100, 100]); // 10 pixels, 100 difference
  paint(cur, 0, 5, 5, 1, [104, 100, 100]); // 5 pixels, 4 difference: under tolerance 8
  const strict = compareImages(encode(base), encode(cur), { tolerance: 8, maxShare: 0.05, diff: true });
  assert.equal(strict.changed_pixels, 10);
  assert.equal(strict.changed_share, 0.1);
  assert.equal(strict.pass, false);
  const d = decode(strict.diff);
  assert.deepEqual([...d.data.slice(0, 4)], [255, 0, 255, 255]);
  const loose = compareImages(encode(base), encode(cur), { tolerance: 0, maxShare: 0.2 });
  assert.equal(loose.changed_pixels, 15);
  assert.equal(loose.pass, true);
});

test('different sizes never pass', () => {
  const r = compareImages(encode(solid(4, 4)), encode(solid(5, 4)));
  assert.equal(r.size_match, false);
  assert.equal(r.pass, false);
  assert.deepEqual(r.base_size, [4, 4]);
});

test('contact sheet: a PNG with one cell per item, and the text is drawn', () => {
  const a = encode(solid(640, 360, [40, 80, 120]));
  const sheet = decode(contactSheet([
    { name: 'title', png: a, status: 'pass' },
    { name: 'a_much_longer_shot_name_than_fits', png: a, status: 'fail' },
    { name: 'missing', png: null, status: 'error' },
  ], { columns: 2, cellWidth: 300 }));
  assert.equal(sheet.width, 2 * (300 + 8) + 8);
  const white = [...sheet.data].some((v, i) => i % 4 === 0 && v > 230);
  assert.ok(white, 'label text is painted');
});

test('font: width of text and drawing clipped at the edge', () => {
  assert.equal(textWidth('AB', 1), 11);
  assert.equal(textWidth('', 2), 0);
  const data = Buffer.alloc(4 * 4 * 4);
  drawText(data, 4, 4, 2, 2, 'W', [255, 0, 0], 3); // runs past the edge: must not throw
  assert.ok(data.some((v) => v === 255));
});
