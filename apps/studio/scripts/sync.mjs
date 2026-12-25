// Collects what the window serves into bundle/: every app's built UI (dist) and preload, the MCP scripts, the tab bar.
//   node scripts/sync.mjs            use the apps' existing dist folders (builds one if it is missing or older than the app's sources)
//   node scripts/sync.mjs --build    rebuild the three web apps first
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isStale } from './stale.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const studio = path.resolve(here, '..'), apps = path.resolve(studio, '..'), out = path.join(studio, 'bundle');
const rebuild = process.argv.includes('--build');
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.cpSync(from, to, { recursive: true }); };

fs.rmSync(out, { recursive: true, force: true });

for (const id of ['pixelweave', 'wondervfx', 'synthforge']) {
  const root = path.join(apps, id), dist = path.join(root, 'dist');
  if (rebuild || isStale(root)) {
    if (!fs.existsSync(path.join(root, 'node_modules'))) throw new Error(`apps/${id}/node_modules is missing: run npm install in apps/${id} first`);
    console.log(`building ${id} ...`);
    try { execSync('npm run build', { cwd: root, stdio: 'inherit' }); }
    catch { throw new Error(`building ${id} failed (see above). If a package is missing, run npm install in apps/${id}`); }
  }
  copy(dist, path.join(out, 'apps', id, 'dist'));
}
copy(path.join(apps, 'pixelweave', 'electron', 'preload.cjs'), path.join(out, 'apps', 'pixelweave', 'preload.cjs'));
copy(path.join(apps, 'wondervfx', 'electron', 'preload.cjs'), path.join(out, 'apps', 'wondervfx', 'preload.cjs'));
for (const f of ['server.mjs', 'core.mjs', 'cli.mjs']) copy(path.join(apps, 'pixelweave', 'mcp', f), path.join(out, 'apps', 'pixelweave', 'mcp', f));
copy(path.join(apps, 'wondervfx', 'mcp', 'server.mjs'), path.join(out, 'apps', 'wondervfx', 'mcp', 'server.mjs'));

copy(path.join(studio, 'ui', 'palettekit'), path.join(out, 'apps', 'palettekit', 'dist'));
copy(path.join(studio, 'ui', 'palettekit-preload.cjs'), path.join(out, 'apps', 'palettekit', 'preload.cjs'));
copy(path.join(apps, 'palettekit', 'fixtures', 'truhe.glb'), path.join(out, 'fixtures', 'truhe.glb'));
copy(path.join(studio, 'ui', 'shell'), path.join(out, 'shell'));
copy(path.join(studio, 'build', 'icon.png'), path.join(out, 'shell', 'icons', 'app.png'));   // window / taskbar icon
console.log('bundle ready:', out);
