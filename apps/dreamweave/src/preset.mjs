// Presets: generation settings. Two kinds:
//  * built-in (no file): a generic SD/SDXL graph. The checkpoint is "auto": the first one ComfyUI lists.
//  * a JSON file: the same settings, optionally with "workflow" = an API-format ComfyUI graph that uses {{placeholders}}.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { ComfyError } from './comfy.mjs';

export const PLACEHOLDERS = ['checkpoint', 'prompt', 'negative', 'seed', 'width', 'height', 'steps', 'cfg', 'sampler', 'scheduler'];
const PRESET_KEYS = ['name', 'checkpoint', 'loras', 'prompt_prefix', 'prompt_suffix', 'negative', 'width', 'height',
  'steps', 'cfg', 'sampler', 'scheduler', 'workflow'];
const PLACEHOLDER_RE = /\{\{\s*([a-z_]+)\s*\}\}/g;
const EXACT_RE = /^\{\{\s*([a-z_]+)\s*\}\}$/;

export const BUILTIN = Object.freeze({
  name: 'builtin',
  checkpoint: 'auto',
  loras: [],
  prompt_prefix: '',
  prompt_suffix: '',
  negative: '',
  width: 1024,
  height: 1024,
  steps: 25,
  cfg: 6,
  sampler: 'euler',
  scheduler: 'normal',
  workflow: null,
});

export const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function text(v, field, max) {
  if (typeof v !== 'string') throw new Error(`${field} must be a string`);
  if (v.length > max) throw new Error(`${field} is longer than ${max} characters`);
  return v;
}

export function normalizePreset(raw, { dir } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('a preset must be a JSON object');
  if ('nodes' in raw || 'links' in raw) {
    throw new Error('this is a UI-format workflow (nodes/links): save it with "Save (API Format)" and set "workflow" to that file');
  }
  for (const k of Object.keys(raw)) if (!PRESET_KEYS.includes(k)) throw new Error(`preset: unknown field "${k}"`);
  const p = { ...BUILTIN, ...raw };
  p.name = text(p.name, 'name', 80);
  p.checkpoint = text(p.checkpoint, 'checkpoint', 300);
  if (!p.checkpoint.trim()) throw new Error('checkpoint must be "auto" or a checkpoint name');
  if (!Array.isArray(p.loras) || p.loras.length > 4) throw new Error('loras must be an array of up to 4 entries');
  p.loras = p.loras.map((l, i) => {
    if (!l || typeof l !== 'object' || typeof l.name !== 'string' || !l.name) throw new Error(`loras[${i}] needs a name`);
    const strength = l.strength ?? 1;
    if (typeof strength !== 'number' || strength < -2 || strength > 2) throw new Error(`loras[${i}].strength must be between -2 and 2`);
    return { name: l.name, strength };
  });
  p.prompt_prefix = text(p.prompt_prefix, 'prompt_prefix', 2000);
  p.prompt_suffix = text(p.prompt_suffix, 'prompt_suffix', 2000);
  p.negative = text(p.negative, 'negative', 2000);
  for (const k of ['width', 'height']) {
    if (!isInt(p[k], 64, 4096) || p[k] % 8) throw new Error(`${k} must be a multiple of 8 between 64 and 4096`);
  }
  if (!isInt(p.steps, 1, 150)) throw new Error('steps must be an integer between 1 and 150');
  if (typeof p.cfg !== 'number' || p.cfg < 0 || p.cfg > 30) throw new Error('cfg must be a number between 0 and 30');
  p.sampler = text(p.sampler, 'sampler', 80);
  p.scheduler = text(p.scheduler, 'scheduler', 80);
  if (p.workflow !== null) {
    if (typeof p.workflow !== 'string' || !p.workflow) throw new Error('workflow must be a file path');
    p.workflow = dir ? path.resolve(dir, p.workflow) : path.resolve(p.workflow);
    if (p.loras.length) throw new Error('loras are applied by the built-in graph only: put them into the workflow instead');
  }
  return p;
}

// Walks the template and returns the set of placeholder names it uses. Unknown names are an error.
export function checkWorkflow(wf) {
  if (!wf || typeof wf !== 'object' || Array.isArray(wf)) throw new Error('workflow must be a JSON object in API format');
  if (Array.isArray(wf.nodes)) throw new Error('this is a UI-format workflow: export it with "Save (API Format)"');
  const ids = Object.keys(wf);
  if (!ids.length) throw new Error('workflow is empty');
  for (const id of ids) {
    const n = wf[id];
    if (!n || typeof n !== 'object' || typeof n.class_type !== 'string' || !n.inputs || typeof n.inputs !== 'object') {
      throw new Error(`workflow node ${id} is not in API format (needs class_type and inputs)`);
    }
  }
  const uses = new Set();
  const walk = (v) => {
    if (typeof v === 'string') {
      for (const m of v.matchAll(PLACEHOLDER_RE)) {
        if (!PLACEHOLDERS.includes(m[1])) throw new Error(`workflow uses unknown placeholder {{${m[1]}}} (known: ${PLACEHOLDERS.join(', ')})`);
        uses.add(m[1]);
      }
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(wf);
  return uses;
}

// Substitutes on the parsed tree (never on the JSON text). A value that is exactly "{{seed}}" keeps its type;
// inside a longer string the value is interpolated. Inserted values are not scanned again.
export function fillTemplate(value, vars) {
  if (typeof value === 'string') {
    const exact = EXACT_RE.exec(value);
    if (exact) {
      if (!(exact[1] in vars)) throw new Error(`no value for {{${exact[1]}}}`);
      return vars[exact[1]];
    }
    return value.replace(PLACEHOLDER_RE, (m, k) => {
      if (!(k in vars)) throw new Error(`no value for {{${k}}}`);
      return String(vars[k]);
    });
  }
  if (Array.isArray(value)) return value.map((v) => fillTemplate(v, vars));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = fillTemplate(v, vars);
    return out;
  }
  return value;
}

export async function loadPreset(file) {
  const abs = path.resolve(file);
  const raw = JSON.parse(await readFile(abs, 'utf8'));
  const p = normalizePreset(raw, { dir: path.dirname(abs) });
  p.source = path.basename(abs);
  if (p.workflow) {
    const body = await readFile(p.workflow, 'utf8');
    p.workflowTemplate = JSON.parse(body);
    p.workflowUses = checkWorkflow(p.workflowTemplate);
    p.workflowSha256 = sha256(body);
    p.workflowName = path.basename(p.workflow);
  }
  return p;
}

export function builtinPreset(overrides = {}) {
  const p = normalizePreset({ ...overrides });
  p.source = 'builtin';
  return p;
}

// Checks the preset against the running ComfyUI and fixes "auto" to a checkpoint name.
// `pinned` is the checkpoint a previous run of the same folder used: a resume keeps it.
export async function resolvePreset(p, comfy, { pinned } = {}) {
  const uses = p.workflowTemplate ? p.workflowUses : new Set(PLACEHOLDERS);
  const notes = [];
  const out = { ...p, notes };
  if (uses.has('checkpoint')) {
    const list = await comfy.options('CheckpointLoaderSimple', 'ckpt_name');
    out.checkpoint_mode = p.checkpoint === 'auto' ? 'auto' : 'fixed';
    let name = p.checkpoint;
    if (p.checkpoint === 'auto') {
      if (pinned) name = pinned;
      else {
        if (!list.length) throw new ComfyError('ComfyUI lists no checkpoints: install one first');
        name = list[0];
        notes.push(`checkpoint auto: using ${name} (the first of ${list.length} ComfyUI lists)`);
      }
    }
    if (!list.includes(name)) {
      throw new ComfyError(`checkpoint ${name} is not in ComfyUI (has: ${list.slice(0, 30).join(', ') || 'none'})`);
    }
    out.checkpoint = name;
  } else {
    out.checkpoint = p.checkpoint;
  }
  if (!p.workflowTemplate && p.loras.length) {
    const list = await comfy.options('LoraLoader', 'lora_name');
    for (const l of p.loras) {
      if (!list.includes(l.name)) throw new ComfyError(`LoRA ${l.name} is not in ComfyUI (has: ${list.slice(0, 30).join(', ') || 'none'})`);
    }
  }
  if (uses.has('sampler') || uses.has('scheduler')) {
    const [samplers, schedulers] = await Promise.all([
      comfy.options('KSampler', 'sampler_name'), comfy.options('KSampler', 'scheduler')]);
    if (uses.has('sampler') && !samplers.includes(p.sampler)) throw new ComfyError(`sampler ${p.sampler} is not in ComfyUI`);
    if (uses.has('scheduler') && !schedulers.includes(p.scheduler)) throw new ComfyError(`scheduler ${p.scheduler} is not in ComfyUI`);
  }
  return out;
}

// The part of a resolved preset that goes into the run manifest (no absolute paths).
export function presetSummary(r) {
  return {
    name: r.name,
    source: r.source,
    checkpoint: r.checkpoint,
    checkpoint_mode: r.checkpoint_mode ?? null,
    loras: r.loras,
    prompt_prefix: r.prompt_prefix,
    prompt_suffix: r.prompt_suffix,
    negative: r.negative,
    width: r.width,
    height: r.height,
    steps: r.steps,
    cfg: r.cfg,
    sampler: r.sampler,
    scheduler: r.scheduler,
    workflow: r.workflowName ?? null,
    workflow_sha256: r.workflowSha256 ?? null,
  };
}

export function builtinGraph(p, v) {
  const g = {};
  const node = (title, class_type, inputs) => ({ class_type, inputs, _meta: { title } });
  g['1'] = node('Checkpoint', 'CheckpointLoaderSimple', { ckpt_name: v.checkpoint });
  let model = ['1', 0];
  let clip = ['1', 1];
  p.loras.forEach((l, i) => {
    const id = String(20 + i);
    g[id] = node(`LoRA ${i + 1}`, 'LoraLoader', { model, clip, lora_name: l.name, strength_model: l.strength, strength_clip: l.strength });
    model = [id, 0];
    clip = [id, 1];
  });
  g['3'] = node('Positive', 'CLIPTextEncode', { clip, text: v.prompt });
  g['4'] = node('Negative', 'CLIPTextEncode', { clip, text: v.negative });
  g['5'] = node('Canvas', 'EmptyLatentImage', { width: v.width, height: v.height, batch_size: 1 });
  g['6'] = node('Sampler', 'KSampler', {
    model, positive: ['3', 0], negative: ['4', 0], latent_image: ['5', 0],
    seed: v.seed, steps: v.steps, cfg: v.cfg, sampler_name: v.sampler, scheduler: v.scheduler, denoise: 1,
  });
  g['7'] = node('Decode', 'VAEDecode', { samples: ['6', 0], vae: ['1', 2] });
  g['8'] = node('Result', 'PreviewImage', { images: ['7', 0] });
  return { graph: g, outputNode: '8' };
}

// v: checkpoint, prompt, negative, seed, width, height, steps, cfg, sampler, scheduler
export function buildGraph(p, v) {
  if (p.workflowTemplate) return { graph: fillTemplate(p.workflowTemplate, v), outputNode: null };
  return builtinGraph(p, v);
}
