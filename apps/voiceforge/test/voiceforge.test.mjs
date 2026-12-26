// Node side only: no Python, no downloads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const file = (root, rel, text = 'x') => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); };
const cli = (home, ...args) => spawnSync(process.execPath, [join(src, 'cli.mjs'), ...args], { env: { ...process.env, VOICEFORGE_HOME: home }, encoding: 'utf8' });

test('status reports what is set up and which voices exist', () => {
  const home = mkdtempSync(join(tmpdir(), 'vf-'));
  const empty = JSON.parse(cli(home, 'status').stdout);
  assert.deepEqual(empty.parts.map((p) => p.id), ['qwen', 'voxcpm', 'chatterbox', 'whisper']);
  assert.ok(empty.parts.every((p) => !p.ready));
  assert.deepEqual(empty.voices, []);
  file(home, 'models/qwen/model.safetensors');
  file(home, 'models/qwen/speech_tokenizer/model.safetensors');
  mkdirSync(join(home, 'venvs/qwen/Lib/site-packages/qwen_tts'), { recursive: true });
  file(home, 'recordings/goblin/consent.txt');
  file(home, 'trained/goblin/qwen-plain/model.json', '{}');
  mkdirSync(join(home, 'trained/goblin/qwen-tagged.new'), { recursive: true });
  const s = JSON.parse(cli(home, 'status').stdout);
  assert.deepEqual(s.parts.filter((p) => p.ready).map((p) => p.id), ['qwen']);
  assert.deepEqual(s.voices, [{ name: 'goblin', consent: true, trained: ['qwen-plain'] }]);
});

test('an unknown command explains the usage', () => {
  const r = cli(mkdtempSync(join(tmpdir(), 'vf-')), 'sing');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /usage: voiceforge/);
});

test('the MCP server offers the status tool', async () => {
  const p = spawn(process.execPath, [join(src, 'mcp.mjs')], { env: { ...process.env, VOICEFORGE_HOME: mkdtempSync(join(tmpdir(), 'vf-')) } });
  let buf = ''; const waiting = new Map(); let n = 0;
  p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); } });
  const call = (method, params) => new Promise((r) => { const id = ++n; waiting.set(id, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  try {
    await call('initialize', {});
    assert.deepEqual((await call('tools/list', {})).result.tools.map((t) => t.name), ['voiceforge_status']);
    const out = JSON.parse((await call('tools/call', { name: 'voiceforge_status' })).result.content[0].text);
    assert.equal(out.parts.length, 4);
    assert.equal((await call('tools/call', { name: 'nope' })).error.code, -32602);
  } finally { p.kill(); }
});
