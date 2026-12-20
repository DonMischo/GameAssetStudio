// Band-limited single-cycle wavetables.
// Every table is exactly 1024 samples long and is built additively from harmonics, one
// table per octave (mip level), so a note never contains a partial above Nyquist.

import { TAU, hashStr, mulberry32 } from './util';

export const TABLE_SIZE = 1024;
const MASK = TABLE_SIZE - 1;
const MAX_HARM = 256;
const BASE_F = 16;

const SIN = new Float32Array(TABLE_SIZE);
for (let i = 0; i < TABLE_SIZE; i++) SIN[i] = Math.sin((i / TABLE_SIZE) * TAU);

/** amplitude of harmonic h (1-based); the sign shifts the phase by 180 degrees */
type HarmFn = (h: number) => number;

const odd = (fn: HarmFn): HarmFn => (h) => (h % 2 === 1 ? fn(h) : 0);

function rndHarm(seed: number, rolloff: number, density: number): HarmFn {
  const r = mulberry32(seed);
  const amps = Array.from({ length: MAX_HARM + 1 }, () => (r() < density ? 0.3 + 0.7 * r() : 0));
  return (h) => (amps[h] ?? 0) / Math.pow(h, rolloff);
}

/** Formant-shaped spectrum: a saw whose harmonics are boosted around formant centers. */
function vowel(f0: number, formants: number[]): HarmFn {
  return (h) => {
    const f = h * f0;
    let g = 0.04;
    for (const c of formants) g += Math.exp(-Math.pow((f - c) / (c * 0.12), 2));
    return g / Math.pow(h, 0.55);
  };
}

const DEFS: Record<string, HarmFn> = {
  sine: (h) => (h === 1 ? 1 : 0),
  saw: (h) => (h % 2 === 0 ? -1 : 1) / h,
  square: odd((h) => 1 / h),
  tri: odd((h) => ((h - 1) / 2) % 2 === 0 ? 1 / (h * h) : -1 / (h * h)),
  pulse25: (h) => Math.sin(Math.PI * h * 0.25) / h,
  pulse12: (h) => Math.sin(Math.PI * h * 0.125) / h,
  bright: (h) => 1 / Math.sqrt(h),
  soft_saw: (h) => (h % 2 === 0 ? -1 : 1) / (h * h * 0.2 + h * 0.8),
  organ: (h) => ({ 1: 1, 2: 0.7, 3: 0.5, 4: 0.45, 6: 0.3, 8: 0.25 } as Record<number, number>)[h] ?? 0,
  organ_full: (h) => (h <= 9 ? 1 / Math.pow(h, 0.45) : 0),
  hollow: odd((h) => 1 / Math.pow(h, 1.3)),
  clarinet: odd((h) => 1 / Math.pow(h, 0.9) * (h > 9 ? 0.4 : 1)),
  reed: (h) => (h % 2 ? 1 : 0.6) / Math.pow(h, 0.95),
  brass: (h) => Math.pow(h, 0.15) / Math.pow(h, 0.75) * (h > 20 ? 0.5 : 1),
  strings: (h) => (h % 2 === 0 ? -1 : 1) / Math.pow(h, 0.8) * (1 - 0.3 * Math.sin(h * 0.9) ** 2),
  flute: (h) => (h === 1 ? 1 : h === 2 ? 0.35 : h === 3 ? 0.12 : h < 8 ? 0.04 : 0),
  bell: (h) => ({ 1: 1, 2: 0.2, 3: 0.65, 4: 0.1, 5: 0.5, 7: 0.35, 9: 0.2, 11: 0.12 } as Record<number, number>)[h] ?? 0,
  glass: (h) => (h === 1 ? 1 : h === 3 ? 0.6 : h === 5 ? 0.45 : h === 8 ? 0.3 : h === 13 ? 0.18 : 0),
  vox_a: vowel(110, [800, 1150, 2900]),
  vox_e: vowel(110, [400, 1600, 2700]),
  vox_i: vowel(110, [350, 1700, 2700]),
  vox_o: vowel(110, [450, 800, 2830]),
  vox_u: vowel(110, [325, 700, 2530]),
  buzz: (h) => 1 / Math.pow(h, 0.35),
  comb: (h) => (h % 3 === 0 ? 0 : 1 / h),
  fold: (h) => Math.sin(h * 2.1) / Math.pow(h, 0.7),
  digital: rndHarm(7, 0.8, 0.45),
  noisy_digital: rndHarm(99, 0.6, 0.7),
  metallic: (h) => (h % 5 === 0 || h % 7 === 0 ? 1 / Math.sqrt(h) : 0.12 / h),
  sub: (h) => (h === 1 ? 1 : h === 2 ? 0.15 : 0),
  // dubstep and sound-design tables
  growl: vowel(55, [350, 800, 1700, 3100]),
  scream: (h) => (h % 2 ? 1 : 0.35) / Math.pow(h, 0.3) * (h > 40 ? 0.3 : 1),
  hoover: (h) => ((h % 2 === 0 ? -1 : 1) / h) * (1 + 0.9 * Math.cos(h * 0.5)),
  wub: (h) => (h <= 6 ? 1 / Math.pow(h, 0.6) : 0.5 / h),
};

export const WAVE_NAMES = Object.keys(DEFS);

function resolve(name: string): HarmFn {
  if (DEFS[name]) return DEFS[name];
  if (name.startsWith('h:')) {
    const list = name.slice(2).split(',').map(Number);
    return (h) => list[h - 1] ?? 0;
  }
  if (name.startsWith('mix:')) {
    // mix:saw,square,0.3  - amplitude blend, band-limited like any other table
    const [a, b, t] = name.slice(4).split(',');
    const fa = resolve(a), fb = resolve(b ?? 'sine'), k = Number(t ?? 0.5);
    return (h) => fa(h) * (1 - k) + fb(h) * k;
  }
  if (name === 'pulse') return DEFS.saw;
  return DEFS.sine;
}

export class WaveSet {
  /** one 1025 point table per octave band, each with a guard point for interpolation */
  readonly levels: Float32Array[] = [];
  constructor(readonly name: string, readonly sr: number) {
    const fn = resolve(name);
    let norm = 0;
    for (let l = 0; ; l++) {
      const top = BASE_F * Math.pow(2, l + 1);
      if (top > sr * 0.5 && l > 0) break;
      const harm = Math.max(1, Math.min(MAX_HARM, Math.floor((sr * 0.5 * 0.97) / top)));
      const t = new Float32Array(TABLE_SIZE + 1);
      for (let h = 1; h <= harm; h++) {
        const a = fn(h);
        if (a === 0) continue;
        for (let i = 0; i < TABLE_SIZE; i++) t[i] += a * SIN[(h * i) & MASK];
      }
      if (l === 0) {
        let p = 0;
        for (let i = 0; i < TABLE_SIZE; i++) p = Math.max(p, Math.abs(t[i]));
        norm = p > 1e-9 ? 1 / p : 1;
      }
      for (let i = 0; i < TABLE_SIZE; i++) t[i] *= norm;
      t[TABLE_SIZE] = t[0];
      this.levels.push(t);
    }
  }
  levelFor(freq: number): number {
    const l = Math.floor(Math.log2(Math.max(freq, 1) / BASE_F));
    return l < 0 ? 0 : l >= this.levels.length ? this.levels.length - 1 : l;
  }
  /** phase 0..1 */
  read(level: number, phase: number): number {
    const t = this.levels[level];
    const x = phase * TABLE_SIZE;
    const i = x | 0;
    const f = x - i;
    return t[i] + (t[i + 1] - t[i]) * f;
  }
}

const cache = new Map<string, WaveSet>();
export function getWave(name: string, sr: number): WaveSet {
  const base = name === 'pulse' ? 'saw' : name;
  const key = `${base}@${sr}`;
  let w = cache.get(key);
  if (!w) {
    w = new WaveSet(base, sr);
    cache.set(key, w);
  }
  return w;
}

/** The raw 1024 samples of the lowest (fullest) table, for display. */
export function singleCycle(name: string, sr = 44100): Float32Array {
  return getWave(name, sr).levels[0].slice(0, TABLE_SIZE);
}

export const waveSeed = (name: string): number => hashStr(name);
