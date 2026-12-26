#!/usr/bin/env node
// FigureForge command line.
//   figureforge bake <figure.glb> --out <folder> [options]
//   figureforge inspect <file.glb>            bones and clips of a .glb (no Blender needed)
//   figureforge status                        is Blender found, which version
//   figureforge presets                       the camera presets
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bake, VERSION } from './bake.mjs';
import { blenderVersion, findBlender } from './blender.mjs';
import { inspectGlb } from './glb.mjs';
import { PRESETS } from './options.mjs';

const HELP = `FigureForge ${VERSION}: rigged, animated .glb -> sprite sheets per animation, direction and camera preset.

Usage
  figureforge bake <figure.glb> --out <folder> [options]
  figureforge inspect <file.glb>
  figureforge status
  figureforge presets

Bake options
  --out <folder>            output folder (required)
  --library <lib.glb>       animations to share, repeatable; each needs a --map
  --map <map.json>          bone mapping for the library before it: {"root": "...", "bones": {"lib bone": "figure bone"}}
  --anims a,b               only these clips (names as in inspect; library clips may also be given as "library 1:wave")
  --directions <n>          directions around the figure, 1 to 16 (default 8)
  --presets a,b             camera presets: ${Object.keys(PRESETS).join(', ')} (default side)
  --size 128 | 128x96      frame size in pixels (default 128)
  --fps <n>                 frame rate the clips are sampled at and the JSON duration uses (default 12)
  --supersample <n>         render n times larger and downscale (default 2; use 4 for crisp pixel art)
  --pixel-art               alpha becomes fully opaque or fully transparent
  --colors <n>              limit the whole figure to n colours (one palette for every frame; 2 to 256)
  --samples <n>             Cycles samples per frame (default 32)
  --turn <deg>              turn the figure first, if its front does not face -Y in Blender (default 0)
  --blender <path>          Blender executable (else BLENDER, PATH, or the usual install folders)
  --overwrite               write into a folder that already has files
  --keep-frames             keep the raw Blender frames in a temporary folder and print its path
  --quiet                   do not print Blender's log

Output: <out>/<preset>/<anim>.png + <anim>.json (PixelWeave JSON), <out>/preview.png, <out>/manifest.json
`;

export function parseArgs(argv) {
  const flags = { _: [] };
  const multi = new Set(['library', 'map']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') flags.help = true;
    else if (a === '--quiet') flags.quiet = true;
    else if (a === '--overwrite') flags.overwrite = true;
    else if (a === '--keep-frames') flags.keepFrames = true;
    else if (a === '--pixel-art') flags.pixelArt = true;
    else if (a.startsWith('--')) {
      const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      const value = argv[++i];
      if (value === undefined || value.startsWith('--')) throw new Error(`${a} needs a value`);
      if (multi.has(key)) (flags[key] ??= []).push(value);
      else flags[key] = value;
    } else flags._.push(a);
  }
  return flags;
}

// Pairs --library and --map in the order given.
export function libraryArgs(flags) {
  const libs = flags.library ?? [];
  const maps = flags.map ?? [];
  if (libs.length !== maps.length) throw new Error(`each --library needs one --map after it (got ${libs.length} libraries and ${maps.length} maps)`);
  return libs.map((glb, i) => ({ glb, map: maps[i] }));
}

function bakeOptions(flags) {
  const figure = flags._[1];
  if (!figure) throw new Error('bake needs the figure .glb');
  if (!flags.out) throw new Error('bake needs --out <folder>');
  const colors = flags.colors === undefined ? 0 : Number(flags.colors);
  return {
    figure,
    out: flags.out,
    library: libraryArgs(flags),
    anims: flags.anims ? flags.anims.split(',').map((s) => s.trim()).filter(Boolean) : null,
    directions: flags.directions,
    presets: flags.presets,
    size: flags.size,
    fps: flags.fps,
    supersample: flags.supersample,
    samples: flags.samples,
    turn: flags.turn,
    pixelArt: !!flags.pixelArt,
    colors,
    overwrite: !!flags.overwrite,
    keepFrames: !!flags.keepFrames,
    blender: flags.blender,
  };
}

export async function main(argv) {
  const flags = parseArgs(argv);
  const [cmd] = flags._;
  if (flags.help || !cmd) {
    process.stdout.write(HELP);
    return 0;
  }
  if (cmd === 'presets') {
    for (const [name, p] of Object.entries(PRESETS)) process.stdout.write(`${name.padEnd(14)} elevation ${p.elevation}  azimuth ${p.azimuth}  ${p.note}\n`);
    return 0;
  }
  if (cmd === 'inspect') {
    const file = flags._[1];
    if (!file) throw new Error('inspect needs a .glb');
    process.stdout.write(JSON.stringify(inspectGlb(resolve(file)), null, 2) + '\n');
    return 0;
  }
  if (cmd === 'status') {
    const exe = findBlender({ blender: flags.blender });
    process.stdout.write(`blender: ${exe}\nversion: ${(await blenderVersion(exe)) ?? 'unknown'}\n`);
    return 0;
  }
  if (cmd === 'bake') {
    const result = await bake(bakeOptions(flags), {
      base: process.cwd(),
      onLog: flags.quiet ? undefined : (line) => process.stderr.write(`  blender: ${line}\n`),
    });
    const lines = [
      `wrote ${result.animations} sheets, ${result.directions} directions, presets ${result.presets.join(', ')} in ${(result.ms / 1000).toFixed(1)} s`,
      `output: ${result.out}`,
      `blender: ${result.blender}`,
    ];
    for (const m of result.mapping) if (m.unmappedLibrary.length) lines.push(`not taken from the library (no mapping): ${m.unmappedLibrary.join(', ')}`);
    if (result.keptWork) lines.push(`raw frames kept in ${result.keptWork}`);
    process.stdout.write(lines.join('\n') + '\n');
    return 0;
  }
  throw new Error(`unknown command "${cmd}"; try --help`);
}

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (e) => { process.stderr.write(`figureforge: ${e.message}\n`); process.exitCode = 1; },
  );
}
