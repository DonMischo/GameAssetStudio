// Every app ships its own copy of the shared colour themes (so each still builds on its own); they must stay identical.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COPIES = ['apps/pixelweave/src', 'apps/wondervfx/src', 'apps/synthforge/web', 'apps/studio/ui/shell', 'apps/studio/ui/palettekit']
  .map((d) => path.join(d, 'themes.css'));
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

test('every app has the same themes.css', () => {
  const first = read(COPIES[0]);
  for (const f of COPIES.slice(1)) assert.equal(read(f), first, `${f} differs from ${COPIES[0]}`);
});

test('every theme defines every token', () => {
  const blocks = [...read(COPIES[0]).matchAll(/\[data-theme="(\w+)"\][^{]*\{([^}]*)\}/g)];
  assert.deepEqual(blocks.map((b) => b[1]), ['weave', 'classic', 'cyberpunk', 'fantasy', 'ege']);
  const tokens = (body) => [...body.matchAll(/(--[\w-]+):/g)].map((m) => m[1]).sort();
  const want = tokens(blocks[0][2]);
  for (const [, id, body] of blocks) assert.deepEqual(tokens(body), want, id);
});
