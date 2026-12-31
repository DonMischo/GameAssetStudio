#!/usr/bin/env node
// GameAssetStudio MCP gateway (stdio, no dependencies, Node 20+).
// One server for all the apps: it starts each app's own MCP server as a child process and merges their tools,
// so an AI can build a whole asset pack in one session (palette -> sprites -> effect -> sound).
//
//   { "mcpServers": { "gameassetstudio": { "command": "node", "args": ["<repo>/mcp/server.mjs"] } } }
//
// An app that cannot start (dependencies not installed, ...) is left out and explained by `gameassetstudio_status`;
// the others keep working. Tool names stay unique: pixelweave_*, palettekit_*, wondervfx_*, synthforge_*,
// dreamweave_*, playproof_*, figureforge_*, balancebench_*, voiceforge_*, bodyforge_*.
// Env: GAS_APPS=pixelweave,palettekit limits the apps; GAS_EXTRA='[{"id","command","args","cwd"}]' adds servers.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = '0.1.0';
const app = (id) => path.join(ROOT, 'apps', id);
const APPS = [
  { id: 'pixelweave', command: process.execPath, args: [path.join(app('pixelweave'), 'mcp', 'server.mjs')], cwd: app('pixelweave'), need: 'apps/pixelweave/mcp/core.mjs (run `npm run build:mcp` in apps/pixelweave)', check: path.join(app('pixelweave'), 'mcp', 'core.mjs') },
  { id: 'palettekit', command: process.execPath, args: [path.join(app('palettekit'), 'src', 'mcp.mjs')], cwd: app('palettekit'), need: 'run `npm install` in apps/palettekit', check: path.join(app('palettekit'), 'node_modules') },
  { id: 'wondervfx', command: process.execPath, args: [path.join(app('wondervfx'), 'mcp', 'server.mjs')], cwd: app('wondervfx'), note: 'talks to the running WonderVFX app: switch on its "Helper" button first' },
  { id: 'synthforge', command: process.execPath, args: ['--import', 'tsx', path.join(app('synthforge'), 'src', 'mcp', 'server.ts')], cwd: app('synthforge'), need: 'run `npm install` in apps/synthforge', check: path.join(app('synthforge'), 'node_modules', 'tsx'), prefix: 'synthforge_' },
  { id: 'dreamweave', command: process.execPath, args: [path.join(app('dreamweave'), 'src', 'mcp.mjs')], cwd: app('dreamweave'), need: 'run `npm install` in apps/dreamweave', check: path.join(app('dreamweave'), 'node_modules', 'pngjs'), note: 'needs a running ComfyUI to generate images' },
  { id: 'playproof', command: process.execPath, args: [path.join(app('playproof'), 'src', 'mcp.mjs')], cwd: app('playproof'), need: 'run `npm install` in apps/playproof', check: path.join(app('playproof'), 'node_modules', 'pngjs'), note: 'needs a Godot 4 executable (GODOT or PATH) to take shots' },
  { id: 'figureforge', command: process.execPath, args: [path.join(app('figureforge'), 'src', 'mcp.mjs')], cwd: app('figureforge'), need: 'run `npm install` in apps/figureforge', check: path.join(app('figureforge'), 'node_modules', 'pngjs'), note: 'needs Blender (BLENDER, PATH or a standard install) to bake' },
  { id: 'balancebench', command: process.execPath, args: [path.join(app('balancebench'), 'src', 'mcp.mjs')], cwd: app('balancebench'), need: 'run `npm install` in apps/balancebench', check: path.join(app('balancebench'), 'src', 'mcp.mjs') },
  { id: 'bodyforge', command: process.execPath, args: [path.join(app('bodyforge'), 'src', 'mcp.mjs')], cwd: app('bodyforge'), note: 'needs Blender with the MPFB add-on to build; sliders and lint work without' },
  { id: 'voiceforge', command: process.execPath, args: [path.join(app('voiceforge'), 'src', 'mcp.mjs')], cwd: app('voiceforge'), note: 'read-only status; record, train and compare in its own page (npm start in apps/voiceforge)' },
];
const only = process.env.GAS_APPS ? new Set(process.env.GAS_APPS.split(',').map((s) => s.trim())) : null;
let extra = []; try { extra = JSON.parse(process.env.GAS_EXTRA || '[]'); } catch { /* ignore a bad value */ }
const configs = [...APPS.filter((a) => !only || only.has(a.id)), ...extra];

// ---------------------------------------------------------------- child servers
class Child {
  constructor(cfg) { this.cfg = cfg; this.id = cfg.id; this.tools = []; this.state = 'starting'; this.error = ''; this.pending = new Map(); this.next = 1; }
  start(protocolVersion) {
    return new Promise((resolve) => {
      if (this.cfg.check && !existsSync(this.cfg.check)) { this.state = 'unavailable'; this.error = `not set up: ${this.cfg.need}`; return resolve(); }
      const p = spawn(this.cfg.command, this.cfg.args ?? [], { cwd: this.cfg.cwd ?? ROOT, stdio: ['pipe', 'pipe', 'pipe'], env: process.env });
      this.proc = p; let stderr = '';
      p.stderr.on('data', (d) => { stderr = (stderr + d).slice(-600); });
      p.on('error', (e) => this.fail(e.message, resolve));
      p.on('exit', (code) => { this.fail(`exited (${code})${stderr ? ': ' + stderr.trim().split('\n').pop() : ''}`, resolve); });
      readline.createInterface({ input: p.stdout }).on('line', (line) => {
        let m; try { m = JSON.parse(line); } catch { return; }
        const w = this.pending.get(m.id); if (w) { this.pending.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); }
      });
      const timer = setTimeout(() => this.fail('did not answer within 15 s', resolve), 15000);
      this.rpc('initialize', { protocolVersion, capabilities: {}, clientInfo: { name: 'gameassetstudio', version: VERSION } })
        .then(() => { this.send({ jsonrpc: '2.0', method: 'notifications/initialized' }); return this.rpc('tools/list', {}); })
        .then((r) => {
          clearTimeout(timer);
          const pre = this.cfg.prefix ?? '';
          this.tools = r.tools.map((t) => ({ ...t, _own: t.name, name: pre && !t.name.startsWith(pre) ? pre + t.name : t.name }));
          this.state = 'running'; resolve();
        }).catch((e) => this.fail(e.message, resolve));
    });
  }
  fail(msg, resolve) { if (this.state === 'starting') { this.state = 'failed'; this.error = msg; resolve?.(); } else if (this.state === 'running') { this.state = 'failed'; this.error = msg; } for (const w of this.pending.values()) w.reject(new Error(`${this.id}: ${msg}`)); this.pending.clear(); try { this.proc?.kill(); } catch { /* already gone */ } }
  send(m) { this.proc.stdin.write(JSON.stringify(m) + '\n'); }
  rpc(method, params) { return new Promise((resolve, reject) => { const id = this.next++; this.pending.set(id, { resolve, reject }); try { this.send({ jsonrpc: '2.0', id, method, params }); } catch (e) { this.pending.delete(id); reject(e); } }); }
}

const children = configs.map((c) => new Child(c));
let started = null;
const startAll = (v) => (started ??= Promise.all(children.map((c) => c.start(v))));

// ---------------------------------------------------------------- gateway
const STATUS = {
  name: 'gameassetstudio_status',
  description: 'Shows which apps are connected, how many tools each offers, and what to do for the ones that are not.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
};
const statusReport = () => children.map((c) => ({ app: c.id, state: c.state, tools: c.tools.length, ...(c.error ? { problem: c.error } : {}), ...(c.cfg.note ? { note: c.cfg.note } : {}) }));
const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');

async function handle(msg) {
  const { id, method, params } = msg;
  const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result });
  const error = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
  try {
    switch (method) {
      case 'initialize': {
        const v = params?.protocolVersion || '2025-06-18'; void startAll(v);
        return reply({ protocolVersion: v, capabilities: { tools: {} }, serverInfo: { name: 'gameassetstudio', version: VERSION },
          instructions: 'GameAssetStudio bundles game-dev tools: pixelweave_* (pixel art, sprite animation, engine atlases), palettekit_* (palette-strip texturing of .glb models), wondervfx_* (visual effects; the WonderVFX app must be open with its Helper switched on) synthforge_* (sound effects and music), dreamweave_* (batch image generation on a local ComfyUI), playproof_* (screenshot and frame-time checks of Godot games), figureforge_* (sprite sheets from animated .glb figures), balancebench_* (economy and rule simulation), bodyforge_* (tunable human bodies from a recipe of sliders, as small rigged .glb files) and voiceforge_* (which local voice engines and cloned voices exist). Call gameassetstudio_status if a tool is missing. Keep palettes consistent across apps and look at your work (pixelweave_render, wondervfx_screenshot) before saying you are done.' });
      }
      case 'ping': return reply({});
      case 'tools/list': { await startAll(params?.protocolVersion || '2025-06-18'); return reply({ tools: [STATUS, ...children.filter((c) => c.state === 'running').flatMap((c) => c.tools.map(({ _own, ...t }) => t))] }); }
      case 'tools/call': {
        await startAll('2025-06-18');
        const name = params?.name;
        if (name === STATUS.name) return reply({ content: [{ type: 'text', text: JSON.stringify(statusReport(), null, 1) }] });
        const child = children.find((c) => c.state === 'running' && c.tools.some((t) => t.name === name));
        if (!child) return error(-32602, `Unknown tool ${name}. Call gameassetstudio_status to see which apps are connected.`);
        const own = child.tools.find((t) => t.name === name)._own;
        try { return reply(await child.rpc('tools/call', { ...params, name: own })); }
        catch (e) { return reply({ isError: true, content: [{ type: 'text', text: `${child.id} stopped: ${e.message}` }] }); }
      }
      default: if (method?.startsWith('notifications/')) return; return error(-32601, `Method not found: ${method}`);
    }
  } catch (e) { error(-32603, String(e?.message ?? e)); }
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => { if (!line.trim()) return; let m; try { m = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); } void handle(m); });
const stop = () => { for (const c of children) try { c.proc?.kill(); } catch { /* ignore */ } };
rl.on('close', () => { stop(); process.exit(0); });
process.on('exit', stop);
