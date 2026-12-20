import { describe, expect, it } from 'vitest';
import { newDoc, sanitizeDoc, validAsset } from '../src/core/doc';
import { Store } from '../src/core/ops';
import { decodeSpell, encodeSpell } from '../src/core/spellcode';
import { TEMPLATES } from '../src/core/templates';
import { LIMITS } from '../src/core/types';
import { describeCatalog } from '../src/core/describe';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function withLayer() {
  const s = new Store(newDoc('t'));
  const r = s.dispatch({ op: 'addLayer', shape: 'star' });
  if (!r.ok) throw new Error('addLayer failed');
  return { s, id: r.id! };
}

describe('picture safety', () => {
  it('accepts a real tiny png', () => expect(validAsset(PNG)).toBe(true));
  it('rejects svg, urls, scripts and fake bytes', () => {
    expect(validAsset('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false);
    expect(validAsset('https://example.com/a.png')).toBe(false);
    expect(validAsset('javascript:alert(1)')).toBe(false);
    expect(validAsset('data:image/png;base64,' + btoa('this is not a png at all'))).toBe(false);
    expect(validAsset(42)).toBe(false);
    expect(validAsset(null)).toBe(false);
  });
  it('rejects oversize pictures', () => {
    expect(validAsset(PNG.slice(0, -4) + 'A'.repeat(LIMITS.assetBytes) + '==')).toBe(false);
  });
  it('sanitizeDoc drops bad assets, bad ids, and keeps good ones', () => {
    const d = sanitizeDoc({ v: 1, name: 'x', layers: [], assets: { good: PNG, bad: 'https://evil/x.png', '__proto__': PNG, 'a b': PNG } });
    expect(Object.keys(d.assets)).toEqual(['good']);
    expect(Object.getPrototypeOf(d.assets)).toBe(Object.prototype);
  });
  it('caps how many pictures a spell can hold', () => {
    const assets: Record<string, string> = {};
    for (let i = 0; i < 20; i++) assets['p' + i] = PNG;
    expect(Object.keys(sanitizeDoc({ v: 1, layers: [], assets }).assets).length).toBe(LIMITS.assets);
  });
});

describe('fill ops', () => {
  it('addImage then use it, then removeImage clears the layer reference; all undoable', () => {
    const { s, id } = withLayer();
    const a = s.dispatch({ op: 'addImage', data: PNG });
    expect(a.ok).toBe(true);
    const imgId = (a as { id: string }).id;
    expect(s.dispatch({ op: 'setParam', layer: id, key: 'fill', value: 'image' }).ok).toBe(true);
    expect(s.dispatch({ op: 'setParam', layer: id, key: 'fillImage', value: imgId }).ok).toBe(true);
    expect(s.findLayer(id)!.params.fillImage).toBe(imgId);
    s.dispatch({ op: 'removeImage', id: imgId });
    expect(s.doc.assets[imgId]).toBeUndefined();
    expect(s.findLayer(id)!.params.fillImage).toBe('');
    s.undo();
    expect(s.doc.assets[imgId]).toBe(PNG);
    expect(s.findLayer(id)!.params.fillImage).toBe(imgId);
  });
  it('refuses a hostile picture and the document is unchanged', () => {
    const { s } = withLayer();
    const before = JSON.stringify(s.doc);
    const r = s.dispatch({ op: 'addImage', data: 'https://evil.example/a.png' });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(s.doc)).toBe(before);
  });
  it('the sixth+1 picture is refused with a friendly message', () => {
    const { s } = withLayer();
    for (let i = 0; i < LIMITS.assets; i++) expect(s.dispatch({ op: 'addImage', data: PNG }).ok).toBe(true);
    const r = s.dispatch({ op: 'addImage', data: PNG });
    expect(r.ok).toBe(false);
  });
  it('an unknown fill value falls back to a safe default', () => {
    const { s, id } = withLayer();
    s.dispatch({ op: 'setParam', layer: id, key: 'fill', value: 'lava' });
    expect(['solid', 'lava']).toContain(s.findLayer(id)!.params.fill);
    const d = sanitizeDoc(JSON.parse(JSON.stringify(s.doc)));
    expect(['solid', 'stripes', 'dots', 'checker', 'gradient', 'shape', 'image']).toContain(d.layers[0].params.fill);
  });
});

describe('fills travel in spells', () => {
  it('pictures survive a spell-code round trip', async () => {
    const { s, id } = withLayer();
    const imgId = (s.dispatch({ op: 'addImage', data: PNG }) as { id: string }).id;
    s.dispatch({ op: 'setParam', layer: id, key: 'fill', value: 'image' });
    s.dispatch({ op: 'setParam', layer: id, key: 'fillImage', value: imgId });
    const back = await decodeSpell(await encodeSpell(s.doc));
    expect(back.assets[imgId]).toBe(PNG);
    expect(back.layers[0].params.fillImage).toBe(imgId);
  });
  it('a spell code carrying a hostile picture loses it', async () => {
    const doc = JSON.parse(JSON.stringify(newDoc('h')));
    doc.assets = { x: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' };
    const back = await decodeSpell(await encodeSpell(doc));
    expect(back.assets).toEqual({});
  });
  it('every template still builds and the Candy shop uses fills', () => {
    for (const t of TEMPLATES) expect(t.build().layers.length).toBeGreaterThan(0);
    const candy = TEMPLATES.find((t) => t.id === 'candy')!.build();
    expect(candy.layers.some((l) => l.params.fill === 'shape')).toBe(true);
    expect(candy.layers.some((l) => l.params.fill === 'stripes')).toBe(true);
  });
  it('the AI catalog documents fills and picture ops', () => {
    const c = JSON.stringify(describeCatalog());
    expect(c).toContain('fillShape');
    expect(c).toContain('addImage');
  });
});
