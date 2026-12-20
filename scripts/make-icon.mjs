// Generates build/icon.png (256x256 pixel-art weave) with no dependencies.
import { deflateSync } from 'node:zlib'; import { writeFileSync, mkdirSync } from 'node:fs';
const N = 16, S = 16, W = N * S;
const pal = ['#0f0b24', '#ff6ec7', '#9d7bff', '#7df9ff'];
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const raw = Buffer.alloc((W * 4 + 1) * W);
for (let y = 0; y < W; y++) { raw[y * (W * 4 + 1)] = 0;
  for (let x = 0; x < W; x++) {
    const px = (x / S) | 0, py = (y / S) | 0; const edge = px === 0 || py === 0 || px === N - 1 || py === N - 1;
    let c = 0; if (!edge) { const on = ((px >> 1) + (py >> 1)) % 2; c = (px + py) % 4 === 0 ? 3 : on ? 1 : 2; }
    const [r, g, b] = hex(pal[c]); const i = y * (W * 4 + 1) + 1 + x * 4; raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = 255; } }
const crcT = [...Array(256)].map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = ~0; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 6;
mkdirSync('build', { recursive: true });
writeFileSync('build/icon.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
