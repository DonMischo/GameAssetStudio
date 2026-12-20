// Draws the app icon (dark rounded square, neon sine wave) into build/icon.png without any image library.
// Run: node tools/make-icon.mjs   (electron-builder turns the PNG into .ico / .icns)
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const N = 1024;
const px = new Uint8Array(N * N * 4);
const SS = 3; // supersampling per axis

const mix = (a, b, t) => a + (b - a) * t;
function roundedBox(x, y, r) {
  const dx = Math.max(Math.abs(x - N / 2) - (N / 2 - r), 0);
  const dy = Math.max(Math.abs(y - N / 2) - (N / 2 - r), 0);
  return Math.hypot(dx, dy) <= r;
}
function waveY(x) {
  const t = (x - 150) / (N - 300);
  return N / 2 + Math.sin(t * Math.PI * 2 * 1.5) * 190 * Math.sin(Math.PI * Math.min(1, Math.max(0, t)) ** 0.8);
}
function distToWave(x, y) {
  let best = 1e9;
  for (let k = -24; k <= 24; k++) {
    const xs = x + k * 2;
    if (xs < 150 || xs > N - 150) continue;
    best = Math.min(best, Math.hypot(xs - x, waveY(xs) - y));
  }
  return best;
}

for (let j = 0; j < N; j++) {
  for (let i = 0; i < N; i++) {
    let cov = 0, r = 0, g = 0, b = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const x = i + (sx + 0.5) / SS, y = j + (sy + 0.5) / SS;
        if (!roundedBox(x, y, 210)) continue;
        cov++;
        // background gradient
        const bg = y / N;
        let cr = mix(30, 12, bg), cg = mix(14, 8, bg), cb = mix(52, 26, bg);
        const d = distToWave(x, y);
        const tcol = (x - 150) / (N - 300);
        const wr = mix(255, 39, tcol), wg = mix(62, 225, tcol), wb = mix(165, 255, tcol);
        const glow = Math.exp(-((d / 70) ** 2)) * 0.45;
        cr = mix(cr, wr, glow); cg = mix(cg, wg, glow); cb = mix(cb, wb, glow);
        const core = d < 34 ? 1 : d < 40 ? (40 - d) / 6 : 0;
        cr = mix(cr, wr, core); cg = mix(cg, wg, core); cb = mix(cb, wb, core);
        r += cr; g += cg; b += cb;
      }
    }
    const o = (j * N + i) * 4;
    if (cov) { px[o] = r / cov; px[o + 1] = g / cov; px[o + 2] = b / cov; px[o + 3] = (255 * cov) / (SS * SS); }
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'ascii'); Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};
const raw = Buffer.alloc(N * (N * 4 + 1));
for (let j = 0; j < N; j++) { raw[j * (N * 4 + 1)] = 0; Buffer.from(px.buffer, j * N * 4, N * 4).copy(raw, j * (N * 4 + 1) + 1); }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
mkdirSync('build', { recursive: true });
writeFileSync('build/icon.png', png);
console.log('build/icon.png', png.length, 'bytes');
