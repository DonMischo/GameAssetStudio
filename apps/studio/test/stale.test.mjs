import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isStale } from '../scripts/stale.mjs';

test('an app is rebuilt when its page sources are newer than its build, and only then', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stale-'));
  const write = (file, seconds) => {
    const p = path.join(root, file);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, ''); fs.utimesSync(p, seconds, seconds);
  };
  try {
    write('src/deep/a.ts', 1000); write('web/style.css', 1000); write('package.json', 1000);
    assert.equal(isStale(root), true);                         // never built
    write('dist/index.html', 2000);
    assert.equal(isStale(root), false);
    write('test/a.test.ts', 3000); write('node_modules/x/index.js', 3000); write('README.md', 3000);
    assert.equal(isStale(root), false);                        // not part of the page
    for (const file of ['src/deep/a.ts', 'web/style.css', 'package.json']) {
      write(file, 3000); assert.equal(isStale(root), true, file); write(file, 1000);
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
