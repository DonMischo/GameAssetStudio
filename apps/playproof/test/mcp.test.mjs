import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MCP = fileURLToPath(new URL('../src/mcp.mjs', import.meta.url));

/** Talks to the server over stdio: one request per line, answers matched by id. */
function session() {
  const proc = spawn(process.execPath, [MCP], { stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map();
  let buf = '';
  proc.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      waiting.get(m.id)?.(m);
    }
  });
  let next = 1;
  const call = (method, params) => new Promise((resolve) => {
    const id = next++;
    waiting.set(id, resolve);
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  return { call, close: () => proc.kill() };
}

test('handshake, tool list, and the argument checks', async () => {
  const s = session();
  try {
    const init = await s.call('initialize', { protocolVersion: '2025-06-18' });
    assert.equal(init.result.serverInfo.name, 'playproof');
    const list = await s.call('tools/list', {});
    assert.deepEqual(list.result.tools.map((t) => t.name), ['playproof_run', 'playproof_status', 'playproof_view']);
    const rel = await s.call('tools/call', { name: 'playproof_run', arguments: { shots: 'relative/shots.json' } });
    assert.equal(rel.result.isError, true);
    assert.match(rel.result.content[0].text, /absolute path/);
    const notJson = await s.call('tools/call', { name: 'playproof_run', arguments: { shots: '/abs/shots.txt' } });
    assert.match(notJson.result.content[0].text, /\.json/);
    const unknown = await s.call('tools/call', { name: 'playproof_status', arguments: { job: 'nope' } });
    assert.match(unknown.result.content[0].text, /no job nope/);
    const bad = await s.call('tools/call', { name: 'playproof_view', arguments: { job: 'nope', shot: 'x' } });
    assert.equal(bad.result.isError, true);
    const unknownTool = await s.call('tools/call', { name: 'playproof_nothing', arguments: {} });
    assert.ok(unknownTool.error);
  } finally {
    s.close();
  }
});
