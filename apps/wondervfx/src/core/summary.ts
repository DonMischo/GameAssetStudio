// Compact, human-and-AI-readable views of a spell: a short summary (one line per
// layer, only what differs from the defaults) and a diff between two versions.
// Pure functions, no DOM.

import { SPAWNS } from './catalog';
import type { ParamSpec } from './catalog';
import { isGradient } from './color';
import { layerSpecs } from './doc';
import { specDefaults } from './engine';
import { FILTERS } from './filters';
import { POWERS } from './powers';
import type { Doc, Layer, ParamValue } from './types';

const r2 = (n: number) => String(Math.round(n * 100) / 100);

/** One value as short text. */
export function fmtVal(v: ParamValue | undefined): string {
  if (v === undefined) return '–';
  if (typeof v === 'number') return r2(v);
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  if (typeof v === 'string') return v.length > 24 ? v.slice(0, 22) + '…' : v;
  if (isGradient(v)) return `gradient(${v.stops.join('>')}${v.by === 'time' ? ',time' : ''})`;
  if (v.kind === 'wave') return `wave(${r2(v.base)}±${r2(v.amp)}@${r2(v.speed)}/s)`;
  if (v.kind === 'expr') return `formula(${v.src.length > 20 ? v.src.slice(0, 18) + '…' : v.src})`;
  if (v.kind === 'curve') return `curve(${r2(v.from)}→${r2(v.to)})`;
  return '?';
}
const same = (a: ParamValue | undefined, b: ParamValue | undefined) => JSON.stringify(a) === JSON.stringify(b);

/** "key=value" for every param that is not at its default. */
function changed(specs: ParamSpec[], params: Record<string, ParamValue>): string[] {
  const def = specDefaults(specs);
  const out: string[] = [];
  for (const s of specs) if (s.key in params && !same(params[s.key], def[s.key])) out.push(`${s.key}=${fmtVal(params[s.key])}`);
  return out;
}

export function describeLayer(l: Layer): string {
  const spawn = SPAWNS[l.spawn.mode];
  const sp = changed(spawn?.params ?? [], l.spawn.params);
  const look = changed(layerSpecs(l), l.params);
  const powers = l.powers.map((p) => {
    const def = POWERS[p.type];
    const pr = def ? changed(def.params, p.params) : [];
    return `${p.on ? '' : '(off) '}${p.type}${pr.length ? `(${pr.join(', ')})` : ''}`;
  });
  return `[${l.id}] ${l.name}${l.visible ? '' : ' (hidden)'}: ${l.shape} × ${l.spawn.mode}${sp.length ? `(${sp.join(', ')})` : ''}`
    + (look.length ? ` | ${look.join(' ')}` : '')
    + (powers.length ? ` | powers: ${powers.join(' → ')}` : '');
}

/** The whole spell in a few lines. */
export function summarizeDoc(doc: Doc): string[] {
  const st = doc.stage;
  const lines = [`"${doc.name}": view ${st.view}, loop ${st.loop > 0 ? st.loop + 's' : 'none'}, seed ${st.seed}, bg ${st.bg}${st.bg2 && st.bg2 !== st.bg ? '>' + st.bg2 : ''}, grid ${st.grid}`];
  for (const l of doc.layers) lines.push(describeLayer(l));
  if (st.filters.length) {
    lines.push('lenses: ' + st.filters.map((f) => {
      const pr = FILTERS[f.type] ? changed(FILTERS[f.type].params, f.params) : [];
      return `${f.on ? '' : '(off) '}${f.type}${pr.length ? `(${pr.join(', ')})` : ''}`;
    }).join(', '));
  }
  if (!doc.layers.length) lines.push('(no layers yet)');
  return lines;
}

const MAX_DIFF = 40;

/** What changed between two versions of a spell, in plain lines. */
export function diffDocs(a: Doc, b: Doc): string[] {
  const out: string[] = [];
  const sa = a.stage, sb = b.stage;
  if (a.name !== b.name) out.push(`name: "${a.name}" → "${b.name}"`);
  for (const k of ['view', 'loop', 'seed', 'bg', 'bg2', 'grid'] as const) if (sa[k] !== sb[k]) out.push(`stage.${k}: ${sa[k]} → ${sb[k]}`);
  const fa = new Map(sa.filters.map((f) => [f.id, f])), fb = new Map(sb.filters.map((f) => [f.id, f]));
  for (const [id, f] of fb) {
    const o = fa.get(id);
    if (!o) { out.push(`+ lens ${f.type}`); continue; }
    if (o.on !== f.on) out.push(`lens ${f.type}: ${o.on ? 'on' : 'off'} → ${f.on ? 'on' : 'off'}`);
    for (const k of new Set([...Object.keys(o.params), ...Object.keys(f.params)])) if (!same(o.params[k], f.params[k])) out.push(`lens ${f.type}.${k}: ${fmtVal(o.params[k])} → ${fmtVal(f.params[k])}`);
  }
  for (const [id, f] of fa) if (!fb.has(id)) out.push(`- lens ${f.type}`);

  const la = new Map(a.layers.map((l) => [l.id, l])), lb = new Map(b.layers.map((l) => [l.id, l]));
  for (const [id, l] of lb) {
    const o = la.get(id);
    if (!o) { out.push(`+ layer ${describeLayer(l)}`); continue; }
    const n = l.name;
    if (o.name !== l.name) out.push(`layer ${o.name}: renamed to ${l.name}`);
    if (o.visible !== l.visible) out.push(`${n}: ${l.visible ? 'shown' : 'hidden'}`);
    if (o.shape !== l.shape) out.push(`${n}.shape: ${o.shape} → ${l.shape}`);
    if (o.spawn.mode !== l.spawn.mode) out.push(`${n}.spawn: ${o.spawn.mode} → ${l.spawn.mode}`);
    for (const k of new Set([...Object.keys(o.params), ...Object.keys(l.params)])) if (!same(o.params[k], l.params[k])) out.push(`${n}.${k}: ${fmtVal(o.params[k])} → ${fmtVal(l.params[k])}`);
    for (const k of new Set([...Object.keys(o.spawn.params), ...Object.keys(l.spawn.params)])) if (o.spawn.mode === l.spawn.mode && !same(o.spawn.params[k], l.spawn.params[k])) out.push(`${n}.spawn.${k}: ${fmtVal(o.spawn.params[k])} → ${fmtVal(l.spawn.params[k])}`);
    const pa = new Map(o.powers.map((p) => [p.id, p])), pb = new Map(l.powers.map((p) => [p.id, p]));
    for (const [pid, p] of pb) {
      const q = pa.get(pid);
      if (!q) { out.push(`${n}: + power ${p.type}`); continue; }
      if (q.on !== p.on) out.push(`${n}.${p.type}: ${p.on ? 'on' : 'off'}`);
      for (const k of new Set([...Object.keys(q.params), ...Object.keys(p.params)])) if (!same(q.params[k], p.params[k])) out.push(`${n}.${p.type}.${k}: ${fmtVal(q.params[k])} → ${fmtVal(p.params[k])}`);
    }
    for (const [pid, p] of pa) if (!pb.has(pid)) out.push(`${n}: - power ${p.type}`);
    const order = (x: Layer) => x.powers.map((p) => p.id).filter((id) => pa.has(id) && pb.has(id)).join();
    if (order(o) !== order(l)) out.push(`${n}: powers reordered`);
  }
  for (const [id, l] of la) if (!lb.has(id)) out.push(`- layer ${l.name}`);
  const ia = a.layers.map((l) => l.id).filter((id) => lb.has(id)).join(), ib = b.layers.map((l) => l.id).filter((id) => la.has(id)).join();
  if (ia !== ib) out.push('layers reordered');
  if (out.length > MAX_DIFF) { const more = out.length - MAX_DIFF; out.length = MAX_DIFF; out.push(`…and ${more} more changes`); }
  return out;
}
