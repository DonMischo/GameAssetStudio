#!/usr/bin/env node
// FigureForge MCP server (stdio, newline-delimited JSON-RPC, Node 20+).
//   { "mcpServers": { "figureforge": { "command": "node", "args": ["<path>/src/mcp.mjs"] } } }
// A bake takes minutes, so figureforge_bake only starts it and returns a job id; figureforge_job reports on it.
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { bake, prepareBake, VERSION } from './bake.mjs';
import { blenderVersion, findBlender } from './blender.mjs';
import { inspectGlb } from './glb.mjs';
import { PRESETS } from './options.mjs';

const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const absPath = (p, what) => {
  if (typeof p !== 'string' || !isAbsolute(p)) throw new Error(`${what} must be an absolute path`);
  return p;
};
const libraryItem = obj({ glb: { type: 'string', description: 'Absolute path to the library .glb' }, map: { type: 'string', description: 'Absolute path to its bone mapping JSON' } }, ['glb', 'map']);

// Jobs run one after the other: each one starts Blender, which uses most of the processor.
const jobs = new Map();
let queue = Promise.resolve();
let nextId = 1;

const TOOLS = [
  {
    name: 'figureforge_status',
    description: 'Is Blender found (and which version), and the state of the bake jobs started in this session.',
    inputSchema: obj({ blender: { type: 'string', description: 'Optional absolute path to a Blender executable to check' } }),
    run: async (a) => {
      const exe = findBlender({ blender: a.blender ? absPath(a.blender, 'blender') : undefined });
      return { blender: exe, version: (await blenderVersion(exe)) ?? 'unknown', presets: Object.keys(PRESETS), jobs: [...jobs.values()].map(summary) };
    },
  },
  {
    name: 'figureforge_inspect',
    description: 'Bones (with parents) and clips (with their length in seconds) of a .glb. Reads the file only; no Blender needed. Use it to write the bone mapping for a shared library.',
    inputSchema: obj({ glb: { type: 'string', description: 'Absolute path to the .glb' } }, ['glb']),
    run: async (a) => inspectGlb(absPath(a.glb, 'glb')),
  },
  {
    name: 'figureforge_bake',
    description:
      'Starts a bake: a rigged, animated .glb (plus optional library .glb files whose clips are retargeted by a bone mapping) becomes one PNG sheet per clip (rows = directions, columns = frames) with a PixelWeave JSON, a preview and a manifest. Returns a job id at once; poll with figureforge_job. Errors in the inputs are reported at once.',
    inputSchema: obj(
      {
        figure: { type: 'string', description: 'Absolute path to the rigged, animated .glb. It must face +Z (glTF forward) or use turn.' },
        out: { type: 'string', description: 'Absolute path of the output folder' },
        library: { type: 'array', items: libraryItem, description: 'Libraries whose clips are shared onto the figure' },
        anims: { type: 'array', items: { type: 'string' }, description: 'Only these clips (figure clip names, or library clips as "library 1:wave")' },
        directions: { type: 'integer', minimum: 1, maximum: 16, description: 'Directions around the figure (default 8)' },
        presets: { type: 'array', items: { type: 'string', enum: Object.keys(PRESETS) }, description: 'Camera presets (default ["side"])' },
        size: { type: 'string', description: 'Frame size, 128 or 128x96 (default 128)' },
        fps: { type: 'number', description: 'Frames per second the clips are sampled at (default 12)' },
        supersample: { type: 'integer', minimum: 1, maximum: 8, description: 'Render this many times larger and downscale (default 2)' },
        samples: { type: 'integer', minimum: 1, maximum: 1024, description: 'Cycles samples per frame (default 32)' },
        turn: { type: 'number', description: 'Degrees the figure is turned first, if its front is not +Z (default 0)' },
        pixelArt: { type: 'boolean', description: 'Alpha fully opaque or fully transparent (default false)' },
        colors: { type: 'integer', minimum: 0, maximum: 256, description: 'One palette of at most this many colours for the whole figure (0 = no limit)' },
        blender: { type: 'string', description: 'Absolute path to the Blender executable (else BLENDER, PATH, install folders)' },
        overwrite: { type: 'boolean', description: 'Write into an output folder that already has files' },
        keepFrames: { type: 'boolean', description: 'Keep the raw Blender frames and report their folder' },
      },
      ['figure', 'out'],
    ),
    run: async (a) => {
      const raw = { ...a };
      prepareBake(raw, { mustBeAbsolute: true });
      const id = `job${nextId++}`;
      const job = { id, state: 'queued', out: a.out, started: Date.now(), log: [] };
      jobs.set(id, job);
      queue = queue.then(async () => {
        job.state = 'running';
        try {
          job.result = await bake(raw, {
            mustBeAbsolute: true,
            onLog: (line) => {
              job.log.push(line);
              if (job.log.length > 40) job.log.shift();
            },
          });
          job.state = 'done';
        } catch (e) {
          job.state = 'failed';
          job.error = e.message;
        }
        job.ended = Date.now();
      });
      return { jobId: id, state: 'queued', out: a.out, note: 'poll figureforge_job with this id; the preview is figureforge_preview' };
    },
  },
  {
    name: 'figureforge_job',
    description: 'State of a bake started with figureforge_bake: queued, running, done (with the files written) or failed (with the reason).',
    inputSchema: obj({ jobId: { type: 'string' } }, ['jobId']),
    run: async (a) => {
      const job = jobs.get(a.jobId);
      if (!job) throw new Error(`no job ${a.jobId} in this session`);
      return { ...summary(job), log: job.log.slice(-10), result: job.result ?? null };
    },
  },
  {
    name: 'figureforge_preview',
    description: 'Shows the preview picture (every animation of the first preset) of a finished bake, so you can look at it.',
    inputSchema: obj({ out: { type: 'string', description: 'Absolute path of the bake output folder' } }, ['out']),
    run: async (a) => {
      const file = join(absPath(a.out, 'out'), 'preview.png');
      if (!existsSync(file)) throw new Error(`no preview at ${file}; the bake may not be done yet`);
      return { __image: readFileSync(file).toString('base64') };
    },
  },
];

function summary(job) {
  return { jobId: job.id, state: job.state, out: job.out, error: job.error ?? null };
}

const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');

async function handle({ id, method, params }) {
  const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result });
  const error = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: params?.protocolVersion || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'figureforge', version: VERSION },
        instructions:
          'FigureForge turns a rigged, animated .glb into sprite sheets (rows = directions, columns = frames) with a PixelWeave JSON. Check figureforge_status first (needs Blender), figureforge_inspect the files, then figureforge_bake, poll figureforge_job, and look at figureforge_preview.',
      });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS.map(({ run, ...t }) => t) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return error(-32602, `Unknown tool ${params?.name}`);
      try {
        const out = await tool.run(params.arguments ?? {});
        if (out?.__image) return reply({ content: [{ type: 'image', data: out.__image, mimeType: 'image/png' }] });
        return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 1) }] });
      } catch (e) {
        return reply({ isError: true, content: [{ type: 'text', text: String(e?.message ?? e) }] });
      }
    }
    default:
      if (method?.startsWith('notifications/')) return;
      return error(-32601, `Method not found: ${method}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (l) => {
    if (!l.trim()) return;
    let m;
    try {
      m = JSON.parse(l);
    } catch {
      return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }
    void handle(m);
  });
  rl.on('close', () => process.exit(0));
}

export { handle, TOOLS };
