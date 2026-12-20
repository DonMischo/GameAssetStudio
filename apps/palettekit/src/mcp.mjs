#!/usr/bin/env node
// PaletteKit MCP server (stdio). Wraps extract / apply / png; Node 20+.
//   { "mcpServers": { "palettekit": { "command": "node", "args": ["<path>/src/mcp.mjs"] } } }
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { isAbsolute, extname } from 'node:path';
import readline from 'node:readline';
import { extract, apply } from './apply.mjs';
import { renderPalette, checkPalette } from './palette.mjs';

const VERSION = '0.2.0';
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const abs = (p, ext, what) => { if (typeof p !== 'string' || !isAbsolute(p)) throw new Error(`${what} must be an absolute path`); if (ext && extname(p).toLowerCase() !== ext) throw new Error(`${what} must end with ${ext}`); return p; };
const noClobber = (p, over) => { if (existsSync(p) && !over) throw new Error(`${p} exists; pass overwrite: true to replace it`); return p; };

const TOOLS = [
  { name: 'palettekit_extract', description: 'Read a .glb and return a palette JSON with one flat strip per untextured material. Edit the colors, then call palettekit_apply.',
    inputSchema: obj({ glb: { type: 'string', description: 'Absolute path to the input .glb' } }, ['glb']),
    run: async (a) => extract(abs(a.glb, '.glb', 'glb')) },
  { name: 'palettekit_apply', description: 'Remap a .glb onto a palette-strip texture (UVs rewritten, texture embedded) and write the result. Palette is the JSON object from palettekit_extract.',
    inputSchema: obj({ glb: { type: 'string' }, palette: { type: 'object' }, out: { type: 'string', description: 'Absolute output .glb path' }, overwrite: { type: 'boolean' } }, ['glb', 'palette', 'out']),
    run: async (a) => ({ result: await apply(abs(a.glb, '.glb', 'glb'), checkPalette(a.palette) && a.palette, noClobber(abs(a.out, '.glb', 'out'), a.overwrite)), out: a.out }) },
  { name: 'palettekit_render_png', description: 'Render a palette as a PNG image so you can look at it.',
    inputSchema: obj({ palette: { type: 'object' }, out: { type: 'string', description: 'Optional absolute .png path to also save to' } }, ['palette']),
    run: async (a) => { const png = renderPalette(checkPalette(a.palette)); if (a.out) writeFileSync(abs(a.out, '.png', 'out'), png); return { __image: Buffer.from(png).toString('base64') }; } },
];

const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
async function handle({ id, method, params }) {
  const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result });
  const error = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize': return reply({ protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'palettekit', version: VERSION },
      instructions: 'PaletteKit retextures low-poly .glb models with a palette strip. extract -> edit colors -> apply. Use render_png to look at a palette.' });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS.map(({ run, ...t }) => t) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return error(-32602, `Unknown tool ${params?.name}`);
      try {
        const out = await tool.run(params.arguments ?? {});
        return reply(out?.__image ? { content: [{ type: 'image', data: out.__image, mimeType: 'image/png' }] } : { content: [{ type: 'text', text: JSON.stringify(out, null, 1) }] });
      } catch (e) { return reply({ isError: true, content: [{ type: 'text', text: String(e?.message ?? e) }] }); }
    }
    default: if (method?.startsWith('notifications/')) return; return error(-32601, `Method not found: ${method}`);
  }
}
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (l) => { if (!l.trim()) return; let m; try { m = JSON.parse(l); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); } void handle(m); });
rl.on('close', () => process.exit(0));
