#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { readFileSync, mkdirSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { extract, apply } from './apply.mjs';
import { renderPalette, checkPalette } from './palette.mjs';

const [cmd, a, b, c, ...rest] = process.argv.slice(2);
const usage = `palettekit extract <in.glb> [palette.json]      palette with one flat strip per untextured material
palettekit apply <in.glb> <palette.json> <out.glb>    remap UVs onto the palette, embed the texture
palettekit colourways <in.glb> <outdir> <a.json> [b.json ...]   one .glb per palette: <outdir>/<model>.<palette>.glb
palettekit png <palette.json> <out.png>               render the palette image`;
try {
  if (cmd === 'extract' && a) { const j = JSON.stringify(await extract(a), null, 2) + '\n'; b ? await writeFile(b, j) : process.stdout.write(j); }
  else if (cmd === 'apply' && a && b && c) console.log(await apply(a, JSON.parse(readFileSync(b, 'utf8')), c));
  else if (cmd === 'colourways' && a && b && c) {
    mkdirSync(b, { recursive: true });
    for (const f of [c, ...rest]) {
      const model = basename(a, extname(a));
      let pal = basename(f).replace(/\.palette\.json$|\.json$/, '');
      if (pal.startsWith(model + '.')) pal = pal.slice(model.length + 1);
      else if (pal === model) pal = 'default';
      const out = join(b, `${model}.${pal}.glb`);
      console.log(out, await apply(a, JSON.parse(readFileSync(f, 'utf8')), out));
    }
  }
  else if (cmd === 'png' && a && b) await writeFile(b, renderPalette(checkPalette(JSON.parse(readFileSync(a, 'utf8')))));
  else { console.log(usage); process.exit(cmd ? 1 : 0); }
} catch (e) { console.error('error:', e.message); process.exit(1); }
