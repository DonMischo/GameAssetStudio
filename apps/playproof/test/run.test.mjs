import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runShots, compareFolders, defaultOutDir } from '../src/run.mjs';
import { RUNNER } from '../src/godot.mjs';
import { encode } from '../src/image.mjs';
import { PNG } from 'pngjs';

const FAKE = fileURLToPath(new URL('../fixtures/fake-godot.mjs', import.meta.url));
const dir = () => mkdtempSync(path.join(tmpdir(), 'playproof-run-'));

function fakeGame() {
  const game = dir();
  writeFileSync(path.join(game, 'project.godot'), '; test game\n');
  return game;
}

function shotList(game, shots, extra = {}) {
  const file = path.join(dir(), 'shots.json');
  writeFileSync(file, JSON.stringify({ game, window: [64, 36], shots, ...extra }));
  return file;
}

const common = (extra = {}) => ({ godot: process.execPath, launcherArgs: [FAKE], ...extra });

test('a run: pass, error, runner problem, crash and timeout are each reported with their own status', async () => {
  const game = fakeGame();
  const before = readdirSync(game).sort();
  const shots = shotList(game, [
    { name: 'title' },
    { name: 'err_script', calls: [] },
    { name: 'problem_node' },
    { name: 'crash_here' },
    { name: 'hang_forever', timeout: 1 },
  ]);
  const out = path.join(dir(), 'out');
  const report = await runShots(common({ shotsFile: shots, out, onProgress: () => {} }));
  const by = Object.fromEntries(report.shots.map((s) => [s.name, s]));
  assert.equal(by.title.status, 'pass');
  assert.equal(by.title.frames.frames, 60);
  assert.equal(by.title.monitors.draw_calls_max, 5);
  assert.equal(by.err_script.status, 'pass', 'a script error alone does not fail a shot');
  assert.equal(by.err_script.errors[0].where, 'res://bad.gd:3');
  assert.equal(by.problem_node.status, 'error');
  assert.match(by.problem_node.problems[0], /no node at Nope/);
  assert.equal(by.crash_here.status, 'error');
  assert.equal(by.hang_forever.status, 'error');
  assert.match(by.hang_forever.problems.join(), /timed out after 1 s/);
  assert.equal(report.ok, false);
  assert.deepEqual(report.summary, { total: 5, pass: 2, fail: 0, error: 3 });
  assert.ok(existsSync(path.join(out, 'sheet.png')));
  assert.ok(existsSync(path.join(out, 'report.json')));
  assert.ok(existsSync(path.join(out, 'title.log')));
  assert.deepEqual(readdirSync(game).sort(), before, 'the game folder gets nothing new from the runner');
  const argv = JSON.parse(readFileSync(path.join(out, 'title.argv.json'), 'utf8'));
  assert.ok(argv.includes(RUNNER));
  assert.equal(argv[argv.indexOf('--path') + 1], game);
  assert.equal(argv[argv.indexOf('--resolution') + 1], '64x36');
});

test('the shot file handed to the runner has only what the runner reads, and user args go after --', async () => {
  const game = fakeGame();
  const shots = shotList(game, [{ name: 'night', args: ['--mode=night'], scene: 'res://other.tscn', input: [{ action: 'jump' }] }]);
  const out = path.join(dir(), 'out');
  await runShots(common({ shotsFile: shots, out }));
  const spec = JSON.parse(readFileSync(path.join(out, 'night.shot.json'), 'utf8'));
  assert.equal(spec.scene, 'res://other.tscn');
  assert.ok(!('args' in spec) && !('budget' in spec));
  const argv = JSON.parse(readFileSync(path.join(out, 'night.argv.json'), 'utf8'));
  assert.equal(argv[argv.length - 1], '--mode=night');
  assert.ok(argv.indexOf('--mode=night') > argv.indexOf('--'));
});

test('baseline: a new shot is noted, a same picture passes, a changed one fails, and budgets and errors count', async () => {
  const game = fakeGame();
  const base = dir();
  const shots = shotList(game, [{ name: 'a' }, { name: 'b', budget: { p95_ms: 10 } }, { name: 'slow_one' }]);
  process.env.FAKE_COLOR = '336699';
  const first = await runShots(common({ shotsFile: shots, out: path.join(dir(), 'o1'), baseline: base, updateBaseline: true, overwrite: true }));
  assert.equal(first.shots[0].compare.new, true);
  assert.ok(existsSync(path.join(base, 'a.png')), 'update copies the pictures');
  const same = await runShots(common({ shotsFile: shots, out: path.join(dir(), 'o2'), baseline: base }));
  assert.equal(same.shots[0].compare.pass, true);
  assert.equal(same.shots[0].status, 'pass');
  process.env.FAKE_COLOR = 'FF0000';
  const changed = await runShots(common({ shotsFile: shots, out: path.join(dir(), 'o3'), baseline: base, maxChanged: 1 }));
  assert.equal(changed.shots[0].compare.pass, true, 'a change allowed to cover the whole picture passes');
  const strict = await runShots(common({ shotsFile: shots, out: path.join(dir(), 'o4'), baseline: base, maxChanged: 0 }));
  assert.equal(strict.shots[0].status, 'fail');
  assert.ok(existsSync(strict.shots[0].compare.diff_png));
  delete process.env.FAKE_COLOR;
  const budget = await runShots(common({ shotsFile: shots, out: path.join(dir(), 'o5'), baseline: base, maxChanged: 1 }));
  const slow = budget.shots.find((s) => s.name === 'slow_one');
  assert.equal(slow.status, 'pass', 'no budget on slow_one');
  const bshot = budget.shots.find((s) => s.name === 'b');
  assert.equal(bshot.status, 'fail', 'p95 of 16.5 ms is over the budget of 10 ms');
});

test('budgets and fail-on-errors make a shot fail', async () => {
  const game = fakeGame();
  const shots = shotList(game, [{ name: 'b', budget: { p95_ms: 10 } }, { name: 'slow_x', budget: { worst_ms: 20 } }, { name: 'err_one' }]);
  const r = await runShots(common({ shotsFile: shots, out: path.join(dir(), 'o') }));
  assert.equal(r.shots[0].status, 'fail');
  assert.match(r.shots[0].budget_violations[0], /over the budget of 10 ms/);
  assert.equal(r.shots[1].status, 'fail');
  const strict = await runShots(common({ shotsFile: shots, out: path.join(dir(), 'o2'), only: ['err_one'], failOnErrors: true }));
  assert.equal(strict.shots[0].status, 'fail');
  const global = await runShots(common({ shotsFile: shots, out: path.join(dir(), 'o3'), only: ['b'], budgetP95Ms: 5 }));
  assert.equal(global.shots[0].status, 'fail', 'shot budget wins; global budget applies when a shot sets none');
});

test('refusals: unknown shot, not a project, existing out folder, update without baseline', async () => {
  const game = fakeGame();
  const shots = shotList(game, [{ name: 'a' }]);
  await assert.rejects(runShots(common({ shotsFile: shots, out: dir(), only: ['zzz'] })), /no shot named zzz/);
  await assert.rejects(runShots(common({ shotsFile: shotList(dir(), [{ name: 'a' }]), out: dir() })), /not a Godot project/);
  const full = dir();
  mkdirSync(full, { recursive: true });
  writeFileSync(path.join(full, 'keep.txt'), 'x');
  await assert.rejects(runShots(common({ shotsFile: shots, out: full })), /is not empty/);
  await assert.rejects(runShots(common({ shotsFile: shots, out: dir(), updateBaseline: true })), /needs a baseline/);
  const base = dir();
  writeFileSync(path.join(base, 'a.png'), encode(new PNG({ width: 1, height: 1 })));
  await assert.rejects(runShots(common({ shotsFile: shots, out: dir(), baseline: base, updateBaseline: true })), /pass overwrite/);
});

test('defaultOutDir is a fresh folder beside the shot file', () => {
  const d = defaultOutDir(path.join('C:', 'proj', 'tools', 'shots.json'));
  assert.ok(d.includes(path.join('playproof-out')));
  assert.match(path.basename(d), /^\d{8}-\d{6}$/);
});

test('compareFolders compares by name and reports missing pictures', () => {
  const a = dir();
  const b = dir();
  writeFileSync(path.join(a, 'one.png'), encode(new PNG({ width: 2, height: 2 })));
  writeFileSync(path.join(a, 'two.png'), encode(new PNG({ width: 2, height: 2 })));
  writeFileSync(path.join(b, 'one.png'), encode(new PNG({ width: 2, height: 2 })));
  const rows = compareFolders(a, b);
  assert.equal(rows[0].name, 'one.png');
  assert.equal(rows[0].pass, true);
  assert.equal(rows[1].pass, false);
  assert.match(rows[1].note, /missing/);
});
