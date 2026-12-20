import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeWav, decodeWav, type WavFormat } from '../core/wav';
import type { Stereo } from '../core/types';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const OUT_DIR = process.env.SYNTHFORGE_OUT ? resolve(process.env.SYNTHFORGE_OUT) : join(ROOT, 'out');

/**
 * Output paths are relative to out/. An absolute path is accepted only inside out/,
 * unless SYNTHFORGE_ALLOW_ABS=1 is set (the MCP server never writes elsewhere by default).
 */
export function resolveOut(p: string | undefined, fallback: string): string {
  const name = p && p.trim() ? p : fallback;
  const full = isAbsolute(name) ? resolve(name) : resolve(OUT_DIR, name);
  const rel = relative(OUT_DIR, full);
  if ((rel.startsWith('..') || isAbsolute(rel)) && process.env.SYNTHFORGE_ALLOW_ABS !== '1') {
    throw new Error(`refusing to write outside ${OUT_DIR} (set SYNTHFORGE_ALLOW_ABS=1 to allow): ${full}`);
  }
  return full;
}

export function writeWavFile(path: string, st: Stereo, opts: { mono?: boolean; format?: WavFormat } = {}): string {
  mkdirSync(dirname(path), { recursive: true });
  let bytes: Uint8Array<ArrayBuffer>;
  if (opts.mono) {
    const m = new Float32Array(st.l.length);
    for (let i = 0; i < m.length; i++) m[i] = (st.l[i] + st.r[i]) * 0.5;
    bytes = encodeWav(m, null, st.sr, opts.format);
  } else bytes = encodeWav(st.l, st.r, st.sr, opts.format);
  writeFileSync(path, bytes);
  return path;
}

export function readWavFile(path: string): ReturnType<typeof decodeWav> {
  return decodeWav(new Uint8Array(readFileSync(path)));
}

export function writeJsonFile(path: string, data: unknown): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 1));
  return path;
}

export function readJsonFile<T = unknown>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}
