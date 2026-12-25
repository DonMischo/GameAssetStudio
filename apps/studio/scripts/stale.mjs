import fs from 'node:fs';
import path from 'node:path';

// what the built page of an app is made from
const SOURCES = ['src', 'web', 'index.html', 'package.json', 'package-lock.json', 'vite.config.ts'];

function newest(p) {
  const s = fs.statSync(p, { throwIfNoEntry: false });
  if (!s) return 0;
  return s.isDirectory() ? Math.max(0, ...fs.readdirSync(p).map((f) => newest(path.join(p, f)))) : s.mtimeMs;
}

/** True when the app in `root` has no build yet, or one that is older than its sources. */
export const isStale = (root) => newest(path.join(root, 'dist', 'index.html')) < Math.max(1, ...SOURCES.map((f) => newest(path.join(root, f))));
