// The heart of WonderVFX: a layer at time t -> a pile of instances.
// Pure function of (document, t). No state, no DOM, no WebGL — so scrubbing,
// export, tests and the MCP server all agree on what a frame looks like.

import { evalAnim, isAnim } from './anim';
import { LAYER_PARAMS, SHAPES, SPAWNS, shapeParams } from './catalog';
import type { ParamSpec } from './catalog';
import type { Env } from './expr';
import { hash01 } from './rng';
import { compileGradient, firstColor, isGradient } from './color';
import type { CompiledGradient, Rgb } from './color';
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
  const grads = new Map<string, CompiledGradient | null>();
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
      if (!c) { const v = val(key); c = hexToRgb(firstColor(v)); colors.set(key, c); }
      return c;
    },
    g(key) {
      if (grads.has(key)) return grads.get(key)!;
      const v = val(key);
      const g = isGradient(v) ? compileGradient(v) : null;
      grads.set(key, g);
      return g;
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

/** Extra context that is not part of the document: which layer this is, and the "different every time" counter. */
export interface EvalOpts { index?: number; variation?: number }

interface V3 { x: number; y: number; z: number }
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth01 = (x: number) => x * x * (3 - 2 * x);

/** Where a bouncing particle is: up to a few bounces on a floor, gravity only. */
function bounceY(y0: number, v0: number, g: number, floor: number, e: number, age: number): number {
  let pos = Math.max(y0, floor), vel = v0, left = age;
  if (g < 1e-4) return pos + vel * left;
  for (let k = 0; k < 6; k++) {
    const s = (vel + Math.sqrt(Math.max(0, vel * vel + 2 * g * (pos - floor)))) / g; // time until the floor
    if (s >= left) return pos + vel * left - 0.5 * g * left * left;
    left -= s;
    vel = -(vel - g * s) * e;
    pos = floor;
    if (Math.abs(vel) < 0.08) return floor;
  }
  return floor;
}

export function evalLayer(layer: Layer, t: number, stage: Stage, out: LayerBuf, opts: EvalOpts = {}): void {
  const n = layerCount(layer);
  out.count = n;
  if (!layer.visible) { out.count = 0; return; }

  const lrt = makeRT(layer.params, [...LAYER_PARAMS, ...shapeParams(layer.shape)]);

  // timing: this layer has its own clock (starts later, may end early, may fade at both ends)
  const startAt = lrt.n('startAt', env), lasts = lrt.n('lasts', env), soften = lrt.n('soften', env);
  let timeFade = 1;
  if (startAt > 0 || lasts > 0 || soften > 0) {
    const local = t - startAt;
    if (local < 0 || (lasts > 0 && local > lasts)) { out.count = 0; return; }
    if (soften > 1e-3) {
      timeFade = smooth01(clamp01(local / soften));
      if (lasts > 0) timeFade *= smooth01(clamp01((lasts - local) / soften));
    }
    t = local;
  }
  const spawnDef = SPAWNS[layer.spawn.mode] ?? SPAWNS.one;
  const srt = makeRT(layer.spawn.params, spawnDef.params);
  const emitter = !!spawnDef.emitter;
  const burst = layer.spawn.mode === 'burst';
  const base = lrt.c('color');
  const grad = lrt.g('color');
  const gc: Rgb = [1, 1, 1];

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
  const trail = layer.spawn.mode === 'trail' ? { len: srt.n('length', env), taper: clamp01(srt.n('taper', env)), fade: clamp01(srt.n('fade', env)) } : null;
  const plane = layer.spawn.mode !== 'one' && !emitter ? srt.s('plane') : 'wall';
  const mode = layer.spawn.mode;
  const seed = stage.seed | 0;
  const cols = Math.ceil(Math.sqrt(n));

  // the randomizer (only for the fixed layouts, and only when something is switched on)
  const dice = !emitter && mode !== 'one' && mode !== 'trail' ? {
    jitter: Math.max(0, srt.n('jitter', env)), random: clamp01(srt.n('random', env)), every: srt.n('every', env),
    glide: clamp01(srt.n('glide', env)), chance: clamp01(srt.n('chance', env)), live: srt.b('live'),
  } : null;
  const rolling = !!dice && (dice.jitter > 1e-4 || dice.random > 1e-4 || dice.every > 0.05 || dice.chance < 0.9999);
  const salt = seed + 977 * (opts.index ?? 0) + 13;
  const vary = dice?.live ? (opts.variation ?? 0) : 0;
  const PA: V3 = { x: 0, y: 0, z: 0 }, PB: V3 = { x: 0, y: 0, z: 0 };

  /** Where slot `slot` of the layout is (a real number, so random spots can fall between neat ones). */
  const lay = (slot: number, o: V3) => {
    const u = n > 1 ? (mode === 'ring' ? slot / n : slot / (n - 1)) : 0;
    o.x = o.y = o.z = 0;
    switch (mode) {
      case 'ring': {
        const R = srt.n('radius', env), a = u * TAU + Math.PI / 2;
        o.x = Math.cos(a) * R;
        if (plane === 'floor') o.z = Math.sin(a) * R; else o.y = Math.sin(a) * R;
        break;
      }
      case 'line': o.x = (u - 0.5) * srt.n('length', env); break;
      case 'grid': {
        const sp = srt.n('spacing', env), rows = Math.ceil(n / cols), s = Math.floor(slot);
        const cx = (s % cols - (cols - 1) / 2) * sp, cy = (Math.floor(s / cols) - (rows - 1) / 2) * sp;
        o.x = cx; if (plane === 'floor') o.z = cy; else o.y = -cy;
        break;
      }
      case 'sphere': {
        const R = srt.n('radius', env);
        const y = Math.max(-1, Math.min(1, 1 - (2 * (slot + 0.5)) / n)), r = Math.sqrt(Math.max(0, 1 - y * y)), a = slot * GOLDEN;
        o.x = Math.cos(a) * r * R; o.y = y * R; o.z = Math.sin(a) * r * R;
        break;
      }
      case 'helix': case 'tornado': {
        // ribbons climbing a vertical axis; the tornado is narrow at the bottom
        const S = Math.max(1, Math.round(srt.n('strands', env))), per = Math.max(2, Math.ceil(n / S));
        const strand = Math.floor(slot) % S, v = Math.max(0, Math.min(1, (slot - strand) / S / (per - 1)));
        const R = srt.n('radius', env), H = srt.n('height', env), turns = srt.n('turns', env);
        const tip = mode === 'tornado' ? srt.n('tip', env) : 1;
        const rr = mode === 'tornado' ? R * (tip + (1 - tip) * Math.pow(v, 1.6)) : R;
        const a = v * turns * TAU + (strand / S) * TAU;
        o.x = Math.cos(a) * rr; o.z = Math.sin(a) * rr; o.y = (v - 0.5) * H;
        break;
      }
      case 'spiral': {
        const R = srt.n('radius', env), tr = srt.n('turns', env), a = u * tr * TAU, r = R * u;
        o.x = Math.cos(a) * r;
        if (plane === 'floor') o.z = Math.sin(a) * r; else o.y = Math.sin(a) * r;
        break;
      }
      default: break;
    }
  };

  /** One roll of the dice for copy i. Returns 1 if the copy shows up, 0 if not. */
  const roll = (i: number, key: number, o: V3): number => {
    const D = dice!;
    let slot = i;
    if (D.random > 1e-4 && hash01(i, key, salt + 1) < D.random) slot = hash01(i, key, salt + 2) * n;
    lay(slot, o);
    if (D.jitter > 1e-4) {
      o.x += (hash01(i, key, salt + 3) * 2 - 1) * D.jitter;
      o.y += (hash01(i, key, salt + 4) * 2 - 1) * D.jitter;
      o.z += (hash01(i, key, salt + 5) * 2 - 1) * D.jitter;
    }
    return D.chance >= 0.9999 || hash01(i, key, salt + 6) < D.chance ? 1 : 0;
  };

  // which round of the dice we are in, and how far the glide to the next one has got
  let round = 0, glideW = 0;
  if (rolling && dice!.every > 0.05) {
    const ph = t / dice!.every;
    round = Math.floor(ph);
    const f = ph - round;
    if (dice!.glide > 1e-4 && f > 1 - dice!.glide) glideW = smooth01((f - (1 - dice!.glide)) / dice!.glide);
  }
  const keyOf = (r: number) => (r + vary * 4099) | 0;

  // emitter constants (evaluated once; emitter params are not animatable)
  const E = emitter ? {
    life: Math.max(0.05, srt.n('lifetime', env)), speed: srt.n('speed', env), spread: srt.n('spread', env) * D2R,
    angle: srt.n('angle', env) * D2R, gravity: srt.n('gravity', env), drag: srt.n('drag', env),
    wind: srt.n('wind', env), bounce: srt.n('bounce', env), floor: srt.n('floorY', env),
    wild: srt.n('wild', env), area: srt.n('area', env), rest: burst ? Math.max(0, srt.n('rest', env)) : 0,
  } : null;

  for (let i = 0; i < n; i++) {
    env.t = t; env.age = t; env.i = i; env.n = n;
    env.u = n > 1 ? (mode === 'ring' ? i / n : i / (n - 1)) : 0;
    env.life = loopLen ? (t / loopLen) % 1 : 0;
    env.r1 = hash01(i, seed, 11); env.r2 = hash01(i, seed, 23); env.r3 = hash01(i, seed, 37);
    for (const w of warps) w.w(w.rt, env);
    if (trail) { // each copy of a trail lives a little earlier on the same path
      env.t -= env.u * trail.len; env.age -= env.u * trail.len;
      if (loopLen) env.t = ((env.t % loopLen) + loopLen) % loopLen;
    }

    st.x = st.y = st.z = 0; st.rx = st.ry = st.rz = 0; st.sx = st.sy = st.sz = 1;
    st.r = base[0]; st.g = base[1]; st.b = base[2]; st.a = 1; st.glow = 1;
    if (grad) {
      grad.at(grad.by === 'time' ? grad.speed * t : env.u + grad.speed * t, gc);
      st.r = gc[0]; st.g = gc[1]; st.b = gc[2];
    }

    let alive = true;
    let dvis = 1;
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
      st.x = ox + vx * sp * D + 0.5 * E.wind * age * age; st.y = oy + vy * sp * D - 0.5 * E.gravity * age * age; st.z = oz + vz * sp * D;
      if (E.bounce > 0.001) st.y = bounceY(oy, vy * sp, E.gravity, E.floor, E.bounce, age);
    } else if (rolling) {
      dvis = roll(i, keyOf(round), PA);
      if (glideW > 0) {
        const vb = roll(i, keyOf(round + 1), PB);
        PA.x += (PB.x - PA.x) * glideW; PA.y += (PB.y - PA.y) * glideW; PA.z += (PB.z - PA.z) * glideW;
        dvis += (vb - dvis) * glideW;
      }
      st.x = PA.x; st.y = PA.y; st.z = PA.z;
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
        case 'helix': case 'tornado': { lay(i, PA); st.x = PA.x; st.y = PA.y; st.z = PA.z; break; }
        default: break;
      }
    }

    for (const m of motion) m.a(st, m.rt, env);
    if (trail) {
      const k = Math.max(0.02, 1 - trail.taper * env.u);
      st.sx *= k; st.sy *= k; st.sz *= k;
      st.a *= 1 - trail.fade * env.u;
    }

    const k3 = i * 3;
    const size = lrt.n('size', env);
    const alpha = alive ? Math.min(1, Math.max(0, lrt.n('opacity', env) * st.a * timeFade)) : 0;
    const live = alive ? dvis : 0;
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
