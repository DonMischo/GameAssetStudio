// Usage: node scripts/app.mjs <pixelweave|palettekit|wondervfx|synthforge|all> <npm script or "install"> [args...]
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
const [target, script, ...rest] = process.argv.slice(2);
const apps = readdirSync('apps');
if (!target || !script || (target !== 'all' && !apps.includes(target))) { console.error(`usage: app <${apps.join('|')}|all> <script> [args]`); process.exit(2); }
let failed = 0;
for (const a of target === 'all' ? apps : [target]) {
  console.log(`\n=== ${a}: npm ${script} ===`);
  const args = script === 'install' ? ['install'] : ['run', script, ...(rest.length ? ['--', ...rest] : [])];
  if (spawnSync('npm', args, { cwd: `apps/${a}`, stdio: 'inherit', shell: true }).status) failed++;
}
process.exit(failed ? 1 : 0);
