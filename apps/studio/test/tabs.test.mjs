import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const { TABS, resolveInside } = createRequire(import.meta.url)('../src/tabs.cjs');
const root = path.resolve('/srv/app/dist');

test('every tab has a unique id and scheme, and only the allowed permissions', () => {
  assert.equal(new Set(TABS.map((t) => t.id)).size, TABS.length);
  assert.equal(new Set(TABS.map((t) => t.scheme)).size, TABS.length);
  for (const t of TABS) for (const p of t.perms) assert.equal(p, 'clipboard-sanitized-write');
});

test('apps without a page-level CSP get one as a header', () => {
  for (const id of ['palettekit', 'synthforge']) assert.match(TABS.find((t) => t.id === id).csp, /default-src 'self'/);
  // SynthForge exports MP3/OGG with WebAssembly encoders; nothing else may compile WebAssembly, and no tab may eval
  for (const t of TABS) if (t.csp) assert.equal(/'wasm-unsafe-eval'/.test(t.csp), t.id === 'synthforge', t.id);
  for (const t of TABS) if (t.csp) assert.doesNotMatch(t.csp, /'unsafe-eval'/, t.id);
});

test('resolveInside serves files below the root and refuses everything else', () => {
  assert.equal(resolveInside(root, '/'), path.join(root, 'index.html'));
  assert.equal(resolveInside(root, '/assets/a.js'), path.join(root, 'assets', 'a.js'));
  assert.equal(resolveInside(root, '/%61ssets/a.js'), path.join(root, 'assets', 'a.js'));
  for (const bad of ['/../secret', '/..%2fsecret', '/assets/../../x', '/%2e%2e/x', '/a\0b', '/%E0%A4%A']) assert.equal(resolveInside(root, bad), null, bad);
});

test('themeScript applies known themes only', () => {
  const { THEMES, themeScript } = createRequire(import.meta.url)('../src/tabs.cjs');
  assert.deepEqual(Object.keys(THEMES), ['weave', 'classic', 'cyberpunk', 'fantasy', 'ege']);
  assert.match(themeScript('ege'), /d\.dataset\.theme = "ege"/);
  assert.equal(themeScript('nope'), null);
  assert.equal(themeScript('toString'), null);
  assert.equal(themeScript('"; alert(1); "'), null);
});
