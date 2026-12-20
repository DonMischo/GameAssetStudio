import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { handleBridge, type BridgeHost } from '../src/app/bridge';
import { newDoc } from '../src/core/doc';
import { Store } from '../src/core/ops';
import { surpriseOps } from '../src/core/surprise';
import { mulberry32 } from '../src/core/rng';

const require = createRequire(import.meta.url);
const { BridgeServer } = require('../electron/bridge-server.cjs');

describe('surprise me', () => {
  it('always produces valid ops', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const s = new Store(newDoc());
      const res = s.batch(surpriseOps(mulberry32(seed)));
      expect(res.every((r) => r.ok), 'seed ' + seed + ' ' + JSON.stringify(res.find((r) => !r.ok))).toBe(true);
      expect(s.doc.layers).toHaveLength(1);
    }
  });
});

describe('MCP bridge end-to-end', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sparkwright-test-'));
  const store = new Store(newDoc());
  const host: BridgeHost = {
    store,
    setView: () => {}, setTime: () => {}, loadTemplate: () => {}, onAiChange: () => {},
    screenshot: async () => 'iVBORw0KGgo=',
  };
  const server = new BridgeServer({ dir, dispatch: (m: string, p: unknown) => handleBridge(host, m, p) });
  let proc: ChildProcessWithoutNullStreams;
  const pendingReplies = new Map<number, (m: any) => void>();
  let buf = '';
  let nextId = 1;

  const rpc = (method: string, params?: unknown) => new Promise<any>((resolve) => {
    const id = nextId++;
    pendingReplies.set(id, resolve);
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const call = (name: string, args: unknown = {}) => rpc('tools/call', { name, arguments: args });

  beforeAll(async () => {
    await server.enable();
    proc = spawn(process.execPath, ['mcp/server.mjs'], { env: { ...process.env, SPARKWRIGHT_BRIDGE: path.join(dir, 'bridge.json') } });
    proc.stdout.on('data', (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        const m = JSON.parse(line);
        pendingReplies.get(m.id)?.(m); pendingReplies.delete(m.id);
      }
    });
  });
  afterAll(async () => { proc.kill(); await server.disable(); fs.rmSync(dir, { recursive: true, force: true }); });

  it('speaks MCP and lists tools', async () => {
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } });
    expect(init.result.serverInfo.name).toBe('sparkwright');
    const list = await rpc('tools/list');
    const names = list.result.tools.map((t: any) => t.name);
    expect(names).toContain('sparkwright_apply_ops');
    expect(names).toContain('sparkwright_screenshot');
    for (const t of list.result.tools) expect(t.inputSchema.type).toBe('object');
  });

  it('catalog, edit, undo as one step', async () => {
    const cat = await call('sparkwright_get_catalog');
    const catalog = JSON.parse(cat.result.content[0].text);
    expect(catalog.powers.map((p: any) => p.id)).toContain('orbit');

    const r = await call('sparkwright_apply_ops', { ops: [
      { op: 'addLayer', shape: 'star', spawn: 'burst', powers: ['spin', { type: 'fade' }] },
      { op: 'addFilter', type: 'bloom' },
    ] });
    expect(r.result.isError).toBeUndefined();
    expect(store.doc.layers).toHaveLength(1);
    expect(store.doc.layers[0].powers).toHaveLength(2);
    expect(store.doc.stage.filters).toHaveLength(1);
    store.undo(); // the kid presses Undo once
    expect(store.doc.layers).toHaveLength(0);
    expect(store.doc.stage.filters).toHaveLength(0);
  });

  it('bad ops fail atomically with a helpful message', async () => {
    const r = await call('sparkwright_apply_ops', { ops: [{ op: 'addLayer', shape: 'star' }, { op: 'addPower', layer: 'Star', type: 'orbitt' }] });
    expect(r.result.isError).toBe(true);
    expect(r.result.content[0].text).toContain('orbit');
    expect(store.doc.layers).toHaveLength(0);
  });

  it('screenshots come back as images; formulas get checked', async () => {
    const s = await call('sparkwright_screenshot', { t: 1 });
    expect(s.result.content[0].type).toBe('image');
    const ok = await call('sparkwright_check_formula', { src: 'sin(t)' });
    expect(JSON.parse(ok.result.content[0].text).ok).toBe(true);
    const bad = await call('sparkwright_check_formula', { src: 'sinn(t)' });
    expect(JSON.parse(bad.result.content[0].text).error).toContain('sin');
  });

  it('refuses bad tokens and browser origins', async () => {
    const info = JSON.parse(fs.readFileSync(path.join(dir, 'bridge.json'), 'utf8'));
    const badToken = await new Promise<number>((res) => {
      const w = new WebSocket(`ws://127.0.0.1:${info.port}`);
      w.on('open', () => w.send(JSON.stringify({ type: 'auth', token: 'nope' })));
      w.on('close', (code) => res(code));
      w.on('error', () => res(-1));
    });
    expect(badToken).toBe(4003);
    const browser = await new Promise<string>((res) => {
      const w = new WebSocket(`ws://127.0.0.1:${info.port}`, { origin: 'https://evil.example' });
      w.on('open', () => res('open'));
      w.on('unexpected-response', () => res('rejected'));
      w.on('error', () => res('rejected'));
    });
    expect(browser).toBe('rejected');
  });

  it('disabling removes the token file', async () => {
    await server.disable();
    expect(fs.existsSync(path.join(dir, 'bridge.json'))).toBe(false);
    await server.enable();
  });
});
