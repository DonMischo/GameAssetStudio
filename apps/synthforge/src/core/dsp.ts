import type { Adsr, FilterType, LfoSpec } from './types';
import { TAU, clamp } from './util';

/** Zero-delay-feedback state variable filter (Simper / TPT). Stable under fast modulation. */
export class Svf {
  private ic1 = 0;
  private ic2 = 0;
  private g = 0;
  private k = 1;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  constructor(private sr: number) {
    this.set(1000, 0.707);
  }
  set(cutoff: number, q: number): void {
    const fc = clamp(cutoff, 16, this.sr * 0.45);
    this.g = Math.tan((Math.PI * fc) / this.sr);
    this.k = 1 / Math.max(0.3, q);
    this.a1 = 1 / (1 + this.g * (this.g + this.k));
    this.a2 = this.g * this.a1;
    this.a3 = this.g * this.a2;
  }
  process(x: number, type: FilterType): number {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    switch (type) {
      case 'lp': return v2;
      case 'bp': return v1;
      case 'hp': return x - this.k * v1 - v2;
      default: return x - this.k * v1;
    }
  }
  reset(): void {
    this.ic1 = this.ic2 = 0;
  }
}

// a corner at or above Nyquist (the 6 kHz shelf in an 8 kHz render) makes the filter blow up
const angle = (f: number, sr: number): number => TAU * Math.min(f / sr, 0.45);

/** RBJ biquad, used by the EQ. */
export class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  setLowShelf(f: number, db: number, sr: number): void {
    const A = Math.pow(10, db / 40), w = angle(f, sr), c = Math.cos(w), s = Math.sin(w);
    const al = (s / 2) * Math.SQRT2, sq = 2 * Math.sqrt(A) * al;
    this.norm(
      A * (A + 1 - (A - 1) * c + sq), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - sq),
      A + 1 + (A - 1) * c + sq, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - sq,
    );
  }
  setHighShelf(f: number, db: number, sr: number): void {
    const A = Math.pow(10, db / 40), w = angle(f, sr), c = Math.cos(w), s = Math.sin(w);
    const al = (s / 2) * Math.SQRT2, sq = 2 * Math.sqrt(A) * al;
    this.norm(
      A * (A + 1 + (A - 1) * c + sq), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - sq),
      A + 1 - (A - 1) * c + sq, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - sq,
    );
  }
  setPeak(f: number, db: number, q: number, sr: number): void {
    const A = Math.pow(10, db / 40), w = angle(f, sr), c = Math.cos(w), al = Math.sin(w) / (2 * q);
    this.norm(1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A);
  }
  private norm(b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): void {
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  process(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** ADSR as a per-sample curve. Attack is linear, decay and release are exponential. */
export function adsr(e: Adsr, gateSec: number, totalSamples: number, sr: number): Float32Array {
  const out = new Float32Array(totalSamples);
  const aN = Math.max(Math.round(0.0006 * sr), Math.round(e.a * sr));
  const gateN = Math.round(gateSec * sr);
  const tau = (Math.max(0.001, e.d) / 4) * sr;
  const rel = Math.exp(-6.9078 / Math.max(8, e.r * sr));
  let lvl = 0;
  for (let i = 0; i < totalSamples; i++) {
    if (i < gateN) {
      lvl = i < aN ? i / aN : e.s + (1 - e.s) * Math.exp(-(i - aN) / tau);
    } else {
      lvl *= rel;
    }
    out[i] = lvl;
  }
  return out;
}

export function lfoValue(shape: LfoSpec['shape'], phase: number): number {
  const p = phase - Math.floor(phase);
  switch (shape) {
    case 'tri': return 1 - 4 * Math.abs(p - 0.5);
    case 'saw': return 2 * p - 1;
    case 'rsaw': return 1 - 2 * p;
    case 'square': return p < 0.5 ? 1 : -1;
    case 'sh': {
      // deterministic random value per cycle
      let h = (Math.floor(phase) | 0) * 374761393 + 668265263;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return (((h ^ (h >>> 16)) >>> 0) / 4294967295) * 2 - 1;
    }
    default: return Math.sin(TAU * p);
  }
}

/** Soft saturation used as a safety net. */
export const softClip = (x: number): number => (x > 1.5 ? 1 : x < -1.5 ? -1 : x - (x * x * x) / 6.75);
