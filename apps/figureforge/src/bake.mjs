// The whole bake: checks the inputs, runs Blender, reads the frames back and writes the sheets, JSON, preview and manifest.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { checkMapping, parseMapping, readGlbJson, describeClips, describeSkeleton } from './glb.mjs';
import { findBlender, renderArgs, runProcess } from './blender.mjs';
import { PRESETS, directionNames, parseBakeOptions, slug } from './options.mjs';
import { blank, downscale, fitWidth, limitPalette, paste, readPng, thresholdAlpha, writePng } from './image.mjs';
import { buildSheet } from './sheet.mjs';

export const VERSION = '0.1.0';
const PREVIEW_WIDTH = 1200;

function frameName(k, i) {
  return `d${k}_f${String(i).padStart(3, '0')}.png`;
}

/** The list of clips to draw: { name, from, clip, library? }. Names are slugs; clip names are the file's own. */
export function planClips(figureClips, libraries, wanted) {
  const used = new Set();
  const all = [];
  const unique = (name) => {
    let n = name, k = 2;
    while (used.has(n)) n = `${name}_${k++}`;
    used.add(n);
    return n;
  };
  for (const c of figureClips) all.push({ name: unique(slug(c.name)), from: 'figure', clip: c.name, label: `figure:${c.name}` });
  libraries.forEach((lib, i) => {
    for (const c of lib.clips) all.push({ name: unique(slug(c.name)), from: 'library', library: i, clip: c.name, label: `library ${i + 1}:${c.name}` });
  });
  if (!wanted) return all;
  const picked = [];
  for (const w of wanted) {
    const hit = all.find((c) => c.name === w || c.clip === w || c.label === w);
    if (!hit) throw new Error(`no clip "${w}"; the clips are ${all.map((c) => c.name).join(', ')}`);
    picked.push(hit);
  }
  return picked;
}

function readJobInputs(opts) {
  const figureJson = readGlbJson(opts.figure);
  const figureSkeleton = describeSkeleton(figureJson);
  if (!figureSkeleton.bones.length) throw new Error(`${basename(opts.figure)} has no skeleton (skins); it needs a rig`);
  const libraries = opts.libraries.map((lib) => {
    const json = readGlbJson(lib.glb);
    const skeleton = describeSkeleton(json);
    const mapping = parseMapping(JSON.parse(readFileSync(lib.map, 'utf8')));
    const check = checkMapping(mapping, figureSkeleton.bones, skeleton.bones);
    if (check.errors.length) throw new Error(`${basename(lib.map)}: ${check.errors.join('; ')}`);
    return {
      glb: lib.glb,
      clips: describeClips(json),
      mapping,
      report: { mapped: Object.keys(mapping.bones).length, unmappedLibrary: check.unmappedLibrary, unmappedFigure: check.unmappedFigure },
    };
  });
  return { figureClips: describeClips(figureJson), figureSkeleton, libraries };
}

function ensureFreeOutput(out, overwrite) {
  if (!existsSync(out)) return;
  if (!readdirSync(out).length) return;
  if (!overwrite) throw new Error(`${out} already has files; pass overwrite: true (or --overwrite) to write into it`);
}

/** Checks everything that can be checked without Blender: options, files, skeletons, mapping, clip names, output. */
export function prepareBake(raw, { base = process.cwd(), mustBeAbsolute = false } = {}) {
  const opts = parseBakeOptions(raw, { base, mustBeAbsolute });
  const inputs = readJobInputs(opts);
  const clips = planClips(inputs.figureClips, inputs.libraries, opts.anims);
  if (!clips.length) throw new Error('nothing to bake: the figure and the libraries have no clips');
  ensureFreeOutput(opts.out, opts.overwrite);
  return { opts, inputs, clips };
}

/**
 * Bakes the sheets. `launcher` ({ exe, prefix }) replaces the Blender lookup in tests; `onLog` gets the lines
 * Blender prints.
 */
export async function bake(raw, { base = process.cwd(), mustBeAbsolute = false, launcher, onLog } = {}) {
  const started = Date.now();
  const { opts, inputs, clips } = prepareBake(raw, { base, mustBeAbsolute });

  const exe = launcher ? launcher.exe : findBlender({ blender: opts.blender });
  const prefix = launcher ? launcher.prefix ?? [] : [];
  const work = mkdtempSync(join(tmpdir(), 'figureforge-'));
  const [W, H] = opts.size;
  const dirs = directionNames(opts.directions);
  const presets = opts.presets.map((name) => ({ name, ...PRESETS[name] }));
  const job = {
    work,
    figure: opts.figure,
    libraries: inputs.libraries.map((l) => ({ glb: l.glb, map: l.mapping })),
    anims: clips.map((c) => (c.from === 'figure'
      ? { name: c.name, from: 'figure', clip: c.clip }
      : { name: c.name, from: 'library', library: c.library, clip: c.clip })),
    presets,
    directions: opts.directions,
    turn: opts.turn,
    fps: opts.fps,
    width: W,
    height: H,
    supersample: opts.supersample,
    samples: opts.samples,
  };
  const jobFile = join(work, 'job.json');
  writeFileSync(jobFile, JSON.stringify(job, null, 2));

  let manifest;
  try {
    const run = await runProcess(exe, renderArgs(jobFile), { prefix, onLine: (line) => onLog?.(line) });
    if (run.code !== 0) throw new Error(`Blender stopped with code ${run.code}: ${run.tail.slice(-8).join(' | ')}`);
    const manifestPath = join(work, 'manifest.json');
    if (!existsSync(manifestPath)) throw new Error('Blender finished without a manifest; see its log');
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (!manifest.ok) throw new Error('Blender reported a failed job');

    const S = opts.supersample;
    const images = {};
    for (const p of presets) {
      images[p.name] = {};
      for (const c of clips) {
        const rows = [];
        for (let k = 0; k < opts.directions; k++) {
          const row = [];
          const count = manifest.anims.find((a) => a.name === c.name).frames;
          for (let i = 0; i < count; i++) {
            const img = readPng(join(work, p.name, c.name, frameName(k, i)));
            if (img.width !== W * S || img.height !== H * S) throw new Error(`frame ${p.name}/${c.name} has the wrong size ${img.width}x${img.height}`);
            row.push(downscale(img, S));
          }
          rows.push(row);
        }
        images[p.name][c.name] = rows;
      }
    }
    const every = Object.values(images).flatMap((byAnim) => Object.values(byAnim).flat(2));
    if (opts.pixelArt) every.forEach((img) => thresholdAlpha(img));
    const palette = opts.colors ? limitPalette(every, opts.colors) : null;

    mkdirSync(opts.out, { recursive: true });
    const files = [];
    const animations = [];
    const previewParts = [];
    for (const p of presets) {
      for (const c of clips) {
        const built = buildSheet({ anim: c.name, rows: images[p.name][c.name], dirs, width: W, height: H, fps: opts.fps, anchor: manifestAnchor(manifest, p.name), tagPrefix: c.name });
        const dir = join(opts.out, p.name);
        mkdirSync(dir, { recursive: true });
        const png = `${p.name}/${c.name}.png`, json = `${p.name}/${c.name}.json`;
        writePng(join(opts.out, png), built.image);
        writeFileSync(join(opts.out, json), JSON.stringify(built.json, null, 2) + '\n');
        files.push(png, json);
        animations.push({ preset: p.name, name: c.name, frames: images[p.name][c.name][0].length, png, json });
        if (p === presets[0]) previewParts.push(built.image);
      }
    }
    writePng(join(opts.out, 'preview.png'), stack(previewParts));
    files.push('preview.png');

    const description = {
      format: 'figureforge/1',
      version: VERSION,
      frame: { width: W, height: H },
      fps: opts.fps,
      directions: dirs,
      turn: opts.turn,
      presets: presets.map((p) => ({ name: p.name, elevation: p.elevation, azimuth: p.azimuth, anchor: manifestAnchor(manifest, p.name) })),
      animations,
      palette: palette ? { colors: palette.length } : null,
      pixelArt: opts.pixelArt,
      supersample: S,
      source: { figure: basename(opts.figure), libraries: inputs.libraries.map((l) => basename(l.glb)) },
      mapping: inputs.libraries.map((l) => l.report),
      note: 'Direction 0 (S) is the figure facing the camera; each row of a sheet is one direction, each column one frame. Frame anchor = where the figure stands (world origin).',
    };
    writeFileSync(join(opts.out, 'manifest.json'), JSON.stringify(description, null, 2) + '\n');
    files.push('manifest.json');
    return {
      out: opts.out,
      files,
      animations: animations.length,
      directions: dirs.length,
      presets: presets.map((p) => p.name),
      blender: exe,
      ms: Date.now() - started,
      mapping: description.mapping,
      keptWork: opts.keepFrames ? work : null,
    };
  } finally {
    if (!opts.keepFrames) rmSync(work, { recursive: true, force: true });
  }
}

function manifestAnchor(manifest, presetName) {
  const p = manifest.presets.find((x) => x.name === presetName);
  if (!p) throw new Error(`Blender gave no anchor for preset ${presetName}`);
  return p.anchor;
}

// The previews of the first preset, one under the other, each as wide as the widest (scaled down to PREVIEW_WIDTH).
function stack(sheets) {
  const scaled = sheets.map((s) => fitWidth(s, PREVIEW_WIDTH));
  const width = Math.max(...scaled.map((s) => s.width));
  const height = scaled.reduce((sum, s) => sum + s.height + 8, 0);
  const out = blank(width, height);
  let y = 0;
  for (const s of scaled) {
    paste(out, s, 0, y);
    y += s.height + 8;
  }
  return out;
}
