// A recipe says who a body is. lint() checks one and explains every problem so that a person or a
// language model can fix it without reading the code; resolve() turns a clean recipe into the job
// the Blender script runs.
import { BY_ID, ETHNICITIES, SLIDERS, resolveSliders } from './sliders.mjs';

export const FULL_TRIANGLES = 26928; // MakeHuman's body with the low-poly eyes, triangulated
export const BONES = { game: 29, tiny: 19 };
export const DETAIL = {
  tiny: { triangles: 2500, texture: 256, bones: 'tiny', influences: 2 },
  small: { triangles: 5000, texture: 512, bones: 'game', influences: 4 },
  game: { triangles: 10000, texture: 1024, bones: 'game', influences: 4 },
  full: { triangles: 0, texture: 2048, bones: 'game', influences: 4 },
};
export const HAIR = ['cropped', 'none'];
export const UNDERWEAR = ['auto', 'none', 'briefs', 'briefs+top'];
const TOP = ['name', 'height', 'sliders', 'ethnicity', 'look', 'detail', 'notes'];
const LOOK = ['skin', 'skinTone', 'roughness', 'definition', 'eyes', 'brows', 'browColour', 'hair', 'hairColour', 'underwear', 'underwearColour'];
const DETAIL_KEYS = ['triangles', 'texture', 'bones', 'influences'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** "#8a5a3c" or [r, g, b] with 0..1 -> [r, g, b], or null. */
export function colour(v) {
  if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) return [1, 3, 5].map((i) => +(parseInt(v.slice(i, i + 2), 16) / 255).toFixed(4));
  if (Array.isArray(v) && v.length === 3 && v.every((c) => isNum(c) && c >= 0 && c <= 1)) return v;
  return null;
}

// Names that look like the wrong one: shared words count most, then letters in common.
function nearest(word, list, n = 3) {
  const parts = (s) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const w = parts(word);
  const scored = list.map((cand) => {
    const c = parts(cand);
    let score = 0;
    for (const p of w) {
      if (c.includes(p)) score += 3;
      else if (c.some((q) => q.startsWith(p) || p.startsWith(q))) score += 2;
      else if (cand.toLowerCase().includes(p)) score += 1;
    }
    return { cand, score: score - Math.abs(c.length - w.length) * 0.1 };
  });
  return scored.filter((s) => s.score > 0.5).sort((a, b) => b.score - a.score).slice(0, n).map((s) => s.cand);
}

function autoSkin(sex, age, ethnicity) {
  const who = age < 40 ? 'young' : age < 60 ? 'middleage' : 'old';
  const race = ETHNICITIES.reduce((a, b) => ((ethnicity[b] ?? 0) > (ethnicity[a] ?? 0) ? b : a), 'caucasian');
  return `${who}_${race}_${sex >= 0.5 ? 'male' : 'female'}`;
}

/**
 * Checks a recipe. assets (optional): { skins, eyes, brows } as the installed MPFB has them; without
 * it those names are not checked. Returns { ok, findings: [{ level, path, message, fix? }], recipe, estimate }.
 * Levels: error (the build is refused), warning (it builds, but probably not what was meant), hint.
 */
export function lint(input, { assets } = {}) {
  const findings = [];
  const add = (level, path, message, fix) => findings.push({ level, path, message, ...(fix ? { fix } : {}) });
  const done = (recipe = null) => ({ ok: !findings.some((f) => f.level === 'error'), findings, recipe, estimate: recipe ? estimate(recipe) : null });

  if (!isObj(input)) {
    add('error', '', 'a recipe is a JSON object', 'start from {"name": "someone", "height": 1.8, "sliders": {"body.sex": 1, "body.age": 30}}');
    return done();
  }
  for (const k of Object.keys(input)) {
    if (TOP.includes(k)) continue;
    const s = BY_ID.has(k) ? `"${k}" is a slider: put it under "sliders"` : LOOK.includes(k) ? `"${k}" belongs under "look"` : DETAIL_KEYS.includes(k) ? `"${k}" belongs under "detail"` : `the keys are ${TOP.join(', ')}`;
    add('error', k, `unknown key "${k}"`, s);
  }

  const name = input.name ?? 'body';
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(name)) add('error', 'name', 'name becomes a file name: lower-case letters, digits, _ and -, at most 40', 'e.g. "guard_01"');

  const height = input.height ?? 1.75;
  if (!isNum(height) || height < 1.0 || height > 2.5) add('error', 'height', 'height is in metres, 1.0 to 2.5', 'e.g. 1.8');
  else if (height < 1.45 || height > 2.1) add('warning', 'height', `${height} m is outside what an adult usually measures (1.45 to 2.1)`);

  // ---- sliders
  const sliders = {};
  if (input.sliders !== undefined && !isObj(input.sliders)) add('error', 'sliders', 'sliders is an object: {"slider id": number}');
  for (const [id, v] of Object.entries(isObj(input.sliders) ? input.sliders : {})) {
    const s = BY_ID.get(id);
    const path = `sliders.${id}`;
    if (!s) {
      const near = nearest(id, SLIDERS.map((x) => x.id));
      add('error', path, `no such slider "${id}"`, near.length ? `did you mean ${near.map((n) => `"${n}"`).join(', ')}?` : 'list the sliders with bodyforge_sliders (or: bodyforge sliders)');
      continue;
    }
    if (!isNum(v)) {
      add('error', path, `${id} needs a number, ${s.min} to ${s.max}`);
      continue;
    }
    if (v < s.min || v > s.max) {
      const why = id === 'body.age' ? 'BodyForge builds adults only: 18 to 90 years' : `${id} runs from ${s.min} to ${s.max}`;
      add('error', path, `${v} is out of range: ${why}`, `use ${Math.min(s.max, Math.max(s.min, v))}`);
      continue;
    }
    sliders[id] = v;
  }
  const val = (id) => sliders[id] ?? BY_ID.get(id).default;
  if (isObj(input.sliders) && sliders['body.sex'] === undefined) add('hint', 'sliders.body.sex', 'body.sex is not set: the body is built half way between female and male (0.5)', 'set 0 for female or 1 for male');
  const breastSet = Object.keys(sliders).filter((id) => (id.startsWith('breasts.') || id.startsWith('breast.')) && sliders[id] !== BY_ID.get(id).default);
  if (breastSet.length && val('body.sex') > 0.85) add('warning', `sliders.${breastSet[0]}`, `breast sliders (${breastSet.join(', ')}) give a body with body.sex ${val('body.sex')} female breasts: MakeHuman does not scale them by the sex slider`, 'drop them for a male chest, or keep them if that is the body you want');
  if (val('muscle.abs') > 0.5 && val('fat.belly') > 0.5) add('warning', 'sliders.muscle.abs', 'a toned stomach (muscle.abs) and a belly (fat.belly) pull against each other', 'keep one of them');
  if (val('fat.overall') > 0.8 && val('muscle.overall') > 0.8) add('hint', 'sliders.fat.overall', 'very heavy and very muscular together gives a very wide body');
  const strong = Object.entries(sliders).filter(([id, v]) => !BY_ID.get(id).macro && Math.abs(v) >= 0.95);
  if (strong.length > 10) add('warning', 'sliders', `${strong.length} sliders are at their limit: the result will look like a caricature, and shapes at their limit can cut into each other`, 'use the limits for a few features only');
  let resolved = { macro: {}, targets: [], cut: [] };
  try {
    resolved = resolveSliders(sliders);
  } catch {
    // unknown ids were reported above
  }
  for (const c of resolved.cut) add('warning', `sliders.${c.id}`, `${c.id} adds up to ${c.wanted} from several sliders and is cut off at ${c.got}`, 'a plain slider (fat.*, muscle.*, breasts.*, shape.*) and the detail slider it drives were both set');

  // ---- ethnicity
  const ethnicity = {};
  if (input.ethnicity !== undefined) {
    if (!isObj(input.ethnicity)) add('error', 'ethnicity', `ethnicity is an object with shares for ${ETHNICITIES.join(', ')}`, '{"caucasian": 0.7, "asian": 0.3}');
    else {
      for (const [k, v] of Object.entries(input.ethnicity)) {
        if (!ETHNICITIES.includes(k)) add('error', `ethnicity.${k}`, `unknown: MakeHuman knows ${ETHNICITIES.join(', ')}`);
        else if (!isNum(v) || v < 0) add('error', `ethnicity.${k}`, 'a share is a number from 0 up');
        else ethnicity[k] = v;
      }
      if (!Object.values(ethnicity).some((v) => v > 0) && !findings.some((f) => f.path.startsWith('ethnicity'))) add('error', 'ethnicity', 'at least one share must be above 0');
    }
  }
  let sum = Object.values(ethnicity).reduce((a, b) => a + b, 0);
  if (!sum) {
    for (const k of ETHNICITIES) ethnicity[k] = 1 / 3;
    sum = 1;
  }
  for (const k of ETHNICITIES) ethnicity[k] = +((ethnicity[k] ?? 0) / sum).toFixed(4);

  // ---- look
  const lk = input.look ?? {};
  const look = {};
  if (!isObj(lk)) add('error', 'look', 'look is an object');
  else {
    for (const k of Object.keys(lk)) if (!LOOK.includes(k)) add('error', `look.${k}`, `unknown key "${k}"`, nearest(k, LOOK).length ? `did you mean "${nearest(k, LOOK)[0]}"? The keys are ${LOOK.join(', ')}` : `the keys are ${LOOK.join(', ')}`);
    const named = (key, fallback, list, kind) => {
      const v = lk[key] ?? fallback;
      if (typeof v !== 'string') return add('error', `look.${key}`, `${key} is a name`), fallback;
      if (list && !list.includes(v) && v !== 'none' && v !== 'auto') {
        const near = nearest(v, list);
        add('error', `look.${key}`, `no ${kind} "${v}" is installed`, near.length ? `did you mean ${near.map((n) => `"${n}"`).join(', ')}?` : `installed: ${list.slice(0, 12).join(', ')}${list.length > 12 ? ' ...' : ''}`);
      }
      return v;
    };
    look.skin = named('skin', 'auto', assets?.skins, 'skin');
    if (look.skin === 'none') add('error', 'look.skin', 'a body needs a skin', 'leave it out to have one picked by sex, age and ethnicity');
    if (look.skin === 'auto') look.skin = autoSkin(val('body.sex'), val('body.age'), ethnicity);
    look.eyes = named('eyes', 'brown', assets?.eyes, 'eye colour');
    look.brows = named('brows', 'eyebrow001', assets?.brows, 'eyebrows');
    if (!assets && (lk.skin || lk.eyes || lk.brows)) add('hint', 'look', 'skin, eyes and brows are names from the installed MPFB asset packs; they are checked when the build starts (bodyforge_status lists them)');
    look.hair = lk.hair ?? 'cropped';
    if (!HAIR.includes(look.hair)) add('error', 'look.hair', `hair is one of ${HAIR.join(', ')}`, 'cropped hair is painted onto the scalp; longer hair is a model of its own to put on the head bone');
    look.underwear = lk.underwear ?? 'auto';
    if (!UNDERWEAR.includes(look.underwear)) add('error', 'look.underwear', `underwear is one of ${UNDERWEAR.join(', ')}`);
    if (look.underwear === 'auto') look.underwear = val('body.sex') < 0.5 ? 'briefs+top' : 'briefs';
    for (const [key, fallback] of [['hairColour', '#17130f'], ['browColour', null], ['underwearColour', '#33363d']]) {
      const raw = lk[key] ?? fallback;
      look[key] = raw === null ? null : colour(raw);
      if (raw !== null && !look[key]) add('error', `look.${key}`, 'a colour is "#rrggbb" or [r, g, b] with numbers from 0 to 1', 'e.g. "#3a2a1c"');
    }
    for (const [key, fallback, lo, hi, what] of [['skinTone', 1, 0.2, 1.5, 'how light the skin is drawn: 1 as painted, 0.6 for engines that brighten'], ['roughness', 0.75, 0, 1, '0 wet, 1 matt'], ['definition', 0.5, 0, 1, 'how strongly the hollows between muscles are shaded']]) {
      look[key] = lk[key] ?? fallback;
      if (!isNum(look[key]) || look[key] < lo || look[key] > hi) add('error', `look.${key}`, `${key} is a number from ${lo} to ${hi} (${what})`);
    }
  }

  // ---- detail
  let detail = { ...DETAIL.game };
  const d = input.detail ?? 'game';
  if (typeof d === 'string') {
    if (!DETAIL[d]) add('error', 'detail', `no detail level "${d}"`, `one of ${Object.keys(DETAIL).join(', ')}, or an object {triangles, texture, bones, influences}`);
    else detail = { ...DETAIL[d] };
  } else if (isObj(d)) {
    for (const k of Object.keys(d)) if (!DETAIL_KEYS.includes(k)) add('error', `detail.${k}`, `unknown key "${k}"`, `the keys are ${DETAIL_KEYS.join(', ')}`);
    detail = { ...DETAIL.game, ...Object.fromEntries(Object.entries(d).filter(([k]) => DETAIL_KEYS.includes(k))) };
    if (!Number.isInteger(detail.triangles) || detail.triangles < 0) add('error', 'detail.triangles', 'triangles is a whole number; 0 keeps the full mesh');
    else if (detail.triangles && detail.triangles < 600) add('error', 'detail.triangles', 'below 600 triangles the body falls apart', 'the tiny level uses 2500');
    else if (detail.triangles && detail.triangles < 1500) add('warning', 'detail.triangles', `at ${detail.triangles} triangles fingers and face lose their shape; fine for small, distant figures only`);
    else if (detail.triangles > FULL_TRIANGLES) add('hint', 'detail.triangles', `the full mesh has ${FULL_TRIANGLES} triangles: nothing is added above that`, 'use 0');
    if (![64, 128, 256, 512, 1024, 2048, 4096].includes(detail.texture)) add('error', 'detail.texture', 'texture is the picture\'s side in pixels: 64, 128, 256, 512, 1024, 2048 or 4096');
    else if (detail.texture < 256) add('warning', 'detail.texture', `at ${detail.texture} px eyes and brows are a few pixels wide`);
    if (!BONES[detail.bones]) add('error', 'detail.bones', `bones is one of ${Object.keys(BONES).join(', ')}`, 'game: 29 bones with one finger chain and a thumb per hand; tiny: 19, hands and feet in one piece');
    if (!Number.isInteger(detail.influences) || detail.influences < 1 || detail.influences > 4) add('error', 'detail.influences', 'influences is how many bones may move one point: 1 to 4');
    else if (detail.influences === 1) add('warning', 'detail.influences', 'with one bone per point every joint creases sharply', 'use 2 for the smallest good result');
  } else add('error', 'detail', `detail is a level (${Object.keys(DETAIL).join(', ')}) or an object {triangles, texture, bones, influences}`);

  if (input.notes !== undefined && typeof input.notes !== 'string') add('error', 'notes', 'notes is free text');

  const recipe = { name: typeof name === 'string' ? name : 'body', height: isNum(height) ? height : 1.75, sliders, ethnicity, look, detail, ...(typeof input.notes === 'string' ? { notes: input.notes } : {}) };
  return done(recipe);
}

/** Size of what a recipe builds. Triangles and bones are exact; the file size is a rule of thumb from measured builds. */
export function estimate(recipe) {
  const triangles = recipe.detail.triangles && recipe.detail.triangles < FULL_TRIANGLES ? recipe.detail.triangles : FULL_TRIANGLES;
  const px = recipe.detail.texture ** 2;
  return {
    triangles,
    bones: BONES[recipe.detail.bones] ?? null,
    influences: recipe.detail.influences,
    texture: recipe.detail.texture,
    approxKB: Math.round((triangles * 30 + px * 0.14 + px * 0.01 + 20000) / 1024),
    note: 'approxKB is an estimate of the .glb with its two WebP pictures; the build reports the real size',
  };
}

/** A checked recipe (lint().recipe) -> the job for blender/build_body.py. */
export function resolve(recipe, { out, preview, report }) {
  const { macro, targets } = resolveSliders(recipe.sliders);
  const defaults = Object.fromEntries(SLIDERS.filter((s) => s.macro).map((s) => [s.macro, s.default]));
  const m = { gender: defaults.gender, muscle: defaults.muscle, weight: defaults.weight, proportions: defaults.proportions, cupsize: defaults.cupsize, firmness: defaults.firmness, ...macro };
  if (m.age === undefined) m.age = resolveSliders({ 'body.age': defaults.age }).macro.age;
  m.height = +Math.min(1, Math.max(0, (recipe.height - 1.45) / 0.6)).toFixed(4); // tall people are not short people scaled up
  m.race = recipe.ethnicity;
  const t = recipe.look.skinTone;
  const cloth = recipe.look.underwearColour;
  return {
    name: recipe.name,
    height: recipe.height,
    macro: m,
    targets,
    skin: recipe.look.skin,
    skinGain: [t, t, t],
    roughness: recipe.look.roughness,
    definition: recipe.look.definition,
    eyes: recipe.look.eyes,
    brows: recipe.look.brows === 'none' ? null : recipe.look.brows,
    browColour: recipe.look.browColour,
    hair: recipe.look.hair,
    hairColour: recipe.look.hairColour,
    briefs: recipe.look.underwear === 'none' ? null : cloth,
    top: recipe.look.underwear === 'briefs+top' ? cloth : null,
    triangles: recipe.detail.triangles,
    texture: recipe.detail.texture,
    bones: recipe.detail.bones,
    influences: recipe.detail.influences,
    out,
    preview,
    report,
  };
}
