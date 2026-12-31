// Finds Blender and runs a BodyForge script in it, headless. Arguments are passed as arrays, never as a shell string.
// Unlike most headless Blender runs this one loads the user's add-ons (no --factory-startup): it needs MPFB.
import { spawn } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'blender');
export const BUILD_SCRIPT = join(HERE, 'build_body.py');
export const PROBE_SCRIPT = join(HERE, 'probe.py');

const isFile = (p) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};
// Newest version first: "Blender 5.3" before "Blender 4.2".
const versionDesc = (a, b) => {
  const va = a.match(/[\d.]+/)?.[0].split('.').map(Number) ?? [];
  const vb = b.match(/[\d.]+/)?.[0].split('.').map(Number) ?? [];
  for (let i = 0; i < Math.max(va.length, vb.length); i++) if ((vb[i] ?? 0) !== (va[i] ?? 0)) return (vb[i] ?? 0) - (va[i] ?? 0);
  return 0;
};

function installed(env, platform) {
  const out = [];
  if (platform === 'win32') {
    for (const key of ['ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432']) {
      if (!env[key]) continue;
      const foundation = join(env[key], 'Blender Foundation');
      try {
        for (const d of readdirSync(foundation).filter((x) => x.startsWith('Blender')).sort(versionDesc)) out.push(join(foundation, d, 'blender.exe'));
      } catch {
        // none installed there
      }
    }
  } else if (platform === 'darwin') out.push('/Applications/Blender.app/Contents/MacOS/Blender');
  else out.push('/usr/bin/blender', '/snap/bin/blender', '/usr/local/bin/blender');
  return out;
}

/** The Blender executable: the explicit path, then BLENDER, then PATH, then the usual install folders. Throws with what was looked at. */
export function findBlender({ blender, env = process.env, platform = process.platform } = {}) {
  if (blender) {
    if (isFile(blender)) return blender;
    throw new Error(`${blender} is not a file`);
  }
  const exe = platform === 'win32' ? 'blender.exe' : 'blender';
  const tried = [env.BLENDER, ...(env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean).map((d) => join(d, exe)), ...installed(env, platform)].filter(Boolean);
  const found = tried.find(isFile);
  if (!found) throw new Error('Blender was not found. Install Blender 4.2 or newer, or set BLENDER to its executable.');
  return found;
}

/** Runs a program and collects its lines. launcher prefix args go before the others (tests use it for a stand-in). */
export function run(exe, args, { prefix = [], onLine } = {}) {
  return new Promise((done, reject) => {
    const child = spawn(exe, [...prefix, ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const lines = [];
    let rest = '';
    const take = (chunk) => {
      const parts = (rest + chunk.toString('utf8')).split(/\r?\n/);
      rest = parts.pop();
      for (const line of parts) {
        if (!line) continue;
        lines.push(line);
        if (lines.length > 400) lines.shift();
        onLine?.(line);
      }
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('error', reject);
    child.on('close', (code) => {
      if (rest) lines.push(rest);
      done({ code, lines });
    });
  });
}

export const buildArgs = (jobFile) => ['-b', '--python-exit-code', '1', '--python', BUILD_SCRIPT, '--', jobFile];
export const probeArgs = () => ['-b', '--python-exit-code', '1', '--python', PROBE_SCRIPT];
