#!/usr/bin/env node
// BodyForge MCP server (stdio, newline-delimited JSON-RPC, Node 20+).
//   { "mcpServers": { "bodyforge": { "command": "node", "args": ["<path>/src/mcp.mjs"] } } }
// Made for a language model writing recipes: bodyforge_sliders says what exists, bodyforge_lint says what
// is wrong with a recipe and how to fix it, bodyforge_build starts Blender and returns a job id at once.
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { probe, readRecipe, VERSION } from './build.mjs';
import { allJobs, getJob, startBuild, summary } from './jobs.mjs';
import { BONES, DETAIL, HAIR, lint, UNDERWEAR } from './recipe.mjs';
import { describe, ETHNICITIES, GROUPS, SLIDERS } from './sliders.mjs';

const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const absPath = (p, what) => {
  if (typeof p !== 'string' || !isAbsolute(p)) throw new Error(`${what} must be an absolute path`);
  return p;
};
const RECIPE = { description: 'The recipe as an object, or an absolute path to a recipe .json file', anyOf: [{ type: 'object' }, { type: 'string' }] };
const recipeOf = (a) => (typeof a.recipe === 'string' ? readRecipe(absPath(a.recipe, 'recipe')) : a.recipe);
const EXAMPLE = { name: 'guard', height: 1.82, sliders: { 'body.sex': 1, 'body.age': 35, 'fat.overall': 0.55, 'muscle.overall': 0.7, 'fat.belly': 0.2, 'nose.hump': 0.4, 'chin.width': 0.3 }, ethnicity: { caucasian: 1 }, look: { eyes: 'brown', hairColour: '#2a1c12' }, detail: 'game' };

const TOOLS = [
  {
    name: 'bodyforge_status',
    description: 'Is Blender found, is the MPFB add-on installed in it, which skins, eye colours and eyebrows are installed, and the state of the builds started in this session. Call it once before the first build.',
    inputSchema: obj({ blender: { type: 'string', description: 'Optional absolute path to a Blender executable to check' } }),
    run: async (a) => {
      const p = await probe({ blender: a.blender ? absPath(a.blender, 'blender') : undefined, fresh: true });
      const { targets, ...rest } = p;
      const known = new Set(targets ?? []);
      const missing = p.mpfb ? SLIDERS.flatMap((s) => [s.low, s.high]).filter((f) => f && !known.has(f) && !known.has('l-' + f)) : [];
      return {
        ...rest,
        shapesInstalled: targets?.length ?? 0,
        ...(missing.length ? { slidersWithoutShape: missing.slice(0, 20), note: 'these shapes are not in this MPFB version; sliders that use them fail at build' } : {}),
        ...(p.mpfb ? {} : { fix: 'install the MPFB add-on in Blender (https://static.makehumancommunity.org/mpfb.html) and its asset packs "makehuman system assets" and "skins"' }),
        jobs: allJobs().map(summary),
      };
    },
  },
  {
    name: 'bodyforge_sliders',
    description: `The sliders a recipe may set. Without arguments: the groups with their slider counts, the recipe's other fields and an example recipe. With group (${GROUPS.join(', ')}), region (e.g. nose, eyes, torso) or search (words in id or label): the matching sliders with id, range and default.`,
    inputSchema: obj({ group: { type: 'string', enum: GROUPS }, region: { type: 'string', description: 'A body region inside the face and body detail groups: head, forehead, eyebrows, eyes, nose, mouth, chin, cheek, ears, neck, torso, breast, stomach, hip, pelvis, buttocks, arms, hands, legs, feet' }, search: { type: 'string' } }),
    run: async (a) => {
      if (!a.group && !a.region && !a.search) {
        const regions = {};
        for (const s of SLIDERS) (regions[s.group] ??= {})[s.region] = ((regions[s.group] ?? {})[s.region] ?? 0) + 1;
        return {
          groups: GROUPS.map((g) => ({ group: g, sliders: SLIDERS.filter((s) => s.group === g).length, regions: Object.keys(regions[g]).length > 1 ? regions[g] : undefined })),
          recipe: {
            name: 'file name of the result: lower-case letters, digits, _ and -',
            height: 'metres, head to floor',
            sliders: '{"slider id": number}: only the ones that differ from their default',
            ethnicity: `shares of ${ETHNICITIES.join(', ')}, e.g. {"asian": 0.7, "caucasian": 0.3}`,
            look: { skin: 'auto (picked by sex, age, ethnicity) or an installed skin', skinTone: '0.2..1.5, 1 as painted', roughness: '0..1', definition: '0..1 shading of the hollows between muscles', eyes: 'an installed eye colour', brows: 'an installed eyebrow set, or none', browColour: '#rrggbb', hair: HAIR.join(' | '), hairColour: '#rrggbb', underwear: UNDERWEAR.join(' | '), underwearColour: '#rrggbb' },
            detail: { levels: DETAIL, orCustom: '{triangles (0 = full mesh), texture (power of two), bones (game|tiny), influences (1..4)}', bones: BONES },
          },
          example: EXAMPLE,
          next: 'write a recipe, check it with bodyforge_lint, then bodyforge_build',
        };
      }
      const words = (a.search ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const hits = SLIDERS.filter((s) => (!a.group || s.group === a.group) && (!a.region || s.region === a.region) && words.every((w) => `${s.id} ${s.label} ${s.help ?? ''}`.toLowerCase().includes(w)));
      return { count: hits.length, sliders: hits.map(describe) };
    },
  },
  {
    name: 'bodyforge_lint',
    description: 'Checks a recipe without building it. Returns ok, findings (level error | warning | hint, the path of the field, a message and a fix), the recipe with every default filled in, and the size the build will have (triangles, bones, approximate kB). Errors stop a build; fix them and lint again.',
    inputSchema: obj({ recipe: RECIPE, checkAssets: { type: 'boolean', description: 'Also check skin, eyes and brows against what is installed (starts Blender once, a few seconds). Default false.' } }, ['recipe']),
    run: async (a) => {
      let assets;
      if (a.checkAssets) assets = await probe({});
      return lint(recipeOf(a), { assets: assets?.mpfb ? assets : undefined });
    },
  },
  {
    name: 'bodyforge_build',
    description: 'Starts a build: the recipe becomes <out>/<name>.glb (one mesh, one skeleton, the skin picture inside) with <name>.preview.png, <name>.report.json and <name>.recipe.json. Returns a job id at once; poll bodyforge_job (a build takes about 20 to 60 seconds). A recipe with errors is refused with its findings.',
    inputSchema: obj({ recipe: RECIPE, out: { type: 'string', description: 'Absolute path of the output folder' }, detail: { description: 'Overrides the recipe\'s detail: a level name or {triangles, texture, bones, influences}', anyOf: [{ type: 'string', enum: Object.keys(DETAIL) }, { type: 'object' }] }, blender: { type: 'string', description: 'Absolute path to the Blender executable (else BLENDER, PATH, install folders)' } }, ['recipe', 'out']),
    run: async (a) => {
      const raw = { ...recipeOf(a) };
      if (a.detail !== undefined) raw.detail = a.detail;
      const checked = lint(raw);
      if (!checked.ok) return { started: false, findings: checked.findings.filter((f) => f.level === 'error'), note: 'fix the errors and call bodyforge_build again' };
      const job = startBuild(raw, { out: absPath(a.out, 'out'), blender: a.blender ? absPath(a.blender, 'blender') : undefined, mustBeAbsolute: true });
      return { started: true, jobId: job.id, state: job.state, estimate: checked.estimate, warnings: checked.findings.filter((f) => f.level === 'warning'), note: 'poll bodyforge_job with this id, then look at bodyforge_preview' };
    },
  },
  {
    name: 'bodyforge_job',
    description: 'State of a build: queued, running, done (with the report: file size in bytes, triangles, vertices, bones, bone names, joints in metres, warnings) or failed (with the reason).',
    inputSchema: obj({ jobId: { type: 'string' } }, ['jobId']),
    run: async (a) => {
      const job = getJob(a.jobId);
      if (!job) throw new Error(`no job ${a.jobId} in this session`);
      return { ...summary(job), log: job.log.slice(-6), files: job.files ?? null, report: job.report ?? null, findings: job.findings ?? null };
    },
  },
  {
    name: 'bodyforge_preview',
    description: 'Shows the preview picture of a finished build (front, side, back and the face), so you can look at the body before saying it is done.',
    inputSchema: obj({ jobId: { type: 'string', description: 'A finished job of this session' }, preview: { type: 'string', description: 'Or the absolute path of a <name>.preview.png' } }),
    run: async (a) => {
      const file = a.preview ? absPath(a.preview, 'preview') : getJob(a.jobId)?.files?.preview;
      if (!file) throw new Error('give the jobId of a finished build, or the path of a preview picture');
      if (!file.endsWith('.preview.png') || !existsSync(file)) throw new Error(`no preview picture at ${file}`);
      return { __image: readFileSync(file).toString('base64') };
    },
  },
];

const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');

async function handle({ id, method, params }) {
  const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result });
  const error = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: params?.protocolVersion || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'bodyforge', version: VERSION },
        instructions:
          'BodyForge builds a tunable adult human for games from a recipe: sliders for fat, muscle, breasts, body shape and a detailed face, plus skin, eyes, hair and a detail level that sets triangles, bones and texture size. Read bodyforge_sliders first, write the recipe, run bodyforge_lint until it has no errors, then bodyforge_build, poll bodyforge_job and look at bodyforge_preview. Needs Blender with the MPFB add-on (bodyforge_status).',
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
