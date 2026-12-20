// Rewrites src/i18n/source.json: the list of every English string the app can show.
// Give that list to a translator and save the result as src/i18n/locales/<lang>.json
// ({ "English text": "translation" }). `npm test` checks the new file is complete.
import { spawnSync } from 'node:child_process';
const r = spawnSync('npx', ['vitest', 'run', 'test/i18n.test.ts', '-t', 'tr\\(\\)'], { stdio: 'inherit', shell: true, env: { ...process.env, WRITE_I18N: '1' } });
process.exit(r.status ?? 1);
