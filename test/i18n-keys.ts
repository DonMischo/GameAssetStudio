// Collects every English string the UI can show, so translations can be checked
// (and handed to translators) without anyone keeping a list by hand.
import fs from 'node:fs';
import path from 'node:path';
import { LAYER_PARAMS, SHAPES, SPAWNS, shapeParams } from '../src/core/catalog';
import type { ParamSpec } from '../src/core/catalog';
import { FILTERS } from '../src/core/filters';
import { FUNCTIONS, VARIABLES } from '../src/core/expr';
import { POWERS, POWER_GROUPS } from '../src/core/powers';
import { TEMPLATES } from '../src/core/templates';
import { FORMULA_CHIPS } from '../src/ui/controls';

const ROOT = path.resolve(__dirname, '..');

const STRING = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/;
const lit = (raw: string): string | null => {
  if (raw.includes('${')) return null;
  try { return new Function('return ' + raw)() as string; } catch { return null; }
};

function walk(dir: string, out: string[] = []): string[] {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, out); else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

/** Strings handed to tr('...') anywhere in src/. */
function scanCalls(): string[] {
  const found: string[] = [];
  const re = new RegExp(String.raw`\btr\(\s*` + STRING.source, 'g');
  for (const f of walk(path.join(ROOT, 'src'))) {
    if (f.includes(`${path.sep}i18n${path.sep}`)) continue;
    for (const m of fs.readFileSync(f, 'utf8').matchAll(re)) {
      const s = lit(m[1] + m[2] + m[1]);
      if (s) found.push(s);
    }
  }
  return found;
}

/** Messages the core and the helpers show to kids (fail('...'), new Error('...')). */
function scanMessages(): string[] {
  const found: string[] = [];
  const re = new RegExp(String.raw`(?:fail|new Error)\(\s*` + STRING.source, 'g');
  for (const f of ['src/core/ops.ts', 'src/core/doc.ts', 'src/core/spellcode.ts', 'src/app/images.ts']) {
    for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(re)) {
      const s = lit(m[1] + m[2] + m[1]);
      if (s && s.length > 12) found.push(s);
    }
  }
  return found;
}

function specStrings(specs: ParamSpec[], into: string[]) {
  for (const p of specs) {
    into.push(p.label);
    if (p.hint) into.push(p.hint);
    for (const o of p.options ?? []) into.push(o.label);
  }
}

export function collectKeys(): string[] {
  const k: string[] = [];
  for (const s of Object.values(SHAPES)) { k.push(s.name, s.desc); specStrings(shapeParams(s.id), k); }
  specStrings(LAYER_PARAMS, k);
  for (const s of Object.values(SPAWNS)) { k.push(s.name, s.desc); specStrings(s.params, k); }
  for (const p of Object.values(POWERS)) { k.push(p.name, p.desc); specStrings(p.params, k); }
  for (const g of POWER_GROUPS) k.push(g.label);
  for (const f of Object.values(FILTERS)) { k.push(f.name, f.desc); specStrings(f.params, k); }
  for (const t of TEMPLATES) {
    k.push(t.name, t.blurb);
    const d = t.build();
    k.push(d.name, ...d.layers.map((l) => l.name));
  }
  for (const c of FORMULA_CHIPS) {
    const fn = c.replace('(', '');
    k.push(c in VARIABLES ? VARIABLES[c] : FUNCTIONS[fn]?.help ?? '');
  }
  k.push('Flat', 'Iso', '3D', 'Could not add the picture', 'My spell');
  k.push(...scanCalls(), ...scanMessages());
  return [...new Set(k.filter((s) => s && /[A-Za-z]/.test(s)))].sort((a, b) => a.localeCompare(b, 'en'));
}

export const SOURCE_FILE = path.join(ROOT, 'src/i18n/source.json');
export const LOCALES = ['de', 'fr', 'es', 'sv', 'it'] as const;
export const localeFile = (l: string) => path.join(ROOT, `src/i18n/locales/${l}.json`);
