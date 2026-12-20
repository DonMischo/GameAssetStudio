// "Surprise me!": a randomised, always-valid new layer. Ops only, so it is
// one undo step and the MCP server could do exactly the same thing.

import { SHAPES, SPAWNS } from './catalog';
import { POWERS } from './powers';
import type { Op } from './ops';

const PALETTES = [
  ['#ffd23f', '#ff3d6e'], ['#7df9ff', '#9d7bff'], ['#5dffa0', '#00b3ff'], ['#ff8a3d', '#ff2e63'],
  ['#ff6ec7', '#7df9ff'], ['#ffffff', '#ffd23f'], ['#b9ff66', '#00e5a8'], ['#c77dff', '#ff9ad5'],
];
const SHAPE_POOL = ['circle', 'star', 'spark', 'heart', 'ring', 'drop', 'bolt', 'polygon', 'flower', 'cross', 'moon', 'sphere', 'cube', 'gem', 'torus', 'pyramid', 'crystal', 'knot'];
const MOTION = ['orbit', 'wiggle', 'bounce', 'spin', 'pulse', 'ripple', 'drift', 'pull', 'scatter', 'twinkle'];
const LOOKS = ['colorize', 'rainbow', 'grow', 'fade'];

export function surpriseOps(rand: () => number = Math.random): Op[] {
  const pick = <T>(a: T[]): T => a[Math.floor(rand() * a.length)];
  const between = (a: number, b: number) => a + (b - a) * rand();
  const [c1, c2] = pick(PALETTES);
  const spawns = ['one', 'ring', 'line', 'grid', 'sphere', 'spiral', 'burst', 'stream'].filter((s) => SPAWNS[s]);
  const mode = pick(spawns);
  const emitter = !!SPAWNS[mode].emitter;
  const shape = pick(SHAPE_POOL.filter((s) => SHAPES[s]));
  const spawnParams: Record<string, number | string> = {};
  const sp = SPAWNS[mode];
  const cnt = sp.params.find((p) => p.key === 'count');
  if (cnt) spawnParams.count = Math.round(between(Math.min(cnt.max!, 10), Math.min(cnt.max!, emitter ? 90 : 60)));
  if (sp.params.some((p) => p.key === 'radius')) spawnParams.radius = between(1.2, 3.4);
  if (sp.params.some((p) => p.key === 'plane')) spawnParams.plane = rand() < 0.5 ? 'wall' : 'floor';
  if (emitter) { spawnParams.speed = between(1.5, 5); spawnParams.spread = between(25, 180); spawnParams.gravity = between(-1.5, 3); spawnParams.lifetime = between(0.9, 2.6); }

  const powers: Record<string, unknown>[] = [];
  const movers = new Set<string>();
  const nMove = 1 + Math.floor(rand() * 2.2);
  while (movers.size < nMove) movers.add(pick(MOTION));
  for (const m of movers) if (POWERS[m]) powers.push({ type: m });
  const look = pick(LOOKS);
  if (emitter) { powers.push({ type: 'colorize', params: { from: c1, to: c2 } }, { type: 'grow', params: { from: 1, to: 0, ease: 'in' } }); }
  else if (look === 'rainbow') powers.push({ type: 'rainbow', params: { spread: between(0.3, 1.6) } });
  else powers.push({ type: 'colorize', params: { from: c1, to: c2, by: 'index' } });

  const ops: Op[] = [{
    op: 'addLayer', shape, spawn: mode, name: 'Surprise ' + SHAPES[shape].name,
    params: { color: c1, size: between(emitter ? 0.2 : 0.3, emitter ? 0.5 : 0.8) },
    spawnParams, powers,
  }];
  return ops;
}

/** A few gentle tweaks to what's already there (mutate dial). */
export function mutateOps(layerRef: string, rand: () => number = Math.random): Op[] {
  const [c1] = PALETTES[Math.floor(rand() * PALETTES.length)];
  return [
    { op: 'setParam', layer: layerRef, key: 'color', value: c1 },
    { op: 'setParam', layer: layerRef, key: 'size', value: 0.3 + rand() * 0.8 },
  ];
}
