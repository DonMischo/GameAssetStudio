// A quick sanity check for a spell, without rendering: samples the effect over
// its loop (it is a pure function of time) and reports the things that usually
// mean "this is not what you meant". Pure; used by the AI helper after every edit.

import { evalLayer, layerCount, makeBuf } from './engine';
import { LIMITS } from './types';
import type { Doc, Layer } from './types';

export interface LintIssue { level: 'warn' | 'info'; layer?: string; message: string }

const FRAMES = 8;
const DT = 1 / 30;

interface Frame { vis: number; maxAbs: number }

function sample(layer: Layer, doc: Doc, t: number, buf = makeBuf()): Frame {
  evalLayer(layer, t, doc.stage, buf);
  let vis = 0, maxAbs = 0;
  for (let i = 0; i < buf.count; i++) {
    if (buf.alpha[i] <= 0.001 || buf.scl[i * 3] <= 0) continue;
    vis++;
    maxAbs = Math.max(maxAbs, Math.abs(buf.pos[i * 3]), Math.abs(buf.pos[i * 3 + 1]), Math.abs(buf.pos[i * 3 + 2]));
  }
  return { vis, maxAbs };
}

/** How many copies jump (or pop in size / fade) between two moments. */
function jumps(layer: Layer, doc: Doc, t0: number, t1: number): number {
  const a = makeBuf(), b = makeBuf();
  evalLayer(layer, t0, doc.stage, a); evalLayer(layer, t1, doc.stage, b);
  let n = 0;
  for (let i = 0; i < Math.min(a.count, b.count); i++) {
    const va = a.alpha[i] > 0.001 && a.scl[i * 3] > 0, vb = b.alpha[i] > 0.001 && b.scl[i * 3] > 0;
    if (!va && !vb) continue;
    const d = Math.hypot(a.pos[i * 3] - b.pos[i * 3], a.pos[i * 3 + 1] - b.pos[i * 3 + 1], a.pos[i * 3 + 2] - b.pos[i * 3 + 2]);
    const s0 = a.scl[i * 3], s1 = b.scl[i * 3];
    const pop = Math.abs(s0 - s1) > 0.5 * Math.max(s0, s1, 0.05);
    const fade = Math.abs(a.alpha[i] - b.alpha[i]) > 0.5;
    if (d > 0.75 || pop || fade) n++;
  }
  return n;
}

export function lintDoc(doc: Doc): LintIssue[] {
  const out: LintIssue[] = [];
  const warn = (message: string, layer?: string) => out.push({ level: 'warn', message, layer });
  const info = (message: string, layer?: string) => out.push({ level: 'info', message, layer });
  const loop = doc.stage.loop > 0 ? doc.stage.loop : 0;

  if (!doc.layers.length) { info('The spell has no layers yet.'); return out; }
  const shown = doc.layers.filter((l) => l.visible);
  if (!shown.length) { warn('Every layer is hidden, so nothing will show.'); return out; }

  const span = loop || 4;
  const times = Array.from({ length: FRAMES }, (_, k) => (span * k) / FRAMES);
  const buf = makeBuf();
  const emptyAt = new Set(times.map((_, k) => k));
  let total = 0;

  for (const l of shown) {
    const frames = times.map((t) => sample(l, doc, t, buf));
    frames.forEach((f, k) => { if (f.vis > 0) emptyAt.delete(k); });
    total += layerCount(l);
    const ever = frames.some((f) => f.vis > 0);
    const startAt = Number(l.params.startAt) || 0, lasts = Number(l.params.lasts) || 0;
    if (!ever) {
      if (loop && startAt >= loop) warn(`Starts at ${startAt}s but the loop is only ${loop}s long, so it never plays.`, l.name);
      else if ((Number(l.params.opacity) || 0) <= 0.001) warn('Its see-through setting is 0, so it is invisible.', l.name);
      else if ((Number(l.params.size) || 0) <= 0.001) warn('Its size is 0, so it is invisible.', l.name);
      else warn(`Nothing is visible at any of ${FRAMES} sampled moments (a power may shrink or fade it to nothing, or it ends before it starts).`, l.name);
      continue;
    }
    if (loop && startAt > 0 && lasts > 0 && startAt + lasts > loop + 1e-6) info(`Starts at ${startAt}s and lasts ${lasts}s, but the loop ends at ${loop}s, so the end is cut off.`, l.name);
    const far = Math.max(...frames.map((f) => f.maxAbs));
    if (far > 14) warn(`Some copies reach ${Math.round(far)} units from the middle and may be off screen.`, l.name);
    if (layerCount(l) >= LIMITS.instances) info(`It is at the ${LIMITS.instances}-copy limit, which can be slow.`, l.name);

    const every = Number(l.spawn.params.every) || 0;
    if (loop && every > 0.05 && (Number(l.spawn.params.random) > 0 || Number(l.spawn.params.jitter) > 0 || Number(l.spawn.params.chance) < 1)) {
      const q = loop / every;
      if (Math.abs(q - Math.round(q)) > 0.02) warn(`"New spots every" is ${every}s but the loop is ${loop}s, so the places jump when the loop restarts. Make the loop a multiple of ${every}.`, l.name);
    }

    if (loop) { // is the restart of the loop smooth?
      const seam = jumps(l, doc, loop - DT, 0);
      const normal = Math.max(jumps(l, doc, loop * 0.25, loop * 0.25 + DT), jumps(l, doc, loop * 0.5, loop * 0.5 + DT), jumps(l, doc, loop * 0.75, loop * 0.75 + DT));
      if (seam >= normal * 2 + Math.max(1, Math.ceil(0.05 * layerCount(l)))) info(`The loop restarts with a jump: ${seam} copies pop or leap when it starts over (normally ${normal}). For a seamless loop, use powers that repeat every ${loop}s (turns that are a whole number per loop), or change the loop length.`, l.name);
    }
  }

  if (emptyAt.size === FRAMES) warn('Nothing is visible at any sampled moment.');
  else if (emptyAt.size >= 2) info(`${emptyAt.size} of ${FRAMES} sampled moments are completely empty (around ${[...emptyAt].slice(0, 3).map((k) => (times[k]).toFixed(1) + 's').join(', ')}).`);
  if (total > 2 * LIMITS.instances) warn(`${total} copies in total across all layers. It may run slowly.`);
  if (doc.stage.filters.filter((f) => f.on && f.type === 'bloom').length > 1) info('More than one bloom lens is on; they add up and can wash the picture out.');
  return out;
}
