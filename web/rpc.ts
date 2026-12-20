import type { Stereo } from '../src/core';

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let nextId = 1;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; onProgress?: (f: number, label: string) => void }>();

worker.onmessage = (e: MessageEvent) => {
  const m = e.data;
  const p = pending.get(m.id);
  if (!p) return;
  if (m.progress !== undefined) {
    p.onProgress?.(m.progress, m.label);
    return;
  }
  pending.delete(m.id);
  if (m.error) p.reject(new Error(m.error));
  else p.resolve(m.result);
};

export type Rendered<T = object> = T & { l: Float32Array; r: Float32Array; sr: number };

export function call<T = any>(type: string, p: unknown, onProgress?: (f: number, label: string) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject, onProgress });
    worker.postMessage({ id, type, p });
  });
}

export const asStereo = (r: Rendered): Stereo => ({ l: r.l, r: r.r, sr: r.sr });
