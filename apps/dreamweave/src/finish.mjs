// Finishing: picked images -> PNG files under their item names (cut-out, trim, resize).
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { readManifest, readPicks, writeFileAtomic, exists, validateName } from './store.mjs';
import { decodePng, encodePng, cutFlood, cutInk, trim, resize, hasCutout, parseHex } from './image.mjs';

export const FINISH_KEYS = ['cut', 'bg', 'tolerance', 'feather', 'trim', 'pad', 'width', 'height', 'fit', 'resample'];

export function checkFinishOptions(o = {}) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('finish options must be an object');
  for (const k of Object.keys(o)) if (!FINISH_KEYS.includes(k)) throw new Error(`finish: unknown option "${k}"`);
  const out = { ...o };
  if (out.cut !== undefined && !['auto', 'flood', 'ink', 'off'].includes(out.cut)) throw new Error('cut must be auto, flood, ink or off');
  if (out.bg !== undefined && out.bg !== 'auto') parseHex(out.bg);
  for (const k of ['tolerance', 'feather']) {
    if (out[k] !== undefined && !(Number.isFinite(out[k]) && out[k] >= 0 && out[k] <= 442)) throw new Error(`${k} must be between 0 and 442`);
  }
  if (out.pad !== undefined && !(Number.isInteger(out.pad) && out.pad >= 0 && out.pad <= 256)) throw new Error('pad must be an integer 0-256');
  for (const k of ['width', 'height']) {
    if (out[k] !== undefined && !(Number.isInteger(out[k]) && out[k] >= 1 && out[k] <= 8192)) throw new Error(`${k} must be an integer 1-8192`);
  }
  if (out.fit !== undefined && !['contain', 'stretch'].includes(out.fit)) throw new Error('fit must be contain or stretch');
  if (out.resample !== undefined && !['smooth', 'nearest'].includes(out.resample)) throw new Error('resample must be smooth or nearest');
  return out;
}

// Pure image step, used per file. Returns the image and a short note of what was done.
export function processImage(img, options = {}) {
  const o = checkFinishOptions(options);
  const notes = [];
  let image = img;
  let bg = null;
  const mode = o.cut ?? 'auto';
  const doCut = mode === 'flood' || mode === 'ink' || (mode === 'auto' && !hasCutout(img));
  if (doCut) {
    const bgArg = o.bg && o.bg !== 'auto' ? parseHex(o.bg) : 'auto';
    const cut = mode === 'ink'
      ? cutInk(image, { bg: bgArg })
      : cutFlood(image, { bg: bgArg, tolerance: o.tolerance ?? 48, feather: o.feather ?? 24 });
    image = cut.image;
    bg = cut.bg;
    notes.push(`${mode === 'ink' ? 'ink' : 'flood'} cut-out, background #${bg.map((v) => v.toString(16).padStart(2, '0')).join('')}`);
  } else if (mode === 'auto') {
    notes.push('already has transparency: no cut-out');
  }
  if (o.trim !== false) {
    image = trim(image, { pad: o.pad ?? 2 });
    notes.push('trimmed');
  }
  if (o.width || o.height) {
    image = resize(image, { width: o.width, height: o.height, fit: o.fit ?? 'contain', resample: o.resample ?? 'smooth' });
    notes.push(`resized to ${image.width}x${image.height} (${o.resample ?? 'smooth'})`);
  }
  return { image, notes, bg };
}

// Writes the picked images (or the given ids) to dest as <name>.png. Refuses before writing anything if a target exists.
export async function finishRun({ dir, dest, ids = null, options = {}, overwrite = false }) {
  const manifest = await readManifest(dir);
  if (!manifest) throw new Error(`${dir} has no manifest.json: render first`);
  const picks = await readPicks(dir);
  const base = checkFinishOptions(options);
  let chosen;
  if (ids && ids.length) {
    chosen = ids.map((id) => {
      const it = manifest.items[id];
      if (!it) throw new Error(`no image "${id}" in ${dir}`);
      return it;
    });
  } else {
    chosen = Object.values(manifest.items).filter((it) => picks[it.id] === 'pick');
  }
  if (!chosen.length) throw new Error('nothing to finish: pick images first (pick sheet or mark) or pass ids');
  const byName = new Map();
  for (const it of chosen) {
    if (it.status !== 'done') throw new Error(`${it.id} has no image (status ${it.status})`);
    validateName(it.name);
    if (byName.has(it.name)) {
      throw new Error(`two chosen images share the name ${it.name} (${byName.get(it.name)} and ${it.id}): reject one, or pass ids`);
    }
    byName.set(it.name, it.id);
  }
  const targets = chosen.map((it) => ({ it, file: path.join(dest, `${it.name}.png`) }));
  if (!overwrite) {
    for (const t of targets) {
      if (await exists(t.file)) throw new Error(`${t.file} exists; pass overwrite: true to replace it`);
    }
  }
  await mkdir(dest, { recursive: true });
  const results = [];
  for (const t of targets) {
    const img = decodePng(await readFile(path.join(dir, t.it.file)));
    const opts = { ...base, ...checkFinishOptions(t.it.finish ?? {}) };
    const r = processImage(img, opts);
    const buf = encodePng(r.image);
    await writeFileAtomic(t.file, buf);
    results.push({ id: t.it.id, name: t.it.name, file: t.file, width: r.image.width, height: r.image.height, notes: r.notes });
  }
  return results;
}
