import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function session(env) {
  const dir = mkdtempSync(join(tmpdir(), 'gas-'));
  const p = spawn(process.execPath, ['mcp/server.mjs'], { env: { ...process.env, PIXELWEAVE_PROJECTS: dir, ...env } });
  let buf = ''; const waiting = new Map(); let n = 0;
  p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); } });
  const call = (method, params) => new Promise((r) => { const id = ++n; waiting.set(id, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const tool = async (name, args = {}) => (await call('tools/call', { name, arguments: args })).result;
  return { dir, call, tool, close: () => p.kill() };
}

test('gateway merges the tools of several apps and routes calls', async () => {
  const s = session({ GAS_APPS: 'pixelweave,palettekit,wondervfx' });
  try {
    await s.call('initialize', { protocolVersion: '2025-06-18' });
    const names = (await s.call('tools/list', {})).result.tools.map((t) => t.name);
    for (const n of ['gameassetstudio_status', 'pixelweave_create_project', 'pixelweave_export_atlas', 'palettekit_extract', 'wondervfx_get_catalog']) assert.ok(names.includes(n), `missing ${n}`);
    assert.equal(new Set(names).size, names.length, 'tool names must be unique');
    const made = JSON.parse((await s.tool('pixelweave_create_project', { name: 'g', width: 4, height: 4 })).content[0].text);
    assert.equal(made.id, 1);
    const fx = (n) => new URL(`../apps/palettekit/fixtures/${n}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    const pal = await s.tool('palettekit_extract', { glb: fx('truhe.glb') });
    assert.ok(!pal.isError, pal.content?.[0]?.text);
    assert.ok(JSON.parse(readFileSync(join(s.dir, '1.pixelweave'), 'utf8')).daten, 'pixelweave wrote its file');
    const st = JSON.parse((await s.tool('gameassetstudio_status')).content[0].text);
    assert.deepEqual(st.map((x) => x.app), ['pixelweave', 'palettekit', 'wondervfx']);
    assert.ok(st.every((x) => x.state === 'running'));
    assert.ok(st.find((x) => x.app === 'wondervfx').note.includes('Helper'));
    assert.equal((await s.call('tools/call', { name: 'nope', arguments: {} })).error.code, -32602);
  } finally { s.close(); }
});

test('the game-dev tools register their own prefixed tools', async () => {
  const apps = ['dreamweave', 'playproof', 'figureforge', 'balancebench', 'bodyforge', 'voiceforge'];
  const s = session({ GAS_APPS: apps.join(',') });
  try {
    await s.call('initialize', { protocolVersion: '2025-06-18' });
    const names = (await s.call('tools/list', {})).result.tools.map((t) => t.name);
    const st = JSON.parse((await s.tool('gameassetstudio_status')).content[0].text);
    assert.deepEqual(st.map((x) => [x.app, x.state]), apps.map((a) => [a, 'running']), 'run `npm run install:all` first');
    for (const a of apps) assert.ok(names.some((n) => n.startsWith(a + '_')), `no ${a} tools`);
    assert.ok(names.every((n) => n === 'gameassetstudio_status' || apps.some((a) => n.startsWith(a + '_'))));
  } finally { s.close(); }
});

test('an app that cannot start is reported and does not break the others', async () => {
  const s = session({ GAS_APPS: 'pixelweave', GAS_EXTRA: JSON.stringify([{ id: 'broken', command: process.execPath, args: ['does-not-exist.js'] }, { id: 'missing', command: process.execPath, check: '/nope/nowhere', need: 'install it' }]) });
  try {
    await s.call('initialize', { protocolVersion: '2025-06-18' });
    const names = (await s.call('tools/list', {})).result.tools.map((t) => t.name);
    assert.ok(names.includes('pixelweave_list_projects'));
    const st = JSON.parse((await s.tool('gameassetstudio_status')).content[0].text);
    assert.equal(st.find((x) => x.app === 'broken').state, 'failed');
    assert.match(st.find((x) => x.app === 'missing').problem, /install it/);
    assert.ok(!(await s.tool('pixelweave_list_projects')).isError);
  } finally { s.close(); }
});
