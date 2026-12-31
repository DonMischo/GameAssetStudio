// The slider catalogue: what a recipe may set, in which range, and which MakeHuman shape it drives.
// Two kinds:
//   - plain sliders (body, fat, muscle, breasts, shape): written here by hand, each drives a MakeHuman
//     macro slider or one or more single shapes;
//   - detail sliders (head, nose, eyes ... torso, legs ...): one per single shape of MakeHuman, made
//     from the names in targets.mjs.
import { TARGETS } from './targets.mjs';

// A shape comes as a pair of files; the positive end names the slider when it is not plain more/less.
const ENDS = [
  ['decr', 'incr'],
  ['down', 'up'],
  ['in', 'out'],
  ['backward', 'forward'],
  ['concave', 'convex'],
  ['compress', 'uncompress'],
];
// What a name starts with in its region, dropped from the slider's id: nose/nose-hump -> nose.hump
const LEAD = { head: 'head-', forehead: 'forehead-', eyebrows: 'eyebrows-', eyes: 'eye-', nose: 'nose-', mouth: 'mouth-', chin: 'chin-', cheek: 'cheek-', ears: 'ear-', neck: 'neck-', torso: 'torso-', breast: 'breast-', stomach: 'stomach-', hip: 'hip-', pelvis: 'pelvis-', buttocks: 'buttocks-', hands: 'hand-', feet: 'foot-' };
const FACE = ['head', 'forehead', 'eyebrows', 'eyes', 'nose', 'mouth', 'chin', 'cheek', 'ears', 'neck'];
const WORDS = { decr: 'less', incr: 'more', circ: 'girth', dist: 'distance', trans: 'move', vert: 'height', horiz: 'width', scale: 'size' };
const label = (s) => s.split('-').map((w) => WORDS[w] ?? w).join(' ');

function detailSliders() {
  const out = [];
  for (const [section, names] of Object.entries(TARGETS)) {
    const have = new Set(names);
    const done = new Set();
    for (const name of names) {
      if (done.has(name)) continue;
      const end = ENDS.find(([lo, hi]) => name.endsWith('-' + lo) || name.endsWith('-' + hi));
      let stem = name;
      let low = null;
      let high = name;
      let tail = '';
      if (end) {
        stem = name.slice(0, name.lastIndexOf('-'));
        low = have.has(`${stem}-${end[0]}`) ? `${stem}-${end[0]}` : null;
        high = have.has(`${stem}-${end[1]}`) ? `${stem}-${end[1]}` : null;
        tail = end[1] === 'incr' ? '' : `-${end[1]}`;
        if (!high) {
          // only the low end exists: it is a slider of its own, named after itself
          high = low;
          low = null;
          tail = `-${end[0]}`;
        }
      }
      for (const f of [low, high]) if (f) done.add(f);
      const short = (stem.startsWith(LEAD[section] ?? '\0') ? stem.slice(LEAD[section].length) : stem) + tail;
      if (section === 'head' && short === 'age') low = null; // a younger head is left out: BodyForge builds adults
      out.push({
        id: `${section}.${short}`,
        group: FACE.includes(section) ? 'face' : 'body detail',
        region: section,
        label: label(short),
        min: low ? -1 : 0,
        max: 1,
        default: 0,
        low,
        high,
      });
    }
  }
  return out;
}

const DETAIL = detailSliders();
const DETAIL_BY_ID = new Map(DETAIL.map((s) => [s.id, s]));

// group, id, label, min, max, default, what it drives, help
// `ends` names the two ends of a slider; the page shows them left and right of it
const P = (group, id, lab, min, max, def, drives, help, ends) => ({ id, group, region: group, label: lab, min, max, default: def, ...drives, help, ...(ends ? { ends } : {}) });
const macro = (name) => ({ macro: name });
const shapes = (...pairs) => ({ shapes: pairs.map(([id, factor = 1]) => ({ id, factor })) });

const PLAIN = [
  P('body', 'body.sex', 'sex', 0, 1, 0.5, macro('gender'), '0 female, 1 male; values between blend the two', ['female', 'male']),
  P('body', 'body.age', 'age in years', 18, 90, 30, macro('age'), 'adults only: 18 to 90'),
  P('body', 'body.proportions', 'proportions', 0, 1, 0.5, macro('proportions'), '0 uncommon, 1 idealised'),

  P('fat', 'fat.overall', 'body fat', 0, 1, 0.5, macro('weight'), '0 underweight, 0.5 average, 1 heavy: the whole body'),
  P('fat', 'fat.belly', 'belly', -1, 1, 0, shapes(['stomach.pregnant', 0.7], ['torso.measure-waist-circ', 0.5]), 'a belly that stands out, and the waist with it'),
  P('fat', 'fat.waist', 'waist', -1, 1, 0, shapes(['torso.measure-waist-circ'])),
  P('fat', 'fat.hips', 'hips', -1, 1, 0, shapes(['torso.measure-hips-circ'])),
  P('fat', 'fat.buttocks', 'buttocks', -1, 1, 0, shapes(['buttocks.volume'])),
  P('fat', 'fat.upper_arms', 'upper arms', -1, 1, 0, shapes(['arms.upperarm-fat'])),
  P('fat', 'fat.forearms', 'forearms', -1, 1, 0, shapes(['arms.lowerarm-fat'])),
  P('fat', 'fat.thighs', 'thighs', -1, 1, 0, shapes(['legs.upperleg-fat'])),
  P('fat', 'fat.calves', 'calves', -1, 1, 0, shapes(['legs.lowerleg-fat'])),
  P('fat', 'fat.face', 'face', -1, 1, 0, shapes(['head.fat'])),
  P('fat', 'fat.cheeks', 'cheeks', -1, 1, 0, shapes(['cheek.volume'])),
  P('fat', 'fat.double_chin', 'double chin', -1, 1, 0, shapes(['neck.double'])),

  P('muscle', 'muscle.overall', 'muscle mass', 0, 1, 0.5, macro('muscle'), '0 slight, 0.5 average, 1 body builder: the whole body'),
  P('muscle', 'muscle.chest', 'chest', -1, 1, 0, shapes(['torso.muscle-pectoral'])),
  P('muscle', 'muscle.back', 'back', -1, 1, 0, shapes(['torso.muscle-dorsi'])),
  P('muscle', 'muscle.shoulders', 'shoulders', -1, 1, 0, shapes(['arms.upperarm-shoulder-muscle'])),
  P('muscle', 'muscle.upper_arms', 'upper arms', -1, 1, 0, shapes(['arms.upperarm-muscle'])),
  P('muscle', 'muscle.forearms', 'forearms', -1, 1, 0, shapes(['arms.lowerarm-muscle'])),
  P('muscle', 'muscle.abs', 'stomach tone', -1, 1, 0, shapes(['stomach.tone']), 'a toned, flat stomach; negative lets it go slack'),
  P('muscle', 'muscle.glutes', 'pelvis tone', -1, 1, 0, shapes(['pelvis.tone'])),
  P('muscle', 'muscle.thighs', 'thighs', -1, 1, 0, shapes(['legs.upperleg-muscle'])),
  P('muscle', 'muscle.calves', 'calves', -1, 1, 0, shapes(['legs.lowerleg-muscle'])),
  P('muscle', 'muscle.v_shape', 'V shape', -1, 1, 0, shapes(['torso.vshape']), 'broad shoulders over a narrow waist'),

  P('breasts', 'breasts.size', 'size', 0, 1, 0.5, macro('cupsize'), 'works on any body, male ones too; 0.5 with firmness 0.5 leaves the chest as the sex slider shapes it'),
  P('breasts', 'breasts.firmness', 'firmness', 0, 1, 0.5, macro('firmness'), 'works on any body, male ones too'),
  P('breasts', 'breasts.spacing', 'spacing', -1, 1, 0, shapes(['breast.dist'])),
  P('breasts', 'breasts.point', 'point', -1, 1, 0, shapes(['breast.point'])),
  P('breasts', 'breasts.height', 'height', -1, 1, 0, shapes(['breast.trans-up'])),
  P('breasts', 'breasts.fullness', 'upper fullness', -1, 1, 0, shapes(['breast.volume-vert-up'])),
  P('breasts', 'breasts.bust', 'bust girth', -1, 1, 0, shapes(['torso.measure-bust-circ'])),
  P('breasts', 'breasts.underbust', 'underbust girth', -1, 1, 0, shapes(['torso.measure-underbust-circ'])),

  P('shape', 'shape.shoulder_width', 'shoulder width', -1, 1, 0, shapes(['torso.measure-shoulder-dist'])),
  P('shape', 'shape.torso_length', 'torso length', -1, 1, 0, shapes(['torso.measure-napetowaist-dist'])),
  P('shape', 'shape.neck_length', 'neck length', -1, 1, 0, shapes(['neck.measure-neck-height'])),
  P('shape', 'shape.neck_girth', 'neck girth', -1, 1, 0, shapes(['neck.measure-neck-circ'])),
  P('shape', 'shape.upper_arm_length', 'upper arm length', -1, 1, 0, shapes(['arms.measure-upperarm-length'])),
  P('shape', 'shape.forearm_length', 'forearm length', -1, 1, 0, shapes(['arms.measure-lowerarm-length'])),
  P('shape', 'shape.hand_size', 'hand size', -1, 1, 0, shapes(['hands.scale'])),
  P('shape', 'shape.thigh_length', 'thigh length', -1, 1, 0, shapes(['legs.measure-upperleg-height'])),
  P('shape', 'shape.shin_length', 'shin length', -1, 1, 0, shapes(['legs.measure-lowerleg-height'])),
  P('shape', 'shape.foot_size', 'foot size', -1, 1, 0, shapes(['feet.scale'])),
  P('shape', 'shape.head_size', 'head size', -1, 1, 0, shapes(['head.scale-horiz', 0.6], ['head.scale-vert', 0.6], ['head.scale-depth', 0.6])),
];

for (const s of PLAIN) for (const d of s.shapes ?? []) if (!DETAIL_BY_ID.has(d.id)) throw new Error(`${s.id} drives ${d.id}, which is not a detail slider`);

export const SLIDERS = [...PLAIN, ...DETAIL];
export const BY_ID = new Map(SLIDERS.map((s) => [s.id, s]));
export const GROUPS = ['body', 'fat', 'muscle', 'breasts', 'shape', 'face', 'body detail'];
export const ETHNICITIES = ['african', 'asian', 'caucasian'];

/** The catalogue as the page and the MCP tool show it: a slider without its file names. */
export function describe(s) {
  return { id: s.id, group: s.group, region: s.region, label: s.label, min: s.min, max: s.max, default: s.default, ...(s.help ? { help: s.help } : {}), ...(s.ends ? { ends: s.ends } : {}), ...(s.shapes ? { drives: s.shapes.map((d) => d.id) } : {}) };
}

/** MakeHuman's age slider (0..1) for an age in years: 0.1875 is 10, 0.5 is 25, 1 is 90. */
export function ageToMacro(years) {
  return years <= 25 ? 0.1875 + ((years - 10) / 15) * 0.3125 : 0.5 + ((years - 25) / 65) * 0.5;
}

/**
 * Slider values -> what MakeHuman is given: its macro sliders and a list of shape files with weights.
 * Plain sliders add onto the detail sliders they drive; the sum is cut off at the detail slider's range.
 * Returns { macro, targets: [{ name, weight }], cut: [{ id, wanted, got }] }.
 */
export function resolveSliders(values) {
  const macroOut = {};
  const detail = new Map();
  for (const [id, v] of Object.entries(values)) {
    const s = BY_ID.get(id);
    if (!s) throw new Error(`no such slider: ${id}`);
    if (s.macro) macroOut[s.macro] = s.macro === 'age' ? ageToMacro(v) : v;
    else if (s.shapes) for (const d of s.shapes) detail.set(d.id, (detail.get(d.id) ?? 0) + v * d.factor);
    else detail.set(id, (detail.get(id) ?? 0) + v);
  }
  const targets = [];
  const cut = [];
  for (const [id, wanted] of detail) {
    const s = DETAIL_BY_ID.get(id);
    const got = Math.min(s.max, Math.max(s.min, wanted));
    if (got !== wanted) cut.push({ id, wanted: +wanted.toFixed(3), got });
    if (Math.abs(got) < 1e-4) continue;
    targets.push({ name: got > 0 ? s.high : s.low, weight: +Math.abs(got).toFixed(4) });
  }
  return { macro: macroOut, targets, cut };
}
