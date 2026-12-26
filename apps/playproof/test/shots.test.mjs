import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadShots, parseShots } from '../src/shots.mjs';

const ok = (shots, extra = {}) => parseShots({ shots, ...extra }, 'C:/base', 'test');

test('a minimal shot gets the defaults', () => {
  const r = ok([{ name: 'title' }]);
  const s = r.shots[0];
  assert.equal(s.name, 'title');
  assert.deepEqual(s.wait, { frames: 30, seconds: 0 });
  assert.deepEqual(s.calls, []);
  assert.deepEqual(s.input, []);
  assert.equal(s.sample_seconds, 1);
  assert.equal(s.scene, null);
  assert.equal(s.sample_seconds, 1);
  assert.equal(r.game, null);
});

test('a full shot is normalised', () => {
  const r = ok([{
    name: 'walk_1', scene: 'res://main.tscn', args: ['--mode=night'], wait: { frames: 5, seconds: 0.5 },
    calls: [{ node: '/root/Main', method: 'set_title', args: ['x'] }, { node: 'Main', method: 'reset' }],
    input: [{ action: 'move_right', at: 0.2, hold: 1 }, { action: 'jump' }],
    sample_seconds: 2, budget: { p95_ms: 20 }, timeout: 60,
  }], { game: './game', window: [1280, 720] });
  const s = r.shots[0];
  assert.equal(s.scene, 'res://main.tscn');
  assert.deepEqual(s.args, ['--mode=night']);
  assert.deepEqual(s.calls[1], { node: 'Main', method: 'reset', args: [] });
  assert.deepEqual(s.input[1], { action: 'jump', at: 0, hold: 0.1 });
  assert.deepEqual(s.budget, { p95_ms: 20 });
  assert.equal(s.timeout, 60);
  assert.deepEqual(r.window, [1280, 720]);
  assert.equal(r.game, path.resolve('C:/base', './game'));
});

test('bad shot files are refused with the shot named', () => {
  const bad = [
    [[{ name: 'has space' }], /name/],
    [[{ name: 'a' }, { name: 'a' }], /duplicate name a/],
    [[{ name: 'b', scene: 'main.tscn' }], /res:\/\//],
    [[{ name: 'c', args: ['--playproof-out=/x'] }], /prefix/],
    [[{ name: 'd', calls: [{ node: 'Main', method: 'bad name' }] }], /plain method name/],
    [[{ name: 'e', input: [{ hold: 1 }] }], /action/],
    [[{ name: 'f', input: [{ action: 'jump', hold: -1 }] }], /hold/],
    [[{ name: 'g', budget: { p95_ms: 0 } }], /budget/],
    [[{ name: 'h', wait: { frames: 1.5 } }], /frames/],
    [[{ name: 'i', timeout: 0 }], /timeout/],
  ];
  for (const [shots, re] of bad) assert.throws(() => ok(shots), re, JSON.stringify(shots));
  assert.throws(() => ok([]), /non-empty/);
  assert.throws(() => ok([{ name: 'j' }], { window: [10, 10] }), /window/);
});

test('loadShots reads a file and resolves the game next to it', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'playproof-shots-'));
  const file = path.join(dir, 'shots.json');
  writeFileSync(file, JSON.stringify({ game: '../game', shots: [{ name: 'a' }] }));
  const r = loadShots(file);
  assert.equal(r.game, path.resolve(dir, '../game'));
  writeFileSync(file, '{ nope');
  assert.throws(() => loadShots(file), /shots\.json|Unexpected|JSON/);
});
