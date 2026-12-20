// Powers: the things you can teach a layer to do. Each power is a tiny pure
// function that nudges one instance's state. Time powers bend the clock first.

import { bool, color, int, num, select, text } from './catalog';
import type { CompiledGradient } from './color';
import type { ParamSpec } from './catalog';
import { compile, Env } from './expr';
import { noise3 } from './rng';
import type { Pack } from './types';

const TAU = Math.PI * 2;
const D2R = Math.PI / 180;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const fract = (x: number) => x - Math.floor(x);

export interface St {
  x: number; y: number; z: number;
  rx: number; ry: number; rz: number;
  sx: number; sy: number; sz: number;
  r: number; g: number; b: number;
  a: number;
  /** extra glow multiplier */
  glow: number;
}

/** Per-frame, per-power resolved parameters. */
export interface RT {
  n(key: string, env: Env): number;
  s(key: string): string;
  c(key: string): [number, number, number];
  /** the compiled gradient if this color param holds one, else null */
  g(key: string): CompiledGradient | null;
  b(key: string): boolean;
}

export interface PowerDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  group: 'time' | 'move' | 'look' | 'math';
  params: ParamSpec[];
  /** bend the clock before anything else happens */
  warp?(rt: RT, env: Env): void;
  apply?(st: St, rt: RT, env: Env): void;
}

export const POWERS: Record<string, PowerDef> = Object.create(null);
const add = (p: PowerDef) => { POWERS[p.id] = p; };

// ---- colour helpers
export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [1, 1, 1];
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}
export function rgbToHex(r: number, g: number, b: number): string {
  const h = (x: number) => Math.round(clamp01(x) * 255).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}
export function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  h = fract(h);
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}
export function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h /= 6;
  return [h, s, l];
}

const EASE: [string, string][] = [['linear', 'Steady'], ['in', 'Slow start'], ['out', 'Slow end'], ['inout', 'Slow both ends'], ['bounce', 'Bouncy']];
function ease(kind: string, x: number): number {
  x = clamp01(x);
  switch (kind) {
    case 'in': return x * x * x;
    case 'out': return 1 - (1 - x) ** 3;
    case 'inout': return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
    case 'bounce': {
      const n1 = 7.5625, d1 = 2.75;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
      if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
      return n1 * (x -= 2.625 / d1) * x + 0.984375;
    }
    default: return x;
  }
}

function rotAxis(st: St, axis: string, ang: number) {
  const c = Math.cos(ang), s = Math.sin(ang);
  if (axis === 'z') { const x = st.x * c - st.y * s; st.y = st.x * s + st.y * c; st.x = x; }
  else if (axis === 'y') { const x = st.x * c + st.z * s; st.z = -st.x * s + st.z * c; st.x = x; }
  else { const y = st.y * c - st.z * s; st.z = st.y * s + st.z * c; st.y = y; }
}

const AXIS: [string, string][] = [['z', 'Like a clock (z)'], ['y', 'Around the floor (y)'], ['x', 'Over the top (x)']];

// ------------------------------------------------------------- time powers

add({
  id: 'time', name: 'Time bender', icon: '⏳', group: 'time',
  desc: 'Speed up, slow down, loop or run backwards.',
  params: [
    num('speed', 'Speed', 1, 0, 6, 0.01),
    select('mode', 'Mode', 'normal', [['normal', 'Normal'], ['loop', 'Loop'], ['pingpong', 'Back and forth'], ['reverse', 'Backwards']]),
    num('length', 'Loop length', 2, 0.2, 10, 0.05, { anim: false, unit: 's', showIf: { key: 'mode', in: ['loop', 'pingpong', 'reverse'] } }),
  ],
  warp(rt, env) {
    let t = env.t * rt.n('speed', env);
    const m = rt.s('mode'), L = Math.max(0.05, rt.n('length', env));
    if (m === 'loop') t = ((t % L) + L) % L;
    else if (m === 'pingpong') { const p = ((t % (2 * L)) + 2 * L) % (2 * L); t = p < L ? p : 2 * L - p; }
    else if (m === 'reverse') t = L - (((t % L) + L) % L);
    env.t = t;
    env.age = t;
  },
});
add({
  id: 'echo', name: 'Echo', icon: '👻', group: 'time',
  desc: 'Every copy runs a little later than the one before: ghost trails!',
  params: [num('delay', 'Delay per copy', 0.08, -0.5, 0.5, 0.005, { unit: 's' })],
  warp(rt, env) { const d = rt.n('delay', env) * env.i; env.t -= d; env.age -= d; },
});
add({
  id: 'stutter', name: 'Stop-motion', icon: '🎞', group: 'time',
  desc: 'Choppy, like a flip-book.',
  params: [num('fps', 'Frames per second', 8, 1, 30, 1, { anim: false })],
  warp(rt, env) { const f = rt.n('fps', env) || 8; env.t = Math.floor(env.t * f) / f; env.age = Math.floor(env.age * f) / f; },
});

// ------------------------------------------------------------- movement

add({
  id: 'drift', name: 'Drift', icon: '🍃', group: 'move',
  desc: 'Glide in a direction.',
  params: [num('vx', 'Right / left', 0, -10, 10), num('vy', 'Up / down', 1, -10, 10), num('vz', 'Near / far', 0, -10, 10)],
  apply(st, rt, env) { st.x += rt.n('vx', env) * env.t; st.y += rt.n('vy', env) * env.t; st.z += rt.n('vz', env) * env.t; },
});
add({
  id: 'orbit', name: 'Orbit', icon: '🪐', group: 'move',
  desc: 'Circle around the middle.',
  params: [
    num('speed', 'Laps per second', 0.4, -4, 4),
    num('radius', 'Push outward', 0, -8, 8),
    num('fan', 'Fan out copies', 0, -2, 2, 0.01, { hint: 'Spread the copies around the circle' }),
    num('phase', 'Start at', 0, 0, 1),
    select('axis', 'Spin around', 'z', AXIS),
  ],
  apply(st, rt, env) {
    const axis = rt.s('axis');
    const R = rt.n('radius', env);
    if (R) { if (axis === 'x') st.y += R; else st.x += R; }
    const ang = TAU * (rt.n('speed', env) * env.t + rt.n('phase', env) + rt.n('fan', env) * env.u);
    rotAxis(st, axis, ang);
  },
});
add({
  id: 'swirl', name: 'Swirl', icon: '🌪', group: 'move',
  desc: 'Twist everything around an axis like a tornado. The higher up, the more it turns.',
  params: [
    num('speed', 'Turns per second', 0.5, -4, 4),
    num('twist', 'Twist along the height', 0.15, -1, 1, 0.01, { hint: 'Extra turns for every step up' }),
    num('inner', 'Faster in the middle', 0, 0, 3, 0.01, { hint: 'Copies near the middle spin faster, like water down a drain' }),
    select('axis', 'Swirl around', 'y', AXIS),
  ],
  apply(st, rt, env) {
    const axis = rt.s('axis');
    const along = axis === 'y' ? st.y : axis === 'z' ? st.z : st.x;
    const dist = axis === 'y' ? Math.hypot(st.x, st.z) : axis === 'z' ? Math.hypot(st.x, st.y) : Math.hypot(st.y, st.z);
    rotAxis(st, axis, TAU * (rt.n('speed', env) * env.t + rt.n('twist', env) * along + rt.n('inner', env) / (1 + dist)));
  },
});
add({
  id: 'turbulence', name: 'Turbulence', icon: '💨', group: 'move',
  desc: 'Neighbours move together in drifting eddies, like smoke and flames. Different from Wiggle, where every copy is on its own.',
  params: [
    num('amount', 'How much', 0.6, 0, 4, 0.01),
    num('size', 'Size of the eddies', 1.5, 0.2, 8, 0.05, { hint: 'Big numbers make big, slow swirls' }),
    num('speed', 'Speed', 0.6, 0, 4, 0.01),
    select('axes', 'Pushes', 'xyz', [['xyz', 'Every way'], ['xy', 'Left/right and up/down'], ['xz', 'Along the floor'], ['y', 'Up and down only']]),
  ],
  apply(st, rt, env) {
    const a = rt.n('amount', env), f = 1 / Math.max(0.05, rt.n('size', env)), tt = env.t * rt.n('speed', env), ax = rt.s('axes');
    const x = st.x * f, y = st.y * f, z = st.z * f;
    const field = (o: number) => noise3(x + o, y + o * 0.7, z + tt) + 0.5 * noise3(x * 2 + o + 9.1, y * 2 + o, z * 2 + tt * 1.7);
    if (ax !== 'y') st.x += a * field(11.3);
    if (ax !== 'xz') st.y += a * field(47.7);
    if (ax === 'xyz' || ax === 'xz') st.z += a * field(83.1);
  },
});
add({
  id: 'aim', name: 'Lean outward', icon: '🧭', group: 'move',
  desc: 'Point every copy away from the middle, like crystals bursting out of the ground. Put it first in the list.',
  params: [
    num('lean', 'Lean', 25, 0, 90, 1, { unit: '°', hint: 'How far each copy tips outward (floor only)', showIf: { key: 'axis', in: ['y'] } }),
    select('axis', 'Stands on', 'y', [['y', '🟫 the floor (points up, leans out)'], ['z', '🖼 the wall (points away from the middle)']]),
  ],
  apply(st, rt, env) {
    if (rt.s('axis') === 'z') { st.rx = 0; st.ry = 0; st.rz = Math.atan2(st.y, st.x) - Math.PI / 2; return; }
    // yaw to face away from the middle, then tip over by `lean`; written as the x-y-z turns the renderer uses
    const psi = -Math.atan2(st.z, st.x), th = rt.n('lean', env) * D2R;
    const c = Math.cos(psi), s = Math.sin(psi), ca = Math.cos(-th), sa = Math.sin(-th);
    const m11 = c * ca, m12 = -c * sa, m13 = s, m23 = 0, m33 = c, m22 = ca, m32 = s * sa;
    st.ry = Math.asin(Math.max(-1, Math.min(1, m13)));
    if (Math.abs(m13) < 0.9999999) { st.rx = Math.atan2(-m23, m33); st.rz = Math.atan2(-m12, m11); }
    else { st.rx = Math.atan2(m32, m22); st.rz = 0; }
  },
});
add({
  id: 'wiggle', name: 'Wiggle', icon: '〰', group: 'move',
  desc: 'Smooth random wobble.',
  params: [
    num('amount', 'How far', 0.4, 0, 5),
    num('speed', 'How fast', 1.5, 0, 12),
    select('axes', 'Directions', 'xyz', [['xyz', 'Everywhere'], ['xy', 'Flat (x, y)'], ['x', 'Sideways'], ['y', 'Up and down'], ['z', 'Near and far']]),
  ],
  apply(st, rt, env) {
    const a = rt.n('amount', env), s = rt.n('speed', env) * env.t, ax = rt.s('axes');
    const k = env.r1 * 100;
    if (ax.includes('x')) st.x += a * noise3(s, k, 1.3);
    if (ax.includes('y')) st.y += a * noise3(s, k, 7.7);
    if (ax.includes('z')) st.z += a * noise3(s, k, 13.1);
  },
});
add({
  id: 'bounce', name: 'Bounce', icon: '🏀', group: 'move',
  desc: 'Hop up and down, squashing on landing.',
  params: [
    num('height', 'Height', 1.2, 0, 8),
    num('speed', 'Hops per second', 1, 0.1, 6),
    num('squash', 'Squish', 0.25, 0, 0.8),
    num('offset', 'Stagger copies', 0.1, 0, 1),
  ],
  apply(st, rt, env) {
    const ph = rt.n('speed', env) * env.t + rt.n('offset', env) * env.i * 0.5;
    const h = Math.abs(Math.sin(ph * Math.PI));
    st.y += rt.n('height', env) * h;
    const sq = rt.n('squash', env) * (1 - h) ** 6;
    st.sy *= 1 - sq;
    st.sx *= 1 + sq * 0.7;
  },
});
add({
  id: 'spin', name: 'Spin', icon: '🌀', group: 'move',
  desc: 'Turn around and around.',
  params: [num('speed', 'Turns per second', 0.5, -5, 5), select('axis', 'Spin around', 'z', AXIS), num('offset', 'Stagger copies', 0, -1, 1)],
  apply(st, rt, env) {
    const a = TAU * (rt.n('speed', env) * env.t + rt.n('offset', env) * env.u);
    const ax = rt.s('axis');
    if (ax === 'x') st.rx += a; else if (ax === 'y') st.ry += a; else st.rz += a;
  },
});
add({
  id: 'pulse', name: 'Pulse', icon: '💓', group: 'move',
  desc: 'Grow and shrink like a heartbeat.',
  params: [num('amount', 'How much', 0.3, 0, 1.5), num('speed', 'Beats per second', 1.2, 0.1, 8), num('offset', 'Stagger copies', 0, -1, 1)],
  apply(st, rt, env) {
    const k = 1 + rt.n('amount', env) * Math.sin(TAU * (rt.n('speed', env) * env.t + rt.n('offset', env) * env.u));
    st.sx *= k; st.sy *= k; st.sz *= k;
  },
});
add({
  id: 'ripple', name: 'Ripple', icon: '🌊', group: 'move',
  desc: 'A wave that travels through all the copies.',
  params: [
    num('amp', 'Wave height', 0.8, 0, 6),
    num('waves', 'How many waves', 1.5, 0.1, 12),
    num('speed', 'Wave speed', 0.6, -4, 4),
    select('target', 'Wave moves', 'y', [['y', 'Up / down'], ['x', 'Left / right'], ['z', 'Near / far'], ['size', 'Size'], ['spin', 'Turning'], ['glow', 'Brightness']]),
  ],
  apply(st, rt, env) {
    const w = Math.sin(TAU * (rt.n('waves', env) * env.u - rt.n('speed', env) * env.t)) * rt.n('amp', env);
    switch (rt.s('target')) {
      case 'x': st.x += w; break;
      case 'z': st.z += w; break;
      case 'size': { const k = Math.max(0.02, 1 + w); st.sx *= k; st.sy *= k; st.sz *= k; break; }
      case 'spin': st.rz += w; break;
      case 'glow': st.glow *= Math.max(0, 1 + w); break;
      default: st.y += w;
    }
  },
});
add({
  id: 'pull', name: 'Pull', icon: '🧲', group: 'move',
  desc: 'Suck everything toward a point (or push it away with a negative number).',
  params: [num('amount', 'Pull strength', 0.5, -2, 1), num('x', 'Point x', 0, -8, 8), num('y', 'Point y', 0, -8, 8), num('z', 'Point z', 0, -8, 8)],
  apply(st, rt, env) {
    const k = rt.n('amount', env);
    st.x += (rt.n('x', env) - st.x) * k; st.y += (rt.n('y', env) - st.y) * k; st.z += (rt.n('z', env) - st.z) * k;
  },
});
add({
  id: 'scatter', name: 'Scatter', icon: '🎲', group: 'move',
  desc: 'Give every copy its own random nudge.',
  params: [num('amount', 'How far', 1, 0, 8), select('axes', 'Directions', 'xyz', [['xyz', 'Everywhere'], ['xy', 'Flat (x, y)'], ['xz', 'Floor (x, z)']]), num('shake', 'Jitter speed', 0, 0, 20)],
  apply(st, rt, env) {
    const a = rt.n('amount', env), ax = rt.s('axes'), sh = rt.n('shake', env);
    const j = sh ? noise3(env.t * sh, env.r1 * 50) * 0.3 : 0;
    st.x += (env.r1 * 2 - 1 + j) * a;
    if (ax !== 'xz') st.y += (env.r2 * 2 - 1 + j) * a;
    if (ax !== 'xy') st.z += (env.r3 * 2 - 1 + j) * a;
  },
});

// ------------------------------------------------------------- looks

add({
  id: 'grow', name: 'Grow / Shrink', icon: '🌱', group: 'look',
  desc: 'Change size over a particle’s life or over time.',
  params: [
    num('from', 'Start size', 0, 0, 4), num('to', 'End size', 1, 0, 4),
    select('by', 'Measured by', 'life', [['life', 'Particle life'], ['time', 'Time (seconds)']]),
    num('duration', 'Takes', 1, 0.1, 10, 0.05, { anim: false, unit: 's', showIf: { key: 'by', in: ['time'] } }),
    select('ease', 'Feel', 'out', EASE),
  ],
  apply(st, rt, env) {
    const p = rt.s('by') === 'life' ? env.life : env.t / Math.max(0.05, rt.n('duration', env));
    const k = rt.n('from', env) + (rt.n('to', env) - rt.n('from', env)) * ease(rt.s('ease'), p);
    st.sx *= k; st.sy *= k; st.sz *= k;
  },
});
add({
  id: 'stretch', name: 'Stretch', icon: '↔', group: 'look',
  desc: 'Make a copy long, wide or flat. Great for beams, blades, shards and slabs.',
  params: [
    num('x', 'Width', 1, 0.02, 20, 0.01), num('y', 'Height', 1, 0.02, 20, 0.01), num('z', 'Depth', 1, 0.02, 20, 0.01),
    num('vary', 'Different for each copy', 0, 0, 1, 0.01, { hint: 'Some copies get taller than others' }),
  ],
  apply(st, rt, env) {
    st.sx *= rt.n('x', env); st.sz *= rt.n('z', env);
    st.sy *= rt.n('y', env) * Math.max(0.05, 1 + rt.n('vary', env) * (env.r1 * 2 - 1));
  },
});
add({
  id: 'shockwave', name: 'Shockwave', icon: '💥', group: 'look',
  desc: 'Grow big and fade away once, like a ring of force. Try it on a Ring, Disc or Dome.',
  params: [
    num('from', 'Start size', 0.1, 0, 10, 0.01), num('to', 'End size', 3, 0, 20, 0.01),
    num('duration', 'Takes', 1.2, 0.1, 10, 0.05, { anim: false, unit: 's' }),
    select('ease', 'Feel', 'out', EASE),
    num('fade', 'Fade away', 0.8, 0, 1, 0.01, { hint: 'How much of the end is spent fading' }),
    num('repeat', 'Again every', 0, 0, 20, 0.05, { anim: false, unit: 's', hint: '0 = only once' }),
  ],
  apply(st, rt, env) {
    const rep = rt.n('repeat', env), dur = Math.max(0.05, rt.n('duration', env));
    let tt = env.t;
    if (rep > 0.05) tt = ((tt % rep) + rep) % rep;
    const p = clamp01(tt / dur);
    const k = rt.n('from', env) + (rt.n('to', env) - rt.n('from', env)) * ease(rt.s('ease'), p);
    st.sx *= k; st.sy *= k; st.sz *= k;
    const f = rt.n('fade', env);
    if (f > 0.001) st.a *= 1 - smooth(clamp01((p - (1 - f)) / f));
    if (rep <= 0.05 && tt > dur) st.a = 0;
  },
});
add({
  id: 'fade', name: 'Fade', icon: '🌫', group: 'look',
  desc: 'Fade in and out.',
  params: [num('in', 'Fade in', 0.1, 0, 1, 0.01, { hint: 'share of life' }), num('out', 'Fade out', 0.5, 0, 1, 0.01)],
  apply(st, rt, env) {
    const i = rt.n('in', env), o = rt.n('out', env);
    let k = 1;
    if (i > 0) k *= clamp01(env.life / i);
    if (o > 0) k *= clamp01((1 - env.life) / o);
    st.a *= k;
  },
});
add({
  id: 'colorize', name: 'Color change', icon: '🎨', group: 'look',
  desc: 'Blend from one color to another.',
  params: [
    color('from', 'From', '#ffffff'), color('to', 'To', '#ff3d6e'),
    select('by', 'Measured by', 'life', [['life', 'Particle life'], ['index', 'Copy number'], ['time', 'Time (back & forth)']]),
    num('speed', 'Speed', 0.5, 0.05, 4, 0.01, { showIf: { key: 'by', in: ['time'] } }),
  ],
  apply(st, rt, env) {
    const by = rt.s('by');
    const k = by === 'life' ? env.life : by === 'index' ? env.u : 0.5 - 0.5 * Math.cos(TAU * rt.n('speed', env) * env.t);
    const a = rt.c('from'), b = rt.c('to');
    st.r = a[0] + (b[0] - a[0]) * k; st.g = a[1] + (b[1] - a[1]) * k; st.b = a[2] + (b[2] - a[2]) * k;
  },
});
add({
  id: 'rainbow', name: 'Rainbow', icon: '🌈', group: 'look',
  desc: 'Cycle through every color.',
  params: [num('speed', 'Cycles per second', 0.25, -3, 3), num('spread', 'Spread over copies', 1, -4, 4), num('sat', 'Vividness', 0.9, 0, 1), num('light', 'Lightness', 0.6, 0.2, 0.9)],
  apply(st, rt, env) {
    const [r, g, b] = hsl2rgb(rt.n('speed', env) * env.t + rt.n('spread', env) * env.u, rt.n('sat', env), rt.n('light', env));
    st.r = r; st.g = g; st.b = b;
  },
});
add({
  id: 'twinkle', name: 'Twinkle', icon: '🌟', group: 'look',
  desc: 'Flicker the brightness randomly.',
  params: [num('amount', 'How much', 0.7, 0, 1), num('speed', 'How fast', 6, 0.5, 30)],
  apply(st, rt, env) {
    const w = 0.5 + 0.5 * noise3(env.t * rt.n('speed', env), env.r1 * 100);
    st.a *= 1 - rt.n('amount', env) * (1 - w);
    st.glow *= 1 - 0.5 * rt.n('amount', env) * (1 - w);
  },
});

// ------------------------------------------------------------- math

add({
  id: 'formula', name: 'Formula', icon: 'ƒ', group: 'math',
  desc: 'Write the movement yourself! Each box is added to the copy. Try  sin(t*3)  or  u*2 - 1',
  params: [
    text('fx', 'Move x by', 'sin(t*2 + u*tau) * 0.5', { hint: 'variables: t i n u age life r1 r2 r3 x y z' }),
    text('fy', 'Move y by', '0'),
    text('fz', 'Move z by', '0'),
    text('fs', 'Size × (blank = 1)', ''),
    text('fr', 'Turn by (degrees)', ''),
    text('fh', 'Hue shift 0–1', ''),
  ],
  apply(st, rt, env) {
    env.x = st.x; env.y = st.y; env.z = st.z;
    const f = (k: string) => { const s = rt.s(k); return s ? compile(s) : null; };
    const fx = f('fx'), fy = f('fy'), fz = f('fz'), fs = f('fs'), fr = f('fr'), fh = f('fh');
    if (fx) st.x += fx.fn(env);
    if (fy) st.y += fy.fn(env);
    if (fz) st.z += fz.fn(env);
    if (fs) { const k = fs.fn(env); st.sx *= k; st.sy *= k; st.sz *= k; }
    if (fr) st.rz += fr.fn(env) * D2R;
    if (fh) { const [h, s, l] = rgb2hsl(st.r, st.g, st.b); const [r, g, b] = hsl2rgb(h + fh.fn(env), s, l); st.r = r; st.g = g; st.b = b; }
  },
});

export const POWER_GROUPS: { id: PowerDef['group']; label: string; icon: string }[] = [
  { id: 'move', label: 'Movement', icon: '🏃' },
  { id: 'look', label: 'Looks', icon: '🎨' },
  { id: 'time', label: 'Time', icon: '⏳' },
  { id: 'math', label: 'Math', icon: 'ƒ' },
];

// ------------------------------------------------------------- extension packs

const packPowerIds = new Set<string>();

/** A pack power is just formulas plus its own knobs, so it is as safe as any other formula. */
export function syncPackPowers(packs: Pack[]): void {
  for (const id of packPowerIds) delete POWERS[id];
  packPowerIds.clear();
  for (const pk of packs) {
    for (const pw of pk.powers ?? []) {
      const id = `${pk.id}.${pw.id}`;
      const knobs = (pw.params ?? []).map((k) => k.key);
      const params: ParamSpec[] = (pw.params ?? []).map((k) => num(k.key, k.label, k.default, k.min, k.max, k.step ?? 0.01));
      const cs = {
        dx: pw.dx ? compile(pw.dx, knobs) : null, dy: pw.dy ? compile(pw.dy, knobs) : null, dz: pw.dz ? compile(pw.dz, knobs) : null,
        ds: pw.ds ? compile(pw.ds, knobs) : null, drot: pw.drot ? compile(pw.drot, knobs) : null,
      };
      POWERS[id] = {
        id, name: pw.name, icon: pw.icon ?? '🧩', group: 'math', desc: pw.desc ?? `From the ${pk.name} pack`, params,
        apply(st, rt, env) {
          const e: Env = { ...env, x: st.x, y: st.y, z: st.z };
          for (const k of knobs) e[k] = rt.n(k, env);
          if (cs.dx) st.x += cs.dx.fn(e);
          if (cs.dy) st.y += cs.dy.fn(e);
          if (cs.dz) st.z += cs.dz.fn(e);
          if (cs.ds) { const k = cs.ds.fn(e); st.sx *= k; st.sy *= k; st.sz *= k; }
          if (cs.drot) st.rz += cs.drot.fn(e) * D2R;
        },
      };
      packPowerIds.add(id);
    }
  }
}

export { ease, bool, int };
