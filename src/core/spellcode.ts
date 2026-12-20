// Spell codes: a whole effect as a short, paste-able string.
//   SPARK1.<base64url of deflate-raw(JSON)>
// Pasted codes are untrusted: they always go through sanitizeDoc().

import { sanitizeDoc } from './doc';
import type { Doc } from './types';

const PREFIX = 'SPARK1.';
const MAX_CODE = 1_000_000;

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const w = stream.writable.getWriter();
  void w.write(data as unknown as BufferSource).then(() => w.close());
  const buf = await new Response(stream.readable).arrayBuffer();
  return new Uint8Array(buf);
}

export async function encodeSpell(doc: Doc): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const z = await pipe(json, new CompressionStream('deflate-raw'));
  return PREFIX + toB64(z);
}

export async function decodeSpell(code: string): Promise<Doc> {
  const c = code.trim();
  if (!c.startsWith(PREFIX)) throw new Error('That does not look like a Sparkwright spell code. It should start with SPARK1.');
  if (c.length > MAX_CODE) throw new Error('That spell code is too big.');
  let raw: Uint8Array;
  try { raw = fromB64(c.slice(PREFIX.length)); } catch { throw new Error('That spell code has broken letters in it. Did part of it get cut off?'); }
  let json: string;
  try {
    const out = await pipe(raw, new DecompressionStream('deflate-raw'));
    if (out.length > 3_000_000) throw new Error('too big');
    json = new TextDecoder().decode(out);
  } catch { throw new Error('I could not unpack that spell code. Did part of it get cut off?'); }
  let parsed: unknown;
  try { parsed = JSON.parse(json); } catch { throw new Error('That spell code unpacked into nonsense.'); }
  return sanitizeDoc(parsed);
}
