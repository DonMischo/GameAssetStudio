// The shape of a body, computed without Blender: which of MakeHuman's shape files a job needs and how
// strongly, and their sum on the base mesh. The slider page uses it to reshape the body while a slider
// moves; it runs the same in Node and in the browser. Checked against MPFB's own result point by point.
//
// MakeHuman describes its big sliders (sex, age, muscle, weight, height, proportions, cup size,
// firmness) in macro.json: each slider is cut into parts, and inside a part it fades from one named
// component to the next ("young" to "old"). A shape file is named after one component per slider
// ("universal-female-old-maxmuscle-averageweight") and counts with the product of their shares.

/** The components of one slider at a value: [[name, share], ...]; "" names a component without a shape. */
export function components(config, slider, value) {
  for (const part of config.macrotargets[slider].parts) {
    if (value < part.lowest || value > part.highest) continue;
    const t = (value - part.lowest) / (part.highest - part.lowest);
    return [[part.low, 1 - t], [part.high, t]];
  }
  return []; // between two parts: no shape at all, as in MakeHuman
}

/**
 * The macro shapes for MakeHuman's macro values: [{ key, weight }], keys as paths below the targets
 * folder. has(key) says whether a file exists; shares below the cutoff are dropped, as MPFB does.
 */
export function macroStack(macro, config, has = () => true, cutoff = 0.01) {
  const c = Object.fromEntries(Object.keys(config.macrotargets).map((s) => [s, components(config, s, macro[s])]));
  const out = [];
  const add = (key, weight) => {
    if (weight > cutoff && has(key)) out.push({ key, weight });
  };
  const each = (sliders, done, at = 0, names = [], weight = 1) => {
    if (at === sliders.length) return done(names, weight);
    for (const [name, share] of c[sliders[at]]) each(sliders, done, at + 1, [...names, name], weight * share);
  };
  for (const [race, share] of Object.entries(macro.race ?? {})) {
    if (share > 0.0001) each(['gender', 'age'], (n, w) => add(`macrodetails/${race}-${n.join('-')}`, w * share));
  }
  each(['gender', 'age', 'muscle', 'weight'], (n, w) => add(`macrodetails/universal-${n.join('-')}`, w));
  for (const [extra, folder] of [['height', 'height'], ['proportions', 'proportions']]) {
    each(['gender', 'age', 'muscle', 'weight', extra], (n, w) => n[4] && add(`macrodetails/${folder}/${n.join('-')}`, w));
  }
  // the breast shapes exist for the female body only and are not scaled by the sex slider
  each(['age', 'muscle', 'weight', 'cupsize', 'firmness'], (n, w) => add(`breast/female-${n.join('-')}`, w));
  return out;
}

/** Index of the shape files: name without folder -> key, for the detail shapes a job names. */
export function byName(keys) {
  const map = new Map();
  for (const k of keys) {
    const name = k.slice(k.lastIndexOf('/') + 1);
    if (!map.has(name)) map.set(name, k);
  }
  return map;
}

/**
 * Everything a job (recipe.mjs resolve()) puts on the base mesh: [{ key, weight }].
 * A detail shape that exists per side ("l-", "r-") counts for both sides, as in the build.
 */
export function shapeStack(job, config, keys, names = byName(keys)) {
  const have = keys instanceof Set ? keys : new Set(keys);
  const defaults = { gender: 0.5, age: 0.5, muscle: 0.5, weight: 0.5, proportions: 0.5, height: 0.5, cupsize: 0.5, firmness: 0.5 };
  const out = macroStack({ ...defaults, ...job.macro }, config, (k) => have.has(k));
  for (const t of job.targets) {
    for (const side of ['', 'l-', 'r-']) {
      const key = names.get(side + t.name);
      if (key) out.push({ key, weight: t.weight });
    }
  }
  return out;
}

/** One shape file as the page server sends it: { index: Uint16Array, delta: Float32Array (3 per index) }. */
export function readShape(data) {
  const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const n = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true);
  const pad = (n * 2 + 3) & ~3;
  const copy = (from, length) => bytes.slice(from, from + length).buffer; // a copy starts at a whole word
  return { index: new Uint16Array(copy(4, n * 2)), delta: new Float32Array(copy(4 + pad, n * 12)) };
}

/** base + the weighted shapes -> out (Float32Array, 3 per point). shapes: [{ shape, weight }]. */
export function morph(base, shapes, out = new Float32Array(base.length)) {
  out.set(base);
  for (const { shape, weight } of shapes) {
    const { index, delta } = shape;
    for (let i = 0, j = 0; i < index.length; i++, j += 3) {
      const o = index[i] * 3;
      out[o] += delta[j] * weight;
      out[o + 1] += delta[j + 1] * weight;
      out[o + 2] += delta[j + 2] * weight;
    }
  }
  return out;
}
