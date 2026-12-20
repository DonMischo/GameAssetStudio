import { describe, expect, it } from 'vitest';
import { LAYER_PARAMS } from '../src/core/catalog';
import { newDoc, sanitizeDoc } from '../src/core/doc';
import { evalLayer, makeBuf } from '../src/core/engine';
import { Store } from '../src/core/ops';
import type { Op } from '../src/core/ops';
import { remixOps } from '../src/core/remix';
import { TEMPLATES } from '../src/core/templates';
import { fillSig } from '../src/render/fills';
import type { Doc } from '../src/core/types';

type Pw = { type: string; params?: Record<string, any> };
function make(o: { shape?: string; spawn?: string; spawnParams?: Record<string, any>; params?: Record<string, any>; powers?: Pw[]; loop?: number }): Doc {
  const s = new Store(newDoc('t'));
  const r = s.dispatch({ op: 'addLayer', shape: o.shape ?? 'circle', spawn: o.spawn ?? 'one', spawnParams: o.spawnParams ?? {}, params: o.params ?? {}, powers: o.powers ?? [] } as Op);
  expect(r.ok, JSON.stringify(r)).toBe(true);
  s.dispatch({ op: 'setStage', key: 'loop', value: o.loop ?? 0 });
  return s.doc;
}
function run(doc: Doc, t: number) {
  const b = makeBuf(2048);
  evalLayer(doc.layers[0], t, doc.stage, b);
  return { b, n: b.count, pos: (i: number) => [b.pos[i * 3], b.pos[i * 3 + 1], b.pos[i * 3 + 2]], size: (i: number) => b.scl[i * 3], alpha: (i: number) => b.alpha[i] };
}

describe('layer timing', () => {
  it('starts later and ends early', () => {
    const d = make({ params: { startAt: 1, lasts: 1 } });
    expect(run(d, 0.5).n).toBe(0);
    expect(run(d, 1.5).n).toBe(1);
    expect(run(d, 2.2).n).toBe(0);
  });
  it('gives the layer its own clock', () => {
    const d = make({ powers: [{ type: 'grow', params: { from: 0, to: 1, by: 'time', duration: 1, ease: 'linear' } }], params: { startAt: 2 } });
    expect(run(d, 2.5).size(0)).toBeCloseTo(0.5, 5);
    expect(run(d, 2.0).size(0)).toBeCloseTo(0, 5);
  });
  it('fades in and out', () => {
    const d = make({ params: { startAt: 1, lasts: 2, soften: 0.5 } });
    expect(run(d, 1.0).alpha(0)).toBeCloseTo(0, 5);
    expect(run(d, 1.25).alpha(0)).toBeGreaterThan(0);
    expect(run(d, 1.25).alpha(0)).toBeLessThan(1);
    expect(run(d, 2.0).alpha(0)).toBeCloseTo(1, 5);
    expect(run(d, 3.0).alpha(0)).toBeCloseTo(0, 5);
  });
  it('is off by default and clamped when loading', () => {
    const d = make({});
    expect(run(d, 0).n).toBe(1);
    const j = JSON.parse(JSON.stringify(d)); j.layers[0].params.startAt = 9999; j.layers[0].params.lasts = -5;
    const p = sanitizeDoc(j).layers[0].params;
    expect(p.startAt).toBeLessThanOrEqual(30); expect(p.lasts).toBeGreaterThanOrEqual(0);
    expect(LAYER_PARAMS.filter((x) => x.group === 'time').length).toBe(3);
  });
});

describe('trail', () => {
  const orbit: Pw = { type: 'orbit', params: { speed: 0.25, radius: 2, axis: 'z' } };
  it('each copy sits where the head was a moment ago', () => {
    const tr = run(make({ spawn: 'trail', spawnParams: { count: 11, length: 1 }, powers: [orbit] }), 3);
    const one = make({ powers: [orbit] });
    for (let i = 0; i < tr.n; i++) {
      const ago = (i / 10) * 1;
      const want = run(one, 3 - ago).pos(0), got = tr.pos(i);
      expect(got[0]).toBeCloseTo(want[0], 4); expect(got[1]).toBeCloseTo(want[1], 4);
    }
  });
  it('thins out and fades toward the tail', () => {
    const tr = run(make({ spawn: 'trail', spawnParams: { count: 10, length: 0.5, taper: 1, fade: 1 } }), 1);
    for (let i = 1; i < tr.n; i++) { expect(tr.size(i)).toBeLessThan(tr.size(i - 1)); expect(tr.alpha(i)).toBeLessThan(tr.alpha(i - 1)); }
    expect(tr.size(0)).toBeCloseTo(1, 5);
  });
  it('wraps around a loop instead of reaching into negative time', () => {
    const d = make({ spawn: 'trail', spawnParams: { count: 5, length: 1 }, powers: [{ type: 'orbit', params: { speed: 0.25, radius: 2, axis: 'z' } }], loop: 4 });
    const r = run(d, 0.2);
    for (let i = 0; i < r.n; i++) for (const v of r.pos(i)) expect(Number.isFinite(v)).toBe(true);
    expect(r.pos(4)[0]).toBeCloseTo(run(make({ powers: [{ type: 'orbit', params: { speed: 0.25, radius: 2, axis: 'z' } }] }), 4 + 0.2 - 1).pos(0)[0], 4);
  });
});

describe('shockwave and turbulence', () => {
  const sw = (extra: Record<string, any> = {}) => make({ powers: [{ type: 'shockwave', params: { from: 1, to: 5, duration: 2, ease: 'linear', fade: 0.5, ...extra } }] });
  it('grows once and then disappears', () => {
    const d = sw();
    expect(run(d, 0).size(0)).toBeCloseTo(1, 5);
    expect(run(d, 1).size(0)).toBeCloseTo(3, 5);
    expect(run(d, 1).alpha(0)).toBeCloseTo(1, 3); // fading only starts in the last half
    expect(run(d, 1.9).alpha(0)).toBeLessThan(0.2);
    expect(run(d, 2.5).alpha(0)).toBe(0);
  });
  it('can repeat', () => {
    const d = sw({ repeat: 3 });
    expect(run(d, 3.5).size(0)).toBeCloseTo(run(d, 0.5).size(0), 5);
    expect(run(d, 3.5).alpha(0)).toBeCloseTo(run(d, 0.5).alpha(0), 5);
  });
  it('turbulence moves neighbours together, and is quiet at amount 0', () => {
    const spec = { spawn: 'line', spawnParams: { count: 40, length: 4 } };
    const calm = run(make({ ...spec, powers: [{ type: 'turbulence', params: { amount: 0, } }] }), 1.3);
    const still = run(make({ ...spec }), 1.3);
    for (let i = 0; i < 40; i++) expect(calm.pos(i)[1]).toBeCloseTo(still.pos(i)[1], 6);
    const d = run(make({ ...spec, powers: [{ type: 'turbulence', params: { amount: 1, size: 3, speed: 1 } }] }), 1.3);
    const dy = (i: number) => d.pos(i)[1] - still.pos(i)[1];
    let near = 0, far = 0;
    for (let i = 0; i < 39; i++) near += Math.abs(dy(i + 1) - dy(i));
    for (let i = 0; i < 20; i++) far += Math.abs(dy(i + 20) - dy(i));
    expect(near / 39).toBeLessThan(far / 20); // smooth: next-door copies differ less than distant ones
    expect(far).toBeGreaterThan(0);
  });
});

describe('forces for streams', () => {
  const stream = (p: Record<string, any>) => make({ spawn: 'stream', spawnParams: { count: 60, lifetime: 3, speed: 4, spread: 60, gravity: 6, drag: 0, wild: 0.3, ...p } });
  it('particles never fall through a floor and do bounce back up', () => {
    const d = stream({ bounce: 0.6, floorY: -1 });
    let rose = 0;
    for (let t = 0; t < 6; t += 0.1) {
      const r = run(d, t);
      for (let i = 0; i < r.n; i++) expect(r.pos(i)[1]).toBeGreaterThanOrEqual(-1 - 1e-6);
    }
    for (let i = 0; i < 60; i++) { let low = false; let prev = 1e9; for (let t = 0; t < 3; t += 0.05) { const y = run(d, t).pos(i)[1]; if (y <= -0.999) low = true; else if (low && y > prev + 0.05) { rose++; break; } prev = y; } }
    expect(rose).toBeGreaterThan(4);
  });
  it('no bounce means the old behaviour', () => {
    const a = run(stream({}), 1.2), b = run(stream({ bounce: 0, floorY: 3 }), 1.2);
    for (let i = 0; i < 60; i++) expect(a.pos(i)).toEqual(b.pos(i));
  });
  it('wind pushes sideways', () => {
    const a = run(stream({ wind: 0 }), 2), b = run(stream({ wind: 4 }), 2);
    let pushed = 0;
    for (let i = 0; i < 60; i++) { expect(b.pos(i)[0]).toBeGreaterThanOrEqual(a.pos(i)[0] - 1e-9); expect(b.pos(i)[1]).toBeCloseTo(a.pos(i)[1], 6); if (b.pos(i)[0] > a.pos(i)[0] + 0.01) pushed++; }
    expect(pushed).toBeGreaterThan(40);
  });
});

describe('soft and cloud fills', () => {
  it('are separate textures, changing with color and size', () => {
    const p = { look: 'glow', fillColor: '#ff0000', fillCount: 4 } as any;
    const sigs = new Set([fillSig({ ...p, fill: 'soft' }, {}), fillSig({ ...p, fill: 'noise' }, {}), fillSig({ ...p, fill: 'noise', fillCount: 6 }, {}), fillSig({ ...p, fill: 'soft', fillColor: '#00ff00' }, {})]);
    expect(sigs.size).toBe(4);
    for (const s of sigs) expect(s).not.toBe('');
  });
  it('can be chosen on a layer', () => {
    const s = new Store(newDoc('f'));
    s.dispatch({ op: 'addLayer', shape: 'circle' });
    const id = s.doc.layers[0].id;
    expect(s.dispatch({ op: 'setParam', layer: id, key: 'fill', value: 'soft' }).ok).toBe(true);
    expect(s.dispatch({ op: 'setParam', layer: id, key: 'fill', value: 'noise' }).ok).toBe(true);
    expect(s.dispatch({ op: 'setParam', layer: id, key: 'fill', value: 'lava' }).ok).toBe(false);
  });
});

describe('remix', () => {
  const lcg = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  it('changes the spell but keeps its structure, and it is valid', () => {
    for (const t of TEMPLATES) {
      const doc = t.build();
      const s = new Store(JSON.parse(JSON.stringify(doc)));
      const ops = remixOps(s.doc, lcg(7), 0.5);
      const res = s.batch(ops);
      expect(res.every((r) => r.ok), `${t.id}: ${JSON.stringify(res.filter((r) => !r.ok))}`).toBe(true);
      expect(s.doc.layers.map((l) => [l.name, l.shape, l.spawn.mode, l.powers.map((p) => p.type)])).toEqual(doc.layers.map((l) => [l.name, l.shape, l.spawn.mode, l.powers.map((p) => p.type)]));
      expect(JSON.stringify(s.doc)).not.toBe(JSON.stringify(doc));
      expect(JSON.stringify(sanitizeDoc(JSON.parse(JSON.stringify(s.doc))).layers.map((l) => l.params.color))).toBe(JSON.stringify(s.doc.layers.map((l) => l.params.color)));
    }
  });
  it('is repeatable for the same random numbers, and different for others', () => {
    const doc = TEMPLATES[0].build();
    const a = JSON.stringify(remixOps(doc, lcg(3))), b = JSON.stringify(remixOps(doc, lcg(3))), c = JSON.stringify(remixOps(doc, lcg(4)));
    expect(a).toBe(b); expect(a).not.toBe(c);
  });
  it('one undo brings it all back', () => {
    const s = new Store(TEMPLATES[1].build());
    const before = JSON.stringify(s.doc);
    s.batch(remixOps(s.doc, lcg(5)));
    expect(JSON.stringify(s.doc)).not.toBe(before);
    s.undo();
    expect(JSON.stringify(s.doc)).toBe(before);
  });
  it('does nothing harmful to an empty spell', () => {
    const s = new Store(newDoc('e'));
    expect(s.batch(remixOps(s.doc)).every((r) => r.ok)).toBe(true);
  });
});
