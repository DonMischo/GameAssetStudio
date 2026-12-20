import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const fx = (n) => new URL(`../fixtures/${n}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

test('MCP: extract -> apply -> render, and refuses relative paths and clobbering', async () => {
  const p = spawn(process.execPath, [new URL('../src/mcp.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')]);
  let buf = ''; const waiting = new Map(); let n = 0;
  p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); } });
  const call = (method, params) => new Promise((r) => { const id = ++n; waiting.set(id, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const tool = async (name, args) => (await call('tools/call', { name, arguments: args })).result;
  try {
    assert.equal((await call('tools/list')).result.tools.length, 3);
    const pal = JSON.parse((await tool('palettekit_extract', { glb: fx('truhe.glb') })).content[0].text);
    const out = join(mkdtempSync(join(tmpdir(), 'pk-')), 'o.glb');
    assert.ok(!(await tool('palettekit_apply', { glb: fx('truhe.glb'), palette: pal, out })).isError);
    assert.ok(existsSync(out));
    assert.ok((await tool('palettekit_apply', { glb: fx('truhe.glb'), palette: pal, out })).isError, 'must not clobber');
    assert.ok((await tool('palettekit_extract', { glb: 'truhe.glb' })).isError, 'relative path refused');
    const img = await tool('palettekit_render_png', { palette: pal });
    assert.equal(img.content[0].type, 'image');
  } finally { p.kill(); }
});
