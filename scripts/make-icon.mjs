// Generates build/icon.png (1024x1024) with no dependencies: a glowing
// four-point spark on a purple gradient. Run: node scripts/make-icon.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const N = 1024;
const px = Buffer.alloc(N * N * 4);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// signed distance to a rounded square
const rr = (x, y, r) => { const qx = Math.abs(x) - (0.5 - r), qy = Math.abs(y) - (0.5 - r); return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; };
// four-point star (astroid-like)
const star = (x, y, size) => { const a = Math.abs(x) / size, b = Math.abs(y) / size; return Math.pow(a, 0.55) + Math.pow(b, 0.55); };

for (let j = 0; j < N; j++) {
  for (let i = 0; i < N; i++) {
    const x = i / N - 0.5, y = 0.5 - j / N;
    const d = rr(x, y, 0.22);
    const a = 1 - sm(-0.004, 0.004, d);
    // gradient background
    const t = clamp((x + y) * 0.9 + 0.5);
    let r = mix(0.10, 0.36, t), g = mix(0.06, 0.1, t), b = mix(0.32, 0.62, t);
    const rad = Math.hypot(x, y);
    const halo = Math.exp(-rad * rad * 18) * 0.55;
    r += halo * 1.0; g += halo * 0.65; b += halo * 0.9;
    // the spark
    const s = star(x, y, 0.36);
    const core = 1 - sm(0.92, 1.02, s);
    const glow = Math.exp(-Math.max(0, s - 1) * 5) * 0.5;
    r = mix(r, 1.0, core) + glow * 1.0; g = mix(g, 0.86, core) + glow * 0.7; b = mix(b, 0.35, core) + glow * 0.3;
    // small companion sparks
    for (const [cx, cy, sz] of [[0.24, 0.22, 0.07], [-0.26, -0.2, 0.05], [0.2, -0.27, 0.04]]) {
      const s2 = star(x - cx, y - cy, sz);
      const c2 = 1 - sm(0.9, 1.05, s2);
      r = mix(r, 0.49, c2 * 0.0) + c2 * 0.7; g = mix(g, 0.97, c2) ; b = mix(b, 1.0, c2);
    }
    const k = (j * N + i) * 4;
    px[k] = Math.round(clamp(r) * 255); px[k + 1] = Math.round(clamp(g) * 255); px[k + 2] = Math.round(clamp(b) * 255); px[k + 3] = Math.round(a * 255);
  }
}

// --- minimal PNG encoder
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
};
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
const raw = Buffer.alloc((N * 4 + 1) * N);
for (let j = 0; j < N; j++) { raw[j * (N * 4 + 1)] = 0; px.copy(raw, j * (N * 4 + 1) + 1, j * N * 4, (j + 1) * N * 4); }
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);

const out = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'build');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon.png'), png);
console.log('wrote', path.join(out, 'icon.png'), png.length, 'bytes');
