// Batch render: job list x seeds -> PNG files + manifest, resumable.
// Rules: a file is only rendered when it is missing; an existing image whose settings changed is reported as stale and
// left alone (refreshStale: true re-renders it and clears its pick); a file the manifest does not know is never overwritten.
import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { ComfyError } from './comfy.mjs';
import { buildGraph, resolvePreset, presetSummary } from './preset.mjs';
import { readManifest, updateManifest, updatePicks, writeFileAtomic, exists, validateName } from './store.mjs';
import { checkFinishOptions } from './finish.mjs';

const JOB_KEYS = ['name', 'prompt', 'negative', 'seeds', 'seed_start', 'width', 'height', 'steps', 'cfg', 'finish'];
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

export function fnv1a32(s) {
  let h = 0x811c9dc5;
  for (const ch of Buffer.from(s, 'utf8')) {
    h ^= ch;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function parseJobs(raw) {
  const list = Array.isArray(raw) ? raw : raw?.items;
  if (!Array.isArray(list)) throw new Error('jobs must be an array, or an object with an "items" array');
  if (!list.length) throw new Error('the job list is empty');
  const seen = new Set();
  return list.map((j, n) => {
    if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error(`item ${n} must be an object`);
    for (const k of Object.keys(j)) if (!JOB_KEYS.includes(k)) throw new Error(`item ${n}: unknown field "${k}"`);
    const name = validateName(j.name);
    if (seen.has(name.toLowerCase())) throw new Error(`name ${name} is used twice (names are compared without case)`);
    seen.add(name.toLowerCase());
    if (typeof j.prompt !== 'string' || !j.prompt.trim() || j.prompt.length > 4000) throw new Error(`${name}: prompt must be 1-4000 characters`);
    if (j.negative !== undefined && (typeof j.negative !== 'string' || j.negative.length > 2000)) throw new Error(`${name}: negative must be text up to 2000 characters`);
    if (j.seeds !== undefined && !isInt(j.seeds, 1, 64)) throw new Error(`${name}: seeds must be an integer 1-64`);
    if (j.seed_start !== undefined && !isInt(j.seed_start, 0, 4294967295)) throw new Error(`${name}: seed_start must be an integer 0-4294967295`);
    for (const k of ['width', 'height']) {
      if (j[k] !== undefined && (!isInt(j[k], 64, 4096) || j[k] % 8)) throw new Error(`${name}: ${k} must be a multiple of 8 between 64 and 4096`);
    }
    if (j.steps !== undefined && !isInt(j.steps, 1, 150)) throw new Error(`${name}: steps must be an integer 1-150`);
    if (j.cfg !== undefined && (typeof j.cfg !== 'number' || j.cfg < 0 || j.cfg > 30)) throw new Error(`${name}: cfg must be 0-30`);
    if (j.finish !== undefined) checkFinishOptions(j.finish);
    return { ...j, name };
  });
}

function fingerprint(settings, workflowSha) {
  return createHash('sha256').update(JSON.stringify({ settings, workflow: workflowSha ?? null })).digest('hex').slice(0, 16);
}

// One entry per image: <name>_<k>, seed = seed_start (default: hash of the name) + k, so reruns use the same seeds.
export function planItems(jobs, preset, { seeds = 1 } = {}) {
  const items = [];
  for (const job of jobs) {
    const n = job.seeds ?? seeds;
    const base = job.seed_start ?? fnv1a32(job.name);
    const negative = [preset.negative, job.negative].filter(Boolean).join(', ');
    const prompt = [preset.prompt_prefix, job.prompt, preset.prompt_suffix].filter(Boolean).join(', ');
    for (let k = 0; k < n; k++) {
      const id = `${job.name}_${k}`;
      const settings = {
        checkpoint: preset.checkpoint,
        prompt,
        negative,
        seed: (base + k) % 4294967296,
        width: job.width ?? preset.width,
        height: job.height ?? preset.height,
        steps: job.steps ?? preset.steps,
        cfg: job.cfg ?? preset.cfg,
        sampler: preset.sampler,
        scheduler: preset.scheduler,
        loras: preset.loras,
      };
      items.push({
        id, name: job.name, seed_index: k, seed: settings.seed, file: `${id}.png`,
        prompt: job.prompt, negative: job.negative ?? '', settings,
        fingerprint: fingerprint(settings, preset.workflowSha256),
        finish: job.finish ?? null,
      });
    }
  }
  const ids = new Set(items.map((i) => i.id));
  if (ids.size !== items.length) throw new Error('two items would produce the same image id');
  return items;
}

// The template vars for buildGraph: everything but the LoRA list.
function varsOf(settings) {
  const { loras, ...vars } = settings;
  return vars;
}

export async function renderRun({
  comfy, preset, jobs, dir, seeds = 1, refreshStale = false, inflight = 2, timeoutMs = 900000,
  signal, log = () => {}, onProgress = () => {},
}) {
  await mkdir(dir, { recursive: true });
  const before = await readManifest(dir);
  const pinned = before?.preset?.checkpoint_mode === 'auto' ? before.preset.checkpoint : undefined;
  const resolved = await resolvePreset(preset, comfy, { pinned });
  const items = planItems(jobs, resolved, { seeds });
  const warnings = [...resolved.notes];
  if (preset.workflowTemplate && items.length > 1 && !preset.workflowUses.has('seed')) {
    warnings.push('the workflow has no {{seed}} placeholder: all seeds of an item render the same image');
  }

  const plan = { render: [], skip: [], stale: [] };
  for (const it of items) {
    const rec = before?.items?.[it.id];
    const has = await exists(path.join(dir, it.file));
    const done = rec?.status === 'done';
    if (done && has && rec.fingerprint === it.fingerprint) plan.skip.push(it);
    else if (done && has) {
      if (refreshStale) plan.render.push({ ...it, refresh: true });
      else plan.stale.push({ id: it.id, reason: 'settings changed since this image was made (pass refresh_stale to re-render)' });
    } else if (has) {
      plan.stale.push({ id: it.id, reason: 'file exists but the manifest has no finished record for it: left alone' });
    } else plan.render.push(it);
  }

  await updateManifest(dir, (m) => {
    m.preset = presetSummary(resolved);
    m.updated = new Date().toISOString();
  });

  let rendered = 0;
  const failed = [];
  const flight = [];
  let next = 0;
  const report = () => onProgress({
    total: items.length, skipped: plan.skip.length, rendered, failed: failed.length,
    queued: plan.render.length - next, inFlight: flight.length,
  });

  const recordOf = (it, extra) => ({
    id: it.id, name: it.name, seed_index: it.seed_index, seed: it.seed, file: it.file,
    prompt: it.prompt, negative: it.negative, settings: it.settings, fingerprint: it.fingerprint,
    finish: it.finish, ...extra,
  });

  const fail = async (it, err) => {
    if (err instanceof ComfyError && err.unreachable) throw err;
    const message = String(err?.message ?? err).slice(0, 1000);
    failed.push({ id: it.id, error: message });
    log(`FAILED ${it.id}: ${message}`);
    await updateManifest(dir, (m) => { m.items[it.id] = recordOf(it, { status: 'failed', error: message }); });
  };

  const submit = async (it) => {
    try {
      const { graph, outputNode } = buildGraph(resolved, varsOf(it.settings));
      const pid = await comfy.submit(graph);
      flight.push({ it, pid, outputNode });
      log(`queued ${it.id} (seed ${it.seed})`);
    } catch (e) {
      await fail(it, e);
    }
  };

  const save = async (it, buf, refresh) => {
    await writeFileAtomic(path.join(dir, it.file), buf);
    if (refresh) await updatePicks(dir, (p) => { delete p[it.id]; });
    rendered++;
    await updateManifest(dir, (m) => {
      m.items[it.id] = recordOf(it, { status: 'done', finished_at: new Date().toISOString() });
    });
    log(`done ${it.id}`);
  };

  let aborted = false;
  try {
    for (;;) {
      if (signal?.aborted) { aborted = true; break; }
      while (flight.length < inflight && next < plan.render.length && !signal?.aborted) {
        await submit(plan.render[next++]);
      }
      report();
      if (!flight.length) break;
      const f = flight.shift();
      try {
        const img = await comfy.waitFor(f.pid, { signal, timeoutMs, outputNode: f.outputNode });
        const buf = await comfy.fetchImage(img);
        await save(f.it, buf, f.it.refresh);
      } catch (e) {
        if (signal?.aborted) { flight.unshift(f); aborted = true; break; }
        await fail(f.it, e);
      }
    }
  } finally {
    if (aborted || flight.length) {
      // Only this run's own prompts that have not started yet are deleted from the shared queue.
      try {
        const q = await comfy.queueIds();
        const ids = flight.map((f) => f.pid).filter((p) => q.pending.has(p));
        if (ids.length) await comfy.cancel(ids);
      } catch { /* ComfyUI gone: nothing to cancel */ }
    }
  }
  report();
  return {
    dir,
    total: items.length,
    rendered,
    skipped: plan.skip.length,
    stale: plan.stale,
    failed,
    cancelled: aborted,
    warnings,
    preset: presetSummary(resolved),
  };
}
