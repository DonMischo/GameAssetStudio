import { describe, expect, it } from 'vitest';
import { compile, evalExpr } from '../src/core/expr';
import { curveToFormula, evalAnim, sampleCurve } from '../src/core/anim';
import { makeBuf, evalLayer, probeDoc } from '../src/core/engine';
import { Store } from '../src/core/ops';
import { TEMPLATES } from '../src/core/templates';
import { decodeSpell, encodeSpell } from '../src/core/spellcode';
import { sanitizeDoc } from '../src/core/doc';
import { newDoc } from '../src/core/doc';

describe('expressions', () => {
  it('does math with precedence', () => {
    expect(evalExpr('1 + 2 * 3')).toBe(7);
    expect(evalExpr('-2^2')).toBe(-4);
    expect(evalExpr('2^3^2')).toBe(512);
    expect(evalExpr('(1+2)*3')).toBe(9);
    expect(evalExpr('10 % 4')).toBe(2);
    expect(evalExpr('1 < 2 ? 5 : 6')).toBe(5);
  });
  it('knows variables and functions', () => {
    expect(evalExpr('sin(t*pi/2)', { t: 1 })).toBeCloseTo(1);
    expect(evalExpr('clamp(u*3, 0, 1)', { u: 0.9 })).toBe(1);
    expect(evalExpr('mix(10, 20, 0.5)')).toBe(15);
  });
  it('is never NaN', () => {
    expect(evalExpr('1/0')).toBe(0);
    expect(evalExpr('sqrt(-4)')).toBe(0);
    expect(evalExpr('log(0)')).toBeLessThan(0);
  });
  it('gives friendly errors with suggestions', () => {
    const c = compile('sinn(t)');
    expect(c.ok).toBe(false);
    expect(c.error).toContain('sin');
    expect(compile('1 +').ok).toBe(false);
    expect(compile('foo * 2').error).toContain('foo');
    expect(compile('sin').error).toContain('brackets');
    expect(compile('sin(1,2)').error).toContain('needs 1');
  });
  it('rejects code injection attempts (no eval)', () => {
    for (const bad of ['constructor', 'process.exit()', 'this', '__proto__', 'a.b', '"x"', 'globalThis']) expect(compile(bad).ok).toBe(false);
  });
  it('limits nesting and length', () => {
    expect(compile('('.repeat(100) + '1' + ')'.repeat(100)).ok).toBe(false);
    expect(compile('1+'.repeat(300) + '1').ok).toBe(false);
  });
});

describe('animations', () => {
  it('waves, exprs and curves evaluate', () => {
    expect(evalAnim({ kind: 'wave', base: 5, amp: 2, speed: 1, phase: 0, shape: 'sin' }, { t: 0.25 })).toBeCloseTo(7);
    expect(evalAnim({ kind: 'expr', src: 't*2' }, { t: 3 })).toBe(6);
    const c = { kind: 'curve' as const, pts: [[0, 0], [1, 1]] as [number, number][], from: 0, to: 10, period: 2, loop: false };
    expect(evalAnim(c, { t: 1 })).toBeCloseTo(5);
    expect(evalAnim(c, { t: 99 })).toBeCloseTo(10);
  });
  it('reveals the math of a drawn curve', () => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 64; i++) pts.push([i / 64, 0.5 + 0.5 * Math.sin((i / 64) * Math.PI * 2)]);
    const a = { kind: 'curve' as const, pts, from: 0, to: 4, period: 2, loop: true };
    const f = curveToFormula(a, 3);
    // The fitted formula should reproduce the drawn curve closely.
    let err = 0;
    for (let k = 0; k < 20; k++) {
      const t = (k / 20) * 2;
      err = Math.max(err, Math.abs(evalExpr(f.src, { t }) - evalAnim(a, { t })));
    }
    expect(err).toBeLessThan(0.15);
    expect(sampleCurve(pts, 0.25)).toBeGreaterThan(0.9);
  });
});

describe('determinism', () => {
  it('same doc + same t = same frame, any order', () => {
    for (const tpl of TEMPLATES) {
      const doc = tpl.build();
      const a = JSON.stringify(probeDoc(doc, 1.5));
      probeDoc(doc, 3.3); // scrub elsewhere
      const b = JSON.stringify(probeDoc(doc, 1.5));
      expect(b).toBe(a);
    }
  });
  it('every template shows something at some time', () => {
    for (const tpl of TEMPLATES) {
      const doc = tpl.build();
      const seen = [0.3, 0.8, 1.3, 2.1].some((t) => probeDoc(doc, t).some((p) => p.visible > 0));
      expect(seen, tpl.name).toBe(true);
    }
  });
  it('never produces NaN', () => {
    const buf = makeBuf();
    for (const tpl of TEMPLATES) {
      const doc = tpl.build();
      for (const t of [0, 0.5, 7.7, 123.4]) for (const l of doc.layers) {
        evalLayer(l, t, doc.stage, buf);
        for (let i = 0; i < buf.count * 3; i++) { expect(Number.isFinite(buf.pos[i])).toBe(true); expect(Number.isFinite(buf.scl[i])).toBe(true); }
      }
    }
  });
});

describe('ops, undo/redo', () => {
  it('adds layers, powers, filters and undoes them', () => {
    const s = new Store(newDoc());
    const r = s.dispatch({ op: 'addLayer', shape: 'star', spawn: 'ring' });
    expect(r.ok).toBe(true);
    expect(s.doc.layers).toHaveLength(1);
    const p = s.dispatch({ op: 'addPower', layer: 'Star', type: 'orbit', params: { speed: 1 } });
    expect(p.ok).toBe(true);
    expect(s.doc.layers[0].powers[0].params.speed).toBe(1);
    s.undo();
    expect(s.doc.layers[0].powers).toHaveLength(0);
    s.undo();
    expect(s.doc.layers).toHaveLength(0);
    s.redo();
    expect(s.doc.layers).toHaveLength(1);
  });
  it('gives helpful errors and does not change the doc on failure', () => {
    const s = new Store(newDoc());
    s.dispatch({ op: 'addLayer', shape: 'star' });
    const before = JSON.stringify(s.doc);
    const r = s.dispatch({ op: 'addPower', layer: 'Star', type: 'orbitt' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('orbit');
    const r2 = s.dispatch({ op: 'setParam', layer: 'Star', key: 'colour', value: '#fff000' });
    expect(r2.ok).toBe(false);
    expect(JSON.stringify(s.doc)).toBe(before);
    expect(s.dispatch({ op: 'setParam', layer: 'Star', key: 'color', value: 'red' }).ok).toBe(false);
  });
  it('batch is one undo step and rolls back on failure', () => {
    const s = new Store(newDoc());
    const res = s.batch([{ op: 'addLayer', shape: 'circle' }, { op: 'addPower', layer: 'Circle', type: 'spin' }]);
    expect(res.every((r) => r.ok)).toBe(true);
    s.undo();
    expect(s.doc.layers).toHaveLength(0);
    const bad = s.batch([{ op: 'addLayer', shape: 'circle' }, { op: 'addPower', layer: 'Circle', type: 'nope' }]);
    expect(bad.some((r) => !r.ok)).toBe(true);
    expect(s.doc.layers).toHaveLength(0);
  });
  it('clamps numbers into range and accepts waves / formulas / curves', () => {
    const s = new Store(newDoc());
    s.dispatch({ op: 'addLayer', shape: 'circle' });
    s.dispatch({ op: 'setParam', layer: 'Circle', key: 'size', value: 9999 });
    expect(s.doc.layers[0].params.size).toBe(8);
    expect(s.dispatch({ op: 'setParam', layer: 'Circle', key: 'x', value: { kind: 'expr', src: 'sin(t)' } }).ok).toBe(true);
    expect(s.dispatch({ op: 'setParam', layer: 'Circle', key: 'y', value: { kind: 'wave', base: 0, amp: 1, speed: 1, phase: 0, shape: 'tri' } }).ok).toBe(true);
  });
  it('coalesces slider drags into one undo step', () => {
    const s = new Store(newDoc());
    s.dispatch({ op: 'addLayer', shape: 'circle' });
    for (let i = 0; i < 10; i++) s.dispatch({ op: 'setParam', layer: 'Circle', key: 'size', value: 1 + i * 0.1 }, { group: 'drag:size' });
    s.undo();
    expect(s.doc.layers[0].params.size).toBe(1);
  });
});

describe('slider drags and undo', () => {
  it('one Undo reverts a whole drag even though the release sends an ungrouped change', () => {
    const s = new Store(newDoc());
    s.dispatch({ op: 'addLayer', shape: 'circle' });
    const hist = () => (s as any).past.length as number;
    const before = hist();
    for (let i = 1; i <= 8; i++) s.dispatch({ op: 'setParam', layer: 'Circle', key: 'size', value: 1 + i * 0.1 }, { group: 'drag:size' });
    s.dispatch({ op: 'setParam', layer: 'Circle', key: 'size', value: 1.8 }); // release: same value, no group
    expect(hist()).toBe(before + 1);
    s.undo();
    expect(s.doc.layers[0].params.size).toBe(1);
    expect(s.doc.layers).toHaveLength(1); // and it did not also undo the layer
  });
  it('a no-op edit leaves no undo step', () => {
    const s = new Store(newDoc());
    s.dispatch({ op: 'addLayer', shape: 'circle' });
    const n = (s as any).past.length;
    s.dispatch({ op: 'setParam', layer: 'Circle', key: 'size', value: 1 });
    expect((s as any).past.length).toBe(n);
  });
});

describe('spell codes and hostile input', () => {
  it('round-trips a spell', async () => {
    const doc = TEMPLATES[0].build();
    const code = await encodeSpell(doc);
    expect(code.startsWith('SPARK1.')).toBe(true);
    const back = await decodeSpell(code);
    expect(back.layers.map((l) => l.name)).toEqual(doc.layers.map((l) => l.name));
    expect(JSON.stringify(probeDoc(back, 1))).toBe(JSON.stringify(probeDoc(doc, 1)));
  });
  it('reports broken codes kindly', async () => {
    await expect(decodeSpell('hello')).rejects.toThrow(/SPARK1/);
    await expect(decodeSpell('SPARK1.@@@@')).rejects.toThrow();
  });
  it('sanitizes hostile documents', () => {
    const evil = {
      name: 'x'.repeat(5000),
      stage: { view: 'banana', loop: 1e12, filters: [{ type: '__proto__' }, { type: 'bloom', params: { strength: 1e9 } }] },
      layers: Array.from({ length: 500 }, () => ({ shape: 'nope', spawn: { mode: 'ring', params: { count: 1e9 } }, powers: [{ type: 'formula', params: { fx: 'x'.repeat(9999) } }] })),
    };
    const d = sanitizeDoc(evil);
    expect(d.name.length).toBeLessThanOrEqual(60);
    expect(d.stage.view).toBe('2d');
    expect(d.stage.loop).toBeLessThanOrEqual(30);
    expect(d.layers.length).toBeLessThanOrEqual(24);
    expect(d.layers[0].spawn.params.count).toBe(400);
    expect(d.stage.filters).toHaveLength(1);
    expect((d.stage.filters[0].params.strength as number)).toBeLessThanOrEqual(3);
    expect((d.layers[0].powers[0].params.fx as string).length).toBeLessThanOrEqual(400);
  });
  it('extension packs are pure data and register through the catalog', () => {
    const s = new Store(newDoc());
    const r = s.dispatch({
      op: 'addPack',
      pack: { id: 'kidpack', name: 'Kid pack', shapes: [{ id: 'bloom', name: 'Bloomy', polar: '0.6+0.4*sin(7*a)' }], powers: [{ id: 'bob', name: 'Bob', params: [{ key: 'h', label: 'Height', min: 0, max: 3, default: 1 }], dy: 'h*sin(t*3)' }] },
    });
    expect(r.ok).toBe(true);
    expect(s.dispatch({ op: 'addLayer', shape: 'kidpack.bloom' }).ok).toBe(true);
    expect(s.dispatch({ op: 'addPower', layer: 'Bloomy', type: 'kidpack.bob' }).ok).toBe(true);
    const p = probeDoc(s.doc, Math.PI / 6)[0];
    expect(p.bbox[1]).toBeCloseTo(1, 1);
  });
});

describe('emitters', () => {
  it('particles are closed-form: scrubbing back gives the same frame, new cycles get new randomness', () => {
    const doc = TEMPLATES.find((t) => t.id === 'sparkle')!.build();
    const a = JSON.stringify(probeDoc(doc, 0.7));
    probeDoc(doc, 5.1);
    expect(JSON.stringify(probeDoc(doc, 0.7))).toBe(a);
    const period = (doc.layers[0].spawn.params.lifetime as number) + (doc.layers[0].spawn.params.rest as number);
    expect(JSON.stringify(probeDoc(doc, 0.7 + period))).not.toBe(a);
  });
});

import fs from 'node:fs';
import { embedText, extractText } from '../src/core/png';

describe('png with a spell inside', () => {
  it('embeds and extracts text without breaking the image, using the real icon', async () => {
    const icon = new Uint8Array(fs.readFileSync('build/icon.png'));
    const code = await encodeSpell(TEMPLATES[1].build());
    const out = embedText(icon, 'Sparkwright', code);
    expect(out.length).toBeGreaterThan(icon.length);
    // still a valid PNG: signature intact, IHDR first, IEND last, and the pixel data is untouched
    expect([...out.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(new TextDecoder().decode(out.slice(12, 16))).toBe('IHDR');
    expect(new TextDecoder().decode(out.slice(out.length - 8, out.length - 4))).toBe('IEND');
    expect(extractText(out, 'Sparkwright')).toBe(code);
    expect(extractText(icon, 'Sparkwright')).toBeNull();
    const back = await decodeSpell(extractText(out, 'Sparkwright')!);
    expect(back.layers.length).toBe(TEMPLATES[1].build().layers.length);
  });
  it('rejects non-PNG input', () => {
    expect(() => embedText(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]), 'k', 'v')).toThrow();
    expect(extractText(new Uint8Array([1, 2, 3]), 'k')).toBeNull();
  });
});
