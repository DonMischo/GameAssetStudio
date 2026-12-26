// Run folder files: manifest.json (what was rendered, with which settings), picks.json (pick / reject per image).
// Every write goes to a temp file first and is then renamed, so a crash never leaves half a file.
import { readFile, rename, writeFile, unlink, access } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

export const MANIFEST = 'manifest.json';
export const PICKS = 'picks.json';
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/;

export function validateName(name) {
  if (typeof name !== 'string' || !NAME_RE.test(name)) {
    throw new Error(`name "${name}" must be 1-48 letters, digits, "_" or "-", starting with a letter or digit`);
  }
  return name;
}

export async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

export async function writeFileAtomic(file, data) {
  const tmp = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  await writeFile(tmp, data);
  try {
    await rename(tmp, file);
  } catch (e) {
    await unlink(tmp).catch(() => {});
    throw e;
  }
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw e;
  }
}

export async function readManifest(dir) {
  const m = await readJson(path.join(dir, MANIFEST), null);
  if (m && m.format !== 'dreamweave-run') throw new Error(`${path.join(dir, MANIFEST)} is not a dreamweave run manifest`);
  return m;
}

export async function readPicks(dir) {
  return readJson(path.join(dir, PICKS), {});
}

// Read-modify-write, serialised per file inside this process.
const queues = new Map();
function serial(key, fn) {
  const next = (queues.get(key) ?? Promise.resolve()).then(fn);
  queues.set(key, next.catch(() => {}));
  return next;
}

export function updateManifest(dir, mutate) {
  return serial(path.join(dir, MANIFEST), async () => {
    const m = (await readManifest(dir)) ?? { format: 'dreamweave-run', version: 1, preset: null, items: {} };
    mutate(m);
    await writeFileAtomic(path.join(dir, MANIFEST), JSON.stringify(m, null, 1) + '\n');
    return m;
  });
}

export function updatePicks(dir, mutate) {
  return serial(path.join(dir, PICKS), async () => {
    const p = await readPicks(dir);
    mutate(p);
    await writeFileAtomic(path.join(dir, PICKS), JSON.stringify(p, null, 1) + '\n');
    return p;
  });
}

export async function setPick(dir, id, value) {
  if (value !== null && value !== 'pick' && value !== 'reject') throw new Error('pick must be "pick", "reject" or null');
  const m = await readManifest(dir);
  if (!m?.items?.[id]) throw new Error(`no image "${id}" in ${dir}`);
  return updatePicks(dir, (p) => {
    if (value === null) delete p[id];
    else p[id] = value;
  });
}
