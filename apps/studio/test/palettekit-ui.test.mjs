import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { apply, extract } from '../../palettekit/src/apply.mjs';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const MODEL = at('../../palettekit/fixtures/truhe.glb');
const tick = () => new Promise((r) => setTimeout(r));

/** Runs the real ui/palettekit/app.js on a minimal stand-in for the page. */
function page(api) {
  const make = () => {
    const on = {}, kids = [];
    return { on, kids, className: '', append: (...k) => kids.push(...k), replaceChildren: () => { kids.length = 0; }, removeAttribute() {}, addEventListener: (type, fn) => { on[type] = fn; } };
  };
  const ids = {};
  const document = { getElementById: (id) => (ids[id] ??= make()), createElement: make };
  vm.runInNewContext(fs.readFileSync(at('../ui/palettekit/app.js'), 'utf8'), { document, window: { palettekit: { preview: async () => ({ png: '' }), ...api } }, setTimeout, clearTimeout });
  const field = (i) => ids.strips.kids[i].kids[0];
  return {
    click: async (id) => { ids[id].on.click(); await tick(); },
    names: () => ids.strips.kids.map((row) => row.kids[0].value),
    type: (i, text) => { const f = field(i); f.value = text; f.on.input(); },
    // like a person: delete the old name letter by letter, then type the new one
    retype: (i, to) => { const f = field(i); while (f.value) { f.value = f.value.slice(0, -1); f.on.input(); } for (const c of to) { f.value += c; f.on.input(); } },
    remove: (i) => ids.strips.kids[i].kids[3].on.click(),
  };
}

async function open(palette) {
  let sent;
  const p = page({ open: async () => ({ file: 'x.glb', palette }), apply: async (v) => { sent = JSON.parse(JSON.stringify(v)); return null; } });
  await p.click('openModel');
  return { ...p, sent: async () => { await p.click('apply'); return sent; } };
}

test('a renamed strip still colours the material it came from', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-ui-'));
  try {
    const p = await open(await extract(MODEL)), before = p.names();
    before.forEach((n, i) => p.retype(i, `neu ${i}`));
    const palette = await p.sent();
    assert.deepEqual(palette.map, Object.fromEntries(before.map((n, i) => [n, `neu ${i}`])));   // no entry for a half-typed name
    assert.ok((await apply(MODEL, palette, path.join(dir, 'out.glb'))).primitives > 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('renaming keeps strips apart when names touch, and leaves nothing behind when undone', async () => {
  const palette = { strips: [{ name: 'zahn', color: '#ffffff' }, { name: 'z', color: '#ff0000' }] };
  let p = await open(palette);
  p.retype(0, 'zunge');                                       // passes through "z", the other strip's name
  p.retype(1, 'rot');
  assert.deepEqual((await p.sent()).map, { zahn: 'zunge', z: 'rot' });
  p.retype(0, 'zahn');
  assert.deepEqual((await p.sent()).map, { z: 'rot' });
  p = await open(palette);                                    // swapped names
  p.type(0, 'z'); p.type(1, 'zahn');
  assert.deepEqual((await p.sent()).map, { zahn: 'z', z: 'zahn' });
});

test('"map" entries of a loaded palette follow a rename, and go when their strip is removed', async () => {
  const palette = { strips: [{ name: 'holz', color: '#885522' }, { name: 'eisen', color: '#888888' }], map: { brett: 'holz', haut: 'haut', eisen: 'holz' } };
  const p = await open(palette);
  p.retype(0, 'eiche');
  assert.deepEqual((await p.sent()).map, { brett: 'eiche', haut: 'haut', eisen: 'eiche', holz: 'eiche' });
  p.retype(1, 'stahl');                                       // material "eisen" belongs to the other strip
  assert.deepEqual((await p.sent()).map, { brett: 'eiche', haut: 'haut', eisen: 'eiche', holz: 'eiche' });
  p.remove(0);
  assert.deepEqual((await p.sent()).map, { haut: 'haut' });
});
