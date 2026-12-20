import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SHAPES, SPAWNS, isSolid } from '../src/core/catalog';
import { newDoc, sanitizeDoc } from '../src/core/doc';
import { evalLayer, makeBuf } from '../src/core/engine';
import { Store } from '../src/core/ops';
import { TEMPLATES } from '../src/core/templates';
import { getGeometry } from '../src/render/geometry';
import type { Doc } from '../src/core/types';

function make(spawn: string, spawnParams: Record<string, number | string>, powers: { type: string; params?: Record<string, any> }[] = [], shape = 'circle'): Doc {
  const s = new Store(newDoc('t'));
  const r = s.dispatch({ op: 'addLayer', shape, spawn, spawnParams, powers });
  expect(r.ok, JSON.stringify(r)).toBe(true);
  s.dispatch({ op: 'setStage', key: 'loop', value: 0 });
  return s.doc;
}
function run(doc: Doc, t = 0) {
  const b = makeBuf(2048);
  evalLayer(doc.layers[0], t, doc.stage, b);
  return { b, n: b.count, p: (i: number) => ({ x: b.pos[i * 3], y: b.pos[i * 3 + 1], z: b.pos[i * 3 + 2] }) };
}

describe('helix and tornado layouts', () => {
  it('a helix keeps its radius and spans its height', () => {
    const { n, p } = run(make('helix', { count: 120, radius: 1.5, height: 5, turns: 3, strands: 2 }));
    expect(n).toBe(120);
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < n; i++) { const q = p(i); expect(Math.hypot(q.x, q.z)).toBeCloseTo(1.5, 5); lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); }
    expect(lo).toBeCloseTo(-2.5, 1); expect(hi).toBeCloseTo(2.5, 1);
  });
  it('strands start on opposite sides', () => {
    const { p } = run(make('helix', { count: 40, radius: 1, height: 4, turns: 2, strands: 2 }));
    const a = p(0), b = p(1); // first copy of each strand, both at the bottom
    expect(a.y).toBeCloseTo(b.y, 5);
    expect(a.x).toBeCloseTo(-b.x, 5); expect(a.z).toBeCloseTo(-b.z, 5);
  });
  it('a tornado is narrow at the bottom and wide on top', () => {
    const { n, p } = run(make('tornado', { count: 300, radius: 3, height: 6, turns: 4, strands: 3, tip: 0.1 }));
    const rows = Array.from({ length: n }, (_, i) => p(i)).sort((a, b) => a.y - b.y);
    const r = (q: { x: number; z: number }) => Math.hypot(q.x, q.z);
    expect(r(rows[0])).toBeLessThan(0.45);
    expect(r(rows[n - 1])).toBeGreaterThan(2.7);
    for (let i = 0; i < n; i += 25) expect(r(rows[i])).toBeLessThanOrEqual(r(rows[Math.min(n - 1, i + 60)]) + 1e-6);
  });
  it('works with dice and survives a round trip', () => {
    const d = make('tornado', { count: 200, random: 1, jitter: 0.3, every: 2, strands: 4 });
    const a = run(d, 0), b = run(d, 2.5);
    for (let i = 0; i < a.n; i++) expect(Number.isFinite(a.p(i).x + b.p(i).y)).toBe(true);
    const j = JSON.parse(JSON.stringify(d)); j.layers[0].spawn.params.count = 99999; j.layers[0].spawn.params.strands = 99;
    const back = sanitizeDoc(j);
    expect(back.layers[0].spawn.params.count).toBeLessThanOrEqual(1500);
    expect(back.layers[0].spawn.params.strands).toBeLessThanOrEqual(6);
  });
});

describe('swirl, lean outward and stretch powers', () => {
  it('swirl turns copies around the axis without moving them away from it', () => {
    const base = run(make('helix', { count: 60, strands: 1 }));
    const sw = run(make('helix', { count: 60, strands: 1 }, [{ type: 'swirl', params: { speed: 0.25, twist: 0, axis: 'y' } }]), 1);
    let turned = 0;
    for (let i = 0; i < 60; i++) {
      const a = base.p(i), b = sw.p(i);
      expect(Math.hypot(a.x, a.z)).toBeCloseTo(Math.hypot(b.x, b.z), 5);
      expect(a.y).toBeCloseTo(b.y, 5);
      if (Math.abs(a.x - b.x) > 1e-3) turned++;
    }
    expect(turned).toBeGreaterThan(50);
  });
  it('twist turns the top more than the bottom', () => {
    const a = run(make('line', { count: 3, length: 0 }, [], 'circle'));
    expect(a.n).toBe(3);
    const d = make('helix', { count: 8, strands: 1, radius: 1, height: 8, turns: 0.25 }, [{ type: 'swirl', params: { speed: 0, twist: 0.1, axis: 'y' } }]);
    const base = run(make('helix', { count: 8, strands: 1, radius: 1, height: 8, turns: 0.25 })), sw = run(d);
    const ang = (q: { x: number; z: number }) => Math.atan2(q.z, q.x);
    const delta = (i: number) => Math.abs(Math.atan2(Math.sin(ang(sw.p(i)) - ang(base.p(i))), Math.cos(ang(sw.p(i)) - ang(base.p(i)))));
    expect(delta(7)).toBeGreaterThan(delta(3));
  });
  it('lean outward points each copy away from the middle', () => {
    const d = make('ring', { count: 6, radius: 2, plane: 'floor' }, [{ type: 'aim', params: { lean: 30, axis: 'y' } }], 'crystal');
    const { b, n } = run(d);
    for (let i = 0; i < n; i++) {
      const e = new THREE.Euler(b.rot[i * 3], b.rot[i * 3 + 1], b.rot[i * 3 + 2]);
      const up = new THREE.Vector3(0, 1, 0).applyEuler(e);
      const out = new THREE.Vector3(b.pos[i * 3], 0, b.pos[i * 3 + 2]).normalize();
      expect(up.y).toBeCloseTo(Math.cos(Math.PI / 6), 4);
      expect(up.dot(out)).toBeCloseTo(Math.sin(Math.PI / 6), 4); // tipped outward, not inward or sideways
      expect(up.length()).toBeCloseTo(1, 5);
    }
  });
  it('wall mode points along the radius', () => {
    const { b, n } = run(make('ring', { count: 8, radius: 2 }, [{ type: 'aim', params: { axis: 'z' } }], 'crystal'));
    for (let i = 0; i < n; i++) {
      const up = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(b.rot[i * 3], b.rot[i * 3 + 1], b.rot[i * 3 + 2]));
      const out = new THREE.Vector3(b.pos[i * 3], b.pos[i * 3 + 1], 0).normalize();
      expect(up.dot(out)).toBeCloseTo(1, 4);
    }
  });
  it('stretch scales each axis and varies the height per copy', () => {
    const one = run(make('one', {}, [{ type: 'stretch', params: { x: 3, y: 2, z: 0.5 } }], 'cube'));
    expect([one.b.scl[0], one.b.scl[1], one.b.scl[2]].map((v) => +(v / one.b.scl[0] * 3).toFixed(3))).toEqual([3, 2, 0.5]);
    const v = run(make('ring', { count: 12, radius: 2 }, [{ type: 'stretch', params: { y: 2, vary: 0.8 } }], 'cube'));
    const hs = new Set(Array.from({ length: v.n }, (_, i) => v.b.scl[i * 3 + 1].toFixed(3)));
    expect(hs.size).toBeGreaterThan(6);
    for (const h of hs) expect(+h).toBeGreaterThan(0);
  });
});

describe('new solids', () => {
  const NEW = ['pyramid', 'capsule', 'tube', 'knot', 'crystal', 'dome', 'funnel', 'plane', 'disc'];
  it('are registered as solids and build real geometry', () => {
    for (const id of NEW) {
      expect(SHAPES[id], id).toBeTruthy();
      expect(isSolid(id), id).toBe(true);
      const g = getGeometry(id, {});
      const pos = g.getAttribute('position');
      expect(pos.count, id).toBeGreaterThan(3);
      for (const v of pos.array) expect(Number.isFinite(v), id).toBe(true);
      g.computeBoundingBox();
      const size = g.boundingBox!.getSize(new THREE.Vector3());
      expect(Math.max(size.x, size.y, size.z), id).toBeLessThan(1.5); // roughly unit sized so Size works the same everywhere
    }
  });
  it('the floor shapes lie flat and the dome sits on the floor', () => {
    for (const id of ['plane', 'disc']) { const g = getGeometry(id, {}); g.computeBoundingBox(); expect(g.boundingBox!.getSize(new THREE.Vector3()).y).toBeCloseTo(0, 6); }
    const d = getGeometry('dome', {}); d.computeBoundingBox();
    expect(d.boundingBox!.min.y).toBeCloseTo(0, 5);
    expect(d.boundingBox!.max.y).toBeCloseTo(0.5, 5);
  });
  it('the layouts are in the catalog', () => { expect(SPAWNS.helix && SPAWNS.tornado).toBeTruthy(); });
  it('every starter spell, new ones included, builds and animates', () => {
    for (const id of ['twister', 'crystals', 'dome', 'beam', 'blades', 'smoke']) {
      const t = TEMPLATES.find((x) => x.id === id)!;
      expect(t, id).toBeTruthy();
      const doc = t.build();
      for (const l of doc.layers) {
        const b = makeBuf(2048);
        for (const time of [0, 1.3, 2.9]) {
          evalLayer(l, time, doc.stage, b);
          if (time > 1) expect(b.count, `${id}/${l.name}`).toBeGreaterThan(0); // some layers start a little later on purpose
          for (let k = 0; k < b.count * 3; k++) { expect(Number.isFinite(b.pos[k] + b.rot[k] + b.scl[k]), `${id}/${l.name}`).toBe(true); }
        }
      }
    }
  });
});
