// Finds Blender and runs a FigureForge script in it, headless. Arguments are passed as arrays, never as a shell string.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RENDER_SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'blender', 'render_figure.py');

const exeName = (platform) => (platform === 'win32' ? 'blender.exe' : 'blender');

function isFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

// Newest version first: "Blender 5.3" before "Blender 4.2".
function versionDesc(a, b) {
  const va = a.match(/[\d.]+/)?.[0].split('.').map(Number) ?? [];
  const vb = b.match(/[\d.]+/)?.[0].split('.').map(Number) ?? [];
  for (let i = 0; i < Math.max(va.length, vb.length); i++) {
    const d = (vb[i] ?? 0) - (va[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

function installedCandidates(env, platform) {
  const out = [];
  if (platform === 'win32') {
    for (const key of ['ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432']) {
      const root = env[key];
      if (!root) continue;
      const foundation = join(root, 'Blender Foundation');
      let dirs = [];
      try {
        dirs = readdirSync(foundation).filter((d) => d.startsWith('Blender')).sort(versionDesc);
      } catch {
        continue;
      }
      for (const d of dirs) out.push(join(foundation, d, 'blender.exe'));
    }
  } else if (platform === 'darwin') {
    out.push('/Applications/Blender.app/Contents/MacOS/Blender');
  } else {
    out.push('/usr/bin/blender', '/snap/bin/blender', '/usr/local/bin/blender');
    try {
      for (const d of readdirSync('/opt').filter((x) => x.startsWith('blender')).sort(versionDesc)) out.push(join('/opt', d, 'blender'));
    } catch {
      // no /opt
    }
  }
  return out;
}

/**
 * Finds the Blender executable: the explicit path, then the BLENDER environment variable, then PATH, then the usual
 * install folders. Returns the path, or throws with what was looked at.
 */
export function findBlender({ blender, env = process.env, platform = process.platform } = {}) {
  const tried = [];
  const check = (p, why) => {
    if (!p) return null;
    tried.push(`${p} (${why})`);
    return isFile(p) ? p : null;
  };
  // an explicit path is the answer, right or wrong: it does not fall back to the other places
  if (blender) {
    if (isFile(blender)) return blender;
    throw new Error(`--blender ${blender} is not a file`);
  }
  const found =
    check(env.BLENDER, 'BLENDER') ||
    (() => {
      for (const dir of (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean)) {
        const p = check(join(dir, exeName(platform)), 'PATH');
        if (p) return p;
      }
      return null;
    })() ||
    installedCandidates(env, platform).map((p) => check(p, 'install folder')).find(Boolean) ||
    null;
  if (!found) {
    throw new Error(
      'Blender was not found. Install Blender 4.2 or newer, or pass --blender <path> / set BLENDER. Looked at: ' +
        (tried.length ? tried.join('; ') : 'nothing given, no PATH entry, no install folder'),
    );
  }
  return found;
}

/** Runs Blender with the given arguments. launcher: { exe, prefix } (prefix args go before the Blender args, for tests). */
export function runProcess(exe, args, { prefix = [], cwd, onLine } = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(exe, [...prefix, ...args], { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let tail = [];
    const take = (chunk) => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) {
        if (!line) continue;
        tail.push(line);
        if (tail.length > 200) tail = tail.slice(-200);
        onLine?.(line);
      }
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('error', reject);
    child.on('close', (code) => resolvePromise({ code, tail }));
  });
}

export function renderArgs(jobFile) {
  return ['-b', '--factory-startup', '--python-exit-code', '1', '--python', RENDER_SCRIPT, '--', jobFile];
}

export async function blenderVersion(exe) {
  const { code, tail } = await runProcess(exe, ['--version'], {});
  const line = tail.find((l) => /^Blender \d/.test(l));
  if (code !== 0 || !line) return null;
  return line.replace(/\s*\(hash.*$/, '').trim();
}
