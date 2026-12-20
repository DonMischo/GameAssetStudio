// The heart of Sparkwright: a layer at time t -> a pile of instances.
// Pure function of (document, t). No state, no DOM, no WebGL — so scrubbing,
// export, tests and the MCP server all agree on what a frame looks like.

import { evalAnim, isAnim } from './anim';
import { LAYER_PARAMS, SHAPES, SPAWNS, shapeParams } from './catalog';
import type { ParamSpec } from './catalog';
import type { Env } from './expr';
import { hash01 } from './rng';
import { hexToRgb, POWERS, RT, St } from './powers';
import { LIMITS } from './types';
import type { Doc, Layer, ParamValue, Stage } from './types';

const TAU = Math.PI * 2;
const D2R = Math.PI / 180;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export interface LayerBuf {
  count: number;
  pos: Float32Array; // xyz
  rot: Float32Array; // euler radians xyz
  scl: Float32Array; // xyz (already multiplied by size)
  col: Float32Array; // rgb 0..1 (sRGB, display space)
  alpha: Float32Array;
  glow: Float32Array;
}

export function makeBuf(cap = LIMITS.instances): LayerBuf {
  return {
    count: 0,
    pos: new Float32Array(cap * 3), rot: new Float32Array(cap * 3), scl: new Float32Array(cap * 3),
    col: new Float32Array(cap * 3), alpha: new Float32Array(cap), glow: new Float32Array(cap),
  };
}

export function specDefaults(specs: ParamSpec[]): Record<string, ParamValue> {
  const o: Record<string, ParamValue> = {};
  for (const s of specs) o[s.key] = s.default;
  return o;
}

/** Make a runtime accessor for a parameter bag, falling back to spec defaults. */
export function makeRT(params: Record<string, ParamValue>, specs: ParamSpec[]): RT {
  const defs = new Map<string, ParamSpec>();
  for (const s of specs) defs.set(s.key, s);
  const colors = new Map<string, [number, number, number]>();
  const val = (k: string): ParamValue => {
    const v = params[k];
    return v === undefined ? (defs.get(k)?.default ?? 0) : v;
  };
  return {
    n(key, env) {
      const v = val(key);
      if (typeof v === 'number') return v;
      if (typeof v === 'string' || typeof v === 'boolean') return typeof v === 'boolean' ? (v ? 1 : 0) : Number(v) || 0;
      return isAnim(v) ? evalAnim(v, env) : 0;
    },
    s(key) {
      const v = val(key);
      return typeof v === 'string' ? v : String(v);
    },
    c(key) {
      let c = colors.get(key);
      if (!c) { const v = val(key); c = hexToRgb(typeof v === 'string' ? v : '#ffffff'); colors.set(key, c); }
      return c;
    },
    b(key) { return !!val(key); },
  };
}

export function layerCount(layer: Layer): number {
  const sp = SPAWNS[layer.spawn.mode];
  if (!sp || layer.spawn.mode === 'one') return 1;
  const c = layer.spawn.params.count;
  const n = typeof c === 'number' ? Math.round(c) : (sp.params.find((p) => p.key === 'count')?.default as number) ?? 1;
  return Math.max(1, Math.min(LIMITS.instances, n));
}

export function isEmitter(layer: Layer): boolean {
  return !!SPAWNS[layer.spawn.mode]?.emitter;
}

const env: Env = { t: 0, i: 0, n: 1, u: 0, age: 0, life: 0, r1: 0, r2: 0, r3: 0, x: 0, y: 0, z: 0 };
const st: St = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, r: 1, g: 1, b: 1, a: 1, glow: 1 };

export function evalLayer(layer: Layer, t: number, stage: Stage, out: LayerBuf): void {
  const n = layerCount(layer);
  out.count = n;
  if (!layer.visible) { out.count = 0; return; }

  const lrt = makeRT(layer.params, [...LAYER_PARAMS, ...shapeParams(layer.shape)]);
  const spawnDef = SPAWNS[layer.spawn.mode] ?? SPAWNS.one;
  const srt = makeRT(layer.spawn.params, spawnDef.params);
  const emitter = !!spawnDef.emitter;
  const burst = layer.spawn.mode === 'burst';
  const base = lrt.c('color');

  const warps: { rt: RT; w: NonNullable<typeof POWERS[string]['warp']> }[] = [];
  const motion: { rt: RT; a: NonNullable<typeof POWERS[string]['apply']> }[] = [];
  for (const p of layer.powers) {
    if (!p.on) continue;
    const def = POWERS[p.type];
    if (!def) continue;
    const rt = makeRT(p.params, def.params);
    if (def.warp) warps.push({ rt, w: def.warp });
    if (def.apply) motion.push({ rt, a: def.apply });
  }

  const loopLen = stage.loop > 0 ? stage.loop : 0;
  const plane = layer.spawn.mode !== 'one' && !emitter ? srt.s('plane') : 'wall';
  const mode = layer.spawn.mode;
  const seed = stage.seed | 0;
  const cols = Math.ceil(Math.sqrt(n));

  // emitter constants (evaluated once; emitter params are not animatable)
  const E = emitter ? {
    life: Math.max(0.05, srt.n('lifetime', env)), speed: srt.n('speed', env), spread: srt.n('spread', env) * D2R,
    angle: srt.n('angle', env) * D2R, gravity: srt.n('gravity', env), drag: srt.n('drag', env),
    wild: srt.n('wild', env), area: srt.n('area', env), rest: burst ? Math.max(0, srt.n('rest', env)) : 0,
  } : null;

  for (let i = 0; i < n; i++) {
    env.t = t; env.age = t; env.i = i; env.n = n;
    env.u = n > 1 ? (mode === 'ring' ? i / n : i / (n - 1)) : 0;
    env.life = loopLen ? (t / loopLen) % 1 : 0;
    env.r1 = hash01(i, seed, 11); env.r2 = hash01(i, seed, 23); env.r3 = hash01(i, seed, 37);
    for (const w of warps) w.w(w.rt, env);

    st.x = st.y = st.z = 0; st.rx = st.ry = st.rz = 0; st.sx = st.sy = st.sz = 1;
    st.r = base[0]; st.g = base[1]; st.b = base[2]; st.a = 1; st.glow = 1;

    let alive = true;
    if (E) {
      const tt = env.t;
      let age: number, cycle: number;
      if (burst) {
        const P = E.life + E.rest;
        cycle = Math.floor(tt / P); age = tt - cycle * P;
        if (age > E.life) alive = false;
      } else {
        const s = tt + (i / n) * E.life;
        cycle = Math.floor(s / E.life); age = s - cycle * E.life;
      }
      const hi = hash01(i, cycle, seed + 101);
      const h1 = hash01(i, cycle, seed + 211), h2 = hash01(i, cycle, seed + 307), h3 = hash01(i, cycle, seed + 401);
      env.r1 = hi; env.r2 = h1; env.r3 = h2;
      env.age = age; env.life = Math.min(1, Math.max(0, age / E.life));
      // direction in a cone around the aim angle
      const th = E.spread * Math.sqrt(h1) * (burst ? 1 : 1);
      const ph = h2 * TAU;
      const dx = Math.cos(E.angle), dy = Math.sin(E.angle);
      const cT = Math.cos(th), sT = Math.sin(th);
      const px = -dy, py = dx; // perpendicular in xy
      const vx = dx * cT + px * Math.cos(ph) * sT, vy = dy * cT + py * Math.cos(ph) * sT, vz = Math.sin(ph) * sT;
      const sp = E.speed * (1 + E.wild * (h3 * 2 - 1) * 0.6);
      const D = E.drag > 1e-4 ? (1 - Math.exp(-E.drag * age)) / E.drag : age;
      let ox = 0, oy = 0, oz = 0;
      if (E.area > 0) {
        const r = E.area * Math.cbrt(hash01(i, cycle, seed + 503));
        const a1 = hash01(i, cycle, seed + 601) * TAU, a2 = Math.acos(2 * hash01(i, cycle, seed + 701) - 1);
        ox = r * Math.sin(a2) * Math.cos(a1); oy = r * Math.cos(a2); oz = r * Math.sin(a2) * Math.sin(a1);
      }
      st.x = ox + vx * sp * D; st.y = oy + vy * sp * D - 0.5 * E.gravity * age * age; st.z = oz + vz * sp * D;
    } else {
      switch (mode) {
        case 'ring': {
          const R = srt.n('radius', env), a = env.u * TAU + Math.PI / 2;
          st.x = Math.cos(a) * R;
          if (plane === 'floor') st.z = Math.sin(a) * R; else st.y = Math.sin(a) * R;
          break;
        }
        case 'line': {
          const L = srt.n('length', env), x = (env.u - 0.5) * L;
          st.x = x; break;
        }
        case 'grid': {
          const sp = srt.n('spacing', env), rows = Math.ceil(n / cols);
          const cx = (i % cols - (cols - 1) / 2) * sp, cy = (Math.floor(i / cols) - (rows - 1) / 2) * sp;
          st.x = cx; if (plane === 'floor') st.z = cy; else st.y = -cy;
          break;
        }
        case 'sphere': {
          const R = srt.n('radius', env);
          const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * GOLDEN;
          st.x = Math.cos(a) * r * R; st.y = y * R; st.z = Math.sin(a) * r * R;
          break;
        }
        case 'spiral': {
          const R = srt.n('radius', env), tr = srt.n('turns', env), a = env.u * tr * TAU, r = R * env.u;
          st.x = Math.cos(a) * r;
          if (plane === 'floor') st.z = Math.sin(a) * r; else st.y = Math.sin(a) * r;
          break;
        }
        default: break;
      }
    }

    for (const m of motion) m.a(st, m.rt, env);

    const k3 = i * 3;
    const size = lrt.n('size', env);
    const alpha = alive ? Math.min(1, Math.max(0, lrt.n('opacity', env) * st.a)) : 0;
    const live = alive ? 1 : 0;
    out.pos[k3] = st.x + lrt.n('x', env); out.pos[k3 + 1] = st.y + lrt.n('y', env); out.pos[k3 + 2] = st.z + lrt.n('z', env);
    out.rot[k3] = st.rx; out.rot[k3 + 1] = st.ry; out.rot[k3 + 2] = st.rz + lrt.n('turn', env) * D2R;
    out.scl[k3] = size * st.sx * live; out.scl[k3 + 1] = size * st.sy * live; out.scl[k3 + 2] = size * st.sz * live;
    out.col[k3] = st.r; out.col[k3 + 1] = st.g; out.col[k3 + 2] = st.b;
    out.alpha[i] = alpha;
    out.glow[i] = lrt.n('intensity', env) * st.glow;
  }
}

export interface Probe { layer: string; count: number; bbox: [number, number, number, number, number, number]; visible: number }

/** Summarise a frame without rendering: handy for tests, MCP, and "is anything on screen?" checks. */
export function probeDoc(doc: Doc, t: number): Probe[] {
  const buf = makeBuf();
  return doc.layers.map((layer) => {
    evalLayer(layer, t, doc.stage, buf);
    let minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity, vis = 0;
    for (let i = 0; i < buf.count; i++) {
      if (buf.alpha[i] <= 0.001 || buf.scl[i * 3] <= 0) continue;
      vis++;
      const x = buf.pos[i * 3], y = buf.pos[i * 3 + 1], z = buf.pos[i * 3 + 2];
      minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); minz = Math.min(minz, z); maxz = Math.max(maxz, z);
    }
    if (!vis) { minx = miny = minz = maxx = maxy = maxz = 0; }
    const r = (v: number) => Math.round(v * 100) / 100;
    return { layer: layer.name, count: buf.count, visible: vis, bbox: [r(minx), r(miny), r(minz), r(maxx), r(maxy), r(maxz)] as Probe['bbox'] };
  });
}

export { SHAPES };
