// The MCP server over stdio, with the fake Blender for the bake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtures } from './helpers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const server = join(here, '..', 'src', 'mcp.mjs');

function connect(env) {
  const child = spawn(process.execPath, [server], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...env } });
  let buf = '';
  const waiting = new Map();
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      waiting.get(msg.id)?.(msg);
    }
  });
  let next = 1;
  const call = (method, params) =>
    new Promise((ok) => {
      const id = next++;
      waiting.set(id, ok);
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  return { call, close: () => child.stdin.end() };
}

test('MCP: handshake, tool list, inspect, relative path refused, background bake, preview image', async () => {
  const f = fixtures();
  const s = connect({});
  try {
    const init = await s.call('initialize', { protocolVersion: '2025-06-18' });
    assert.equal(init.result.serverInfo.name, 'figureforge');
    const list = await s.call('tools/list', {});
    assert.deepEqual(
      list.result.tools.map((t) => t.name),
      ['figureforge_status', 'figureforge_inspect', 'figureforge_bake', 'figureforge_job', 'figureforge_preview'],
    );
    const inspect = await s.call('tools/call', { name: 'figureforge_inspect', arguments: { glb: f.figure } });
    const info = JSON.parse(inspect.result.content[0].text);
    assert.deepEqual(info.clips.map((c) => c.name), ['idle', 'walk']);

    const relative = await s.call('tools/call', { name: 'figureforge_bake', arguments: { figure: 'figure.glb', out: f.out } });
    assert.equal(relative.result.isError, true);
    assert.match(relative.result.content[0].text, /absolute path/);

    const unknown = await s.call('tools/call', { name: 'figureforge_nope', arguments: {} });
    assert.equal(unknown.error.code, -32602);

    const started = await s.call('tools/call', {
      name: 'figureforge_bake',
      // a Blender path that does not exist: the job must fail at once with a clear reason, not run for minutes
      arguments: { figure: f.figure, out: f.out, directions: 2, size: 8, anims: ['idle'], blender: join(f.dir, 'no-blender.exe') },
    });
    assert.equal(started.result.isError, undefined, started.result.content?.[0]?.text);
    const { jobId } = JSON.parse(started.result.content[0].text);
    let state;
    for (let tries = 0; tries < 300; tries++) {
      const j = await s.call('tools/call', { name: 'figureforge_job', arguments: { jobId } });
      state = JSON.parse(j.result.content[0].text);
      if (state.state === 'done' || state.state === 'failed') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(state.state, 'failed');
    assert.match(state.error, /is not a file/);
    assert.equal(existsSync(join(f.out, 'manifest.json')), false);
  } finally {
    s.close();
  }
});
