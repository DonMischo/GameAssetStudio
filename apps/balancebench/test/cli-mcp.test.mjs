import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'src', 'cli.mjs');
const MCP = path.join(ROOT, 'src', 'mcp.mjs');
const EXAMPLE = path.join(ROOT, 'examples', 'lantern-town.json');
const dir = mkdtempSync(path.join(tmpdir(), 'balancebench-'));
const write = (name, obj) => { const p = path.join(dir, name); writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj)); return p; };
const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

test.after(() => rmSync(dir, { recursive: true, force: true }));

test('cli: example model passes its targets, exit 0', () => {
  const r = cli('check', EXAMPLE, '--runs', '100');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /4 of 4 targets met/);
});

test('cli: a missed target exits 1', () => {
  const p = write('miss.json', {
    time: { ticks: 3 }, state: { x: 0 }, rules: [{ name: 'g', do: ['x += 1'] }], measures: { x: 'x' },
    targets: [{ name: 'too big', metric: 'measure:x', stat: 'median', between: [100, 200] }],
  });
  const r = cli('check', p, '--runs', '5');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /MISS too big/);
});

test('cli: a model error or bad usage exits 2 with a message', () => {
  const bad = write('bad.json', { time: { ticks: 1 }, state: { x: 0 }, rules: [{ name: 'r', do: ['x = nope'] }] });
  const r = cli('run', bad);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown name "nope"/);
  const r2 = cli('run', EXAMPLE, '--runs', '99999999');
  assert.equal(r2.status, 2);
});

test('cli: a .mjs module adds a post measure and functions', () => {
  const r = cli('run', path.join(ROOT, 'examples', 'post-hook.mjs'), '--runs', '20');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /share_of_samples_with_oil/);
});

test('cli: html output is self-contained, escapes model text, and refuses to overwrite', () => {
  const p = write('escape.json', {
    name: '<img src=x onerror=alert(1)>', time: { ticks: 2 }, state: { x: 0 }, rules: [{ name: 'g', do: ['x += 1'] }],
    measures: { x: 'x' },
  });
  const out = path.join(dir, 'report.html');
  const r = cli('run', p, '--runs', '3', '--html', out);
  assert.equal(r.status, 0, r.stderr);
  const html = readFileSync(out, 'utf8');
  assert.ok(!/<script/i.test(html));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;img'));
  assert.ok(!/https?:\/\//.test(html.replace(/xmlns="[^"]*"/g, '')));
  const again = cli('run', p, '--runs', '3', '--html', out);
  assert.equal(again.status, 2);
  assert.match(again.stderr, /--force/);
});

const mcpLines = (...msgs) => spawnSync(process.execPath, [MCP], { input: msgs.map((m) => JSON.stringify(m)).join('\n') + '\n', encoding: 'utf8' });
const call = (id, name, args) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

test('mcp: handshake, tool list, and a bounded check', () => {
  const r = mcpLines({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' }, call(3, 'balancebench_check', { modelPath: EXAMPLE, runs: 50 }));
  const lines = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines[0].result.serverInfo.name, 'balancebench');
  const names = lines[1].result.tools.map((t) => t.name);
  assert.deepEqual(names.sort(), ['balancebench_check', 'balancebench_compare', 'balancebench_simulate', 'balancebench_sweep', 'balancebench_validate']);
  assert.ok(lines[2].result.content[0].text.includes('targets met'));
});

test('mcp: refuses .mjs modules, relative paths, oversized runs and html outside the rules', () => {
  const modPath = path.join(ROOT, 'examples', 'post-hook.mjs');
  const r = mcpLines(
    call(1, 'balancebench_validate', { modelPath: modPath }),
    call(2, 'balancebench_validate', { modelPath: 'lantern-town.json' }),
    call(3, 'balancebench_simulate', { modelPath: EXAMPLE, runs: 5000 }),
    call(4, 'balancebench_simulate', { modelPath: EXAMPLE, runs: 5, html: 'relative.html' }),
    call(5, 'balancebench_simulate', { modelPath: EXAMPLE, runs: 5, html: path.join(dir, 'mcp.txt') }),
    call(6, 'balancebench_simulate', { modelPath: EXAMPLE, runs: 5, set: { nope: 1 } }),
  );
  const lines = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  const texts = lines.map((l) => l.result?.content?.[0]?.text ?? '');
  assert.ok(lines.every((l) => l.result?.isError), 'all six calls should be errors');
  assert.match(texts[0], /must end with .json/);
  assert.match(texts[1], /absolute path/);
  assert.match(texts[2], /above the mcp limit/);
  assert.match(texts[3], /absolute path/);
  assert.match(texts[4], /must end with .html/);
  assert.match(texts[5], /"nope" is not a param/);
});

test('mcp: an inline model object runs without touching the file system', () => {
  const r = mcpLines(call(1, 'balancebench_simulate', { model: { time: { ticks: 2 }, state: { x: 0 }, rules: [{ name: 'g', do: ['x += 1'] }], measures: { x: 'x' } }, runs: 4 }));
  const out = JSON.parse(r.stdout.trim());
  assert.match(out.result.content[0].text, /final|x/);
  assert.equal(existsSync(path.join(dir, 'x.html')), false);
});

test('mcp: an oversized inline model is refused, and a member-like metric is refused', () => {
  const big = { time: { ticks: 1 }, state: { x: 0 }, rules: [{ name: 'g', do: ['x += 1'] }], description: 'a'.repeat(2.1 * 1024 * 1024) };
  const r = mcpLines(call(1, 'balancebench_validate', { model: big }),
    call(2, 'balancebench_check', { model: { time: { ticks: 1 }, state: { x: 0 }, rules: [{ name: 'g', do: ['x += 1'] }], marks: { ok: { when: 'x >= 1' } }, targets: [{ metric: 'mark:constructor', stat: 'reached', between: [0, 1] }] } }));
  const lines = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  assert.match(lines[0].result.content[0].text, /larger than 2 MB/);
  assert.match(lines[1].result.content[0].text, /no mark named "constructor"/);
});
