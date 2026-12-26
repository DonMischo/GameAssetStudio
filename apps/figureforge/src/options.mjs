// Checks the options of a bake (from the command line or from an MCP call) and fills in the defaults.
// Pure functions: nothing here reads or writes files. Paths are resolved and checked as strings only.
import { isAbsolute, resolve } from 'node:path';

export const PRESETS = {
  side: { elevation: 0, azimuth: 0, note: 'camera level with the figure' },
  'three-quarter': { elevation: 30, azimuth: 0, note: 'camera above, RPG-style tilt' },
  'top-down': { elevation: 89, azimuth: 0, note: 'camera straight above' },
  isometric: { elevation: 35.264, azimuth: 45, note: 'true isometric: 45 degrees around, 35.264 degrees up' },
};

export const DEFAULTS = {
  directions: 8,
  presets: ['side'],
  size: [128, 128],
  fps: 12,
  supersample: 2,
  samples: 32,
  turn: 0,
  pixelArt: false,
  colors: 0,
  overwrite: false,
};

// Names of the directions: compass names for 4 and 8 (direction 0 = S = the figure faces the camera,
// E = faces the right of the picture, and so on), degrees otherwise.
const COMPASS = {
  1: ['S'],
  4: ['S', 'E', 'N', 'W'],
  8: ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'],
};

export function directionNames(n) {
  const names = COMPASS[n];
  return Array.from({ length: n }, (_, k) => {
    const deg = (k * 360) / n;
    return { index: k, name: names ? names[k] : `d${String(deg).replace('.', '_')}`, degrees: deg };
  });
}

export function slug(text, fallback = 'clip') {
  const s = String(text ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return s || fallback;
}

function int(value, name, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} must be a whole number from ${min} to ${max}`);
  return n;
}

function num(value, name, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${name} must be a number from ${min} to ${max}`);
  return n;
}

export function parseSize(value) {
  if (value === undefined || value === null) return DEFAULTS.size;
  if (Array.isArray(value)) return [int(value[0], 'size width', 8, 1024), int(value[1], 'size height', 8, 1024)];
  const text = String(value);
  const m = /^(\d+)(?:x(\d+))?$/i.exec(text.trim());
  if (!m) throw new Error(`size must look like 128 or 128x96, got "${text}"`);
  const w = int(m[1], 'size width', 8, 1024);
  return [w, m[2] ? int(m[2], 'size height', 8, 1024) : w];
}

export function parsePresets(value) {
  const list = Array.isArray(value) ? value : String(value ?? DEFAULTS.presets.join(',')).split(',');
  const names = list.map((s) => String(s).trim()).filter(Boolean);
  if (!names.length) throw new Error('at least one camera preset is needed');
  for (const n of names) if (!PRESETS[n]) throw new Error(`unknown camera preset "${n}"; there are ${Object.keys(PRESETS).join(', ')}`);
  return [...new Set(names)];
}

// Resolves a path: relative paths are taken from `base` (the caller's folder). MCP passes absolute paths only.
function pathArg(value, name, base, { mustBeAbsolute = false } = {}) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is needed`);
  if (mustBeAbsolute && !isAbsolute(value)) throw new Error(`${name} must be an absolute path`);
  return resolve(base, value);
}

/**
 * options: { figure, out, library: [{ glb, map }], anims: ['idle', ...] or null, directions, presets, size, fps,
 *            supersample, samples, turn, pixelArt, colors, overwrite, blender }
 * base: folder that relative paths start from. mustBeAbsolute: true for MCP calls.
 */
export function parseBakeOptions(raw = {}, { base = process.cwd(), mustBeAbsolute = false } = {}) {
  const o = { ...DEFAULTS, ...stripUndefined(raw) };
  const figure = pathArg(raw.figure, 'figure (the .glb)', base, { mustBeAbsolute });
  const out = pathArg(raw.out, 'out (the output folder)', base, { mustBeAbsolute });
  const libraries = (raw.library ?? []).map((entry, i) => {
    const glb = pathArg(entry?.glb, `library ${i + 1} glb`, base, { mustBeAbsolute });
    const map = pathArg(entry?.map, `library ${i + 1} map`, base, { mustBeAbsolute });
    return { glb, map };
  });
  const colors = int(o.colors, 'colors', 0, 256);
  if (colors === 1) throw new Error('colors must be 0 (no limit) or 2 to 256');
  if (o.overwrite !== undefined && typeof o.overwrite !== 'boolean') throw new Error('overwrite must be true or false');
  return {
    figure,
    out,
    libraries,
    anims: Array.isArray(raw.anims) && raw.anims.length ? raw.anims.map(String) : null,
    directions: int(o.directions, 'directions', 1, 16),
    presets: parsePresets(o.presets),
    size: parseSize(o.size),
    fps: num(o.fps, 'fps', 1, 60),
    supersample: int(o.supersample, 'supersample', 1, 8),
    samples: int(o.samples, 'samples', 1, 1024),
    turn: num(o.turn, 'turn', -360, 360),
    pixelArt: !!o.pixelArt,
    colors,
    overwrite: !!o.overwrite,
    blender: raw.blender ? pathArg(raw.blender, 'blender', base, { mustBeAbsolute }) : null,
    keepFrames: !!raw.keepFrames,
  };
}

function stripUndefined(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}
