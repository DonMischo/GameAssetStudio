// Stereo effect processors. They work offline on whole buffers, in order, in place.

import { Biquad, Svf, lfoValue } from './dsp';
import type { FxSpec, Stereo } from './types';
import { TAU, clamp, dbToGain } from './util';

type P = Record<string, number | string | boolean | undefined>;
const num = (p: P, k: string, d: number): number => (typeof p[k] === 'number' ? (p[k] as number) : d);
const str = (p: P, k: string, d: string): string => (typeof p[k] === 'string' ? (p[k] as string) : d);

export interface FxCtx {
  bpm?: number;
}

export const FX_TYPES = [
  'reverb', 'delay', 'chorus', 'phaser', 'drive', 'crush', 'filter', 'comp', 'limiter',
  'tremolo', 'autopan', 'widen', 'eq', 'ringmod', 'gain',
] as const;

function delaySeconds(p: P, ctx: FxCtx, def: number): number {
  if (typeof p.beats === 'number') return (p.beats * 60) / (ctx.bpm ?? 120);
  return num(p, 'time', def);
}

/** Seconds of silence the effect chain needs after the dry signal ends. */
export function fxTail(fx: FxSpec[] | undefined, ctx: FxCtx = {}): number {
  let t = 0;
  for (const f of fx ?? []) {
    if (f.type === 'reverb') t += 1.2 + num(f, 'size', 0.6) * 4.5 + num(f, 'predelay', 0);
    else if (f.type === 'delay') {
      const fb = clamp(num(f, 'feedback', 0.4), 0, 0.95);
      const time = delaySeconds(f, ctx, 0.3);
      t += Math.min(8, time * (1 + Math.log(0.01) / Math.log(Math.max(0.05, fb))));
    }
  }
  return t;
}

function mono(l: Float32Array, r: Float32Array, i: number): number {
  return (l[i] + r[i]) * 0.5;
}

// ------------------------------------------------------------------ processors

function reverb(l: Float32Array, r: Float32Array, sr: number, p: P): void {
  const size = clamp(num(p, 'size', 0.6), 0, 1);
  const damp = clamp(num(p, 'damp', 0.4), 0, 1);
  const mix = clamp(num(p, 'mix', 0.25), 0, 1);
  const width = clamp(num(p, 'width', 1), 0, 1);
  const pre = Math.round(num(p, 'predelay', 0.012) * sr);
  const fb = 0.7 + size * 0.28;
  const s = sr / 44100;
  const combLen = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
  const apLen = [556, 441, 341, 225];
  const mkSide = (spread: number) => ({
    combs: combLen.map((n) => ({ b: new Float32Array(Math.round((n + spread) * s)), i: 0, lp: 0 })),
    aps: apLen.map((n) => ({ b: new Float32Array(Math.round((n + spread) * s)), i: 0 })),
  });
  const sides = [mkSide(0), mkSide(23)];
  const d1 = damp * 0.4, d2 = 1 - d1;
  const pb = new Float32Array(Math.max(1, pre));
  let pi = 0;
  const n = l.length;
  const dryL = typeof p.dry === 'number' ? p.dry : 1 - mix * 0.5;
  for (let i = 0; i < n; i++) {
    let x = mono(l, r, i);
    if (pre > 0) { const y = pb[pi]; pb[pi] = x; pi = (pi + 1) % pb.length; x = y; }
    x *= 0.015;
    const out = [0, 0];
    for (let k = 0; k < 2; k++) {
      let acc = 0;
      for (const c of sides[k].combs) {
        const y = c.b[c.i];
        c.lp = y * d2 + c.lp * d1;
        c.b[c.i] = x + c.lp * fb;
        if (++c.i >= c.b.length) c.i = 0;
        acc += y;
      }
      for (const a of sides[k].aps) {
        const y = a.b[a.i];
        a.b[a.i] = acc + y * 0.5;
        acc = y - acc;
        if (++a.i >= a.b.length) a.i = 0;
      }
      out[k] = acc;
    }
    const wl = out[0] * (width * 0.5 + 0.5) + out[1] * ((1 - width) * 0.5);
    const wr = out[1] * (width * 0.5 + 0.5) + out[0] * ((1 - width) * 0.5);
    l[i] = l[i] * dryL + wl * mix * 2.2;
    r[i] = r[i] * dryL + wr * mix * 2.2;
  }
}

function delay(l: Float32Array, r: Float32Array, sr: number, p: P, ctx: FxCtx): void {
  const dl = Math.max(1, Math.round(delaySeconds(p, ctx, 0.3) * sr));
  const fb = clamp(num(p, 'feedback', 0.4), 0, 0.95);
  const mix = clamp(num(p, 'mix', 0.3), 0, 1);
  const ping = p.pingpong !== false;
  const dry = typeof p.dry === 'number' ? p.dry : 1;
  const lpL = new Svf(sr), lpR = new Svf(sr);
  const tone = num(p, 'tone', 5000);
  lpL.set(tone, 0.7);
  lpR.set(tone, 0.7);
  const bl = new Float32Array(dl), br = new Float32Array(dl);
  let idx = 0;
  for (let i = 0; i < l.length; i++) {
    const inL = l[i], inR = r[i];
    const yL = bl[idx], yR = br[idx];
    if (ping) {
      bl[idx] = (inL + inR) * 0.5 + lpL.process(yR, 'lp') * fb;
      br[idx] = lpR.process(yL, 'lp') * fb;
    } else {
      bl[idx] = inL + lpL.process(yL, 'lp') * fb;
      br[idx] = inR + lpR.process(yR, 'lp') * fb;
    }
    if (++idx >= dl) idx = 0;
    l[i] = inL * dry + yL * mix;
    r[i] = inR * dry + yR * mix;
  }
}

function chorus(l: Float32Array, r: Float32Array, sr: number, p: P): void {
  const voices = Math.max(1, Math.round(num(p, 'voices', 3)));
  const rate = num(p, 'rate', 0.6);
  const depth = num(p, 'depth', 3.5) * 0.001 * sr;
  const base = num(p, 'delay', 14) * 0.001 * sr;
  const mix = clamp(num(p, 'mix', 0.5), 0, 1);
  const size = Math.ceil(base + depth + 4);
  const bl = new Float32Array(size), br = new Float32Array(size);
  let w = 0;
  for (let i = 0; i < l.length; i++) {
    bl[w] = l[i];
    br[w] = r[i];
    let wl = 0, wr = 0;
    for (let v = 0; v < voices; v++) {
      const ph = (i / sr) * rate + v / voices;
      const dL = base + depth * lfoValue('sine', ph);
      const dR = base + depth * lfoValue('sine', ph + 0.25);
      for (const [d, buf, ch] of [[dL, bl, 0], [dR, br, 1]] as const) {
        let rp = w - d;
        if (rp < 0) rp += size;
        const i0 = Math.floor(rp), f = rp - i0;
        const a = buf[i0 % size], b = buf[(i0 + 1) % size];
        const y = a + (b - a) * f;
        if (ch === 0) wl += y; else wr += y;
      }
    }
    wl /= voices; wr /= voices;
    l[i] = l[i] * (1 - mix * 0.4) + wl * mix;
    r[i] = r[i] * (1 - mix * 0.4) + wr * mix;
    if (++w >= size) w = 0;
  }
}

function phaser(l: Float32Array, r: Float32Array, sr: number, p: P): void {
  const stages = Math.max(2, Math.round(num(p, 'stages', 4)));
  const rate = num(p, 'rate', 0.35), depth = clamp(num(p, 'depth', 0.8), 0, 1);
  const fb = clamp(num(p, 'feedback', 0.4), 0, 0.9), mix = clamp(num(p, 'mix', 0.5), 0, 1);
  const lo = num(p, 'min', 300), hi = num(p, 'max', 3200);
  for (const [ch, off] of [[l, 0], [r, 0.2]] as const) {
    const x1 = new Float64Array(stages), y1 = new Float64Array(stages);
    let last = 0;
    for (let i = 0; i < ch.length; i++) {
      const lf = 0.5 + 0.5 * lfoValue('sine', (i / sr) * rate + off);
      const f = lo * Math.pow(hi / lo, lf * depth);
      const t = Math.tan((Math.PI * f) / sr);
      const a = (t - 1) / (t + 1);
      let x = ch[i] + last * fb;
      for (let s = 0; s < stages; s++) {
        const y = a * x + x1[s] - a * y1[s];
        x1[s] = x; y1[s] = y; x = y;
      }
      last = x;
      ch[i] = ch[i] * (1 - mix * 0.5) + x * mix * 0.5;
    }
  }
}

function drive(l: Float32Array, r: Float32Array, sr: number, p: P): void {
  const amt = clamp(num(p, 'amount', 0.5), 0, 1);
  const g = 1 + amt * 14;
  const kind = str(p, 'mode', 'tanh');
  const mix = clamp(num(p, 'mix', 1), 0, 1);
  const post = dbToGain(num(p, 'level', 0));
  const norm = kind === 'tanh' ? 1 / Math.tanh(g) : 1;
  for (const [ch, tone] of [[l, new Svf(sr)], [r, new Svf(sr)]] as const) {
    tone.set(num(p, 'tone', 9000), 0.7);
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i];
      let y: number;
      if (kind === 'fold') y = Math.sin(x * g * 1.4) * 0.8;
      else if (kind === 'hard') y = clamp(x * g, -1, 1) * 0.8;
      else y = Math.tanh(x * g) * norm * 0.8;
      y = tone.process(y, 'lp');
      ch[i] = (x * (1 - mix) + y * mix) * post;
    }
  }
}

function crush(l: Float32Array, r: Float32Array, _sr: number, p: P): void {
  const bits = clamp(num(p, 'bits', 8), 2, 16);
  const down = Math.max(1, Math.round(num(p, 'down', 1)));
  const mix = clamp(num(p, 'mix', 1), 0, 1);
  const q = Math.pow(2, bits - 1);
  for (const ch of [l, r]) {
    let hold = 0;
    for (let i = 0; i < ch.length; i++) {
      if (i % down === 0) hold = Math.round(ch[i] * q) / q;
      ch[i] = ch[i] * (1 - mix) + hold * mix;
    }
  }
}

function filterFx(l: Float32Array, r: Float32Array, sr: number, p: P): void {
  const type = str(p, 'mode', 'lp') as 'lp' | 'hp' | 'bp' | 'notch';
  const cutoff = num(p, 'cutoff', 2000), q = num(p, 'q', 0.8);
  const lfoRate = num(p, 'rate', 0), lfoDepth = num(p, 'depth', 1);
  for (const ch of [l, r]) {
    const f = new Svf(sr);
    f.set(cutoff, q);
    for (let i = 0; i < ch.length; i++) {
      if (lfoRate > 0 && i % 16 === 0) f.set(cutoff * Math.pow(2, lfoDepth * lfoValue('sine', (i / sr) * lfoRate)), q);
      ch[i] = f.process(ch[i], type);
    }
  }
}

function comp(l: Float32Array, r: Float32Array, sr: number, p: P): void {
  const th = num(p, 'threshold', -16), ratio = Math.max(1, num(p, 'ratio', 3));
  const at = Math.exp(-1 / (num(p, 'attack', 8) * 0.001 * sr));
  const rl = Math.exp(-1 / (num(p, 'release', 120) * 0.001 * sr));
  const makeup = dbToGain(num(p, 'makeup', 0));
  let env = 0;
  for (let i = 0; i < l.length; i++) {
    const x = Math.max(Math.abs(l[i]), Math.abs(r[i]));
    env = x > env ? at * env + (1 - at) * x : rl * env + (1 - rl) * x;
    const db = 20 * Math.log10(Math.max(1e-9, env));
    const gr = db > th ? (th - db) * (1 - 1 / ratio) : 0;
    const g = dbToGain(gr) * makeup;
    l[i] *= g;
    r[i] *= g;
  }
}

export function limit(l: Float32Array, r: Float32Array, sr: number, ceilingDb = -1, releaseMs = 120): void {
  const n = l.length;
  const ceil = dbToGain(ceilingDb);
  const LA = Math.max(8, Math.round(0.003 * sr));
  const target = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(l[i]), Math.abs(r[i]));
    target[i] = p > ceil ? ceil / p : 1;
  }
  // sliding minimum over the next LA samples
  const m = new Float32Array(n);
  const dq = new Int32Array(n);
  let h = 0, t = 0;
  for (let i = n - 1; i >= 0; i--) {
    while (t > h && target[dq[t - 1]] >= target[i]) t--;
    dq[t++] = i;
    while (dq[h] > i + LA - 1) h++;
    m[i] = target[dq[h]];
  }
  // average over the past LA samples of m => smooth attack that never overshoots
  const rel = Math.exp(-1 / (releaseMs * 0.001 * sr));
  let acc = 0, prev = 1;
  for (let i = 0; i < n; i++) {
    acc += m[i];
    if (i >= LA) acc -= m[i - LA];
    const g0 = acc / Math.min(LA, i + 1);
    prev = Math.min(g0, prev + (1 - prev) * (1 - rel));
    l[i] *= prev;
    r[i] *= prev;
  }
}

function tremolo(l: Float32Array, r: Float32Array, sr: number, p: P): void {
  const rate = num(p, 'rate', 5), depth = clamp(num(p, 'depth', 0.5), 0, 1);
  for (let i = 0; i < l.length; i++) {
    const g = 1 - depth * 0.5 * (1 - lfoValue('sine', (i / sr) * rate));
    l[i] *= g;
    r[i] *= g;
  }
}

function autopan(l: Float32Array, r: Float32Array, sr: number, p: P): void {
  const rate = num(p, 'rate', 0.4), depth = clamp(num(p, 'depth', 0.7), 0, 1);
  for (let i = 0; i < l.length; i++) {
    const a = ((lfoValue('sine', (i / sr) * rate) * depth + 1) * Math.PI) / 4;
    const m = mono(l, r, i);
    l[i] = m * Math.cos(a) * 1.4142;
    r[i] = m * Math.sin(a) * 1.4142;
  }
}

function widen(l: Float32Array, r: Float32Array, _sr: number, p: P): void {
  const w = clamp(num(p, 'width', 1.4), 0, 2.5);
  for (let i = 0; i < l.length; i++) {
    const m = (l[i] + r[i]) * 0.5, s = (l[i] - r[i]) * 0.5 * w;
    l[i] = m + s;
    r[i] = m - s;
  }
}

function eq(l: Float32Array, r: Float32Array, sr: number, p: P): void {
  for (const ch of [l, r]) {
    const lo = new Biquad(), mid = new Biquad(), hi = new Biquad();
    lo.setLowShelf(num(p, 'lowFreq', 150), num(p, 'low', 0), sr);
    mid.setPeak(num(p, 'midFreq', 1000), num(p, 'mid', 0), num(p, 'midQ', 0.8), sr);
    hi.setHighShelf(num(p, 'highFreq', 6000), num(p, 'high', 0), sr);
    for (let i = 0; i < ch.length; i++) ch[i] = hi.process(mid.process(lo.process(ch[i])));
  }
}

function ringmod(l: Float32Array, r: Float32Array, sr: number, p: P): void {
  const f = num(p, 'freq', 80), mix = clamp(num(p, 'mix', 0.6), 0, 1);
  for (let i = 0; i < l.length; i++) {
    const m = Math.sin(TAU * f * (i / sr));
    l[i] = l[i] * (1 - mix) + l[i] * m * mix;
    r[i] = r[i] * (1 - mix) + r[i] * m * mix;
  }
}

function gain(l: Float32Array, r: Float32Array, _sr: number, p: P): void {
  const g = dbToGain(num(p, 'db', 0));
  for (let i = 0; i < l.length; i++) { l[i] *= g; r[i] *= g; }
}

export function applyFx(st: Stereo, fx: FxSpec[] | undefined, ctx: FxCtx = {}, padTail = true): Stereo {
  if (!fx || !fx.length) return st;
  const pad = padTail ? Math.ceil(fxTail(fx, ctx) * st.sr) : 0;
  const l = new Float32Array(st.l.length + pad);
  const r = new Float32Array(st.r.length + pad);
  l.set(st.l);
  r.set(st.r);
  for (const f of fx) {
    const p = f as P;
    switch (f.type) {
      case 'reverb': reverb(l, r, st.sr, p); break;
      case 'delay': delay(l, r, st.sr, p, ctx); break;
      case 'chorus': chorus(l, r, st.sr, p); break;
      case 'phaser': phaser(l, r, st.sr, p); break;
      case 'drive': drive(l, r, st.sr, p); break;
      case 'crush': crush(l, r, st.sr, p); break;
      case 'filter': filterFx(l, r, st.sr, p); break;
      case 'comp': comp(l, r, st.sr, p); break;
      case 'limiter': limit(l, r, st.sr, num(p, 'ceiling', -1), num(p, 'release', 120)); break;
      case 'tremolo': tremolo(l, r, st.sr, p); break;
      case 'autopan': autopan(l, r, st.sr, p); break;
      case 'widen': widen(l, r, st.sr, p); break;
      case 'eq': eq(l, r, st.sr, p); break;
      case 'ringmod': ringmod(l, r, st.sr, p); break;
      case 'gain': gain(l, r, st.sr, p); break;
      default: throw new Error(`unknown effect "${f.type}" (known: ${FX_TYPES.join(', ')})`);
    }
  }
  return { l, r, sr: st.sr };
}
