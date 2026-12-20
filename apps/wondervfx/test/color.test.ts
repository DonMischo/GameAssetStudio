import { describe, expect, it } from 'vitest';
import { cleanGradient, compileGradient, firstColor, isGradient, normalizeHex, shiftHue } from '../src/core/color';
import { newDoc, sanitizeDoc } from '../src/core/doc';
import { evalLayer, makeBuf } from '../src/core/engine';
import { Store } from '../src/core/ops';
import { decodeSpell, encodeSpell } from '../src/core/spellcode';
import { fillSig } from '../src/render/fills';
import type { Gradient } from '../src/core/types';

const G: Gradient = { kind: 'gradient', stops: ['#ff0000', '#0000ff'], by: 'copy', speed: 0, angle: 0 };

describe('hex codes', () => {
  it('accepts the usual spellings', () => {
    expect(normalizeHex('#FF8800')).toBe('#ff8800');
    expect(normalizeHex('ff8800')).toBe('#ff8800');
    expect(normalizeHex('#f80')).toBe('#ff8800');
    expect(normalizeHex('  F80 ')).toBe('#ff8800');
  });
  it('refuses everything else', () => {
    for (const bad of ['', '#12', '#12345', '#1234567', '#ggg', 'red', 'rgb(1,2,3)', '#ff88001', null, 5, {}]) expect(normalizeHex(bad as any)).toBeNull();
  });
  it('sanitizeDoc fixes short hex and drops junk colors', () => {
    const d = newDoc('c');
    const s = new Store(d);
    s.dispatch({ op: 'addLayer', shape: 'star' });
    const j = JSON.parse(JSON.stringify(s.doc));
    j.layers[0].params.color = '#F80';
    expect(sanitizeDoc(j).layers[0].params.color).toBe('#ff8800');
    j.layers[0].params.color = 'url(javascript:1)';
    expect(sanitizeDoc(j).layers[0].params.color).toBe('#ffd23f');
  });
});

describe('gradients', () => {
  it('clean/validate', () => {
    expect(cleanGradient(G)).toEqual(G);
    expect(cleanGradient({ ...G, stops: ['#f00', 'nope', '#00f'] })!.stops).toEqual(['#ff0000', '#0000ff']);
    expect(cleanGradient({ ...G, stops: ['#ff0000'] })).toBeNull();
    expect(cleanGradient({ ...G, stops: Array(20).fill('#123456') })!.stops.length).toBe(6);
    expect(cleanGradient({ ...G, speed: 999, angle: -1e9, by: 'evil' as any })).toMatchObject({ speed: 5, angle: -360, by: 'copy' });
    expect(cleanGradient('#ff0000')).toBeNull();
    expect(isGradient(G)).toBe(true);
    expect(isGradient({ kind: 'wave' })).toBe(false);
  });
  it('blends the stops in order', () => {
    const c = compileGradient(G);
    const o: [number, number, number] = [0, 0, 0];
    expect(c.at(0, o)).toEqual([1, 0, 0]);
    expect(c.at(1, o)).toEqual([0, 0, 1]);
    const mid = c.at(0.5, o);
    expect(mid[0]).toBeCloseTo(0.5); expect(mid[2]).toBeCloseTo(0.5);
    expect(c.at(-3, o)[0]).toBe(1); expect(c.at(9, o)[2]).toBe(1); // clamps when still
  });
  it('wraps around smoothly when it moves', () => {
    const c = compileGradient({ ...G, speed: 0.5 });
    expect(c.cyclic).toBe(true);
    const a: [number, number, number] = [0, 0, 0], b: [number, number, number] = [0, 0, 0];
    c.at(0.9999, a); c.at(0, b);
    expect(Math.abs(a[0] - b[0]) + Math.abs(a[2] - b[2])).toBeLessThan(0.01);
    expect(c.at(1.25, [0, 0, 0])).toEqual(c.at(0.25, [0, 0, 0]));
  });
  it('colors the copies of a layer across the gradient, and over time', () => {
    const s = new Store(newDoc('g'));
    s.dispatch({ op: 'addLayer', shape: 'star', spawn: 'line', spawnParams: { count: 5 } });
    const id = s.doc.layers[0].id;
    expect(s.dispatch({ op: 'setParam', layer: id, key: 'color', value: G }).ok).toBe(true);
    const buf = makeBuf(16);
    evalLayer(s.doc.layers[0], 0, s.doc.stage, buf);
    expect([buf.col[0], buf.col[1], buf.col[2]]).toEqual([1, 0, 0]);                 // first copy red
    expect(buf.col[12]).toBeCloseTo(0); expect(buf.col[14]).toBeCloseTo(1);         // last copy blue
    expect(buf.col[6]).toBeCloseTo(0.5, 1);                                          // middle is purple-ish
    // by time: every copy has the same color and it changes
    s.dispatch({ op: 'setParam', layer: id, key: 'color', value: { ...G, by: 'time', speed: 0.25 } });
    evalLayer(s.doc.layers[0], 0, s.doc.stage, buf);
    const c0 = [buf.col[0], buf.col[1], buf.col[2]];
    expect([buf.col[12], buf.col[13], buf.col[14]]).toEqual(c0);
    evalLayer(s.doc.layers[0], 1, s.doc.stage, buf);
    expect([buf.col[0], buf.col[1], buf.col[2]]).not.toEqual(c0);
  });
  it('is only allowed where the parameter says so, and survives a spell code', async () => {
    const s = new Store(newDoc('g'));
    s.dispatch({ op: 'addLayer', shape: 'star' });
    const id = s.doc.layers[0].id;
    s.dispatch({ op: 'setParam', layer: id, key: 'color', value: G });
    s.dispatch({ op: 'setParam', layer: id, key: 'fill', value: 'stripes' });
    s.dispatch({ op: 'setParam', layer: id, key: 'fillColor', value: { ...G, angle: 45 } });
    const back = await decodeSpell(await encodeSpell(s.doc));
    expect(back.layers[0].params.color).toEqual(G);
    expect(back.layers[0].params.fillColor).toMatchObject({ kind: 'gradient', angle: 45 });
    // a stage background is a plain color only
    const j = JSON.parse(JSON.stringify(s.doc)); j.stage.bg = G;
    expect(typeof sanitizeDoc(j).stage.bg).toBe('string');
  });
  it('a different gradient means a different fill texture', () => {
    const p = { fill: 'stripes', fillCount: 4, look: 'flat' } as any;
    const a = fillSig({ ...p, fillColor: G }, {}), b = fillSig({ ...p, fillColor: { ...G, angle: 90 } }, {}), c = fillSig({ ...p, fillColor: '#ff0000' }, {});
    expect(new Set([a, b, c]).size).toBe(3);
  });
  it('helpers', () => {
    expect(firstColor(G)).toBe('#ff0000');
    expect(firstColor('#abc')).toBe('#aabbcc');
    expect(firstColor(undefined, '#123456')).toBe('#123456');
    expect(shiftHue('#ff0000', 120)).toBe('#00ff00');
    expect(shiftHue('#808080', 90)).toBe('#808080');
  });
});
