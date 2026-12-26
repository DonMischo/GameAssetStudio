// What is set up and which voices exist. Reads the data folder only, so it needs no Python.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CODE = path.join(APP, 'py');
export const components = () => JSON.parse(readFileSync(path.join(CODE, 'components.json'), 'utf8'));

// same order as py/paths.py: VOICEFORGE_HOME, home.txt, data/
export function home() {
  if (process.env.VOICEFORGE_HOME) return path.resolve(process.env.VOICEFORGE_HOME);
  const pointer = path.join(APP, 'home.txt');
  if (existsSync(pointer)) {
    const text = readFileSync(pointer, 'utf8').replace(/^\uFEFF/, '').trim();
    if (text) return path.resolve(text);
  }
  return path.join(APP, 'data');
}

export const venvPython = (root, venv) => path.join(root, 'venvs', venv, 'Scripts', 'python.exe');

const dirs = (p) => (existsSync(p) ? readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : []);

export function status() {
  const root = home();
  const parts = Object.entries(components()).map(([id, c]) => {
    const environment = !c.venv || existsSync(path.join(root, 'venvs', c.venv, 'Lib', 'site-packages', c.package));
    const model = c.model.files.every((f) => existsSync(path.join(root, 'models', id, f))) && (!c.extra || existsSync(path.join(root, c.extra.dir)));
    return { id, label: c.label, licence: c.licence, modelGb: c.model.gb, environment, model, ready: environment && model };
  });
  const voices = [...new Set([...dirs(path.join(root, 'recordings')), ...dirs(path.join(root, 'training'))])].sort().map((name) => ({
    name,
    consent: ['training', 'recordings'].some((d) => existsSync(path.join(root, d, name, 'consent.txt'))),
    trained: dirs(path.join(root, 'trained', name)).filter((m) => existsSync(path.join(root, 'trained', name, m, 'model.json'))),
  }));
  return { home: root, parts, voices };
}
