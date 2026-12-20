// Put a spell inside a PNG (tEXt chunk) so the picture IS the file:
// share the thumbnail, anyone can drop it on Sparkwright and get the spell back.

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
let table: Uint32Array | null = null;

function crc32(buf: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u32 = (n: number) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const rd32 = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

function isPng(b: Uint8Array) { return SIG.every((v, i) => b[i] === v); }

export function embedText(png: Uint8Array, keyword: string, text: string): Uint8Array {
  if (!isPng(png)) throw new Error('not a png');
  const enc = new TextEncoder();
  const data = new Uint8Array([...enc.encode(keyword), 0, ...enc.encode(text)]);
  const type = enc.encode('tEXt');
  const body = new Uint8Array(type.length + data.length);
  body.set(type); body.set(data, type.length);
  const chunk = new Uint8Array([...u32(data.length), ...body, ...u32(crc32(body))]);
  // insert right after IHDR (8 sig + 25 IHDR)
  const at = 8 + 12 + rd32(png, 8);
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, at)); out.set(chunk, at); out.set(png.subarray(at), at + chunk.length);
  return out;
}

export function extractText(png: Uint8Array, keyword: string): string | null {
  if (!isPng(png)) return null;
  const dec = new TextDecoder();
  let o = 8;
  while (o + 12 <= png.length) {
    const len = rd32(png, o);
    const type = dec.decode(png.subarray(o + 4, o + 8));
    if (type === 'tEXt') {
      const d = png.subarray(o + 8, o + 8 + len);
      const z = d.indexOf(0);
      if (z > 0 && dec.decode(d.subarray(0, z)) === keyword) return dec.decode(d.subarray(z + 1));
    }
    if (type === 'IEND') break;
    o += 12 + len;
  }
  return null;
}
