import { compile, Env } from './expr';
import type { Anim, ParamValue, WaveShape } from './types';

const TAU = Math.PI * 2;
const fract = (x: number) => x - Math.floor(x);

export function waveValue(shape: WaveShape, ph: number): number {
  // returns -1..1
  switch (shape) {
    case 'sin': return Math.sin(ph * TAU);
    case 'tri': return 1 - 4 * Math.abs(fract(ph + 0.25) - 0.5);
    case 'saw': return fract(ph) * 2 - 1;
    case 'square': return fract(ph) < 0.5 ? 1 : -1;
    case 'bounce': return Math.abs(Math.sin(ph * Math.PI)) * 2 - 1;
  }
}

/** Sample a drawn curve (points in 0..1 x 0..1) at x in 0..1 with smooth interpolation. */
export function sampleCurve(pts: [number, number][], x: number): number {
  const n = pts.length;
  if (n === 0) return 0;
  if (n === 1) return pts[0][1];
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[n - 1][0]) return pts[n - 1][1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (pts[m][0] <= x) lo = m; else hi = m;
  }
  const [x0, y0] = pts[lo], [x1, y1] = pts[hi];
  const t = (x - x0) / (x1 - x0 || 1e-9);
  const s = t * t * (3 - 2 * t);
  return y0 + (y1 - y0) * s;
}

export function isAnim(v: ParamValue): v is Anim {
  return typeof v === 'number' || (typeof v === 'object' && v !== null && 'kind' in v && v.kind !== 'gradient');
}

/** Evaluate an Anim at the given environment (needs at least `t`). */
export function evalAnim(a: Anim, env: Env): number {
  if (typeof a === 'number') return a;
  switch (a.kind) {
    case 'wave':
      return a.base + a.amp * waveValue(a.shape, env.t * a.speed + a.phase);
    case 'expr':
      return compile(a.src).fn(env);
    case 'curve': {
      const period = a.period > 0.01 ? a.period : 1;
      let x = env.t / period;
      x = a.loop ? fract(x) : Math.min(1, Math.max(0, x));
      return a.from + (a.to - a.from) * sampleCurve(a.pts, x);
    }
  }
  return 0;
}

export function evalNum(v: ParamValue | undefined, env: Env, fallback = 0): number {
  if (v === undefined) return fallback;
  if (typeof v === 'string' || typeof v === 'boolean') return fallback;
  return isAnim(v) ? evalAnim(v, env) : fallback;
}

/** Resample a curve to a regular grid (for display and DFT). */
export function resampleCurve(pts: [number, number][], n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(sampleCurve(pts, i / n));
  return out;
}

/**
 * "Reveal the math": approximate a drawn curve with a few sine waves.
 * Returns a readable formula in terms of cycles over the curve's period.
 */
export function curveToFormula(a: Extract<Anim, { kind: 'curve' }>, harmonics = 3): { src: string; terms: { k: number; amp: number; phase: number }[]; mean: number } {
  const N = 64;
  const ys = resampleCurve(a.pts, N).map((y) => a.from + (a.to - a.from) * y);
  const mean = ys.reduce((s, v) => s + v, 0) / N;
  const all: { k: number; amp: number; phase: number }[] = [];
  for (let k = 1; k <= N / 2 - 1; k++) {
    let re = 0, im = 0;
    for (let j = 0; j < N; j++) {
      const ang = (TAU * k * j) / N;
      re += (ys[j] - mean) * Math.cos(ang);
      im -= (ys[j] - mean) * Math.sin(ang);
    }
    re = (2 * re) / N;
    im = (2 * im) / N;
    // re*cos + (-im)*sin ... express as amp*sin(k*tau*x + phase)
    const amp = Math.hypot(re, im);
    const phase = Math.atan2(re, -im);
    all.push({ k, amp, phase });
  }
  all.sort((p, q) => q.amp - p.amp);
  const terms = all.slice(0, harmonics).filter((t) => t.amp > 1e-3);
  const r = (x: number) => String(Math.round(x * 100) / 100);
  const per = a.period > 0.01 ? a.period : 1;
  let src = r(mean);
  for (const t of terms) src += ` + ${r(t.amp)}*sin(tau*${t.k}*t/${r(per)} + ${r(t.phase)})`;
  return { src: src.replace(/\+ -/g, '- '), terms, mean };
}

export function waveToFormula(a: Extract<Anim, { kind: 'wave' }>): string {
  const r = (x: number) => String(Math.round(x * 1000) / 1000);
  const arg = `t*${r(a.speed)}${a.phase ? ' + ' + r(a.phase) : ''}`;
  const w = {
    sin: `sin(tau*(${arg}))`,
    tri: `(tri(${arg})*2-1)`,
    saw: `(saw(${arg})*2-1)`,
    square: `(square(${arg})*2-1)`,
    bounce: `(abs(sin(pi*(${arg})))*2-1)`,
  }[a.shape];
  return `${r(a.base)} + ${r(a.amp)} * ${w}`;
}

/** The kid-readable math for any value. */
export function describeAnim(a: Anim): string {
  if (typeof a === 'number') return String(Math.round(a * 1000) / 1000);
  if (a.kind === 'wave') return waveToFormula(a);
  if (a.kind === 'expr') return a.src;
  return curveToFormula(a).src;
}
