#!/usr/bin/env node
// PixelWeave command line: pack projects into an engine atlas without opening the app.
//   node mcp/cli.mjs pack <format> <out-dir> <project files...> [--name atlas] [--padding 2] [--extrude 1] [--no-trim] [--pot] [--overwrite]
//   node mcp/cli.mjs formats
// Project files: .pixelweave (from the app's projects folder) or .ttpixel.json (File → Export → Project file).
import fs from 'node:fs';
import path from 'node:path';
import * as core from './core.mjs';

const [cmd, ...rest] = process.argv.slice(2);
const usage = `pixelweave pack <format> <out-dir> <project files...> [--name n] [--padding 2] [--extrude 1] [--no-trim] [--pot] [--overwrite]
pixelweave formats      (${core.ENGINE_FORMATS.map((f) => f.id).join(', ')})`;
const fail = (m) => { console.error('error: ' + m); process.exit(1); };

function load(file) {
  let o; try { o = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { fail(`cannot read ${file}: ${e.message}`); }
  if (o?.format === 'pixelweave' && o.daten) return { name: o.name || path.basename(file).replace(/\.[^.]+$/, ''), daten: o.daten };
  if (o?.v === 1 && Array.isArray(o.ebenen)) return { name: path.basename(file).replace(/(\.ttpixel)?\.json$/, ''), daten: o };
  return fail(`${file} is not a PixelWeave project`);
}

if (cmd === 'formats') { for (const f of core.ENGINE_FORMATS) console.log(`${f.id.padEnd(9)} ${f.files.padEnd(16)} ${f.usage}`); process.exit(0); }
if (cmd !== 'pack') { console.log(usage); process.exit(cmd ? 1 : 0); }

const opts = { padding: undefined, extrude: undefined, trim: undefined, pot: undefined, name: undefined }; let overwrite = false; const pos = [];
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (a === '--name') opts.name = rest[++i]; else if (a === '--padding') opts.padding = Number(rest[++i]); else if (a === '--extrude') opts.extrude = Number(rest[++i]);
  else if (a === '--no-trim') opts.trim = false; else if (a === '--pot') opts.pot = true; else if (a === '--overwrite') overwrite = true;
  else if (a.startsWith('--')) fail(`unknown option ${a}`); else pos.push(a);
}
const [format, outDir, ...files] = pos;
if (!format || !outDir || !files.length) { console.log(usage); process.exit(1); }
try {
  const r = core.exportForEngine(files.map(load), format, opts);
  const targets = r.files.map((f) => path.join(outDir, f.name));
  const clash = targets.filter((t) => fs.existsSync(t));
  if (clash.length && !overwrite) fail(`files exist: ${clash.join(', ')} (use --overwrite)`);
  fs.mkdirSync(outDir, { recursive: true });
  r.files.forEach((f, i) => fs.writeFileSync(targets[i], f.data));
  console.log(`${r.summary.width}×${r.summary.height} atlas, ${r.summary.frames} frames (${r.summary.uniqueFrames} unique), ${r.summary.animations} animations`);
  for (const t of targets) console.log('  ' + t);
} catch (e) { fail(e.message); }
