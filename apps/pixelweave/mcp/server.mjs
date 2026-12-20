#!/usr/bin/env node
// PixelWeave MCP server (stdio). No dependencies; Node 20+.
//
// Works directly on the .pixelweave project files PixelWeave keeps in its projects folder, so it needs no
// running app. Close a project in the editor before an AI edits it (the editor autosaves over the file).
//
//   { "mcpServers": { "pixelweave": { "command": "node", "args": ["<path>/mcp/server.mjs"] } } }

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import * as core from './core.mjs';

const VERSION = '0.1.0';

function projectsDir() {
  if (process.env.PIXELWEAVE_PROJECTS) return process.env.PIXELWEAVE_PROJECTS;
  const home = os.homedir();
  const base = process.platform === 'win32' ? process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
    : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
    : process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  return path.join(base, 'PixelWeave', 'projects');
}
const file = (id) => path.join(projectsDir(), `${id}.pixelweave`);
const idOf = (a) => { const n = Number(a?.project); if (!Number.isInteger(n) || n < 1) throw new Error('"project" must be a project id (see pixelweave_list_projects)'); return n; };

function readProject(id) {
  let o; try { o = JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { throw new Error(`Project ${id} not found. Use pixelweave_list_projects.`); }
  if (o?.format !== 'pixelweave' || !o.daten) throw new Error(`Project ${id} is not a PixelWeave file.`);
  return o;
}
function writeProject(o) {
  fs.mkdirSync(projectsDir(), { recursive: true });
  o.aktualisiert_am = new Date().toISOString();
  const f = file(o.id); fs.writeFileSync(f + '.tmp', JSON.stringify(o)); fs.renameSync(f + '.tmp', f); // atomic
}
function allProjects() {
  try { return fs.readdirSync(projectsDir()).filter((f) => /^\d+\.pixelweave$/.test(f)).map((f) => parseInt(f, 10)); } catch { return []; }
}

// ---- PNG encoding (RGBA8) with node:zlib
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = ~0; for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, c]);
}
function png({ width, height, rgba }) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) { raw[y * (width * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ---- tools
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const project = { type: 'integer', description: 'Project id from pixelweave_list_projects.' };
const layerP = { description: 'Layer index or name (default: the first layer).' };
const frameP = { type: 'integer', description: 'Frame index, 0-based (default 0).' };
const edit = (fn) => (a) => { const o = readProject(idOf(a)); o.daten = fn(o.daten, a); o.vorschau = null; writeProject(o); return { ok: true, ...core.summarize(o.daten) }; };

const TOOLS = [
  { name: 'pixelweave_list_projects', description: 'List all projects: id, name, size, frames.', inputSchema: obj({}),
    run: () => allProjects().map((id) => { const o = readProject(id); return { id, name: o.name, width: o.daten.breite, height: o.daten.hoehe, frames: o.daten.bilder.length, updated: o.aktualisiert_am }; }) },
  { name: 'pixelweave_create_project', description: 'Create a new empty project (max 512x512). Palette: a built-in id (tt16, retro4, grau8, figur, natur) or a list of "#rrggbb" colors. Returns its id.',
    inputSchema: obj({ name: { type: 'string' }, width: { type: 'integer' }, height: { type: 'integer' }, palette: { description: 'Built-in palette id or array of hex colors.' } }, ['width', 'height']),
    run: (a) => { const daten = core.createProject(a.width, a.height, a.palette); const id = Math.max(0, ...allProjects()) + 1;
      writeProject({ format: 'pixelweave', version: 1, id, name: String(a.name ?? 'AI project').slice(0, 80), daten, vorschau: null }); return { id, ...core.summarize(daten) }; } },
  { name: 'pixelweave_get_project', description: 'Size, layers, frames, palette and tags of a project.', inputSchema: obj({ project }, ['project']), run: (a) => core.summarize(readProject(idOf(a)).daten) },
  { name: 'pixelweave_set_pixels', description: 'Set individual pixels: pixels is a list of {x, y, color}; color is "#rrggbb" (added to the palette if new) or "transparent". Origin is top-left.',
    inputSchema: obj({ project, layer: layerP, frame: frameP, pixels: { type: 'array', items: obj({ x: { type: 'integer' }, y: { type: 'integer' }, color: { type: 'string' } }, ['x', 'y', 'color']) } }, ['project', 'pixels']), run: edit(core.setPixels) },
  { name: 'pixelweave_fill_rect', description: 'Fill a rectangle (clipped to the canvas) with a color.',
    inputSchema: obj({ project, layer: layerP, frame: frameP, x: { type: 'integer' }, y: { type: 'integer' }, w: { type: 'integer' }, h: { type: 'integer' }, color: { type: 'string' } }, ['project', 'x', 'y', 'w', 'h', 'color']), run: edit(core.fillRect) },
  { name: 'pixelweave_draw_line', description: 'Draw a 1-pixel line from (x0,y0) to (x1,y1).',
    inputSchema: obj({ project, layer: layerP, frame: frameP, x0: { type: 'integer' }, y0: { type: 'integer' }, x1: { type: 'integer' }, y1: { type: 'integer' }, color: { type: 'string' } }, ['project', 'x0', 'y0', 'x1', 'y1', 'color']), run: edit(core.drawLine) },
  { name: 'pixelweave_add_frame', description: 'Append an animation frame, empty or copied from another frame (copy_of).',
    inputSchema: obj({ project, copy_of: { type: 'integer' }, duration_ms: { type: 'integer' } }, ['project']), run: edit(core.addFrame) },
  { name: 'pixelweave_add_layer', description: 'Add an empty layer on top.', inputSchema: obj({ project, name: { type: 'string' } }, ['project']), run: edit(core.addLayer) },
  { name: 'pixelweave_add_tag', description: 'Name a range of frames (e.g. "walk" = frames 1..4) for game engines.',
    inputSchema: obj({ project, name: { type: 'string' }, from: { type: 'integer' }, to: { type: 'integer' } }, ['project', 'name', 'from', 'to']), run: edit(core.addTag) },
  { name: 'pixelweave_render', description: 'Render one frame as a PNG image so you can look at your work. Small sprites need zoom (e.g. 8–16).',
    inputSchema: obj({ project, frame: frameP, zoom: { type: 'integer', description: '1..32, default 8' } }, ['project']),
    run: (a) => ({ __image: png(core.renderRgba(readProject(idOf(a)).daten, a.frame ?? 0, a.zoom ?? 8)).toString('base64') }) },
  { name: 'pixelweave_export', description: 'Write a PNG (one frame), an animated GIF, or a sprite sheet (PNG + JSON layout) to an absolute path you choose. Existing files are not overwritten unless overwrite is true.',
    inputSchema: obj({ project, format: { type: 'string', enum: ['png', 'gif', 'sheet'] }, path: { type: 'string', description: 'Absolute output file path (.png or .gif).' }, frame: frameP, zoom: { type: 'integer' }, columns: { type: 'integer' }, overwrite: { type: 'boolean' } }, ['project', 'format', 'path']),
    run: (a) => {
      if (!path.isAbsolute(a.path)) throw new Error('path must be absolute');
      const ext = a.format === 'gif' ? '.gif' : '.png'; if (path.extname(a.path).toLowerCase() !== ext) throw new Error(`path must end with ${ext}`);
      if (fs.existsSync(a.path) && !a.overwrite) throw new Error('file exists; pass overwrite: true to replace it');
      const d = readProject(idOf(a)).daten; fs.mkdirSync(path.dirname(a.path), { recursive: true });
      if (a.format === 'gif') fs.writeFileSync(a.path, core.renderGif(d, a.zoom ?? 1));
      else if (a.format === 'png') fs.writeFileSync(a.path, png(core.renderRgba(d, a.frame ?? 0, a.zoom ?? 1)));
      else { const s = core.sheetRgba(d, a.columns, a.zoom ?? 1); fs.writeFileSync(a.path, png(s)); fs.writeFileSync(a.path.replace(/\.png$/i, '.json'), JSON.stringify(s.layout, null, 1)); }
      return { written: a.path };
    } },
  { name: 'pixelweave_export_atlas', description: 'Pack one or more projects into ONE texture atlas (trimmed, deduplicated, padded) plus the data file for a game engine. Every tag becomes an animation. Formats: phaser, pixi, godot (.tres SpriteFrames), libgdx (.atlas), aseprite, json. Writes <name>.png, the data file(s) and nothing else into out_dir (an absolute path). Existing files are not overwritten unless overwrite is true.',
    inputSchema: obj({ projects: { type: 'array', items: { type: 'integer' }, description: 'Project ids.' }, format: { type: 'string', enum: ['phaser', 'pixi', 'godot', 'libgdx', 'aseprite', 'json'] }, out_dir: { type: 'string', description: 'Absolute output folder.' }, name: { type: 'string', description: 'Base file name (default: project name, or "atlas" for several).' },
      padding: { type: 'integer', description: 'Pixels between frames, default 2.' }, extrude: { type: 'integer', description: 'Repeated edge pixels, default 1.' }, trim: { type: 'boolean' }, pot: { type: 'boolean', description: 'Power-of-two size.' }, overwrite: { type: 'boolean' } }, ['projects', 'format', 'out_dir']),
    run: (a) => {
      if (!path.isAbsolute(a.out_dir)) throw new Error('out_dir must be an absolute path');
      if (!Array.isArray(a.projects) || !a.projects.length) throw new Error('"projects" must be a non-empty list of project ids');
      const list = a.projects.map((id) => { const o = readProject(idOf({ project: id })); return { name: o.name, daten: o.daten }; });
      const r = core.exportForEngine(list, a.format, { padding: a.padding, extrude: a.extrude, trim: a.trim, pot: a.pot, name: a.name });
      const targets = r.files.map((f) => path.join(a.out_dir, f.name));
      const clash = targets.filter((t) => fs.existsSync(t)); if (clash.length && !a.overwrite) throw new Error(`files exist: ${clash.join(', ')}; pass overwrite: true to replace them`);
      fs.mkdirSync(a.out_dir, { recursive: true });
      r.files.forEach((f, i) => fs.writeFileSync(targets[i], f.data));
      return { written: targets, ...r.summary };
    } },
  { name: 'pixelweave_delete_project', description: 'Delete a project file permanently. Only call when the user asked for it.', inputSchema: obj({ project }, ['project']),
    run: (a) => { readProject(idOf(a)); fs.rmSync(file(idOf(a))); return { deleted: idOf(a) }; } },
];

// ---- JSON-RPC over stdio
const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
async function handle(msg) {
  const { id, method, params } = msg;
  const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result });
  const error = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
  try {
    switch (method) {
      case 'initialize': return reply({ protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'pixelweave', version: VERSION },
        instructions: 'PixelWeave edits pixel-art projects. Create or pick a project, draw with set_pixels / fill_rect / draw_line, then LOOK with pixelweave_render (zoom 8+) and fix what you see. Coordinates start top-left. Tell the user to close a project in the editor before you edit it.' });
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: TOOLS.map(({ run, ...t }) => t) });
      case 'tools/call': {
        const tool = TOOLS.find((t) => t.name === params?.name);
        if (!tool) return error(-32602, `Unknown tool ${params?.name}`);
        try {
          const out = await tool.run(params.arguments ?? {});
          if (out?.__image) return reply({ content: [{ type: 'image', data: out.__image, mimeType: 'image/png' }] });
          return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 1) }] });
        } catch (e) { return reply({ isError: true, content: [{ type: 'text', text: String(e?.message ?? e) }] }); }
      }
      default: if (method?.startsWith('notifications/')) return; return error(-32601, `Method not found: ${method}`);
    }
  } catch (e) { error(-32603, String(e?.message ?? e)); }
}
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => { if (!line.trim()) return; let m; try { m = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); } void handle(m); });
rl.on('close', () => process.exit(0));
