// Generates build/icon.png (256x256): four pixel tiles in the four apps' colours. No dependencies.
import { deflateSync } from 'node:zlib'; import { writeFileSync, mkdirSync } from 'node:fs';
const W = 256, G = 16, N = W / G;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const quad = [['#ff6ec7', '#ff9bdb'], ['#9d7bff', '#c1adff'], ['#7df9ff', '#b6fcff'], ['#ffd166', '#ffe3a0']];   // PixelWeave, PaletteKit, WonderVFX, SynthForge
const raw = Buffer.alloc((W * 4 + 1) * W);
for (let y = 0; y < W; y++) {
  raw[y * (W * 4 + 1)] = 0;
  for (let x = 0; x < W; x++) {
    const px = (x / G) | 0, py = (y / G) | 0, i = y * (W * 4 + 1) + 1 + x * 4;
    const edge = px < 1 || py < 1 || px >= N - 1 || py >= N - 1, gap = px === N / 2 - 1 || px === N / 2 || py === N / 2 - 1 || py === N / 2;
    let c = [15, 11, 36];
    if (!edge && !gap) { const q = (py < N / 2 ? 0 : 2) + (px < N / 2 ? 0 : 1), lit = ((px + py) & 1) === 0; c = hex(quad[q][lit ? 1 : 0]); }
    raw[i] = c[0]; raw[i + 1] = c[1]; raw[i + 2] = c[2]; raw[i + 3] = 255;
  }
}
const crcT = [...Array(256)].map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = ~0; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 6;
mkdirSync('build', { recursive: true });
writeFileSync('build/icon.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log('build/icon.png written');
