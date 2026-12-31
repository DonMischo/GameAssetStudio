#!/usr/bin/env node
// BodyForge command line.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, probe, readRecipe, VERSION } from './build.mjs';
import { DETAIL, lint } from './recipe.mjs';
import { describe, GROUPS, SLIDERS } from './sliders.mjs';

const HELP = `BodyForge ${VERSION}: a tunable human body from a recipe -> one small rigged .glb.

Usage
  bodyforge start [--port 4707] [--out <folder>]     the slider page in your browser
  bodyforge build <recipe.json> --out <folder> [--detail ${Object.keys(DETAIL).join('|')}] [--blender <path>]
  bodyforge lint <recipe.json> [--assets]            check a recipe; --assets also checks skin, eyes and brows (starts Blender)
  bodyforge sliders [group | region | word]          the sliders: ${GROUPS.join(', ')}
  bodyforge status                                   is Blender found, is MPFB installed, which skins exist

Detail levels (triangles, picture, bones, bones per point)
${Object.entries(DETAIL).map(([k, d]) => `  ${k.padEnd(6)} ${String(d.triangles || 'full').padStart(6)}  ${String(d.texture).padStart(4)} px  ${d.bones.padEnd(5)} ${d.influences}`).join('\n')}

Needs Blender 4.2+ with the MPFB add-on and its asset packs "makehuman system assets" and "skins".
`;

export function parseArgs(argv) {
  const flags = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') flags.help = true;
    else if (a === '--assets') flags.assets = true;
    else if (a.startsWith('--')) {
      const value = argv[++i];
      if (value === undefined || value.startsWith('--')) throw new Error(`${a} needs a value`);
      flags[a.slice(2)] = value;
    } else flags._.push(a);
  }
  return flags;
}

const show = (f) => `${f.level.padEnd(7)} ${f.path || 'recipe'}: ${f.message}${f.fix ? `\n        -> ${f.fix}` : ''}`;

export async function main(argv, print = console.log) {
  const flags = parseArgs(argv);
  const [command, arg] = flags._;
  if (flags.help || !command) return print(HELP), 0;
  if (command === 'status') {
    const { targets, ...p } = await probe({ blender: flags.blender });
    return print(JSON.stringify({ ...p, shapesInstalled: targets?.length ?? 0 }, null, 1)), p.mpfb ? 0 : 1;
  }
  if (command === 'sliders') {
    const w = (arg ?? '').toLowerCase();
    const hits = SLIDERS.filter((s) => !w || s.group === w || s.region === w || `${s.id} ${s.label}`.toLowerCase().includes(w));
    for (const s of hits.map(describe)) print(`${s.id.padEnd(34)} ${String(s.min).padStart(3)} .. ${String(s.max).padEnd(3)} default ${String(s.default).padEnd(4)} ${s.help ?? ''}`);
    return print(`${hits.length} slider(s)`), 0;
  }
  if (command === 'lint') {
    if (!arg) throw new Error('lint needs a recipe file');
    const assets = flags.assets ? await probe({ blender: flags.blender }) : undefined;
    const r = lint(readRecipe(resolve(arg)), { assets: assets?.mpfb ? assets : undefined });
    for (const f of r.findings) print(show(f));
    if (r.estimate) print(`builds ${r.estimate.triangles} triangles, ${r.estimate.bones} bones, a ${r.estimate.texture} px picture, about ${r.estimate.approxKB} kB`);
    return print(r.ok ? 'ok' : 'not ok'), r.ok ? 0 : 1;
  }
  if (command === 'build') {
    if (!arg || !flags.out) throw new Error('build needs a recipe file and --out <folder>');
    const done = await build(resolve(arg), { out: resolve(flags.out), detail: flags.detail, blender: flags.blender, onLine: (l) => print(`  ${l}`) });
    for (const f of done.findings) print(show(f));
    const r = done.report;
    for (const w of r.warnings) print(`warning ${w}`);
    return print(`${done.files.glb}\n${(r.bytes / 1024).toFixed(0)} kB, ${r.triangles} triangles, ${r.vertices} points, ${r.bones} bones, ${r.texture} px, ${r.seconds} s in Blender\npreview: ${done.files.preview}`), 0;
  }
  if (command === 'start') {
    const { startPage } = await import('./page.mjs');
    const page = await startPage({ port: flags.port ? Number(flags.port) : 4707, out: resolve(flags.out ?? 'bodyforge-out'), blender: flags.blender });
    print(`BodyForge is open at ${page.url}\nbuilds go to ${page.out}\nCtrl+C stops it`);
    return null; // keeps running
  }
  throw new Error(`unknown command ${command}; try --help`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).then(
    (code) => code !== null && process.exit(code),
    (e) => {
      console.error(e.message);
      process.exit(1);
    },
  );
}
