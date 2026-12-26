import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, unlink, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { startFakeComfy, paperPng } from './fake-comfy.mjs';
import { createComfy, ComfyError } from '../src/comfy.mjs';
import { normalizePreset, builtinPreset, resolvePreset, buildGraph, builtinGraph, fillTemplate, checkWorkflow } from '../src/preset.mjs';
import { parseJobs, planItems, renderRun, fnv1a32 } from '../src/run.mjs';
import { cutFlood, cutInk, trim, resize, decodePng, encodePng } from '../src/image.mjs';
import { finishRun, processImage, checkFinishOptions } from '../src/finish.mjs';
import { contactSheet, paginate } from '../src/sheet.mjs';
import { createPickServer } from '../src/pick.mjs';
import { setPick, readManifest, validateName } from '../src/store.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

async function tmp() {
  return mkdtemp(path.join(os.tmpdir(), 'dreamweave-test-'));
}

const quietLog = () => {};

// ---------------------------------------------------------------- presets and graphs

test('built-in graph chains the LoRAs and ends in PreviewImage', () => {
  const p = normalizePreset({ loras: [{ name: 'a.safetensors', strength: 0.5 }, { name: 'b.safetensors' }] });
  const { graph, outputNode } = builtinGraph(p, { checkpoint: 'ck.safetensors', prompt: 'p', negative: 'n', seed: 7, width: 512, height: 256, steps: 3, cfg: 4, sampler: 'euler', scheduler: 'normal' });
  assert.equal(outputNode, '8');
  assert.deepEqual(graph['20'].inputs.model, ['1', 0]);
  assert.deepEqual(graph['21'].inputs.model, ['20', 0]);
  assert.deepEqual(graph['21'].inputs.clip, ['20', 1]);
  assert.deepEqual(graph['6'].inputs.model, ['21', 0]);
  assert.deepEqual(graph['3'].inputs.clip, ['21', 1]);
  assert.equal(graph['20'].inputs.strength_model, 0.5);
  assert.equal(graph['21'].inputs.strength_clip, 1);
  assert.equal(graph['8'].class_type, 'PreviewImage');
  assert.equal(graph['5'].inputs.width, 512);
});

test('placeholders keep their type when they are the whole value and are interpolated inside text', () => {
  const tpl = { '1': { class_type: 'X', inputs: { seed: '{{seed}}', steps: '{{steps}}', text: 'a {{prompt}} b' } } };
  const out = fillTemplate(tpl, { seed: 42, steps: 9, prompt: 'x {{seed}} y' });
  assert.equal(out['1'].inputs.seed, 42);
  assert.equal(typeof out['1'].inputs.steps, 'number');
  assert.equal(out['1'].inputs.text, 'a x {{seed}} y b', 'inserted values are not scanned again');
  assert.equal(tpl['1'].inputs.seed, '{{seed}}', 'the template itself is not changed');
});

test('workflow check rejects UI format, unknown placeholders and non-API nodes', () => {
  assert.throws(() => checkWorkflow({ nodes: [], links: [] }), /UI-format|API Format/);
  assert.throws(() => checkWorkflow({ '1': { class_type: 'A', inputs: { t: '{{nope}}' } } }), /unknown placeholder/);
  assert.throws(() => checkWorkflow({ '1': { foo: 1 } }), /API format/);
  assert.deepEqual([...checkWorkflow({ '1': { class_type: 'A', inputs: { t: '{{prompt}}', s: '{{seed}}' } } })].sort(), ['prompt', 'seed']);
});

test('preset validation names the bad field', () => {
  assert.throws(() => normalizePreset({ colour: 1 }), /unknown field "colour"/);
  assert.throws(() => normalizePreset({ width: 1001 }), /multiple of 8/);
  assert.throws(() => normalizePreset({ cfg: 99 }), /cfg/);
  assert.throws(() => normalizePreset({ nodes: [] }), /UI-format/);
  assert.throws(() => normalizePreset({ workflow: 'w.json', loras: [{ name: 'x' }] }), /built-in graph only/);
  assert.equal(normalizePreset({}).checkpoint, 'auto');
});

test('resolvePreset takes the first checkpoint for auto and keeps a pinned one on resume', async () => {
  const fake = await startFakeComfy({ checkpoints: ['first.safetensors', 'second.safetensors'] });
  try {
    const comfy = createComfy({ url: fake.url });
    const auto = await resolvePreset(builtinPreset(), comfy);
    assert.equal(auto.checkpoint, 'first.safetensors');
    assert.match(auto.notes[0], /auto/);
    const pinned = await resolvePreset(builtinPreset(), comfy, { pinned: 'second.safetensors' });
    assert.equal(pinned.checkpoint, 'second.safetensors');
    await assert.rejects(resolvePreset(normalizePreset({ checkpoint: 'gone.safetensors' }), comfy), /not in ComfyUI/);
    await assert.rejects(resolvePreset(normalizePreset({ loras: [{ name: 'missing.safetensors' }] }), comfy), /LoRA missing/);
    await assert.rejects(resolvePreset(normalizePreset({ sampler: 'nonsense' }), comfy), /sampler nonsense/);
  } finally {
    await fake.close();
  }
});

// ---------------------------------------------------------------- jobs and names

test('names are strict and job lists are checked', () => {
  for (const bad of ['../x', 'a/b', 'a\\b', '', '.hidden', 'a b', 'x'.repeat(60)]) {
    assert.throws(() => validateName(bad), /must be/, bad);
  }
  assert.equal(validateName('moss_golem-2'), 'moss_golem-2');
  assert.throws(() => parseJobs([{ name: 'a', prompt: 'p' }, { name: 'A', prompt: 'q' }]), /used twice/);
  assert.throws(() => parseJobs([{ name: 'a', prompt: 'p', extra: 1 }]), /unknown field "extra"/);
  assert.throws(() => parseJobs([{ name: 'a', prompt: 'p', seeds: 0 }]), /seeds/);
  assert.throws(() => parseJobs({ items: [] }), /empty/);
  assert.throws(() => parseJobs([{ name: '../evil', prompt: 'p' }]), /must be/);
  const jobs = parseJobs({ items: [{ name: 'tower', prompt: 'a tower', seeds: 2, width: 512 }] });
  assert.equal(jobs[0].seeds, 2);
});

test('seeds are deterministic and planned per item', () => {
  const jobs = parseJobs([{ name: 'tower', prompt: 'a tower' }, { name: 'gate', prompt: 'a gate', seed_start: 100 }]);
  const items = planItems(jobs, normalizePreset({ prompt_prefix: 'pixel', negative: 'text' }), { seeds: 3 });
  assert.equal(items.length, 6);
  assert.equal(items[0].id, 'tower_0');
  assert.equal(items[0].seed, fnv1a32('tower'));
  assert.equal(items[1].seed, (fnv1a32('tower') + 1) % 4294967296);
  assert.equal(items[3].seed, 100);
  assert.equal(items[0].settings.prompt, 'pixel, a tower');
  assert.equal(items[0].settings.negative, 'text');
});

// ---------------------------------------------------------------- render: resume, failure, stale

test('render is resumable: a second run submits nothing, a deleted image is rendered again alone', async () => {
  const fake = await startFakeComfy();
  const dir = await tmp();
  try {
    const comfy = createComfy({ url: fake.url });
    const jobs = parseJobs([{ name: 'tower', prompt: 'a tower' }, { name: 'gate', prompt: 'a gate' }]);
    const preset = builtinPreset();
    const first = await renderRun({ comfy, preset, jobs, dir, seeds: 2, log: quietLog });
    assert.equal(first.rendered, 4);
    assert.equal(fake.log.submitted.length, 4);
    const m = await readManifest(dir);
    assert.equal(m.format, 'dreamweave-run');
    assert.equal(m.preset.checkpoint, 'fake_a.safetensors');
    assert.equal(m.items['tower_1'].status, 'done');
    assert.equal(m.items['tower_1'].seed, (fnv1a32('tower') + 1) % 4294967296);
    assert.ok(!JSON.stringify(m).includes(dir), 'the manifest holds no absolute paths of the run folder');

    const second = await renderRun({ comfy, preset, jobs, dir, seeds: 2, log: quietLog });
    assert.equal(second.rendered, 0);
    assert.equal(second.skipped, 4);
    assert.equal(fake.log.submitted.length, 4, 'nothing was submitted');

    await unlink(path.join(dir, 'gate_1.png'));
    const third = await renderRun({ comfy, preset, jobs, dir, seeds: 2, log: quietLog });
    assert.equal(third.rendered, 1);
    assert.equal(fake.log.submitted.length, 5);
    assert.ok(existsSync(path.join(dir, 'gate_1.png')));
  } finally {
    await fake.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('a failing job is recorded, the others finish, and a rerun retries only the failed one', async () => {
  const fake = await startFakeComfy();
  const dir = await tmp();
  try {
    const comfy = createComfy({ url: fake.url });
    const jobs = parseJobs([{ name: 'good', prompt: 'fine' }, { name: 'bad', prompt: 'FAIL here' }]);
    const s = await renderRun({ comfy, preset: builtinPreset(), jobs, dir, log: quietLog });
    assert.equal(s.rendered, 1);
    assert.equal(s.failed.length, 1);
    assert.match(s.failed[0].error, /boom/);
    const m = await readManifest(dir);
    assert.equal(m.items.bad_0.status, 'failed');
    assert.equal(m.items.good_0.status, 'done');
    const again = await renderRun({ comfy, preset: builtinPreset(), jobs, dir, log: quietLog });
    assert.equal(again.skipped, 1);
    assert.equal(again.failed.length, 1);
  } finally {
    await fake.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('a job that completes without an image is an error, not a hang', async () => {
  const fake = await startFakeComfy();
  const dir = await tmp();
  try {
    const comfy = createComfy({ url: fake.url });
    const s = await renderRun({ comfy, preset: builtinPreset(), jobs: parseJobs([{ name: 'empty', prompt: 'NOIMG' }]), dir, log: quietLog });
    assert.equal(s.failed.length, 1);
    assert.match(s.failed[0].error, /without an image/);
  } finally {
    await fake.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('changed settings make an image stale: left alone unless refreshStale, and an unknown file is never overwritten', async () => {
  const fake = await startFakeComfy();
  const dir = await tmp();
  try {
    const comfy = createComfy({ url: fake.url });
    const jobs = parseJobs([{ name: 'tower', prompt: 'a tower' }]);
    await renderRun({ comfy, preset: builtinPreset(), jobs, dir, log: quietLog });
    await setPick(dir, 'tower_0', 'pick');
    const changed = parseJobs([{ name: 'tower', prompt: 'a tower, bigger' }]);
    const stale = await renderRun({ comfy, preset: builtinPreset(), jobs: changed, dir, log: quietLog });
    assert.equal(stale.rendered, 0);
    assert.equal(stale.stale.length, 1);
    assert.equal(fake.log.submitted.length, 1);

    const refreshed = await renderRun({ comfy, preset: builtinPreset(), jobs: changed, dir, refreshStale: true, log: quietLog });
    assert.equal(refreshed.rendered, 1);
    assert.equal(fake.log.submitted.length, 2);
    const picks = JSON.parse(await readFile(path.join(dir, 'picks.json'), 'utf8'));
    assert.equal(picks.tower_0, undefined, 'a refreshed image loses its pick');

    await writeFile(path.join(dir, 'stray_0.png'), 'not ours');
    const stray = await renderRun({ comfy, preset: builtinPreset(), jobs: parseJobs([{ name: 'stray', prompt: 'x' }]), dir, refreshStale: true, log: quietLog });
    assert.equal(stray.rendered, 0);
    assert.match(stray.stale[0].reason, /no finished record/);
    assert.equal(await readFile(path.join(dir, 'stray_0.png'), 'utf8'), 'not ours');
  } finally {
    await fake.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('an aborted run deletes its own unstarted prompts from the queue', async () => {
  const fake = await startFakeComfy();
  const dir = await tmp();
  try {
    const comfy = createComfy({ url: fake.url });
    const controller = new AbortController();
    const jobs = parseJobs([{ name: 'held', prompt: 'HOLD this', seeds: 2 }]);
    const run = renderRun({ comfy, preset: builtinPreset(), jobs, dir, inflight: 2, signal: controller.signal, log: quietLog });
    await new Promise((r) => setTimeout(r, 150));
    controller.abort();
    const s = await run;
    assert.equal(s.cancelled, true);
    assert.equal(s.rendered, 0);
    assert.equal(fake.pending.size, 0);
    assert.equal(fake.log.deleted.length, 2);
    const m = await readManifest(dir);
    assert.equal(m.items.held_0, undefined, 'cancelled images are not recorded as failed');
  } finally {
    await fake.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('an unreachable ComfyUI stops the run with a clear error', async () => {
  const dir = await tmp();
  try {
    const comfy = createComfy({ url: 'http://127.0.0.1:9', timeoutMs: 2000 });
    await assert.rejects(
      renderRun({ comfy, preset: builtinPreset(), jobs: parseJobs([{ name: 'a', prompt: 'b' }]), dir, log: quietLog }),
      (e) => e instanceof ComfyError && e.unreachable && /not reachable/.test(e.message),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a workflow with placeholders renders through the same path', async () => {
  const fake = await startFakeComfy();
  const dir = await tmp();
  try {
    const wfPath = path.join(dir, 'wf.json');
    const presetPath = path.join(dir, 'preset.json');
    await writeFile(wfPath, JSON.stringify({
      '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: '{{checkpoint}}' } },
      '2': { class_type: 'CLIPTextEncode', inputs: { clip: ['1', 1], text: '{{prompt}}' } },
      '3': { class_type: 'CLIPTextEncode', inputs: { clip: ['1', 1], text: '{{negative}}' } },
      '4': { class_type: 'EmptyLatentImage', inputs: { width: '{{width}}', height: '{{height}}', batch_size: 1 } },
      '5': { class_type: 'KSampler', inputs: { model: ['1', 0], positive: ['2', 0], negative: ['3', 0], latent_image: ['4', 0], seed: '{{seed}}', steps: '{{steps}}', cfg: '{{cfg}}', sampler_name: '{{sampler}}', scheduler: '{{scheduler}}', denoise: 1 } },
      '6': { class_type: 'SaveImage', inputs: { images: ['7', 0], filename_prefix: 'x' } },
      '7': { class_type: 'VAEDecode', inputs: { samples: ['5', 0], vae: ['1', 2] } },
    }));
    await writeFile(presetPath, JSON.stringify({ name: 'wf', workflow: 'wf.json', checkpoint: 'fake_b.safetensors', width: 64, height: 64, steps: 4 }));
    const preset = await (await import('../src/preset.mjs')).loadPreset(presetPath);
    const comfy = createComfy({ url: fake.url });
    const s = await renderRun({ comfy, preset, jobs: parseJobs([{ name: 'wfimg', prompt: 'hello' }]), dir: path.join(dir, 'run'), log: quietLog });
    assert.equal(s.rendered, 1);
    const sent = fake.log.submitted.length;
    assert.equal(sent, 1);
    const m = await readManifest(path.join(dir, 'run'));
    assert.equal(m.preset.workflow, 'wf.json');
    assert.equal(m.preset.checkpoint, 'fake_b.safetensors');
    assert.equal(m.items.wfimg_0.settings.steps, 4);
    assert.ok(!JSON.stringify(m).includes(dir), 'no absolute path in the manifest');
  } finally {
    await fake.close();
    await rm(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- images

function ringImage() {
  return decodePng(paperPng(3, 48));
}

test('cut-out removes the border-connected paper but keeps enclosed paper inside a ring of ink', () => {
  const img = ringImage();
  const { image, bg } = cutFlood(img, { bg: 'auto', tolerance: 48, feather: 24 });
  assert.deepEqual(bg, [244, 240, 230], 'background taken from the border');
  const alpha = (x, y) => image.data[(y * image.width + x) * 4 + 3];
  assert.equal(alpha(0, 0), 0);
  assert.equal(alpha(47, 47), 0);
  assert.equal(alpha(24, 24), 255, 'the paper inside the ring stays');
  const ringPixel = (() => {
    for (let x = 0; x < 48; x++) if (img.data[(24 * 48 + x) * 4] < 100) return x;
    return -1;
  })();
  assert.ok(ringPixel > 0);
  assert.equal(alpha(ringPixel, 24), 255, 'the ink is opaque');
});

test('ink mode makes paper transparent by how dark a pixel is', () => {
  const img = { width: 2, height: 1, data: new Uint8Array([244, 240, 230, 255, 20, 20, 20, 255]) };
  const { image } = cutInk(img, { bg: [244, 240, 230] });
  assert.equal(image.data[3], 0);
  assert.ok(image.data[7] > 200);
});

test('trim crops to the visible part with padding; nothing visible is an error', () => {
  const data = new Uint8Array(5 * 5 * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 0;
  const set = (x, y) => { data[(y * 5 + x) * 4 + 3] = 255; };
  set(1, 1); set(3, 2);
  const t = trim({ width: 5, height: 5, data }, { pad: 1 });
  assert.equal(t.width, 5);
  assert.equal(t.height, 4);
  assert.throws(() => trim({ width: 2, height: 2, data: new Uint8Array(16) }), /nothing left/);
});

test('resize keeps the aspect ratio by default and nearest keeps hard edges', () => {
  const img = { width: 100, height: 50, data: new Uint8Array(100 * 50 * 4).fill(255) };
  const r = resize(img, { width: 40, height: 40 });
  assert.equal(r.width, 40);
  assert.equal(r.height, 20);
  const s = resize(img, { width: 40, height: 40, fit: 'stretch' });
  assert.equal(s.height, 40);
  const n = resize({ width: 2, height: 1, data: new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]) }, { width: 1, height: 1, resample: 'nearest' });
  assert.deepEqual([...n.data], [0, 0, 255, 255], "nearest samples the centre of the source pixel");
});

test('smooth downscale averages premultiplied colour, so transparent pixels do not darken the edge', () => {
  const img = { width: 2, height: 1, data: new Uint8Array([255, 0, 0, 255, 0, 0, 0, 0]) };
  const r = resize(img, { width: 1, height: 1, resample: 'smooth' });
  assert.deepEqual([r.data[0], r.data[1], r.data[2]], [255, 0, 0], 'colour is not darkened by the transparent pixel');
  assert.ok(Math.abs(r.data[3] - 128) <= 1, 'alpha is averaged');
});

test('png round trip and finish options are validated', () => {
  const img = ringImage();
  const back = decodePng(encodePng(img));
  assert.equal(back.width, 48);
  assert.equal(back.data.length, img.data.length);
  assert.throws(() => checkFinishOptions({ cut: 'magic' }), /cut must be/);
  assert.throws(() => checkFinishOptions({ bg: 'red' }), /colour/);
  assert.throws(() => checkFinishOptions({ nope: 1 }), /unknown option/);
  const out = processImage(img, { cut: 'flood', width: 16 });
  assert.ok(out.image.width <= 16);
  assert.ok(out.notes.some((n) => /flood/.test(n)));
});

test('finish writes picked images under their names and refuses to overwrite', async () => {
  const fake = await startFakeComfy();
  const dir = await tmp();
  const dest = path.join(dir, 'art');
  try {
    const comfy = createComfy({ url: fake.url });
    await renderRun({ comfy, preset: builtinPreset(), jobs: parseJobs([{ name: 'tower', prompt: 'a tower', seeds: 2 }]), dir: path.join(dir, 'run'), log: quietLog });
    await setPick(path.join(dir, 'run'), 'tower_1', 'pick');
    const res = await finishRun({ dir: path.join(dir, 'run'), dest, options: { width: 32 } });
    assert.equal(res.length, 1);
    assert.equal(path.basename(res[0].file), 'tower.png');
    assert.ok(existsSync(path.join(dest, 'tower.png')));
    await assert.rejects(finishRun({ dir: path.join(dir, 'run'), dest, options: {} }), /exists/);
    await assert.rejects(finishRun({ dir: path.join(dir, 'run'), dest, ids: ['tower_0'], options: {} }), /exists/);
    await assert.rejects(finishRun({ dir: path.join(dir, 'run'), dest: path.join(dir, 'other'), ids: ['tower_0', 'tower_1'], options: {} }), /share the name/);
    await setPick(path.join(dir, 'run'), 'tower_1', null);
    await assert.rejects(finishRun({ dir: path.join(dir, 'run'), dest: path.join(dir, 'x'), options: {} }), /nothing to finish/);
  } finally {
    await fake.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('contact sheet is a PNG grid and paginates', async () => {
  const img = ringImage();
  const png = contactSheet([{ label: '1', img, border: 'pick' }, { label: '12', img: null, border: 'reject' }, { label: '3', img, border: null }], { cols: 2, cell: 100 });
  const sheet = PNG.sync.read(png);
  assert.equal(sheet.width, 200);
  assert.equal(sheet.height, 200);
  assert.equal(paginate(Array.from({ length: 50 }), 2, 24).items.length, 24);
  assert.equal(paginate(Array.from({ length: 50 }), 3, 24).items.length, 2);
  assert.throws(() => paginate([1], 2, 24), /page must be/);
});

// ---------------------------------------------------------------- pick page

function request(port, { method = 'GET', path: p = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

test('pick page: local host and origin only, images by manifest id, picks saved', async () => {
  const fake = await startFakeComfy();
  const dir = await tmp();
  const runDir = path.join(dir, 'run');
  const ps = createPickServer({ dir: runDir });
  try {
    const comfy = createComfy({ url: fake.url });
    await renderRun({ comfy, preset: builtinPreset(), jobs: parseJobs([{ name: 'tower', prompt: 'a tower' }]), dir: runDir, log: quietLog });
    const { port } = await ps.start(0);
    const host = `127.0.0.1:${port}`;

    assert.equal((await request(port, { headers: { Host: 'evil.example' } })).status, 403, 'foreign Host is refused');
    assert.equal((await request(port, { headers: { Host: host, Origin: 'http://evil.example' } })).status, 403, 'foreign Origin is refused');
    const page = await request(port, { headers: { Host: host } });
    assert.equal(page.status, 200);
    assert.match(page.body.toString(), /textContent/);
    const items = JSON.parse((await request(port, { path: '/api/items', headers: { Host: host } })).body);
    assert.equal(items.items[0].id, 'tower_0');
    const img = await request(port, { path: '/img/tower_0', headers: { Host: host } });
    assert.equal(img.status, 200);
    assert.equal(img.headers['content-type'], 'image/png');
    assert.equal((await request(port, { path: '/img/..%2Fmanifest', headers: { Host: host } })).status, 404);
    assert.equal((await request(port, { path: '/img/nope', headers: { Host: host } })).status, 404);

    const body = JSON.stringify({ id: 'tower_0', pick: 'reject' });
    const pick = await request(port, { method: 'POST', path: '/api/pick', headers: { Host: host, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, body });
    assert.equal(pick.status, 200);
    const picks = JSON.parse(await readFile(path.join(runDir, 'picks.json'), 'utf8'));
    assert.equal(picks.tower_0, 'reject');
    const bad = JSON.stringify({ id: 'tower_0', pick: 'maybe' });
    const badRes = await request(port, { method: 'POST', path: '/api/pick', headers: { Host: host, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(bad) }, body: bad });
    assert.equal(badRes.status, 400);
  } finally {
    await ps.close();
    await fake.close();
    await rm(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- MCP and CLI

function runNode(args, env = {}) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => resolve({ code, out, err }));
    p.stdin.end();
  });
}

test('MCP server: handshake, tool names, unreachable ComfyUI reported as a tool error', async () => {
  const child = spawn(process.execPath, [path.join(ROOT, 'src', 'mcp.mjs')], {
    cwd: ROOT, env: { ...process.env, DREAMWEAVE_COMFY_URL: 'http://127.0.0.1:9' }, stdio: ['pipe', 'pipe', 'pipe'],
  });
  const lines = [];
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); }
  });
  const call = (msg) => child.stdin.write(JSON.stringify(msg) + '\n');
  const wait = async (id) => {
    for (let t = 0; t < 200; t++) {
      const m = lines.find((l) => l.id === id);
      if (m) return m;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`no reply to ${id}`);
  };
  try {
    call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    const init = await wait(1);
    assert.equal(init.result.serverInfo.name, 'dreamweave');
    call({ jsonrpc: '2.0', method: 'notifications/initialized' });
    call({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const list = await wait(2);
    const names = list.result.tools.map((t) => t.name);
    assert.deepEqual(names.sort(), ['dreamweave_contact_sheet', 'dreamweave_finish', 'dreamweave_info', 'dreamweave_pick', 'dreamweave_run', 'dreamweave_status']);
    call({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'dreamweave_info', arguments: {} } });
    const info = await wait(3);
    assert.equal(info.result.isError, true);
    assert.match(info.result.content[0].text, /not reachable/);
    call({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'dreamweave_run', arguments: { out: 'relative', items: [] } } });
    const rel = await wait(4);
    assert.equal(rel.result.isError, true);
    assert.match(rel.result.content[0].text, /absolute/);
  } finally {
    child.kill();
  }
});

test('CLI: --help, unknown command and an unreachable ComfyUI for info', async () => {
  const help = await runNode([path.join(ROOT, 'src', 'cli.mjs'), '--help']);
  assert.equal(help.code, 0);
  assert.match(help.out, /dreamweave run/);
  const unknown = await runNode([path.join(ROOT, 'src', 'cli.mjs'), 'frobnicate']);
  assert.equal(unknown.code, 1);
  const info = await runNode([path.join(ROOT, 'src', 'cli.mjs'), 'info', '--url', 'http://127.0.0.1:9']);
  assert.equal(info.code, 1);
  assert.match(info.err, /not reachable/);
});
