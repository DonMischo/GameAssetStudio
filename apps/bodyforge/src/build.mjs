// Builds a body: checks the recipe, writes the job, runs Blender, reads the report.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve as resolvePath } from 'node:path';
import { buildArgs, findBlender, probeArgs, run } from './blender.mjs';
import { creditsText, wardrobe } from './dress.mjs';
import { openKit } from './kit.mjs';
import { DETAIL, lint, resolve } from './recipe.mjs';

export const VERSION = '0.2.0';
const MARK = '[bodyforge] ';
let probed = null;
let kit = null;

/** The MPFB data on this machine, opened once: mesh, shapes, clothes and hair (kit.mjs). Null without MPFB. */
export function openedKit(p = probed) {
  if (kit === null && p?.mpfb) {
    try {
      kit = openKit(p.data) ?? false;
    } catch {
      kit = false;
    }
  }
  return kit || null;
}

/** What the Blender in use has installed: { blender, mpfb, skins, eyes, brows, targets }. Asked once per process. */
export async function probe({ blender, launcher, fresh = false } = {}) {
  if (probed && !fresh) return probed;
  const exe = launcher?.exe ?? findBlender({ blender });
  const { code, lines } = await run(exe, probeArgs(), { prefix: launcher?.prefix });
  const line = lines.find((l) => l.startsWith(MARK + 'probe '));
  if (code !== 0 || !line) throw new Error(`Blender did not answer the probe (exit ${code}): ${lines.slice(-3).join(' | ')}`);
  probed = { blender: exe, version: lines.find((l) => /^Blender \d/.test(l))?.trim() ?? null, ...JSON.parse(line.slice(MARK.length + 6)) };
  kit = null;
  // clothes and hair are read by BodyForge itself, with the licence each one states
  const strip = (list) => list.map(({ name, licence, author, source }) => ({ name, licence, author, source }));
  const found = openedKit()?.assets();
  probed.clothes = found ? strip(found.clothes) : [];
  probed.hair = found ? strip(found.hair) : [];
  return probed;
}

/** recipe: an object, or a path to a .json file. */
export function readRecipe(recipe) {
  if (typeof recipe !== 'string') return recipe;
  try {
    return JSON.parse(readFileSync(recipe, 'utf8'));
  } catch (e) {
    throw new Error(`cannot read the recipe ${recipe}: ${e.message}`);
  }
}

/**
 * Builds <out>/<name>.glb with <name>.preview.png, <name>.report.json and <name>.recipe.json (the checked
 * recipe, to build the same body again). options: { out, detail?, blender?, launcher?, onLine?, mustBeAbsolute? }.
 * Returns { report, findings, files }. Throws when the recipe has errors or Blender fails.
 */
export async function build(recipeIn, { out, detail, blender, launcher, onLine, mustBeAbsolute = false } = {}) {
  if (typeof out !== 'string' || !out) throw new Error('out (the output folder) is required');
  if (mustBeAbsolute && !isAbsolute(out)) throw new Error('out must be an absolute path');
  const raw = { ...readRecipe(recipeIn) };
  if (detail !== undefined) raw.detail = detail;
  const exe = launcher?.exe ?? findBlender({ blender });
  let assets;
  try {
    const p = await probe({ blender: exe, launcher });
    if (!p.mpfb) throw new Error('the MPFB add-on is not installed in this Blender: get it from https://static.makehumancommunity.org/mpfb.html, with the asset packs "makehuman system assets" and "skins"');
    assets = p;
  } catch (e) {
    if (/MPFB/.test(e.message)) throw e;
    // a probe that fails for another reason does not stop the build: Blender will say what is wrong
  }
  const checked = lint(raw, { assets });
  if (!checked.ok) {
    const errors = checked.findings.filter((f) => f.level === 'error');
    throw Object.assign(new Error(`the recipe has ${errors.length} error(s): ` + errors.map((f) => `${f.path || 'recipe'}: ${f.message}`).join('; ')), { findings: checked.findings });
  }
  const dir = resolvePath(out);
  mkdirSync(dir, { recursive: true });
  const name = checked.recipe.name;
  const files = { glb: join(dir, `${name}.glb`), preview: join(dir, `${name}.preview.png`), report: join(dir, `${name}.report.json`), recipe: join(dir, `${name}.recipe.json`), credits: join(dir, `${name}.credits.txt`) };
  const tmp = mkdtempSync(join(tmpdir(), 'bodyforge-'));
  let credits = [];
  try {
    const jobFile = join(tmp, 'job.json');
    const job = resolve(checked.recipe, { out: files.glb, preview: files.preview, report: files.report });
    if (job.wear.length) {
      const k = openedKit(assets);
      if (!k) throw new Error('clothes and hair need the MPFB data on this machine, which was not found');
      job.wearFile = join(tmp, 'wear.bin');
      writeFileSync(job.wearFile, wardrobe(job, k));
    }
    credits = openedKit(assets)?.credits(job) ?? [];
    writeFileSync(jobFile, JSON.stringify(job));
    const { code, lines } = await run(exe, buildArgs(jobFile), { prefix: launcher?.prefix, onLine: (l) => l.startsWith(MARK) && onLine?.(l.slice(MARK.length)) });
    if (code !== 0) {
      const said = lines.filter((l) => l.startsWith(MARK + 'error: ')).map((l) => l.slice(MARK.length + 7));
      throw new Error(said.length ? said.join('; ') : `Blender stopped (exit ${code}): ${lines.slice(-4).join(' | ')}`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  writeFileSync(files.recipe, JSON.stringify(checked.recipe, null, 2) + '\n');
  // whose work is in the file: kept next to it, and in the report
  const report = { ...JSON.parse(readFileSync(files.report, 'utf8')), credits };
  writeFileSync(files.report, JSON.stringify(report, null, 1));
  writeFileSync(files.credits, creditsText(name, credits));
  return { report, findings: checked.findings, files };
}

export { DETAIL };
