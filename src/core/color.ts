// Colors: typed hex codes and gradients. Pure functions, no DOM.
//
// A color parameter is either a plain "#rrggbb" string or, for the parameters that
// allow it (layer color, fill color), a gradient: 2 to 6 colors blended in order.

import type { Gradient } from './types';

export const GRADIENT_MIN = 2;
export const GRADIENT_MAX = 6;

/** "#abc", "abc", "#AABBCC" or "aabbcc" -> "#aabbcc"; anything else -> null. */
export function normalizeHex(s: unknown): string | null {
  if (typeof s !== 'string') return null;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s.trim());
  if (!m) return null;
  let h = m[1].toLowerCase();
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return '#' + h;
}

export const isGradient = (v: unknown): v is Gradient =>
  typeof v === 'object' && v !== null && (v as { kind?: unknown }).kind === 'gradient';

const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);

/** Make any value into a safe gradient, or null if it is not one. */
export function cleanGradient(v: unknown): Gradient | null {
  if (!isGradient(v)) return null;
  const stops = (Array.isArray(v.stops) ? v.stops : []).map(normalizeHex).filter((x): x is string => !!x).slice(0, GRADIENT_MAX);
  if (stops.length < GRADIENT_MIN) return null;
  return {
    kind: 'gradient', stops,
    by: v.by === 'time' ? 'time' : 'copy',
    speed: num(v.speed, -5, 5, 0),
    angle: num(v.angle, -360, 360, 0),
  };
}

export type Rgb = [number, number, number];

const toRgb = (hex: string): Rgb => {
  const v = parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};

export interface CompiledGradient {
  by: 'copy' | 'time';
  speed: number;
  angle: number;
  /** true when the gradient moves, so it should wrap around smoothly */
  cyclic: boolean;
  /** color at position p (0..1 across the stops; wraps when cyclic) written into `o` */
  at(p: number, o: Rgb): Rgb;
}

export function compileGradient(g: Gradient): CompiledGradient {
  const list = g.stops.map(toRgb);
  const cyclic = g.speed !== 0 || g.by === 'time';
  const ring = cyclic ? [...list, list[0]] : list;
  const segs = ring.length - 1;
  return {
    by: g.by, speed: g.speed, angle: g.angle, cyclic,
    at(p, o) {
      let q = cyclic ? p - Math.floor(p) : p < 0 ? 0 : p > 1 ? 1 : p;
      q *= segs;
      const k = Math.min(segs - 1, Math.floor(q));
      const f = q - k, a = ring[k], b = ring[k + 1];
      o[0] = a[0] + (b[0] - a[0]) * f; o[1] = a[1] + (b[1] - a[1]) * f; o[2] = a[2] + (b[2] - a[2]) * f;
      return o;
    },
  };
}

/** The first color, for places that need just one. */
export const firstColor = (v: unknown, fallback = '#ffffff'): string =>
  normalizeHex(v) ?? (isGradient(v) ? (normalizeHex(v.stops[0]) ?? fallback) : fallback);

/** Turn a hex color around the color wheel (used to pick a nice second color for a new gradient). */
export function shiftHue(hex: string, deg: number): string {
  const [r, g, b] = toRgb(normalizeHex(hex) ?? '#ffffff');
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 1e-9) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (((h * 60 + deg) % 360) + 360) % 360;
  const l = (mx + mn) / 2, s = d < 1e-9 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [rr, gg, bb] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const hx = (v: number) => Math.round(Math.min(1, Math.max(0, v + m)) * 255).toString(16).padStart(2, '0');
  return '#' + hx(rr) + hx(gg) + hx(bb);
}
