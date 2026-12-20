import { describe, expect, it } from 'vitest';
import { newDoc, sanitizeDoc } from '../src/core/doc';
import { evalLayer, makeBuf } from '../src/core/engine';
import type { EvalOpts } from '../src/core/engine';
import { Store } from '../src/core/ops';
import type { Doc } from '../src/core/types';

const R = 3;
function sphere(params: Record<string, number | boolean> = {}, count = 200, shape = 'star', mode = 'sphere'): Doc {
  const s = new Store(newDoc('t'));
  s.dispatch({ op: 'addLayer', shape, spawn: mode, spawnParams: { count, ...(['sphere', 'ring', 'spiral'].includes(mode) ? { radius: R } : {}), ...params } });
  s.dispatch({ op: 'setStage', key: 'loop', value: 0 });
  return s.doc;
}
function pts(doc: Doc, t: number, opts?: EvalOpts) {
  const buf = makeBuf(512);
  evalLayer(doc.layers[0], t, doc.stage, buf, opts);
  return Array.from({ length: buf.count }, (_, i) => ({ x: buf.pos[i * 3], y: buf.pos[i * 3 + 1], z: buf.pos[i * 3 + 2], vis: buf.scl[i * 3] > 0 }));
}
const rad = (p: { x: number; y: number; z: number }) => Math.hypot(p.x, p.y, p.z);
const moved = (a: ReturnType<typeof pts>, b: ReturnType<typeof pts>) => a.filter((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y, p.z - b[i].z) > 1e-6).length;

describe('randomizer (dice)', () => {
  it('is off by default: the neat layout is untouched', () => {
    const p = pts(sphere(), 0.4);
    expect(p.every((q) => Math.abs(rad(q) - R) < 1e-6)).toBe(true);
    expect(p.length).toBe(200);
    // the neat fibonacci layout: first point near the top
    expect(p[0].y).toBeGreaterThan(R * 0.98);
  });

  it('random spots stay on the same shape but really move', () => {
    const neat = pts(sphere(), 0.4);
    const all = pts(sphere({ random: 1 }), 0.4);
    expect(all.every((q) => Math.abs(rad(q) - R) < 1e-5)).toBe(true);
    expect(moved(neat, all)).toBeGreaterThan(180);
    const half = pts(sphere({ random: 0.5 }), 0.4);
    const m = moved(neat, half);
    expect(m).toBeGreaterThan(60); expect(m).toBeLessThan(140);
  });

  it('works on every fixed layout', () => {
    for (const mode of ['ring', 'line', 'grid', 'spiral']) {
      const neat = pts(sphere({}, 60, 'star', mode), 0.2);
      const rnd = pts(sphere({ random: 1 }, 60, 'star', mode), 0.2);
      expect(moved(neat, rnd), mode).toBeGreaterThan(30);
      for (const q of rnd) expect(Number.isFinite(q.x + q.y + q.z)).toBe(true);
    }
  });

  it('is repeatable: scrubbing back gives exactly the same places', () => {
    const d = sphere({ random: 1, every: 2, glide: 0.5, jitter: 0.2, chance: 0.7 });
    const a = JSON.stringify(pts(d, 1.3));
    pts(d, 7.7);
    expect(JSON.stringify(pts(d, 1.3))).toBe(a);
  });

  it('every: new places each round, the same places within a round', () => {
    const d = sphere({ random: 1, every: 2, glide: 0 });
    const r0 = pts(d, 0.2), r0b = pts(d, 1.8), r1 = pts(d, 2.2);
    expect(moved(r0, r0b)).toBe(0);
    expect(moved(r0, r1)).toBeGreaterThan(150);
  });

  it('glide: copies slide between rounds', () => {
    const d = sphere({ random: 1, every: 2, glide: 1 });
    const start = pts(d, 0.0), mid = pts(d, 1.0), end = pts(d, 1.999);
    const next = pts(d, 2.0);
    expect(moved(start, mid)).toBeGreaterThan(150);
    // at the very end of the glide the copies are (almost) at the next round's places
    const close = end.filter((p, i) => Math.hypot(p.x - next[i].x, p.y - next[i].y, p.z - next[i].z) < 0.05).length;
    expect(close).toBeGreaterThan(190);
  });

  it('chance decides how many copies show up', () => {
    expect(pts(sphere({ chance: 0 }), 0.3).filter((p) => p.vis).length).toBe(0);
    expect(pts(sphere({ chance: 1 }), 0.3).filter((p) => p.vis).length).toBe(200);
    const half = pts(sphere({ chance: 0.5 }), 0.3).filter((p) => p.vis).length;
    expect(half).toBeGreaterThan(70); expect(half).toBeLessThan(130);
    // and different copies show up in the next round
    const d = sphere({ chance: 0.5, every: 1, glide: 0 });
    const a = pts(d, 0.5).map((p) => p.vis), b = pts(d, 1.5).map((p) => p.vis);
    expect(a.filter((v, i) => v !== b[i]).length).toBeGreaterThan(40);
  });

  it('wobble nudges each copy by at most that much per axis', () => {
    const neat = pts(sphere(), 0.1), w = pts(sphere({ jitter: 0.3 }), 0.1);
    for (let i = 0; i < neat.length; i++) {
      expect(Math.abs(w[i].x - neat[i].x)).toBeLessThanOrEqual(0.3 + 1e-9);
      expect(Math.abs(w[i].y - neat[i].y)).toBeLessThanOrEqual(0.3 + 1e-9);
      expect(Math.abs(w[i].z - neat[i].z)).toBeLessThanOrEqual(0.3 + 1e-9);
    }
    expect(moved(neat, w)).toBeGreaterThan(190);
  });

  it('"Different every time" only changes things when switched on', () => {
    const off = sphere({ random: 1 }), on = sphere({ random: 1, live: true });
    expect(moved(pts(off, 0.3, { variation: 1 }), pts(off, 0.3, { variation: 2 }))).toBe(0);
    expect(moved(pts(on, 0.3, { variation: 1 }), pts(on, 0.3, { variation: 2 }))).toBeGreaterThan(150);
    expect(moved(pts(on, 0.3, { variation: 5 }), pts(on, 0.3, { variation: 5 }))).toBe(0);
  });

  it('two layers with the same settings do not copy each other, and the stage seed matters', () => {
    const d = sphere({ random: 1 });
    const buf = makeBuf(512);
    evalLayer(d.layers[0], 0.3, d.stage, buf, { index: 0 });
    const a = Array.from(buf.pos.slice(0, 300));
    evalLayer(d.layers[0], 0.3, d.stage, buf, { index: 1 });
    expect(Array.from(buf.pos.slice(0, 300))).not.toEqual(a);
    const s2 = JSON.parse(JSON.stringify(d)) as Doc; s2.stage.seed = d.stage.seed + 1;
    expect(moved(pts(d, 0.3), pts(s2, 0.3))).toBeGreaterThan(150);
  });

  it('settings survive save/load and are clamped when hostile', () => {
    const d = sphere({ random: 0.4, every: 3, glide: 0.2, jitter: 0.1, chance: 0.9, live: true });
    const back = sanitizeDoc(JSON.parse(JSON.stringify(d)));
    expect(back.layers[0].spawn.params).toMatchObject({ random: 0.4, every: 3, glide: 0.2, jitter: 0.1, chance: 0.9, live: true });
    const evil = JSON.parse(JSON.stringify(d)); Object.assign(evil.layers[0].spawn.params, { random: 99, every: -5, chance: -3, jitter: 1e9 });
    const c = sanitizeDoc(evil).layers[0].spawn.params;
    expect(c.random).toBe(1); expect(c.every).toBe(0); expect(c.chance).toBe(0); expect(c.jitter).toBe(2);
    for (const p of pts(sanitizeDoc(evil), 0.3)) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
  });

  it('does nothing for a single shape or for particle emitters', () => {
    const s = new Store(newDoc('t'));
    s.dispatch({ op: 'addLayer', shape: 'star', spawn: 'burst' });
    const buf = makeBuf(512);
    expect(() => evalLayer(s.doc.layers[0], 0.5, s.doc.stage, buf)).not.toThrow();
  });
});
