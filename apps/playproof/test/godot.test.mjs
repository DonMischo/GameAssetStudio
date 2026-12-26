import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { findGodot, runProcess, scriptErrors, shotArgv, RUNNER } from '../src/godot.mjs';

test('the command line: project, runner, window, then the shot arguments after --', () => {
  const argv = shotArgv({ game: 'G', shotFile: 'S.json', out: 'O', window: [640, 360], userArgs: ['--mode=night'], prefix: ['x.mjs'] });
  assert.deepEqual(argv, ['x.mjs', '--path', 'G', '--script', RUNNER, '--resolution', '640x360', '--',
    '--playproof-shot=S.json', '--playproof-out=O', '--mode=night']);
  assert.ok(RUNNER.endsWith(path.join('godot', 'playproof_runner.gd')));
  assert.ok(!shotArgv({ game: 'G', shotFile: 'S', out: 'O' }).includes('--resolution'));
});

test('the executable: explicit, then GODOT, then PATH', () => {
  assert.equal(findGodot({ godot: 'godot-custom', env: {} }), 'godot-custom');
  assert.equal(findGodot({ env: { GODOT: 'godot-env' } }), 'godot-env');
  assert.equal(findGodot({ env: {} }), 'godot');
  assert.throws(() => findGodot({ godot: path.join('no', 'such', 'godot.exe'), env: {} }), /not found/);
});

test('script errors are found with their res:// location; warnings are only counted', () => {
  const log = [
    'Godot Engine v4.8',
    'ERROR: fixture: failing on purpose',
    '   at: push_error (core/variant/variant_utility.cpp:1024)',
    '   GDScript backtrace (most recent call first):',
    '       [0] fail_on_purpose (res://main.gd:28)',
    'WARNING: something minor',
    'SCRIPT ERROR: Parse Error: Unexpected token.',
    '          at: GDScript::reload (res://bad.gd:3)',
    'plain print line',
    'ERROR: fixture: failing on purpose',
    '       [0] fail_on_purpose (res://main.gd:28)',
  ].join('\n');
  const r = scriptErrors(log);
  assert.equal(r.warnings, 1);
  assert.equal(r.total, 3);
  assert.deepEqual(r.errors, [
    { level: 'ERROR', message: 'fixture: failing on purpose', where: 'res://main.gd:28', count: 2 },
    { level: 'SCRIPT ERROR', message: 'Parse Error: Unexpected token.', where: 'res://bad.gd:3', count: 1 },
  ]);
});

test('a process that never ends is stopped at the timeout and reported as timed out', async () => {
  const r = await runProcess(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { timeoutMs: 300 });
  assert.equal(r.timedOut, true);
});

test('a missing program is reported, not thrown', async () => {
  const r = await runProcess(path.join('no', 'such', 'program-xyz'), [], { timeoutMs: 5000 });
  assert.ok(r.error);
});
