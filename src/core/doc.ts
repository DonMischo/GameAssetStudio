import { LAYER_PARAMS, SHAPES, SPAWNS, shapeParams, syncPackShapes } from './catalog';
import type { ParamSpec } from './catalog';
import { cleanGradient, normalizeHex } from './color';
import { FILTERS } from './filters';
import { compile } from './expr';
import { POWERS, syncPackPowers } from './powers';
import { specDefaults } from './engine';
import { LIMITS } from './types';
import type { Anim, Doc, FilterInst, Layer, Pack, ParamValue, PowerInst, Stage } from './types';

let counter = 0;
export function uid(prefix = 'n'): string {
  counter++;
  return `${prefix}${Date.now().toString(36).slice(-4)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function defaultStage(): Stage {
  return { view: '2d', bg: '#0b0820', bg2: '#1b1450', loop: 4, grid: 'none', seed: 7, filters: [] };
}

export function newDoc(name = 'My spell'): Doc {
  return { v: 1, name, stage: defaultStage(), layers: [], packs: [], assets: {} };
}

export function newLayer(shape = 'circle', spawnMode = 'one', name?: string): Layer {
  const sd = SPAWNS[spawnMode] ?? SPAWNS.one;
  return {
    id: uid('L'),
    name: name ?? (SHAPES[shape]?.name ?? 'Layer'),
    visible: true,
    shape,
    params: { ...specDefaults([...LAYER_PARAMS, ...shapeParams(shape)]) },
    spawn: { mode: sd.id, params: specDefaults(sd.params) },
    powers: [],
  };
}

export function newPower(type: string, params?: Record<string, ParamValue>): PowerInst {
  const def = POWERS[type];
  return { id: uid('P'), type, on: true, params: { ...specDefaults(def?.params ?? []), ...(params ?? {}) } };
}

export function newFilter(type: string, params?: Record<string, ParamValue>): FilterInst {
  const def = FILTERS[type];
  return { id: uid('F'), type, on: true, params: { ...specDefaults(def?.params ?? []), ...(params ?? {}) } };
}

// ---------------------------------------------------------------- validation

const fin = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d);

export function cleanAnim(spec: ParamSpec, v: unknown): Anim | undefined {
  const lo = spec.min ?? -1e4, hi = spec.max ?? 1e4;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return undefined;
    const c = Math.min(hi, Math.max(lo, v));
    return spec.type === 'int' ? Math.round(c) : c;
  }
  if (!spec.anim || typeof v !== 'object' || v === null) return undefined;
  const o = v as Record<string, unknown>;
  if (o.kind === 'wave') {
    const shape = ['sin', 'tri', 'saw', 'square', 'bounce'].includes(o.shape as string) ? (o.shape as any) : 'sin';
    return { kind: 'wave', base: fin(o.base, 0), amp: fin(o.amp, 0), speed: fin(o.speed, 1), phase: fin(o.phase, 0), shape };
  }
  if (o.kind === 'expr' && typeof o.src === 'string' && o.src.length <= 400) return { kind: 'expr', src: o.src };
  if (o.kind === 'curve' && Array.isArray(o.pts)) {
    const pts: [number, number][] = [];
    for (const p of o.pts.slice(0, LIMITS.curvePoints)) {
      if (Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number') pts.push([Math.min(1, Math.max(0, p[0])), Math.min(1, Math.max(0, p[1]))]);
    }
    if (pts.length < 2) return undefined;
    pts.sort((a, b) => a[0] - b[0]);
    return { kind: 'curve', pts, from: fin(o.from, lo), to: fin(o.to, hi), period: Math.max(0.1, fin(o.period, 2)), loop: o.loop !== false };
  }
  return undefined;
}

export function cleanParam(spec: ParamSpec, v: unknown): ParamValue {
  switch (spec.type) {
    case 'num':
    case 'int': return cleanAnim(spec, v) ?? spec.default;
    case 'color': return normalizeHex(v) ?? (spec.gradient ? cleanGradient(v) : null) ?? spec.default;
    case 'select': return typeof v === 'string' && spec.options?.some((o) => o.value === v) ? v : spec.default;
    case 'bool': return typeof v === 'boolean' ? v : spec.default;
    case 'text': return typeof v === 'string' ? v.slice(0, 400) : spec.default;
  }
}

function cleanBag(specs: ParamSpec[], raw: unknown): Record<string, ParamValue> {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const out: Record<string, ParamValue> = {};
  for (const s of specs) out[s.key] = Object.prototype.hasOwnProperty.call(o, s.key) ? cleanParam(s, o[s.key]) : s.default;
  return out;
}

const idOk = (s: unknown, fallback: string) => (typeof s === 'string' && /^[A-Za-z0-9_.-]{1,24}$/.test(s) ? s : fallback);
const str = (s: unknown, d: string, max = 60) => (typeof s === 'string' ? s.slice(0, max) : d);

function cleanPack(raw: any): Pack | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = idOk(raw.id, '');
  if (!id || id.includes('.')) return null;
  const pack: Pack = { id, name: str(raw.name, id), shapes: [], powers: [] };
  for (const s of Array.isArray(raw.shapes) ? raw.shapes.slice(0, 12) : []) {
    const sid = idOk(s?.id, '');
    if (!sid || sid.includes('.') || typeof s.polar !== 'string' || !compile(s.polar, ['a']).ok) continue;
    pack.shapes!.push({ id: sid, name: str(s.name, sid), icon: str(s.icon, '🧩', 4), polar: s.polar.slice(0, 400) });
  }
  for (const p of Array.isArray(raw.powers) ? raw.powers.slice(0, 12) : []) {
    const pid = idOk(p?.id, '');
    if (!pid || pid.includes('.')) continue;
    const params = (Array.isArray(p.params) ? p.params.slice(0, 6) : [])
      .map((k: any) => ({ key: idOk(k?.key, ''), label: str(k?.label, 'Knob'), min: fin(k?.min, 0), max: fin(k?.max, 1), step: fin(k?.step, 0.01), default: fin(k?.default, 0) }))
      .filter((k: any) => k.key);
    const knobs = params.map((k: any) => k.key);
    const f = (x: unknown) => (typeof x === 'string' && x.trim() && compile(x, knobs).ok ? x.slice(0, 400) : undefined);
    pack.powers!.push({ id: pid, name: str(p.name, pid), icon: str(p.icon, '🧩', 4), desc: str(p.desc, '', 120), params, dx: f(p.dx), dy: f(p.dy), dz: f(p.dz), ds: f(p.ds), drot: f(p.drot) });
  }
  return pack;
}

const ASSET_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/]+={0,2}$/;

/** Pixel size read straight from the file header (no decoding), or null if unreadable. */
export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  const u16 = (i: number) => (b[i] << 8) | b[i + 1];
  const l16 = (i: number) => b[i] | (b[i + 1] << 8);
  const l24 = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  const tag = (i: number, t: string) => b.length >= i + t.length && [...t].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b.length > 24 && b[0] === 0x89 && tag(1, 'PNG') && tag(12, 'IHDR')) {
    return { w: ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0, h: ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0 };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: u16(i + 5), w: u16(i + 7) };
      i += 2 + u16(i + 2);
    }
    return null;
  }
  if (b.length > 30 && tag(0, 'RIFF') && tag(8, 'WEBP')) {
    if (tag(12, 'VP8X')) return { w: l24(24) + 1, h: l24(27) + 1 };
    if (tag(12, 'VP8L') && b[20] === 0x2f) { const v = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0; return { w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1 }; }
    if (tag(12, 'VP8 ')) return { w: l16(26) & 0x3fff, h: l16(28) & 0x3fff };
  }
  return null;
}

/** A picture is only accepted as a small, real raster image (never SVG, never a URL, never a pixel bomb). */
export function validAsset(data: unknown): data is string {
  if (typeof data !== 'string' || data.length > LIMITS.assetBytes || !ASSET_RE.test(data)) return false;
  try {
    const bin = atob(data.slice(data.indexOf(',') + 1));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const size = imageSize(bytes);
    return !!size && size.w >= 1 && size.h >= 1 && size.w <= LIMITS.assetPixels && size.h <= LIMITS.assetPixels;
  } catch { return false; }
}

function cleanAssets(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof raw !== 'object' || raw === null) return out;
  let total = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= LIMITS.assets) break;
    if (!/^[A-Za-z0-9_-]{1,24}$/.test(k) || !validAsset(v)) continue;
    if (total + v.length > LIMITS.assetsTotal) continue;
    total += v.length; out[k] = v;
  }
  return out;
}

/** Turn anything (a spell code, an AI's JSON, a hacked file) into a safe Doc. */
export function sanitizeDoc(raw: unknown): Doc {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as any;
  const packs: Pack[] = (Array.isArray(r.packs) ? r.packs.slice(0, LIMITS.packs) : []).map(cleanPack).filter(Boolean) as Pack[];
  syncPackShapes(packs);
  syncPackPowers(packs);

  const s = (typeof r.stage === 'object' && r.stage ? r.stage : {}) as any;
  const d = defaultStage();
  const hex = (x: unknown, def: string) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x.toLowerCase() : def);
  const stage: Stage = {
    view: ['2d', 'iso', '3d'].includes(s.view) ? s.view : d.view,
    bg: hex(s.bg, d.bg), bg2: hex(s.bg2, d.bg2),
    loop: Math.min(30, Math.max(0, fin(s.loop, d.loop))),
    grid: ['none', 'floor', 'wall', 'both'].includes(s.grid) ? s.grid : 'none',
    seed: Math.round(fin(s.seed, d.seed)),
    filters: (Array.isArray(s.filters) ? s.filters.slice(0, LIMITS.filters) : [])
      .filter((f: any) => f && FILTERS[f.type])
      .map((f: any): FilterInst => ({ id: idOk(f.id, uid('F')), type: f.type, on: f.on !== false, params: cleanBag(FILTERS[f.type].params, f.params) })),
  };

  const layers: Layer[] = (Array.isArray(r.layers) ? r.layers.slice(0, LIMITS.layers) : []).map((l: any): Layer => {
    const shape = typeof l?.shape === 'string' && SHAPES[l.shape] ? l.shape : 'circle';
    const mode = typeof l?.spawn?.mode === 'string' && SPAWNS[l.spawn.mode] ? l.spawn.mode : 'one';
    return {
      id: idOk(l?.id, uid('L')),
      name: str(l?.name, SHAPES[shape].name),
      visible: l?.visible !== false,
      shape,
      params: cleanBag([...LAYER_PARAMS, ...shapeParams(shape)], l?.params),
      spawn: { mode, params: cleanBag(SPAWNS[mode].params, l?.spawn?.params) },
      powers: (Array.isArray(l?.powers) ? l.powers.slice(0, LIMITS.powers) : [])
        .filter((p: any) => p && POWERS[p.type])
        .map((p: any): PowerInst => ({ id: idOk(p.id, uid('P')), type: p.type, on: p.on !== false, params: cleanBag(POWERS[p.type].params, p.params) })),
    };
  });
  // make ids unique
  const seen = new Set<string>();
  for (const l of layers) { if (seen.has(l.id)) l.id = uid('L'); seen.add(l.id); for (const p of l.powers) { if (seen.has(p.id)) p.id = uid('P'); seen.add(p.id); } }
  for (const f of stage.filters) { if (seen.has(f.id)) f.id = uid('F'); seen.add(f.id); }

  return { v: 1, name: str(r.name, 'My spell'), stage, layers, packs, assets: cleanAssets(r.assets) };
}

export function layerSpecs(layer: Layer): ParamSpec[] {
  return [...LAYER_PARAMS, ...shapeParams(layer.shape)];
}
