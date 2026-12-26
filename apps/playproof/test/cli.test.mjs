import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { encode } from '../src/image.mjs';

const CLI = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

test('help, and no command is a usage error', () => {
  const h = cli('--help');
  assert.equal(h.status, 0);
  assert.match(h.stdout, /playproof run/);
  assert.match(h.stdout, /--update-baseline/);
  const none = cli();
  assert.equal(none.status, 2);
});

test('compare: exit 0 when the pictures match, 1 when one differs, 2 when a folder is missing', () => {
  const a = mkdtempSync(path.join(tmpdir(), 'pp-cmp-a-'));
  const b = mkdtempSync(path.join(tmpdir(), 'pp-cmp-b-'));
  const png = encode(new PNG({ width: 4, height: 4 }));
  writeFileSync(path.join(a, 'x.png'), png);
  writeFileSync(path.join(b, 'x.png'), png);
  const same = cli('compare', a, b);
  assert.equal(same.status, 0, same.stderr + same.stdout);
  assert.match(same.stdout, /pass  x\.png/);
  const other = new PNG({ width: 4, height: 4 });
  other.data.fill(255);
  writeFileSync(path.join(b, 'x.png'), encode(other));
  assert.equal(cli('compare', a, b).status, 1);
  const missing = cli('compare', a);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /needs a baseline folder/);
});

test('run: a bad shot file is a setup error with the message on stderr', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pp-cli-'));
  const file = path.join(dir, 'shots.json');
  writeFileSync(file, '{"shots": []}');
  const r = cli('run', file, '--godot', process.execPath);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /non-empty "shots"/);
});
