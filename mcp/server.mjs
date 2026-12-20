#!/usr/bin/env node
// Sparkwright MCP server (stdio). Zero dependencies; needs Node 22+.
//
// An AI helper (Claude Desktop, Claude Code, ...) talks to this script over
// stdio. The script talks to the RUNNING Sparkwright app over a localhost
// WebSocket. In the app, switch on "🤖 Helper" first.
//
//   { "mcpServers": { "sparkwright": { "command": "node", "args": ["<path>/mcp/server.mjs"] } } }
//
// Everything the helper changes arrives as ONE undo step for the kid.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const VERSION = '0.1.0';

function bridgeFile() {
  if (process.env.SPARKWRIGHT_BRIDGE) return process.env.SPARKWRIGHT_BRIDGE;
  const home = os.homedir();
  const base = process.platform === 'win32'
    ? process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
    : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
    : process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  return path.join(base, 'Sparkwright', 'bridge.json');
}

// ---------------------------------------------------------------- app connection
let ws = null;
let ready = null;
let nextId = 1;
const waiting = new Map();

function connect() {
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    let info;
    try { info = JSON.parse(fs.readFileSync(bridgeFile(), 'utf8')); }
    catch { ready = null; return reject(new Error('I cannot see Sparkwright. Open the app and switch on the "🤖 Helper" button, then try again.')); }
    if (typeof WebSocket === 'undefined') { ready = null; return reject(new Error('This needs Node.js 22 or newer.')); }
    const sock = new WebSocket(`ws://127.0.0.1:${info.port}`);
    const fail = (msg) => { ready = null; ws = null; reject(new Error(msg)); };
    sock.onopen = () => sock.send(JSON.stringify({ type: 'auth', token: info.token }));
    sock.onerror = () => fail('Sparkwright is not answering. Is the app open with "🤖 Helper" switched on?');
    sock.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.type === 'ready') { ws = sock; resolve(); return; }
      const w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id);
      m.ok ? w.resolve(m.result) : w.reject(new Error(m.error));
    };
    sock.onclose = () => {
      ws = null; ready = null;
      for (const w of waiting.values()) w.reject(new Error('Sparkwright closed the connection.'));
      waiting.clear();
    };
  });
  return ready;
}

async function callApp(method, params) {
  await connect();
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

// ---------------------------------------------------------------- tools
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

const TOOLS = [
  {
    name: 'sparkwright_get_catalog',
    description: 'START HERE. Lists every shape, spawn pattern, power, filter and formula function with their parameters, plus the op language. Call once before editing.',
    inputSchema: obj({}),
    run: () => callApp('get_catalog'),
  },
  {
    name: 'sparkwright_get_spell',
    description: 'Returns the current spell (the whole effect) as JSON: stage settings, layers, powers, filters.',
    inputSchema: obj({}),
    run: () => callApp('get_doc'),
  },
  {
    name: 'sparkwright_apply_ops',
    description: 'Edit the spell with a list of ops (see the catalog for the op language). All ops apply atomically as ONE undo step; if any op fails nothing changes and you get the reason. Example: [{"op":"addLayer","shape":"star","spawn":"burst","params":{"color":"#ff6ec7"},"powers":["spin",{"type":"fade"}]},{"op":"addFilter","type":"bloom"}]',
    inputSchema: obj({ ops: { type: 'array', items: { type: 'object' }, description: 'List of op objects, each with an "op" field.' } }, ['ops']),
    run: (a) => callApp('apply_ops', { ops: a.ops }),
  },
  {
    name: 'sparkwright_set_spell',
    description: 'Replace the whole spell with a JSON document (it is sanitized and limited). Prefer apply_ops for edits.',
    inputSchema: obj({ spell: { type: 'object' } }, ['spell']),
    run: (a) => callApp('set_doc', { doc: a.spell }),
  },
  {
    name: 'sparkwright_load_template',
    description: 'Load a starter spell by id (see catalog.templates), for example "sparkle", "portal", "galaxy", "fire".',
    inputSchema: obj({ id: { type: 'string' } }, ['id']),
    run: (a) => callApp('load_template', { id: a.id }),
  },
  {
    name: 'sparkwright_set_view',
    description: 'Switch the camera: "2d" (flat front view), "iso" (isometric), or "3d" (perspective, orbitable).',
    inputSchema: obj({ view: { type: 'string', enum: ['2d', 'iso', '3d'] } }, ['view']),
    run: (a) => callApp('set_view', { view: a.view }),
  },
  {
    name: 'sparkwright_set_time',
    description: 'Pause and jump to time t (seconds). Effects are a pure function of time, so the same t always looks the same.',
    inputSchema: obj({ t: { type: 'number' } }, ['t']),
    run: (a) => callApp('set_time', { t: a.t }),
  },
  {
    name: 'sparkwright_screenshot',
    description: 'Render the spell at time t (default: current) in the current view and return it as a PNG image so you can see what you made. Check your work with this.',
    inputSchema: obj({ t: { type: 'number' }, view: { type: 'string', enum: ['2d', 'iso', '3d'] } }),
    run: async (a) => {
      if (a.view) { await callApp('set_view', { view: a.view }); await new Promise((r) => setTimeout(r, 1400)); }
      const r = await callApp('screenshot', { t: a.t });
      return { __image: r.png_base64 };
    },
  },
  {
    name: 'sparkwright_check_formula',
    description: 'Check a formula (like "sin(t*3)*0.5 + u") and get kid-friendly error messages. Variables: t i n u age life r1 r2 r3 x y z; constants pi tau e.',
    inputSchema: obj({ src: { type: 'string' } }, ['src']),
    run: (a) => callApp('check_formula', { src: a.src }),
  },
  {
    name: 'sparkwright_probe',
    description: 'Numbers instead of pixels: for each layer at time t, how many copies are visible and their bounding box. Cheap sanity check ("is anything on screen?").',
    inputSchema: obj({ t: { type: 'number' } }),
    run: (a) => callApp('probe', { t: a.t ?? 0 }),
  },
];

// ---------------------------------------------------------------- JSON-RPC over stdio
const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');

async function handle(msg) {
  const { id, method, params } = msg;
  const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result });
  const error = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
  try {
    switch (method) {
      case 'initialize':
        return reply({
          protocolVersion: params?.protocolVersion || '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'sparkwright', version: VERSION },
          instructions: 'Sparkwright is a visual-effects toy for kids. Call sparkwright_get_catalog first, make changes with sparkwright_apply_ops, then look at your work with sparkwright_screenshot. Keep effects friendly and fun. The kid can undo everything you do.',
        });
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: TOOLS.map(({ run, ...t }) => t) });
      case 'tools/call': {
        const tool = TOOLS.find((t) => t.name === params?.name);
        if (!tool) return error(-32602, `Unknown tool ${params?.name}`);
        try {
          const out = await tool.run(params.arguments ?? {});
          if (out && out.__image) return reply({ content: [{ type: 'image', data: out.__image, mimeType: 'image/png' }] });
          return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 1) }] });
        } catch (e) {
          return reply({ isError: true, content: [{ type: 'text', text: String(e?.message ?? e) }] });
        }
      }
      default:
        if (method?.startsWith('notifications/')) return;
        return error(-32601, `Method not found: ${method}`);
    }
  } catch (e) {
    error(-32603, String(e?.message ?? e));
  }
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg; try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  void handle(msg);
});
rl.on('close', () => process.exit(0));
