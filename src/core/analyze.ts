// Measurements. We cannot listen to what we render, so the numbers have to do the listening.

import { Biquad, Svf } from './dsp';
import { TAU, ftom, gainToDb, midiToName } from './util';

export function fft(re: Float32Array | Float64Array, im: Float32Array | Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-TAU) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = i + k + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/** Magnitude spectrum of the loudest `size` samples window (Hann). Returns size/2 bins. */
export function spectrum(x: ArrayLike<number>, size = 4096, offset?: number): Float64Array {
  let start = offset ?? 0;
  if (offset === undefined) {
    // pick the window with the most energy among a few candidates
    let best = -1;
    const steps = 8;
    for (let k = 0; k < steps; k++) {
      const s = Math.max(0, Math.floor(((x.length - size) * k) / steps));
      let e = 0;
      for (let i = 0; i < size && s + i < x.length; i++) e += x[s + i] * x[s + i];
      if (e > best) { best = e; start = s; }
    }
  }
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    const w = 0.5 - 0.5 * Math.cos((TAU * i) / (size - 1));
    re[i] = (x[start + i] ?? 0) * w;
  }
  fft(re, im);
  const out = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) out[i] = Math.hypot(re[i], im[i]) / size;
  return out;
}

/** Fundamental via normalized autocorrelation over the loudest 8192 samples. Hz, or 0 if unpitched. */
export function detectPitch(x: ArrayLike<number>, sr: number, fmin = 40, fmax = 2000): number {
  const win = 8192;
  let start = 0, best = -1;
  for (let k = 0; k < 10; k++) {
    const s = Math.max(0, Math.floor(((x.length - win) * k) / 10));
    let e = 0;
    for (let i = 0; i < win && s + i < x.length; i++) e += x[s + i] * x[s + i];
    if (e > best) { best = e; start = s; }
  }
  const n = Math.min(win, x.length - start);
  const lagMin = Math.floor(sr / fmax), lagMax = Math.min(Math.floor(sr / fmin), n - 1024);
  if (lagMax <= lagMin) return 0;
  const r = new Float64Array(lagMax + 2);
  let r0 = 0;
  for (let i = 0; i < n; i++) r0 += x[start + i] * x[start + i];
  if (r0 < 1e-9) return 0;
  for (let lag = lagMin - 1; lag <= lagMax + 1; lag++) {
    let s = 0;
    const m = n - lag;
    for (let i = 0; i < m; i++) s += x[start + i] * x[start + i + lag];
    r[lag] = s / r0;
  }
  // first strong peak, not the global one, so octave errors are rare
  // start after the autocorrelation first falls through zero; for slow waves (a 40 Hz sine) the values
  // next to lag 0 are always the highest and would hide the real period
  let from = lagMin;
  while (from < lagMax && r[from] > 0) from++;
  let top = -1;
  for (let lag = from; lag <= lagMax; lag++) if (r[lag] > top) top = r[lag];
  if (top < 0.3) return 0;
  for (let lag = from; lag <= lagMax; lag++) {
    if (r[lag] >= top * 0.9 && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) {
      const a = r[lag - 1], b = r[lag], c = r[lag + 1];
      const d = a - 2 * b + c;
      const off = d !== 0 ? (0.5 * (a - c)) / d : 0;
      return sr / (lag + off);
    }
  }
  return 0;
}

export interface Stats {
  durationSec: number;
  sampleRate: number;
  channels: number;
  peak: number;
  peakDb: number;
  rms: number;
  rmsDb: number;
  dcOffset: number;
  hasNaN: boolean;
  clipped: number;
  pitchHz: number;
  pitchNote: string | null;
  centroidHz: number;
  /** energy share per band: sub <120, low 120-500, mid 0.5-2k, high 2-6k, air >6k */
  bands: { sub: number; low: number; mid: number; high: number; air: number };
  silentFraction: number;
}

export function analyze(l: Float32Array, r: Float32Array | null, sr: number): Stats {
  const n = l.length;
  let peak = 0, sum = 0, sq = 0, clipped = 0, nan = false, silent = 0;
  const mono = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = l[i], b = r ? r[i] : a;
    const m = (a + b) * 0.5;
    mono[i] = m;
    if (!Number.isFinite(a) || !Number.isFinite(b)) nan = true;
    const p = Math.max(Math.abs(a), Math.abs(b));
    if (p > peak) peak = p;
    if (p >= 0.999) clipped++;
    if (p < 1e-4) silent++;
    sum += m;
    sq += m * m;
  }
  const rms = Math.sqrt(sq / Math.max(1, n));
  const pitch = n > 4096 ? detectPitch(mono, sr) : 0;
  const spec = n >= 4096 ? spectrum(mono, 4096) : new Float64Array(2048);
  let num = 0, den = 1e-12;
  const bands = { sub: 0, low: 0, mid: 0, high: 0, air: 0 };
  for (let i = 1; i < spec.length; i++) {
    const f = (i * sr) / 4096;
    const e = spec[i] * spec[i];
    num += f * e;
    den += e;
    if (f < 120) bands.sub += e;
    else if (f < 500) bands.low += e;
    else if (f < 2000) bands.mid += e;
    else if (f < 6000) bands.high += e;
    else bands.air += e;
  }
  for (const k of Object.keys(bands) as (keyof typeof bands)[]) bands[k] = +(bands[k] / den).toFixed(4);
  return {
    durationSec: +(n / sr).toFixed(3),
    sampleRate: sr,
    channels: r ? 2 : 1,
    peak: +peak.toFixed(4),
    peakDb: +gainToDb(peak).toFixed(2),
    rms: +rms.toFixed(5),
    rmsDb: +gainToDb(rms).toFixed(2),
    dcOffset: +(sum / Math.max(1, n)).toFixed(6),
    hasNaN: nan,
    clipped,
    pitchHz: +pitch.toFixed(2),
    pitchNote: pitch > 0 ? midiToName(ftom(pitch)) : null,
    centroidHz: Math.round(num / den),
    bands,
    silentFraction: +(silent / Math.max(1, n)).toFixed(3),
  };
}

/**
 * Momentary loudness in dB: the loudest 400 ms window after a rough perceptual weighting
 * (rumble cut, bass shelf down like the ear, presence shelf up like K-weighting).
 */
export function momentaryLoudness(l: Float32Array, r: Float32Array | null, sr: number): number {
  const n = l.length;
  if (n === 0) return -120;
  const hp = new Svf(sr), lo = new Biquad(), hi = new Biquad();
  hp.set(45, 0.707);
  lo.setLowShelf(150, -6, sr);
  hi.setHighShelf(1700, 4, sr);
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const m = r ? (l[i] + r[i]) * 0.5 : l[i];
    w[i] = hi.process(lo.process(hp.process(m, 'hp')));
  }
  const win = Math.max(1, Math.round(0.4 * sr)), hop = Math.max(1, Math.round(0.1 * sr));
  let acc = 0;
  for (let i = 0; i < Math.min(win, n); i++) acc += w[i] * w[i];
  let best = acc / Math.min(win, n);
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + w[i] * w[i];
  for (let s = 0; s + win <= n; s += hop) best = Math.max(best, (prefix[s + win] - prefix[s]) / win);
  return +gainToDb(Math.sqrt(best)).toFixed(2);
}
