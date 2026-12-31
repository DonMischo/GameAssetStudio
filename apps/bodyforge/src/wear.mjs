// Clothes that fit themselves. A garment is not modelled in sizes: it is cut out of the body's own
// surface (which part, from where to where), lifted off the skin by its fit and smoothed like cloth
// under tension. Every body is the same mesh with moved points, so the same garment fits every body
// and follows every slider. MakeHuman's own clothes, shoes and hair (.mhclo) are fitted here as well.
// Runs the same in Node (the build) and in the browser (the live view). Lengths are in metres.

export const PARTS = ['torso', 'neck', 'head', 'armL', 'armR', 'legL', 'legR'];
import { SHAPES } from './props.mjs';

export const DM = 10; // MakeHuman's mesh is in decimetres

/**
 * How far a garment stands off the skin (ease), how many rounds of smoothing bridge the hollows and how
 * far at most, and how much of the garment's own widening counts (hang): a tight sleeve follows the
 * arm, a loose one hangs straight.
 */
export const FITS = {
  tight: { ease: 0.004, relax: 10, bridge: 0.03, hang: 0 },
  regular: { ease: 0.009, relax: 40, bridge: 0.06, hang: 1 },
  loose: { ease: 0.02, relax: 110, bridge: 0.09, hang: 1.6 },
  oversized: { ease: 0.032, relax: 200, bridge: 0.12, hang: 2.2 },
};

/**
 * Cloth: roughness, metal, the weave drawn on it, how often the weave repeats per metre, light of its own.
 * crease: how deeply it folds (1 = cotton), fold: the distance between two folds in metres, worn: how much
 * its edges and folds are rubbed light (0 to 1). The painter (tailor.mjs) reads these.
 */
export const FABRICS = {
  cotton: { roughness: 0.9, metallic: 0, pattern: 'plain', tile: 30, crease: 1, fold: 0.028, worn: 0 },
  jersey: { roughness: 0.7, metallic: 0, pattern: 'none', tile: 1, crease: 0.8, fold: 0.022, worn: 0 },
  knit: { roughness: 0.95, metallic: 0, pattern: 'knit', tile: 22, crease: 0.9, fold: 0.045, worn: 0 },
  denim: { roughness: 0.85, metallic: 0, pattern: 'twill', tile: 30, crease: 1, fold: 0.034, worn: 0.5 },
  satin: { roughness: 0.3, metallic: 0, pattern: 'none', tile: 1, crease: 1.2, fold: 0.03, worn: 0 },
  lace: { roughness: 0.8, metallic: 0, pattern: 'lace', tile: 40, crease: 0.5, fold: 0.02, worn: 0 },
  leather: { roughness: 0.42, metallic: 0, pattern: 'grain', tile: 14, crease: 1.3, fold: 0.036, worn: 0.35 },
  rubber: { roughness: 0.6, metallic: 0, pattern: 'none', tile: 1, crease: 0.4, fold: 0.03, worn: 0 },
  plastic: { roughness: 0.38, metallic: 0, pattern: 'none', tile: 1, crease: 0, fold: 0.03, worn: 0.1 },
  metal: { roughness: 0.35, metallic: 1, pattern: 'none', tile: 1, crease: 0, fold: 0.03, worn: 0.3 },
  pearl: { roughness: 0.22, metallic: 0.7, pattern: 'scales', tile: 14, crease: 0, fold: 0.03, worn: 0 },
  light: { roughness: 0.5, metallic: 0, pattern: 'bars', tile: 9, emission: 2.5, crease: 0, fold: 0.03, worn: 0 },
};

// cover: which stretch of each part the garment takes. torso runs from the hip joints (0) to the base
// of the neck (1), the crotch is at about -0.17, the navel 0.26, under the bust 0.54, the armpit 0.76;
// neck from its base (0) to the skull (1); arm from the shoulder (0) over the elbow (0.5) to the wrist
// (1) and on to the fingertips (2); leg from the hip (0) over the knee (0.5) to the ankle (1).
// null leaves an end open. A part that is not named is not covered: a sleeveless top ends where the
// arm begins. widen: metres a garment stands further off the skin, towards the wrist (arm), below
// the knee (leg, per unit of the leg's measure) and from the bust down to the hip (hem), so that it
// hangs instead of clinging; it counts with the fit's "hang". params: what a recipe may change, as
// [part, end, lowest, highest].
export const GARMENTS = {
  briefs: { label: 'briefs', layer: 0, fit: 'tight', fabric: 'jersey', colour: '#2b2d33', cover: { torso: [null, 0.13], leg: [null, 0.06] }, params: { rise: ['torso', 1, -0.05, 0.35], leg: ['leg', 1, 0.03, 0.3] } },
  bra: { label: 'bra, cut like a sports bra', layer: 0, fit: 'tight', fabric: 'jersey', colour: '#2b2d33', cover: { torso: [0.5, null] }, cuts: [{ at: [0, 0.6, 0.11], r: [0.085, 0.14, 0.16] }, { at: [0, 0.62, -0.13], r: [0.1, 0.13, 0.12] }, { at: [0.2, 0.5, 0.01], r: [0.085, 0.11, 0.14], mirror: true }], params: { band: ['torso', 0, 0.35, 0.6] } },
  bandeau: { label: 'bandeau: a band around the chest', layer: 0, fit: 'tight', fabric: 'satin', colour: '#7a1f3a', cover: { torso: [0.52, 0.74] }, params: { band: ['torso', 0, 0.35, 0.6], top: ['torso', 1, 0.66, 0.78] } },
  socks: { label: 'socks', inside: true, layer: 0, fit: 'tight', fabric: 'cotton', colour: '#e6e6e2', cover: { leg: [0.82, null] }, params: { height: ['leg', 0, 0.2, 0.98] } },
  leggings: { label: 'leggings', inside: true, layer: 1, fit: 'tight', fabric: 'jersey', colour: '#1c1c22', cover: { torso: [null, 0.3], leg: [null, 0.96] }, params: { rise: ['torso', 1, 0, 0.45], leg: ['leg', 1, 0.15, 1] } },
  jeans: { label: 'jeans', layer: 1, fit: 'regular', fabric: 'denim', colour: '#2f4468', widen: { leg: 0.03 }, cover: { torso: [null, 0.24], leg: [null, 0.98] }, params: { rise: ['torso', 1, 0, 0.45], leg: ['leg', 1, 0.15, 1] } },
  trousers: { label: 'trousers', layer: 1, fit: 'regular', fabric: 'cotton', colour: '#33333a', widen: { leg: 0.05 }, cover: { torso: [null, 0.3], leg: [null, 0.98] }, params: { rise: ['torso', 1, 0, 0.45], leg: ['leg', 1, 0.15, 1] } },
  shorts: { label: 'shorts', layer: 1, fit: 'regular', fabric: 'cotton', colour: '#3d4a3a', widen: { leg: 0.08 }, cover: { torso: [null, 0.24], leg: [null, 0.3] }, params: { rise: ['torso', 1, 0, 0.45], leg: ['leg', 1, 0.1, 0.6] } },
  tanktop: { label: 'tank top', layer: 2, fit: 'regular', fabric: 'cotton', colour: '#e4e4e0', widen: { hem: 0.01 }, cover: { torso: [-0.03, null] }, params: { hem: ['torso', 0, -0.2, 0.6] } },
  tshirt: { label: 'T-shirt', layer: 2, fit: 'regular', fabric: 'cotton', colour: '#d9d9d6', widen: { arm: 0.05, hem: 0.012 }, cover: { torso: [-0.04, null], arm: [null, 0.22] }, params: { hem: ['torso', 0, -0.2, 0.6], sleeve: ['arm', 1, 0.08, 1] } },
  turtleneck: { label: 'fitted top with a high neck', layer: 2, fit: 'tight', fabric: 'jersey', colour: '#24222c', cover: { torso: [-0.04, null], arm: [null, 0.97], neck: [null, 0.7] }, params: { hem: ['torso', 0, -0.2, 0.6], sleeve: ['arm', 1, 0.08, 1], neck: ['neck', 1, 0.1, 0.9] } },
  pullover: { label: 'pullover', layer: 3, fit: 'loose', fabric: 'knit', colour: '#6b7a5a', widen: { arm: 0.01, hem: 0.012 }, cover: { torso: [-0.07, null], arm: [null, 0.98], neck: [null, 0.12] }, params: { hem: ['torso', 0, -0.25, 0.6], sleeve: ['arm', 1, 0.08, 1], neck: ['neck', 1, 0.02, 0.9] } },
  jacket: { label: 'jacket, closed', layer: 4, fit: 'loose', fabric: 'leather', colour: '#17161a', widen: { arm: 0.008, hem: 0.008 }, cover: { torso: [-0.03, null], arm: [null, 0.98], neck: [null, 0.18] }, params: { hem: ['torso', 0, -0.25, 0.6], sleeve: ['arm', 1, 0.08, 1], neck: ['neck', 1, 0.02, 0.9] } },
  gloves: { label: 'gloves', layer: 2, fit: 'tight', fabric: 'leather', colour: '#17161a', cover: { arm: [0.9, null] }, params: { cuff: ['arm', 0, 0.5, 0.98], fingers: ['arm', 1, 1.3, 2.5] } },
  armbands: { label: 'a lit band around each upper arm', layer: 5, fit: { ease: 0.007, relax: 6, bridge: 0.01 }, fabric: 'light', colour: '#8a3df0', cover: { arm: [0.27, 0.36] }, params: { at: ['arm', 0, 0.05, 0.95], end: ['arm', 1, 0.08, 0.98] } },
  belt: { label: 'belt', layer: 5, fit: { ease: 0.01, relax: 10, bridge: 0.02 }, fabric: 'leather', colour: '#141416', cover: { torso: [0.17, 0.23] }, params: { at: ['torso', 0, 0, 0.5], top: ['torso', 1, 0.03, 0.56] } },
  boots: { label: 'boots, as a sleeve over foot and shin (shoes with soles are MakeHuman assets)', layer: 2, fit: { ease: 0.008, relax: 60, bridge: 0.03 }, fabric: 'leather', colour: '#121214', cover: { leg: [0.68, null] }, params: { height: ['leg', 0, 0.3, 0.98] } },
  shoulderpads: { label: 'shoulder plates', layer: 6, fit: { ease: 0.02, relax: 120, bridge: 0.08, hang: 0 }, fabric: 'metal', colour: '#9aa0a8', rigid: 'clavicle', cover: { torso: [0.55, null], arm: [null, 0.45] }, near: { joint: 'shoulder', r: 0.105, lift: [0.01, 0.02, 0] }, where: [{ axis: 'y', min: 0.47 }], params: { size: ['near', 'r', 0.06, 0.16] } },
  kneepads: { label: 'knee plates', layer: 6, fit: { ease: 0.012, relax: 30, bridge: 0.03 }, fabric: 'metal', colour: '#6c7078', cover: { leg: [0.3, 0.7] }, near: { joint: 'knee', r: 0.075, lift: [0, 0, 0.04] }, params: { size: ['near', 'r', 0.04, 0.12] } },
  speakers: { label: 'a round loudspeaker below each knee, a hard piece', layer: 9, fit: { ease: 0, relax: 0, bridge: 0 }, fabric: 'plastic', colour: '#1b1b1f', cover: {}, shape: { kind: 'speakers', size: 0.045, drop: 0.05 }, params: { size: ['shape', 'size', 0.03, 0.07], drop: ['shape', 'drop', 0, 0.3] } },
  headphones: { label: 'headphones worn around the neck, a hard piece', layer: 9, fit: { ease: 0, relax: 0, bridge: 0 }, fabric: 'plastic', colour: '#1b1b1f', cover: {}, shape: { kind: 'headphones', size: 0.04 }, params: { size: ['shape', 'size', 0.03, 0.055] } },
  buckle: { label: 'the buckle of a belt, a hard piece at the front', layer: 9, fit: { ease: 0, relax: 0, bridge: 0 }, fabric: 'metal', colour: '#b9bcc4', cover: {}, shape: { kind: 'buckle', size: 0.06, at: 0.2 }, params: { size: ['shape', 'size', 0.03, 0.1], at: ['shape', 'at', 0, 0.56] } },
  cape: { label: 'cape: a sheet pinned along the shoulders that hangs down the back', layer: 9, fit: { ease: 0.012, relax: 0, bridge: 0 }, fabric: 'cotton', colour: '#4a1f2a', cover: {}, drape: { length: 0.75, width: 1, flare: 0.15 }, params: { length: ['drape', 'length', 0.05, 1], width: ['drape', 'width', 0.5, 1.5], flare: ['drape', 'flare', 0, 0.4] } },
  panel: { label: 'a lit panel on the chest', layer: 5, fit: { ease: 0.007, relax: 6, bridge: 0.01 }, fabric: 'light', colour: '#8a3df0', cover: { torso: [0.7, 0.78] }, where: [{ axis: 'x', min: -0.065, max: 0.065 }, { axis: 'z', min: 0 }], params: { at: ['torso', 0, 0.1, 0.9], top: ['torso', 1, 0.14, 0.95] } },
};
// How each garment is sewn, for the painter. edge: how every open edge is finished. bands: single ends
// that are finished differently, as [part, end, style, width in metres, grips]; an end that grips pulls
// the garment to the skin there, so a loose jacket blouses above its waistband and cuffs. seams: which
// seams it has and how each is stitched. folds: how much it creases (1 = as its fabric does). detail:
// how much sharper than the rest it is drawn. stitch, trim: colours of the thread and of a contrast edge.
export const EDGES = {
  raw: 'cut off, nothing sewn',
  hem: 'turned in and stitched down',
  rib: 'a ribbed knit band',
  waistband: 'a waistband with two rows of stitches',
  elastic: 'a narrow elastic band',
  roll: 'a thick rolled edge',
  trim: 'a raised rim in the trim colour',
  frame: 'a dark frame, for lit panels',
};
export const STITCHES = {
  plain: 'a seam and nothing else',
  top: 'one row of stitches beside the seam',
  double: 'two rows of stitches beside the seam, as on jeans',
  piping: 'a raised cord in the trim colour',
  zip: 'a zip with metal teeth',
  buttons: 'a placket with buttons',
  lacing: 'eyelets and crossed laces',
};
export const SEAMS = {
  side: 'down each side of the trunk',
  shoulder: 'along the top of each shoulder',
  armhole: 'around each arm where the sleeve is set in',
  underarm: 'along the underside of each sleeve',
  front: 'down the middle of the front',
  back: 'down the middle of the back',
  fly: 'the fly of trousers',
  outseam: 'down the outside of each leg',
  inseam: 'down the inside of each leg',
  knee: 'across each leg above and below the knee',
  shin: 'down the front of shin and instep, where boots are laced',
  yoke: 'across the upper back',
};
export const PATTERNS = {
  bars: 'columns of lights of different height, like a level display',
  dots: 'a grid of small lights',
  lines: 'thin lit lines',
  solid: 'an even glow',
};
/** How the faces of hard pieces are painted. */
export const FACES = { cone: 'the cone of a loudspeaker', grille: 'a grid of holes', meter: 'a ring of lit bars', plate: 'a plate with a frame and a bar across' };
/** Where lights can be set into a garment: a field on a part of the body, from where to where along it, around which side (radians, 0 is the front, on an arm the outside) and how far to each side. */
export const PLACES = {
  chest: { part: 'torso', from: 0.69, to: 0.79, around: 0, half: 0.62 },
  belly: { part: 'torso', from: 0.36, to: 0.46, around: 0, half: 0.4 },
  back: { part: 'torso', from: 0.56, to: 0.8, around: Math.PI, half: 0.55 },
  upperarm: { part: 'arm', from: 0.2, to: 0.4, around: 0, half: 0.9, pitch: 0.012 },
  forearm: { part: 'arm', from: 0.6, to: 0.82, around: 0, half: 0.9, pitch: 0.012 },
  thigh: { part: 'leg', from: 0.14, to: 0.32, around: 0, half: 0.5 },
  shin: { part: 'leg', from: 0.62, to: 0.86, around: 0, half: 0.5 },
};
const SEWN = {
  briefs: { edge: 'elastic', folds: 0.4 },
  bra: { edge: 'elastic', folds: 0.3 },
  bandeau: { edge: 'hem', folds: 0.6 },
  socks: { edge: 'raw', bands: [['leg', 0, 'rib', 0.035, false]], folds: 0.6 },
  leggings: { edge: 'hem', bands: [['torso', 1, 'waistband', 0.03, false]], seams: [['inseam', 'plain']], folds: 0.7 },
  jeans: { edge: 'hem', bands: [['torso', 1, 'waistband', 0.038, false]], seams: [['outseam', 'double'], ['inseam', 'top'], ['fly', 'double'], ['back', 'top']], stitch: '#c58a3c' },
  trousers: { edge: 'hem', bands: [['torso', 1, 'waistband', 0.035, false]], seams: [['outseam', 'top'], ['inseam', 'plain'], ['fly', 'top'], ['back', 'plain']] },
  shorts: { edge: 'hem', bands: [['torso', 1, 'waistband', 0.035, false]], seams: [['outseam', 'top'], ['inseam', 'plain'], ['fly', 'top']] },
  tanktop: { edge: 'hem', seams: [['side', 'plain']] },
  tshirt: { edge: 'hem', seams: [['side', 'plain'], ['armhole', 'top'], ['shoulder', 'plain']] },
  turtleneck: { edge: 'hem', seams: [['side', 'plain'], ['armhole', 'plain'], ['underarm', 'plain']], folds: 0.8 },
  pullover: { edge: 'rib', bands: [['arm', 1, 'rib', 0.055, true], ['torso', 0, 'rib', 0.06, true], ['neck', 1, 'rib', 0.025, false]], seams: [['armhole', 'plain'], ['side', 'plain']] },
  jacket: { edge: 'roll', bands: [['arm', 1, 'rib', 0.05, true], ['torso', 0, 'rib', 0.05, true]], seams: [['armhole', 'top'], ['shoulder', 'top'], ['side', 'plain'], ['underarm', 'plain'], ['front', 'zip'], ['yoke', 'top']], slot: { width: 0 } },
  gloves: { edge: 'hem', folds: 0.5 },
  armbands: { edge: 'frame', pattern: 'dots', detail: 2.2, folds: 0 , strip: true },
  belt: { edge: 'hem', detail: 2, folds: 0, studs: 0, strip: true },
  boots: { edge: 'roll', seams: [['shin', 'lacing']], folds: 1.2 },
  shoulderpads: { edge: 'trim', detail: 1.6, folds: 0 },
  kneepads: { edge: 'trim', detail: 1.6, folds: 0 },
  cape: { edge: 'hem', folds: 1 },
  speakers: { edge: 'raw', folds: 0, detail: 2.2 },
  headphones: { edge: 'raw', folds: 0, detail: 1.8 },
  buckle: { edge: 'raw', folds: 0, detail: 2.6 },
  panel: { edge: 'frame', pattern: 'bars', detail: 2.2, folds: 0 },
};
for (const [name, sewn] of Object.entries(SEWN)) Object.assign(GARMENTS[name], sewn);
GARMENTS.jacket.params.open = ['slot', 'width', 0, 0.3];

/** What the numbers of a garment measure, for people and models who write recipes. */
export const MEASURES = {
  torso: '0 at the hip joints, 1 at the base of the neck: crotch -0.17, navel 0.26, under the bust 0.54, armpit 0.76',
  neck: '0 at the base of the neck, 1 under the skull',
  arm: '0 at the shoulder, 0.5 at the elbow, 1 at the wrist, about 2 at the fingertips',
  leg: '0 at the hip, 0.5 at the knee, 1 at the ankle',
  near: 'a radius in metres around the joint',
  drape: 'length as on the leg (1 reaches the ankle), width in shoulder widths, flare 0 straight to 0.4 wide',
  slot: 'metres the front stands open; 0 is closed',
  shape: 'metres',
};

/** The garments as a list: name, what it is, its fit, fabric and colour, and its numbers with their ranges. */
export function catalogue() {
  return Object.entries(GARMENTS).map(([name, g]) => ({
    name, label: g.label, fit: typeof g.fit === 'string' ? g.fit : null, fabric: g.fabric, colour: g.colour,
    params: Object.fromEntries(Object.entries(g.params ?? {}).map(([p, [part, end, lo, hi]]) => [p, { along: part, min: lo, max: hi, default: (g[part] && !PART_NAMES.includes(part) ? g[part][end] : g.cover[part][end]) ?? (end ? hi : lo) }])),
    edge: g.edge ?? 'hem', seams: (g.seams ?? []).map(([seam]) => seam), ...(g.pattern ? { pattern: g.pattern } : {}), ...(g.shape ? { made: true } : {}),
  }));
}

export const SCALE = { torso: 0.54, neck: 0.11, head: 0.15, arm: 0.45, leg: 0.8 }; // metres per unit of a part's measure
const PART_NAMES = ['torso', 'neck', 'head', 'arm', 'leg'];
const OUT = 0.06, CAP = 0.1;

/** One buffer of the page server (kit.mjs pack()) -> { head, array(name) }. */
export function unpack(raw) {
  const bytes = raw instanceof ArrayBuffer ? new Uint8Array(raw) : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  const headLength = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + headLength)));
  const array = (name) => {
    const [at, length, type] = head.arrays[name];
    const C = globalThis[type];
    return new C(bytes.slice(4 + headLength + at, 4 + headLength + at + length * C.BYTES_PER_ELEMENT).buffer);
  };
  return { head, array };
}

function centre(range, p) {
  const c = [0, 0, 0];
  for (let v = range[0]; v <= range[1]; v++) for (let k = 0; k < 3; k++) c[k] += p[v * 3 + k] / (range[1] - range[0] + 1);
  return c;
}

/**
 * The measures every garment is cut by, taken once from MakeHuman's base mesh: for each point of the
 * body how far along each part it lies. mesh: { base, bodyPoints, parts, joints, btri } (kit.mjs).
 */
export function measure(mesh) {
  const { base, bodyPoints: n, joints } = mesh;
  const J = Object.fromEntries(Object.entries(joints).map(([name, range]) => [name, centre(range, base)]));
  const need = ['neck', 'head', 'crown', 'hipL', 'hipR', 'shoulderL', 'elbowL', 'wristL', 'tipL', 'kneeL', 'ankleL', 'shoulderR', 'elbowR', 'wristR', 'tipR', 'kneeR', 'ankleR'];
  for (const j of need) if (!J[j]) throw new Error(`MakeHuman's mesh marks no joint "${j}": clothes cannot be measured`);
  const along = (p, a, b) => {
    let dot = 0, len = 0;
    for (let k = 0; k < 3; k++) {
      dot += (p[k] - a[k]) * (b[k] - a[k]);
      len += (b[k] - a[k]) ** 2;
    }
    return dot / len;
  };
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const hipY = (J.hipL[1] + J.hipR[1]) / 2;
  const f = { torso: new Float32Array(n), neck: new Float32Array(n), head: new Float32Array(n), armL: new Float32Array(n), armR: new Float32Array(n), legL: new Float32Array(n), legR: new Float32Array(n) };
  for (let v = 0; v < n; v++) {
    const p = [base[v * 3], base[v * 3 + 1], base[v * 3 + 2]];
    f.torso[v] = (p[1] - hipY) / (J.neck[1] - hipY);
    f.neck[v] = (p[1] - J.neck[1]) / (J.head[1] - J.neck[1]);
    f.head[v] = (p[1] - J.head[1]) / (J.crown[1] - J.head[1]);
    for (const s of ['L', 'R']) {
      f['arm' + s][v] = 0.5 * Math.min(along(p, J['shoulder' + s], J['elbow' + s]), 1) + 0.5 * clamp(along(p, J['elbow' + s], J['wrist' + s]), 0, 1) + clamp(along(p, J['wrist' + s], J['tip' + s]), 0, 1.3);
      f['leg' + s][v] = 0.5 * Math.min(along(p, J['hip' + s], J['knee' + s]), 1) + 0.5 * clamp(along(p, J['knee' + s], J['ankle' + s]), 0, 1.4);
    }
  }
  return { n, J, f, share: mesh.parts, base, btri: mesh.btri, buv: mesh.buv ?? null, bisl: mesh.bisl ?? null, joints };
}

/** A garment of the catalogue with a recipe's changes: { garment, fit?, ease?, fabric?, colour?, <params> } -> the full description, or throws. */
export function describe(item) {
  const spec = GARMENTS[item.garment];
  if (!spec) throw new Error(`no garment "${item.garment}"`);
  const cover = Object.fromEntries(Object.entries(spec.cover).map(([k, v]) => [k, [...v]]));
  const own = { near: spec.near ? { ...spec.near } : null, drape: spec.drape ? { ...spec.drape } : null, slot: spec.slot ? { ...spec.slot } : null, shape: spec.shape ? { ...spec.shape } : null };
  const { near, drape, slot, shape } = own;
  for (const [name, [part, end]] of Object.entries(spec.params ?? {})) {
    if (item[name] === undefined) continue;
    if (own[part]) own[part][end] = item[name];
    else cover[part][end] = item[name];
  }
  const fit = { ...(typeof spec.fit === 'string' ? FITS[spec.fit] : spec.fit), ...(item.fit ? FITS[item.fit] : {}) };
  if (item.ease !== undefined) fit.ease = item.ease;
  const fabricName = item.fabric ?? spec.fabric;
  const fabric = { ...FABRICS[fabricName], ...(item.emission !== undefined ? { emission: item.emission } : {}) };
  if (fit.hang === undefined) fit.hang = 1;
  // an open front has two edges and no seam; a closure names how a closed front is shut
  const seams = (item.seams ?? spec.seams ?? []).map((s) => (typeof s === 'string' ? [s, 'plain'] : [...s]))
    .filter(([seam]) => !(seam === 'front' && slot?.width > 0))
    .map(([seam, style]) => [seam, seam === 'front' && item.closure ? item.closure : style]);
  const bands = (spec.bands ?? []).map(([part, end, style, width, grips]) => ({ part, end, style, width, grips: Boolean(grips) }));
  return {
    garment: item.garment, label: spec.label, layer: spec.layer, cover, near, where: spec.where ?? [], cuts: spec.cuts ?? [], widen: spec.widen ?? {}, rigid: spec.rigid ?? null, inside: Boolean(spec.inside), drape, slot, shape, fit, fabricName, fabric, colour: item.colour ?? spec.colour,
    edge: item.edge ?? spec.edge ?? 'hem', bands, seams, folds: item.folds ?? spec.folds ?? 1, worn: item.worn ?? fabric.worn ?? 0, stitch: item.stitch ?? spec.stitch ?? null, trim: item.trim ?? spec.trim ?? null,
    pattern: item.pattern ?? spec.pattern ?? null, studs: item.studs ?? spec.studs ?? 0, detail: spec.detail ?? 1, strip: Boolean(spec.strip),
    lights: (item.lights ?? []).map((l) => ({ ...PLACES[l.at], ...Object.fromEntries(Object.entries(l).filter(([k, v]) => k !== 'at' && v !== undefined)), colour: l.colour ?? '#8a3df0', pattern: l.pattern ?? 'dots', emission: l.emission ?? 2.5 })),
  };
}

/**
 * How far every point of the body lies inside one end of a garment, in metres: end 0 is where its cover of
 * a part begins, end 1 where it stops. Far (0.5) where the point is not of that part; null when the end is open.
 */
export function endDistance(m, cover, part, end) {
  const bound = cover[part]?.[end];
  if (bound === null || bound === undefined) return null;
  const { n, f, share } = m, P = PARTS.length;
  const names = part === 'arm' ? ['armL', 'armR'] : part === 'leg' ? ['legL', 'legR'] : [part];
  const out = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    let d = 0, w = 0;
    for (const name of names) {
      const sh = share[v * P + PARTS.indexOf(name)] / 255;
      if (sh) { d += sh * (end ? bound - f[name][v] : f[name][v] - bound) * SCALE[part]; w += sh; }
    }
    const k = Math.min(1, Math.max(0, (w - 0.1) / 0.2));
    out[v] = k ? (d / w) * k + 0.5 * (1 - k) : 0.5;
  }
  return out;
}

/**
 * Cuts a garment out of the body's surface. m: measure(). Returns what never changes while sliders
 * move: its points (each on a body point or between two), its faces, and which skin it hides.
 */
export function cut(g, m) {
  const { n, f, share, base, btri, J } = m;
  const P = PARTS.length;
  const field = new Float32Array(n);
  const span = (value, range, scale) => Math.min(CAP, Math.max(-OUT, Math.min(range[0] === null ? Infinity : value - range[0], range[1] === null ? Infinity : range[1] - value) * scale));
  const part = { torso: g.cover.torso, neck: g.cover.neck, head: g.cover.head, armL: g.cover.arm, armR: g.cover.arm, legL: g.cover.leg, legR: g.cover.leg };
  const nearAt = g.near ? ['L', 'R'].map((s) => J[g.near.joint + s].map((x, k) => x / DM + (g.near.lift?.[k] ?? 0) * (k === 0 && s === 'R' ? -1 : 1))) : null;
  const slot = g.slot?.width > 0 ? g.slot.width / 2 : 0, middle = (J.shoulderL[2] + J.hipL[2]) / 2 / DM;
  for (let v = 0; v < n; v++) {
    let s = 0, total = 0;
    for (let p = 0; p < P; p++) {
      const w = share[v * P + p];
      if (!w) continue;
      const name = PARTS[p];
      s += w * (part[name] ? span(f[name][v], part[name], SCALE[name.replace(/[LR]$/, '')]) : -OUT);
      total += w;
    }
    s = total ? s / total : -OUT;
    const x = base[v * 3] / DM, y = base[v * 3 + 1] / DM, z = base[v * 3 + 2] / DM;
    for (const w of g.where) {
      const c = { x, y, z }[w.axis];
      if (w.min !== undefined) s = Math.min(s, c - w.min);
      if (w.max !== undefined) s = Math.min(s, w.max - c);
    }
    if (nearAt) s = Math.min(s, g.near.r - Math.min(...nearAt.map((c) => Math.hypot(x - c[0], y - c[1], z - c[2]))));
    if (slot) s = Math.min(s, Math.max(Math.abs(x) - slot, middle - z));
    for (const c of g.cuts) s = Math.min(s, (Math.hypot(((c.mirror ? Math.abs(x) : x) - c.at[0]) / c.r[0], (y - c.at[1]) / c.r[1], (z - c.at[2]) / c.r[2]) - 1) * Math.min(...c.r));
    field[v] = s;
  }
  // points: a body point that is inside, or the place on an edge where the garment ends
  const a = [], b = [], t = [];
  const own = new Int32Array(n).fill(-1);
  const edges = new Map();
  const whole = (v) => {
    if (own[v] < 0) {
      own[v] = a.length;
      a.push(v); b.push(v); t.push(0);
    }
    return own[v];
  };
  const edge = (inside, outside) => {
    const key = inside * 65536 + outside;
    if (!edges.has(key)) {
      edges.set(key, a.length);
      a.push(inside); b.push(outside); t.push(field[inside] / (field[inside] - field[outside]));
    }
    return edges.get(key);
  };
  // every corner also keeps its place in the layout of the skin (luv), every face the face of the body it is cut from (tb)
  const tri = [], luv = [], tb = [];
  const buv = m.buv;
  const corner = (i, k, j) => {
    const at = j === undefined ? whole(btri[i + k]) : edge(btri[i + k], btri[i + j]);
    tri.push(at);
    if (buv) {
      const s = j === undefined ? 0 : t[at], from = (i + k) * 2, to = (i + (j ?? k)) * 2;
      luv.push(buv[from] * (1 - s) + buv[to] * s, buv[from + 1] * (1 - s) + buv[to + 1] * s);
    }
  };
  for (let i = 0; i < btri.length; i += 3) {
    const inside = [field[btri[i]] > 0, field[btri[i + 1]] > 0, field[btri[i + 2]] > 0];
    const count = inside[0] + inside[1] + inside[2];
    if (!count) continue;
    if (count === 3) {
      corner(i, 0); corner(i, 1); corner(i, 2);
      tb.push(i / 3);
      continue;
    }
    for (let k = 0; k < 3; k++) {
      const q = (k + 1) % 3, r = (k + 2) % 3;
      if (count === 1 && inside[k]) {
        corner(i, k); corner(i, k, q); corner(i, k, r);
        tb.push(i / 3);
      }
      if (count === 2 && !inside[k]) {
        corner(i, q, k); corner(i, q); corner(i, r);
        corner(i, q, k); corner(i, r); corner(i, r, k);
        tb.push(i / 3, i / 3);
      }
    }
  }
  const count = a.length;
  // neighbours, for the smoothing
  const lists = Array.from({ length: count }, () => new Set());
  for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) { lists[tri[i + k]].add(tri[i + ((k + 1) % 3)]); lists[tri[i + k]].add(tri[i + ((k + 2) % 3)]); }
  const start = new Uint32Array(count + 1);
  lists.forEach((l, i) => { start[i + 1] = start[i] + l.size; });
  const next = new Uint32Array(start[count]);
  lists.forEach((l, i) => next.set([...l], start[i]));
  // a trouser leg stays on its own side of the body
  const side = new Int8Array(count);
  const L = PARTS.indexOf('legL'), R = PARTS.indexOf('legR'), AL = PARTS.indexOf('armL'), AR = PARTS.indexOf('armR');
  // where the garment hangs wider than the body: further down the arm, below the knee, from the bust to the hip
  const extra = new Float32Array(count);
  const wide = (v) => {
    const sh = (p) => share[v * P + p] / 255;
    return (g.widen.arm ?? 0) * (sh(AL) * Math.min(1, Math.max(0, f.armL[v])) + sh(AR) * Math.min(1, Math.max(0, f.armR[v])))
      + (g.widen.leg ?? 0) * (sh(L) * Math.max(0, f.legL[v] - 0.4) + sh(R) * Math.max(0, f.legR[v] - 0.4))
      + (g.widen.hem ?? 0) * sh(0) * Math.min(1, Math.max(0, (0.62 - f.torso[v]) / 0.5));
  };
  for (let i = 0; i < count; i++) {
    side[i] = share[a[i] * P + L] > 127 ? 1 : share[a[i] * P + R] > 127 ? -1 : 0;
    extra[i] = wide(a[i]) * (1 - t[i]) + wide(b[i]) * t[i];
  }
  // an end that grips (a ribbed waistband, a cuff) holds the garment to the skin: 0 in the band, 1 where it hangs free
  const grip = new Float32Array(count).fill(1);
  for (const band of g.bands ?? []) {
    const far = band.grips ? endDistance(m, g.cover, band.part, band.end) : null;
    if (!far) continue;
    for (let i = 0; i < count; i++) {
      const d = far[a[i]] * (1 - t[i]) + far[b[i]] * t[i];
      const k = Math.min(1, Math.max(0, (d - band.width) / (1.6 * band.width)));
      grip[i] = Math.min(grip[i], k * k * (3 - 2 * k));
    }
  }
  // the weave lies flat on the garment as it is on MakeHuman's own body: seen from the front, the side or above
  const at = (i, k) => (base[a[i] * 3 + k] * (1 - t[i]) + base[b[i] * 3 + k] * t[i]) / DM;
  const cuv = new Float32Array(tri.length * 2);
  for (let i = 0; i < tri.length; i += 3) {
    const p = [0, 1, 2].map((k) => [at(tri[i + k], 0), at(tri[i + k], 1), at(tri[i + k], 2)]);
    const u = p[1].map((x, k) => x - p[0][k]), w = p[2].map((x, k) => x - p[0][k]);
    const nx = Math.abs(u[1] * w[2] - u[2] * w[1]), ny = Math.abs(u[2] * w[0] - u[0] * w[2]), nz = Math.abs(u[0] * w[1] - u[1] * w[0]);
    const [ua, va] = nz >= nx && nz >= ny ? [0, 1] : nx >= ny ? [2, 1] : [0, 2];
    for (let k = 0; k < 3; k++) {
      cuv[(i + k) * 2] = p[k][ua] * g.fabric.tile;
      cuv[(i + k) * 2 + 1] = p[k][va] * g.fabric.tile;
    }
  }
  return { count, a: new Uint16Array(a), b: new Uint16Array(b), t: new Float32Array(t), tri: new Uint32Array(tri), start, next, side, extra, grip, cuv, luv: buv ? new Float32Array(luv) : null, tb: new Uint32Array(tb), field, margin: Math.min(0.05, 2.5 * g.fit.ease) };
}

/** Normals of the body's points on a shaped body: p (decimetres, 3 per point) -> Float32Array for the first n points. */
export function bodyNormals(p, btri, n) {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < btri.length; i += 3) {
    const a = btri[i] * 3, b = btri[i + 1] * 3, c = btri[i + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (const o of [a, b, c]) { out[o] += nx; out[o + 1] += ny; out[o + 2] += nz; }
  }
  for (let v = 0; v < n * 3; v += 3) {
    const l = Math.hypot(out[v], out[v + 1], out[v + 2]) || 1;
    out[v] /= l; out[v + 1] /= l; out[v + 2] /= l;
  }
  return out;
}

/**
 * Puts a cut garment on a shaped body. p: the body's points (decimetres), normals: bodyNormals(),
 * under: how far above the skin the clothes below already stand, per body point (decimetres; updated).
 * Each point of the garment stays on a line through its place on the skin: it is lifted by the ease,
 * then smoothed outwards only, which bridges hollows as taut cloth does. The lines follow the skin's
 * normals, evened out over the garment: the looser the fit, the less a navel or a nipple turns them.
 */
export function fit(c, g, p, normals, under, out = new Float32Array(c.count * 3)) {
  const n = c.count;
  const bx = new Float32Array(n * 3), nn = new Float32Array(n * 3), least = new Float32Array(n), d = new Float32Array(n), max = new Float32Array(n);
  const ease = g.fit.ease * DM, bridge = g.fit.bridge * DM, snug = Math.min(ease, 0.006 * DM);
  for (let i = 0; i < n; i++) {
    const a = c.a[i] * 3, b = c.b[i] * 3, t = c.t[i];
    let l = 0;
    for (let k = 0; k < 3; k++) {
      bx[i * 3 + k] = p[a + k] * (1 - t) + p[b + k] * t;
      nn[i * 3 + k] = normals[a + k] * (1 - t) + normals[b + k] * t;
      l += nn[i * 3 + k] ** 2;
    }
    l = Math.sqrt(l) || 1;
    for (let k = 0; k < 3; k++) nn[i * 3 + k] /= l;
    const free = c.grip ? c.grip[i] : 1;
    least[i] = under[c.a[i]] * (1 - t) + under[c.b[i]] * t + snug + (ease - snug + c.extra[i] * g.fit.hang * DM) * free;
    max[i] = least[i] + bridge * (0.1 + 0.9 * free);
    d[i] = least[i];
  }
  const even = new Float32Array(n * 3);
  for (let round = Math.min(30, Math.ceil(g.fit.relax / 3)); round > 0; round--) {
    for (let i = 0; i < n; i++) {
      let x = nn[i * 3], y = nn[i * 3 + 1], z = nn[i * 3 + 2];
      for (let j = c.start[i]; j < c.start[i + 1]; j++) { const o = c.next[j] * 3; x += nn[o]; y += nn[o + 1]; z += nn[o + 2]; }
      const l = Math.hypot(x, y, z) || 1;
      even[i * 3] = x / l; even[i * 3 + 1] = y / l; even[i * 3 + 2] = z / l;
    }
    nn.set(even);
  }
  const place = () => { for (let i = 0; i < n * 3; i++) out[i] = bx[i] + nn[i] * d[(i / 3) | 0]; };
  place();
  const nextD = new Float32Array(n);
  for (let round = 0; round < g.fit.relax; round++) {
    for (let i = 0; i < n; i++) {
      const from = c.start[i], to = c.start[i + 1];
      if (to === from) { nextD[i] = d[i]; continue; }
      let x = 0, y = 0, z = 0;
      for (let j = from; j < to; j++) { const o = c.next[j] * 3; x += out[o]; y += out[o + 1]; z += out[o + 2]; }
      const k = 1 / (to - from), o = i * 3;
      const lifted = (x * k - bx[o]) * nn[o] + (y * k - bx[o + 1]) * nn[o + 1] + (z * k - bx[o + 2]) * nn[o + 2];
      nextD[i] = Math.min(max[i], Math.max(least[i], 0.3 * d[i] + 0.7 * lifted));
    }
    d.set(nextD);
    place();
  }
  // Where the skin folds sharply (between the breasts, between the buttocks) lines cross and the cloth
  // would fold over itself. A few rounds of plain smoothing, hems held, pull it straight again;
  // every point stays on the outer side of its own piece of skin.
  const moved = new Float32Array(n * 3);
  for (let round = Math.max(3, Math.ceil(g.fit.relax / 5)); round > 0; round--) {
    for (let i = 0; i < n; i++) {
      const from = c.start[i], to = c.start[i + 1], o = i * 3;
      if (c.t[i] > 0 || to === from) { moved[o] = out[o]; moved[o + 1] = out[o + 1]; moved[o + 2] = out[o + 2]; continue; }
      let x = 0, y = 0, z = 0;
      for (let j = from; j < to; j++) { const q = c.next[j] * 3; x += out[q]; y += out[q + 1]; z += out[q + 2]; }
      const k = 0.5 / (to - from);
      x = out[o] * 0.5 + x * k; y = out[o + 1] * 0.5 + y * k; z = out[o + 2] * 0.5 + z * k;
      const off = (x - bx[o]) * nn[o] + (y - bx[o + 1]) * nn[o + 1] + (z - bx[o + 2]) * nn[o + 2];
      const push = off < least[i] ? least[i] - off : 0;
      moved[o] = x + nn[o] * push; moved[o + 1] = y + nn[o + 1] * push; moved[o + 2] = z + nn[o + 2] * push;
    }
    out.set(moved);
  }
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    if (c.side[i]) out[o] = c.side[i] > 0 ? Math.max(out[o], 0.02) : Math.min(out[o], -0.02);
    if (c.t[i] === 0) under[c.a[i]] = Math.max(under[c.a[i]], d[i], (out[o] - bx[o]) * nn[o] + (out[o + 1] - bx[o + 1]) * nn[o + 1] + (out[o + 2] - bx[o + 2]) * nn[o + 2]);
  }
  return out;
}

/** A MakeHuman asset (kit.mjs asset()) on a shaped body: each point between three body points, plus an offset that grows with the body. */
export function fitAsset(a, p, out = new Float32Array(a.points * 3)) {
  const scale = a.scale.map((s, axis) => (s ? Math.abs(p[s[0] * 3 + axis] - p[s[1] * 3 + axis]) / s[2] : 1));
  for (let i = 0; i < a.points; i++) {
    for (let k = 0; k < 3; k++) {
      out[i * 3 + k] = a.w[i * 3] * p[a.v[i * 3] * 3 + k] + a.w[i * 3 + 1] * p[a.v[i * 3 + 1] * 3 + k] + a.w[i * 3 + 2] * p[a.v[i * 3 + 2] * 3 + k] + a.off[i * 3 + k] * scale[k];
    }
  }
  return out;
}

/** Smooth normals of a triangle mesh: positions (3 per point), tri -> Float32Array. */
export function meshNormals(pos, tri, out = new Float32Array(pos.length)) {
  out.fill(0);
  for (let i = 0; i < tri.length; i += 3) {
    const a = tri[i] * 3, b = tri[i + 1] * 3, c = tri[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (const o of [a, b, c]) { out[o] += nx; out[o + 1] += ny; out[o + 2] += nz; }
  }
  return out;
}

/**
 * A cape. It is not cut from the skin: it is a sheet pinned along the ridge of the shoulders that hangs
 * down the back and lies on whatever stands out furthest above it - shoulder blades, the seat, the
 * clothes already worn (pieces). Each point follows the nearest point of the trunk, so the cape moves
 * with the trunk and does not swing: swinging cloth is the game's work (bones or a cloth solver).
 */
export function drape(g, m, p, pieces = []) {
  const D = g.drape, n = m.n, ease = g.fit.ease * DM;
  const at = (name) => centre(m.joints[name], p);
  const sL = at('shoulderL'), sR = at('shoulderR'), hip = at('hipL'), ankle = at('ankleL');
  const mid = (sL[0] + sR[0]) / 2, half = ((sL[0] - sR[0]) / 2) * D.width;
  const low = hip[1] - D.length * (hip[1] - ankle[1]);
  // what the cape lies on: the body without the head, and the clothes
  const CELL = 0.15, back = new Map(), ridge = new Map();
  const put = (x, y, z) => {
    const k = Math.round(x / CELL) * 4096 + Math.round(y / CELL);
    if (!(back.get(k) <= z)) back.set(k, z);
  };
  const trunk = [];
  for (let v = 0; v < n; v++) {
    const o = v * 3, sh = m.share, q = v * 7;
    if (sh[q + 1] + sh[q + 2] > 127) continue; // neck and head
    put(p[o], p[o + 1], p[o + 2]);
    if (sh[q] > 180) trunk.push(v);
    if (sh[q] + sh[q + 3] + sh[q + 4] > 150 && p[o + 2] < sL[2] + 0.3) {
      const k = Math.round(p[o] / CELL);
      if (!(ridge.get(k)?.[0] >= p[o + 1])) ridge.set(k, [p[o + 1], p[o + 2]]);
    }
  }
  for (const piece of pieces) {
    if (piece.item.folder === 'hair') continue;
    for (let o = 0; o < piece.positions.length; o += 3) put(piece.positions[o], piece.positions[o + 1], piece.positions[o + 2]);
  }
  const behind = (x, y) => {
    let z = Infinity;
    const i = Math.round(x / CELL), j = Math.round(y / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const hit = back.get((i + a) * 4096 + j + b); if (hit < z) z = hit; }
    return z;
  };
  const COLS = 17, ROWS = 13;
  const positions = new Float32Array(COLS * ROWS * 3);
  for (let i = 0; i < COLS; i++) {
    const u = (i / (COLS - 1)) * 2 - 1;
    const x0 = mid + half * u;
    let top = null;
    for (let a = -1; a <= 1; a++) { const r = ridge.get(Math.round(x0 / CELL) + a); if (r && !(top?.[0] >= r[0])) top = r; }
    top ??= [sL[1], sL[2]];
    let z = top[1] - ease;
    for (let j = 0; j < ROWS; j++) {
      const o = (j * COLS + i) * 3, down = j / (ROWS - 1);
      const y = top[0] + ease + (low - top[0] - ease) * down ** 1.15;
      const x = mid + half * u * (1 + D.flare * down);
      if (j) {
        const step = positions[o - COLS * 3 + 1] - y;
        z = Math.min(z - D.flare * step * 0.2, behind(x, y) - ease);
      }
      positions[o] = x; positions[o + 1] = y; positions[o + 2] = z;
    }
  }
  // cloth does not dip into the hollow of the spine: it spans from one side to the other
  for (let round = 0; round < 3; round++) {
    for (let j = 1; j < ROWS; j++) for (let i = 1; i < COLS - 1; i++) {
      const o = (j * COLS + i) * 3;
      positions[o + 2] = Math.min(positions[o + 2], (positions[o - 1] + positions[o + 5]) / 2);
    }
  }
  // it hangs in folds, deeper towards the hem
  for (let j = 1; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const down = j / (ROWS - 1);
    positions[(j * COLS + i) * 3 + 2] -= 0.22 * (0.5 - 0.5 * Math.cos((i / (COLS - 1)) * Math.PI * 8)) * Math.min(1, down * 1.6) * (1 + 2 * D.flare);
  }
  const a = new Uint16Array(COLS * ROWS);
  for (let k = 0; k < COLS * ROWS; k++) {
    const x = positions[k * 3], y = Math.max(positions[k * 3 + 1], hip[1] + 0.3), z = positions[k * 3 + 2];
    let best = Infinity;
    for (const v of trunk) {
      const d = (p[v * 3] - x) ** 2 + (p[v * 3 + 1] - y) ** 2 + (p[v * 3 + 2] - z) ** 2;
      if (d < best) { best = d; a[k] = v; }
    }
  }
  const tri = [];
  for (let j = 0; j < ROWS - 1; j++) for (let i = 0; i < COLS - 1; i++) {
    const q = j * COLS + i;
    tri.push(q, q + 1, q + COLS, q + 1, q + COLS + 1, q + COLS);
  }
  const cuv = new Float32Array(tri.length * 2), puv = new Float32Array(tri.length * 2);
  tri.forEach((v, k) => {
    cuv[k * 2] = (positions[v * 3] / DM) * g.fabric.tile; cuv[k * 2 + 1] = (positions[v * 3 + 1] / DM) * g.fabric.tile;
    // laid out flat as it hangs: across in metres along the sheet, down in metres
    puv[k * 2] = ((v % COLS) / (COLS - 1) - 0.5) * 2 * (half / DM) * (1 + D.flare * 0.5); puv[k * 2 + 1] = positions[v * 3 + 1] / DM;
  });
  return { item: g, cut: { a, b: a, t: new Float32Array(COLS * ROWS) }, positions, tri: new Uint32Array(tri), cuv, puv };
}

/**
 * Dresses a shaped body. wear: a job's list ([{ kind: 'shell', ...describe() } | { kind: 'asset', asset }]),
 * cuts: a cache (Map) of cut garments. Returns { pieces: [{ item, positions (decimetres), tri, cuv, cut? }],
 * hidden: Uint8Array per body point (1 where clothes cover the skin and it can be left out) }.
 */
export function dress(m, p, wear, cuts = new Map()) {
  const normals = bodyNormals(p, m.btri, m.n);
  const under = new Float32Array(m.n);
  const hidden = new Uint8Array(m.n);
  const shells = wear.filter((w) => w.kind === 'shell' && !w.drape && !w.shape).map((item, order) => ({ item, order })).sort((x, y) => x.item.layer - y.item.layer || x.order - y.order);
  const pieces = [];
  for (const { item } of shells) {
    const key = JSON.stringify([item.garment, item.cover, item.near, item.widen, item.fabric.tile, item.fit.ease, item.slot, item.bands]);
    if (!cuts.has(key)) cuts.set(key, cut(item, m));
    const c = cuts.get(key);
    const positions = fit(c, item, p, normals, under);
    pieces.push({ item, cut: c, positions, tri: c.tri, cuv: c.cuv, luv: c.luv, tb: c.tb });
  }
  // takes faces out of a piece, with all that is kept per face and per corner
  const without = (piece, gone) => {
    const keep = [], cuv = [], luv = [], tb = [];
    for (let k = 0; k < piece.tri.length; k += 3) {
      if (gone(piece.tri[k]) && gone(piece.tri[k + 1]) && gone(piece.tri[k + 2])) continue;
      keep.push(piece.tri[k], piece.tri[k + 1], piece.tri[k + 2]);
      for (let j = k * 2; j < k * 2 + 6; j++) {
        cuv.push(piece.cuv[j]);
        if (piece.luv) luv.push(piece.luv[j]);
      }
      tb.push(piece.tb[k / 3]);
    }
    if (keep.length === piece.tri.length) return;
    piece.tri = new Uint32Array(keep);
    piece.cuv = new Float32Array(cuv);
    piece.luv = piece.luv ? new Float32Array(luv) : null;
    piece.tb = new Uint32Array(tb);
  };
  // cloth that lies under other cloth is left out, like the skin under both
  pieces.forEach((piece, i) => {
    const above = pieces.slice(i + 1).map((q) => q.cut);
    if (above.length) {
      const c = piece.cut;
      without(piece, (v) => above.some((q) => q.field[c.a[v]] * (1 - c.t[v]) + q.field[c.b[v]] * c.t[v] > q.margin));
    }
    for (let v = 0; v < m.n; v++) if (piece.cut.field[v] > piece.cut.margin) hidden[v] = 1;
  });
  // what a shoe hides of the skin, it hides of the socks and leggings on that skin as well
  const inside = new Uint8Array(m.n);
  let any = false;
  for (const item of wear.filter((w) => w.kind === 'asset' && w.asset)) {
    pieces.push({ item, positions: fitAsset(item.asset, p), tri: item.asset.tri, cuv: item.asset.cuv });
    for (const v of item.asset.hide) if (v < m.n) hidden[v] = inside[v] = 1, any = true;
  }
  if (any) {
    for (const piece of pieces) {
      const c = piece.cut;
      if (!c || !piece.item.inside) continue;
      without(piece, (v) => inside[c.a[v]] && inside[c.b[v]]);
    }
  }
  for (const item of wear.filter((w) => w.kind === 'shell' && w.drape)) pieces.push(drape(item, m, p, pieces));
  // hard pieces are made last and set on top of whatever is worn where they sit
  const made = wear.filter((w) => w.kind === 'shell' && w.shape);
  if (made.length) {
    const out = new Float32Array(m.n * 3);
    for (let v = 0; v < m.n; v++) {
      const l = Math.hypot(normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]) || 1;
      for (let k = 0; k < 3; k++) out[v * 3 + k] = (p[v * 3 + k] + (normals[v * 3 + k] / l) * under[v]) / DM;
    }
    const body = {
      J: (name) => m.J[name].map((x) => x / DM),
      surface: (from, to, width, reach = 9) => {
        let far = 0;
        for (let v = 0; v < m.n; v++) {
          const x = out[v * 3] - from[0], y = out[v * 3 + 1] - from[1], z = out[v * 3 + 2] - from[2], t = x * to[0] + y * to[1] + z * to[2];
          if (t > far && t < reach && Math.hypot(x - t * to[0], y - t * to[1], z - t * to[2]) < width) far = t;
        }
        return far;
      },
    };
    for (const item of made) {
      const part = SHAPES[item.shape.kind](item, body);
      pieces.push({ item: { ...item, zones: part.zones }, positions: part.positions.map((x) => x * DM), tri: part.tri, puv: part.puv, pv: part.pv, chart: part.chart, zone: part.zone, bones: part.bones });
    }
  }
  return { pieces, hidden, under, normals };
}

/** The weave of a fabric as a small picture that repeats: Uint8Array, size x size, 255 = the cloth's full colour. */
export function pattern(name, size = 64) {
  if (name === 'none') return { size: 4, pixels: new Uint8Array(16).fill(255) };
  const px = new Uint8Array(size * size);
  const T = Math.PI * 2;
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i / size, y = j / size;
      let v = 1;
      if (name === 'plain') v = 0.9 + 0.1 * Math.sin(T * 8 * x) * Math.sin(T * 8 * y);
      else if (name === 'knit') v = 0.8 + 0.2 * Math.abs(Math.sin(Math.PI * 6 * x)) * (0.85 + 0.15 * Math.sin(T * 12 * y + Math.sin(T * 6 * x) * 1.5));
      else if (name === 'twill') v = 0.84 + 0.12 * Math.sin(T * 8 * (x + y)) + 0.08 * (hash(i, j) - 0.5);
      else if (name === 'grain') v = 0.9 + 0.05 * Math.sin(T * (3 * x + 2 * y) + 2 * Math.sin(T * 2 * y)) + 0.05 * Math.sin(T * (5 * y - 2 * x) + 2 * Math.sin(T * 3 * x)) + 0.04 * (hash(i, j) - 0.5);
      else if (name === 'lace') {
        const u = (x * 4) % 1 - 0.5, w = ((y * 4 + (Math.floor(x * 4) % 2) * 0.5) % 1) - 0.5;
        v = Math.hypot(u, w) < 0.3 ? 0.55 : 1;
      } else if (name === 'scales') {
        const row = Math.floor(y * 2), u = ((x * 2 + row * 0.5) % 1) - 0.5, w = (y * 2) % 1;
        const r = Math.hypot(u, w - 1);
        v = r > 0.98 ? 0.55 : 0.75 + 0.25 * Math.min(1, r);
      } else if (name === 'bars') v = (x * 8) % 1 < 0.7 && y > 0.12 && y < 0.5 + 0.38 * Math.abs(Math.sin(Math.floor(x * 8) * 2.4 + 1)) ? 1 : 0.12;
      px[j * size + i] = Math.round(255 * Math.min(1, Math.max(0, v)));
    }
  }
  return { size, pixels: px };
}
