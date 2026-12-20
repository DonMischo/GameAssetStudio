// "Remix": nudge a whole spell so it feels the same but is not the same.
// Colors turn together (so it stays harmonious), sizes, counts and speeds wobble
// a little, and the stage's random number changes. Ops only: one undo step.

import { SPAWNS } from './catalog';
import type { ParamSpec } from './catalog';
import { isGradient, normalizeHex, shiftHue } from './color';
import type { Op } from './ops';
import { POWERS } from './powers';
import type { Doc, ParamValue } from './types';

const round = (v: number) => Math.round(v * 100) / 100;

/** Multiply a number by a random factor around 1 and keep it inside the allowed range. */
function nudge(v: number, spec: ParamSpec | undefined, amount: number, rand: () => number): number {
  const f = 1 + (rand() * 2 - 1) * amount;
  let x = v * f;
  if (spec?.min !== undefined) x = Math.max(spec.min, x);
  if (spec?.max !== undefined) x = Math.min(spec.max, x);
  if (spec?.type === 'int') x = Math.round(x);
  return spec?.type === 'int' ? x : round(x);
}

function recolor(v: ParamValue | undefined, deg: number): ParamValue | undefined {
  if (isGradient(v)) return { ...v, stops: v.stops.map((s) => shiftHue(normalizeHex(s) ?? s, deg)) };
  const hex = normalizeHex(v);
  return hex ? shiftHue(hex, deg) : undefined;
}

/** `amount` 0..1: how far things may move (0.5 = a clear but friendly change). */
export function remixOps(doc: Doc, rand: () => number = Math.random, amount = 0.5): Op[] {
  const ops: Op[] = [];
  const deg = (rand() * 2 - 1) * 140 * amount + (rand() < 0.5 ? 40 : -40) * amount;
  for (const l of doc.layers) {
    for (const key of ['color', 'fillColor']) {
      const c = recolor(l.params[key], deg);
      if (c !== undefined) ops.push({ op: 'setParam', layer: l.id, key, value: c });
    }
    const size = l.params.size;
    if (typeof size === 'number') ops.push({ op: 'setParam', layer: l.id, key: 'size', value: nudge(size, { key: 'size', label: '', type: 'num', default: 1, min: 0.02, max: 8 }, amount * 0.5, rand) });
    const sd = SPAWNS[l.spawn.mode];
    for (const s of sd?.params ?? []) {
      const v = l.spawn.params[s.key];
      if (typeof v !== 'number' || s.group === 'dice' || v === 0 || (s.type !== 'num' && s.type !== 'int')) continue;
      const k = s.key === 'count' ? 0.6 : 0.4;
      ops.push({ op: 'setSpawnParam', layer: l.id, key: s.key, value: nudge(v, s, amount * k, rand) });
    }
    for (const p of l.powers) {
      const def = POWERS[p.type];
      if (!def) continue;
      for (const s of def.params) {
        const v = p.params[s.key];
        if (typeof v !== 'number' || v === 0 || (s.type !== 'num' && s.type !== 'int')) continue;
        ops.push({ op: 'setPowerParam', layer: l.id, power: p.id, key: s.key, value: nudge(v, s, amount * 0.6, rand) });
      }
      for (const s of def.params) {
        if (s.type !== 'color') continue;
        const c = recolor(p.params[s.key], deg);
        if (c !== undefined) ops.push({ op: 'setPowerParam', layer: l.id, power: p.id, key: s.key, value: c });
      }
    }
  }
  ops.push({ op: 'setStage', key: 'seed', value: Math.floor(rand() * 100000) });
  return ops;
}
