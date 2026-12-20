// Catalog of everything a kid can pick: shapes, spawn patterns.
// Powers and filters live in their own files. All of them register through
// the same ParamSpec description, so the UI, the MCP server and the
// validator are generated from one source of truth.

import { compile } from './expr';
import type { Pack, ParamValue } from './types';

export interface ParamSpec {
  key: string;
  label: string;
  type: 'num' | 'int' | 'color' | 'select' | 'bool' | 'text';
  default: ParamValue;
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: string }[];
  /** numeric params with anim:true can become waves / formulas / drawn curves */
  anim?: boolean;
  hint?: string;
  unit?: string;
  /** only show when another param has one of these values */
  showIf?: { key: string; in: string[] };
  /** UI group; 'dice' params are tucked into a collapsible 🎲 section */
  group?: 'dice' | 'time';
  /** color params only: may also hold a gradient. 'layer' = spread over copies / time, 'fill' = across the shape */
  gradient?: 'layer' | 'fill';
}

export const num = (key: string, label: string, def: number, min: number, max: number, step = 0.01, extra: Partial<ParamSpec> = {}): ParamSpec =>
  ({ key, label, type: 'num', default: def, min, max, step, anim: true, ...extra });
export const int = (key: string, label: string, def: number, min: number, max: number, extra: Partial<ParamSpec> = {}): ParamSpec =>
  ({ key, label, type: 'int', default: def, min, max, step: 1, ...extra });
export const color = (key: string, label: string, def: string, extra: Partial<ParamSpec> = {}): ParamSpec =>
  ({ key, label, type: 'color', default: def, ...extra });
export const select = (key: string, label: string, def: string, options: [string, string][], extra: Partial<ParamSpec> = {}): ParamSpec =>
  ({ key, label, type: 'select', default: def, options: options.map(([value, label]) => ({ value, label })), ...extra });
export const bool = (key: string, label: string, def: boolean, extra: Partial<ParamSpec> = {}): ParamSpec =>
  ({ key, label, type: 'bool', default: def, ...extra });
export const text = (key: string, label: string, def: string, extra: Partial<ParamSpec> = {}): ParamSpec =>
  ({ key, label, type: 'text', default: def, ...extra });

// ------------------------------------------------------------------ shapes

export interface ShapeDef {
  id: string;
  name: string;
  icon: string;
  group: '2d' | 'solid' | 'math';
  desc: string;
  params: ParamSpec[];
}

export const SHAPES: Record<string, ShapeDef> = Object.create(null);
const addShape = (s: ShapeDef) => { SHAPES[s.id] = s; };

addShape({ id: 'circle', name: 'Circle', icon: '⚪', group: '2d', desc: 'A perfect round dot.', params: [] });
addShape({ id: 'square', name: 'Square', icon: '🟦', group: '2d', desc: 'Four equal sides.', params: [] });
addShape({ id: 'triangle', name: 'Triangle', icon: '🔺', group: '2d', desc: 'Three corners.', params: [] });
addShape({ id: 'polygon', name: 'Polygon', icon: '⬢', group: '2d', desc: 'As many sides as you like.', params: [int('sides', 'Sides', 6, 3, 16)] });
addShape({ id: 'star', name: 'Star', icon: '⭐', group: '2d', desc: 'Pointy and sparkly.', params: [int('points', 'Points', 5, 3, 12), num('inner', 'Pointiness', 0.45, 0.1, 0.9, 0.01, { anim: false })] });
addShape({ id: 'spark', name: 'Spark', icon: '✨', group: '2d', desc: 'A four-point twinkle.', params: [num('inner', 'Pointiness', 0.18, 0.05, 0.6, 0.01, { anim: false })] });
addShape({ id: 'heart', name: 'Heart', icon: '❤️', group: '2d', desc: 'Show some love.', params: [] });
addShape({ id: 'ring', name: 'Ring', icon: '⭕', group: '2d', desc: 'A circle with a hole.', params: [num('hole', 'Hole size', 0.7, 0.1, 0.95, 0.01, { anim: false })] });
addShape({ id: 'drop', name: 'Drop', icon: '💧', group: '2d', desc: 'A teardrop.', params: [] });
addShape({ id: 'bolt', name: 'Bolt', icon: '⚡', group: '2d', desc: 'Zap!', params: [] });
addShape({ id: 'moon', name: 'Moon', icon: '🌙', group: '2d', desc: 'A crescent.', params: [num('bite', 'Bite', 0.55, 0.1, 0.9, 0.01, { anim: false })] });
addShape({ id: 'cross', name: 'Plus', icon: '➕', group: '2d', desc: 'A plus sign.', params: [] });
addShape({ id: 'arrow', name: 'Arrow', icon: '➡️', group: '2d', desc: 'Points the way.', params: [] });
addShape({
  id: 'flower', name: 'Flower', icon: '🌸', group: 'math', desc: 'Petals from a sine wave.',
  params: [int('petals', 'Petals', 6, 2, 16), num('depth', 'Petal depth', 0.35, 0, 0.8, 0.01, { anim: false })],
});
addShape({
  id: 'math', name: 'Math shape', icon: 'ƒ', group: 'math',
  desc: 'Draw ANY shape with a formula! r is the distance from the center at angle a.',
  params: [text('formula', 'r = …', '0.6 + 0.4*sin(5*a)', { hint: 'Use a (angle, 0 to 2π). Try: 0.5 + 0.5*abs(sin(3*a))' })],
});
addShape({ id: 'sphere', name: 'Sphere', icon: '🔮', group: 'solid', desc: 'A ball.', params: [] });
addShape({ id: 'cube', name: 'Cube', icon: '🧊', group: 'solid', desc: 'A box.', params: [] });
addShape({ id: 'cone', name: 'Cone', icon: '🔻', group: 'solid', desc: 'Pointy 3D.', params: [] });
addShape({ id: 'cylinder', name: 'Cylinder', icon: '🥫', group: 'solid', desc: 'A can.', params: [] });
addShape({ id: 'torus', name: 'Donut', icon: '🍩', group: 'solid', desc: 'A 3D ring.', params: [] });
addShape({ id: 'gem', name: 'Gem', icon: '💎', group: 'solid', desc: 'A faceted diamond.', params: [] });
addShape({ id: 'pyramid', name: 'Pyramid', icon: '🔺', group: 'solid', desc: 'Four sides and a point.', params: [] });
addShape({ id: 'capsule', name: 'Capsule', icon: '💊', group: 'solid', desc: 'A pill. Stretch it into a beam!', params: [] });
addShape({ id: 'tube', name: 'Tube', icon: '⭕', group: 'solid', desc: 'A hollow pipe. Great for tunnels.', params: [] });
addShape({ id: 'knot', name: 'Knot', icon: '🪢', group: 'solid', desc: 'A twisty tangled ring.', params: [] });
addShape({ id: 'crystal', name: 'Crystal', icon: '🔮', group: 'solid', desc: 'A long sharp shard. Points up.', params: [] });
addShape({ id: 'dome', name: 'Dome', icon: '🛡', group: 'solid', desc: 'Half a ball sitting on the floor. A shield!', params: [] });
addShape({ id: 'funnel', name: 'Funnel', icon: '🌪', group: 'solid', desc: 'A hollow cone, wide on top. A tornado skin.', params: [] });
addShape({ id: 'plane', name: 'Plane', icon: '🟫', group: 'solid', desc: 'A flat square lying on the floor. Make it big!', params: [] });
addShape({ id: 'disc', name: 'Disc', icon: '💿', group: 'solid', desc: 'A flat circle lying on the floor.', params: [] });

/** Shapes that can be used as the little tiles inside another shape. */
export const FILL_SHAPES = ['star', 'circle', 'heart', 'spark', 'square', 'triangle', 'drop', 'flower', 'ring', 'polygon', 'moon', 'cross'];

/** Params every layer has, regardless of shape. */
export const LAYER_PARAMS: ParamSpec[] = [
  num('size', 'Size', 1, 0.02, 8, 0.01),
  color('color', 'Color', '#ffd23f', { gradient: 'layer' }),
  num('opacity', 'See-through', 1, 0, 1, 0.01),
  select('look', 'Look', 'glow', [
    ['glow', '✨ Glow'], ['flat', '🎨 Flat'], ['solid', '🧱 Solid'], ['toon', '🖍 Cartoon'], ['wire', '🕸 Wire'],
  ]),
  num('intensity', 'Glow power', 1.0, 0.2, 5, 0.01, { showIf: { key: 'look', in: ['glow'] } }),
  select('fill', 'Fill', 'solid', [
    ['solid', '🟨 Plain'], ['stripes', '🍬 Stripes'], ['dots', '⚫ Dots'], ['checker', '🏁 Checks'],
    ['gradient', '🌈 Fade'], ['shape', '🔷 Shapes'], ['image', '🖼 Picture'],
    ['soft', '🫧 Soft glow'], ['noise', '☁ Clouds'],
  ], { hint: 'Fill the shape with a pattern, other shapes, or your own picture', showIf: { key: 'look', in: ['glow', 'flat', 'solid', 'toon'] } }),
  color('fillColor', 'Fill color', '#ff3d6e', { gradient: 'fill', showIf: { key: 'fill', in: ['stripes', 'dots', 'checker', 'gradient', 'shape', 'soft', 'noise'] } }),
  select('fillShape', 'Fill with', 'star', FILL_SHAPES.map((s) => [s, s] as [string, string]), { showIf: { key: 'fill', in: ['shape'] } }),
  int('fillCount', 'How many tiles', 4, 1, 16, { showIf: { key: 'fill', in: ['stripes', 'dots', 'checker', 'shape', 'noise'] } }),
  num('fillScroll', 'Slide the fill', 0, -2, 2, 0.01, { hint: 'laps per second', showIf: { key: 'fill', in: ['stripes', 'dots', 'checker', 'shape', 'image', 'gradient', 'noise'] } }),
  text('fillImage', 'Picture', '', { showIf: { key: 'fill', in: ['image'] } }),
  num('thickness', 'Thickness', 0.0, 0, 1, 0.01, { anim: false, hint: '0 is flat like paper' }),
  bool('face', 'Always face the camera', true),
  num('x', 'Move left / right', 0, -10, 10, 0.01),
  num('y', 'Move up / down', 0, -10, 10, 0.01),
  num('z', 'Move near / far', 0, -10, 10, 0.01),
  num('turn', 'Turn', 0, -360, 360, 1, { unit: '°' }),
  num('startAt', 'Starts at', 0, 0, 30, 0.05, { anim: false, unit: 's', group: 'time', hint: 'Seconds after the spell begins' }),
  num('lasts', 'Lasts', 0, 0, 30, 0.05, { anim: false, unit: 's', group: 'time', hint: '0 = until the end' }),
  num('soften', 'Fade in & out', 0, 0, 3, 0.05, { anim: false, unit: 's', group: 'time', hint: 'Seconds to appear and to disappear' }),
];

export function shapeParams(shape: string): ParamSpec[] {
  return SHAPES[shape]?.params ?? [];
}

// ------------------------------------------------------------------ spawn patterns

export interface SpawnDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  emitter?: boolean;
  params: ParamSpec[];
}

/** The randomizer: the same overall look, but copies find new places. All off by default. */
const DICE: ParamSpec[] = [
  num('jitter', 'Wobble', 0, 0, 2, 0.01, { anim: false, group: 'dice', hint: 'Nudge every copy a little in a random direction' }),
  num('random', 'Random spots', 0, 0, 1, 0.01, { anim: false, group: 'dice', hint: 'How many copies jump to a random spot in the same shape (0 = neat, 1 = all)' }),
  num('every', 'New spots every', 0, 0, 20, 0.1, { anim: false, group: 'dice', unit: 's', hint: 'Every few seconds the copies move to new places. 0 = never. Tip: make the loop length a multiple of this' }),
  num('glide', 'Glide', 0.6, 0, 1, 0.01, { anim: false, group: 'dice', hint: 'How much of that time is spent gliding to the new places (0 = jump)' }),
  num('chance', 'Chance to show', 1, 0, 1, 0.01, { anim: false, group: 'dice', hint: 'The chance that each copy shows up. Lower it and some copies are missing, and it changes every time they move' }),
  bool('live', 'Different every time', false, { group: 'dice', hint: 'Never plays the same way twice' }),
];

const PLANE = select('plane', 'Lies on', 'wall', [['wall', '🖼 the wall'], ['floor', '🟫 the floor']]);

export const SPAWNS: Record<string, SpawnDef> = Object.create(null);
const addSpawn = (s: SpawnDef) => { SPAWNS[s.id] = s; };

addSpawn({ id: 'one', name: 'Just one', icon: '1️⃣', desc: 'A single shape.', params: [] });
addSpawn({ id: 'ring', name: 'Ring', icon: '🔆', desc: 'Copies around a circle.', params: [int('count', 'How many', 12, 2, 400), num('radius', 'Radius', 2, 0, 10), PLANE, ...DICE] });
addSpawn({ id: 'line', name: 'Line', icon: '〰️', desc: 'Copies in a row.', params: [int('count', 'How many', 9, 2, 400), num('length', 'Length', 6, 0.1, 20), PLANE, ...DICE] });
addSpawn({ id: 'grid', name: 'Grid', icon: '▦', desc: 'Rows and columns.', params: [int('count', 'How many', 36, 4, 900), num('spacing', 'Gap', 0.9, 0.1, 4), PLANE, ...DICE] });
addSpawn({ id: 'sphere', name: 'Ball', icon: '🌐', desc: 'Copies spread over a ball (great in 3D).', params: [int('count', 'How many', 120, 4, 1500), num('radius', 'Radius', 2.2, 0, 10), ...DICE] });
const STRANDS = int('strands', 'Strands', 2, 1, 6, { hint: 'How many ribbons twist together' });
addSpawn({ id: 'helix', name: 'Helix', icon: '🧬', desc: 'A spring in 3D. Try 2 strands for DNA!', params: [int('count', 'How many', 120, 4, 1500), num('radius', 'Radius', 1.5, 0.05, 10), num('height', 'Height', 5, 0.1, 16), num('turns', 'Turns', 3, 0.25, 16), STRANDS, ...DICE] });
addSpawn({ id: 'tornado', name: 'Tornado', icon: '🌪', desc: 'A funnel: narrow at the bottom, wide on top.', params: [int('count', 'How many', 400, 4, 1500), num('radius', 'Radius at the top', 2.6, 0.1, 10), num('height', 'Height', 5, 0.1, 16), num('turns', 'Turns', 5, 0.25, 16), num('tip', 'Narrow at the bottom', 0.1, 0, 1, 0.01, { anim: false }), int('strands', 'Strands', 4, 1, 6, { hint: 'How many ribbons twist together' }), ...DICE] });
addSpawn({ id: 'trail', name: 'Trail', icon: '☄️', desc: 'A tail that follows the head through time. Great for slashes and comets.', params: [
  int('count', 'How many', 40, 4, 400),
  num('length', 'Tail length', 0.6, 0.05, 4, 0.01, { unit: 's', anim: false, hint: 'How many seconds of the path the tail shows' }),
  num('taper', 'Thin out', 0.8, 0, 1, 0.01, { anim: false, hint: 'The tail gets smaller toward the end' }),
  num('fade', 'Fade out', 0.8, 0, 1, 0.01, { anim: false, hint: 'The tail gets fainter toward the end' }),
] });
addSpawn({ id: 'spiral', name: 'Spiral', icon: '🌀', desc: 'A growing spiral.', params: [int('count', 'How many', 80, 4, 800), num('radius', 'Radius', 3, 0.1, 12), num('turns', 'Turns', 3, 0.25, 12), PLANE, ...DICE] });
addSpawn({ id: 'burst', name: 'Burst', icon: '💥', desc: 'Everything shoots out at once.', emitter: true, params: emitterParams(1, 40) });
addSpawn({ id: 'stream', name: 'Stream', icon: '🌊', desc: 'A steady flow of particles.', emitter: true, params: emitterParams(0, 60) });

function emitterParams(burst: number, count: number): ParamSpec[] {
  const out: ParamSpec[] = [
    int('count', 'How many', count, 2, 1500),
    num('lifetime', 'Lives for', 1.6, 0.1, 10, 0.05, { unit: 's', anim: false }),
    num('speed', 'Speed', 3, 0, 20, 0.05, { anim: false }),
    num('spread', 'Spread', 45, 0, 180, 1, { unit: '°', anim: false }),
    num('angle', 'Aim', 90, -180, 180, 1, { unit: '°', anim: false, hint: '90 is straight up' }),
    num('gravity', 'Gravity', 2, -10, 20, 0.05, { anim: false }),
    num('drag', 'Air drag', 0.4, 0, 8, 0.05, { anim: false }),
    num('wind', 'Wind', 0, -10, 10, 0.05, { anim: false, hint: 'Pushes sideways. Negative is left' }),
    num('bounce', 'Floor bounce', 0, 0, 0.95, 0.01, { anim: false, hint: '0 = no floor. Higher bounces higher' }),
    num('floorY', 'Floor height', -2, -8, 8, 0.05, { anim: false, hint: 'Where the floor is (when bounce is on)' }),
    num('wild', 'Wildness', 0.5, 0, 1, 0.01, { anim: false, hint: 'How different each particle is' }),
    num('area', 'Start area', 0, 0, 5, 0.05, { anim: false }),
  ];
  if (burst) out.push(num('rest', 'Pause between', 0.4, 0, 8, 0.05, { unit: 's', anim: false }));
  return out;
}

// ------------------------------------------------------------------ outlines (pure geometry)

export type Pt = [number, number];
export interface Outline { outer: Pt[]; holes?: Pt[][] }

const TAU = Math.PI * 2;
const poly = (n: number, r = 0.5, rot = Math.PI / 2): Pt[] =>
  Array.from({ length: n }, (_, i) => [Math.cos(rot + (i / n) * TAU) * r, Math.sin(rot + (i / n) * TAU) * r] as Pt);
const starPts = (points: number, inner: number): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? 0.5 : 0.5 * inner;
    const a = Math.PI / 2 + (i / (points * 2)) * TAU;
    out.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return out;
};

export function polarOutline(src: string, detail = 96): Pt[] {
  const c = compile(src, ['a']);
  const pts: Pt[] = [];
  let maxR = 1e-6;
  const rs: number[] = [];
  for (let i = 0; i < detail; i++) {
    const a = (i / detail) * TAU;
    const r = Math.max(0, Math.min(8, c.fn({ a })));
    rs.push(r);
    maxR = Math.max(maxR, r);
  }
  for (let i = 0; i < detail; i++) {
    const a = (i / detail) * TAU;
    const r = (rs[i] / maxR) * 0.5;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

const customShapes = new Map<string, { polar: string }>();

export function outlineFor(shape: string, p: Record<string, ParamValue>): Outline | null {
  const n = (k: string, d: number) => (typeof p[k] === 'number' ? (p[k] as number) : d);
  switch (shape) {
    case 'circle': return { outer: poly(48, 0.5, 0) };
    case 'square': return { outer: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] };
    case 'triangle': return { outer: poly(3, 0.55) };
    case 'polygon': return { outer: poly(Math.round(n('sides', 6)), 0.5) };
    case 'star': return { outer: starPts(Math.round(n('points', 5)), n('inner', 0.45)) };
    case 'spark': return { outer: starPts(4, n('inner', 0.18)) };
    case 'ring': return { outer: poly(48, 0.5, 0), holes: [poly(48, 0.5 * n('hole', 0.7), 0).reverse()] };
    case 'heart': {
      const pts: Pt[] = [];
      for (let i = 0; i < 64; i++) {
        const t = (i / 64) * TAU;
        pts.push([(16 * Math.sin(t) ** 3) / 34, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 1.5) / 34]);
      }
      return { outer: pts };
    }
    case 'drop': return { outer: dropPts() };
    case 'bolt': return { outer: [[0.1, 0.55], [-0.35, -0.05], [-0.02, -0.05], [-0.12, -0.55], [0.36, 0.1], [0.04, 0.1], [0.28, 0.55]].map(([x, y]) => [x * 0.9, y * 0.9] as Pt) };
    case 'moon': {
      const b = n('bite', 0.55);
      const pts: Pt[] = [];
      const steps = 40;
      for (let i = 0; i <= steps; i++) {
        const a = -Math.PI / 2 + (i / steps) * Math.PI;
        pts.push([Math.cos(a) * 0.5, Math.sin(a) * 0.5]);
      }
      for (let i = 0; i <= steps; i++) {
        const a = Math.PI / 2 - (i / steps) * Math.PI;
        pts.push([Math.cos(a) * 0.5 * b, Math.sin(a) * 0.5]);
      }
      return { outer: pts.reverse() };
    }
    case 'cross': {
      const a = 0.17, b = 0.5;
      return { outer: [[-a, b], [a, b], [a, a], [b, a], [b, -a], [a, -a], [a, -b], [-a, -b], [-a, -a], [-b, -a], [-b, a], [-a, a]] };
    }
    case 'arrow': return { outer: [[-0.5, 0.15], [0.05, 0.15], [0.05, 0.4], [0.5, 0], [0.05, -0.4], [0.05, -0.15], [-0.5, -0.15]] };
    case 'flower': {
      const k = Math.round(n('petals', 6)), d = n('depth', 0.35);
      const pts: Pt[] = [];
      for (let i = 0; i < 120; i++) {
        const a = (i / 120) * TAU;
        const r = 0.5 * (1 - d + d * Math.abs(Math.cos((k * a) / 2)) * 1.0) ;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      return { outer: pts };
    }
    case 'math': {
      const src = typeof p.formula === 'string' ? p.formula : '1';
      return { outer: polarOutline(src) };
    }
    default: {
      const c = customShapes.get(shape);
      if (c) return { outer: polarOutline(c.polar) };
      return null;
    }
  }
}

function dropPts(): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < 64; i++) {
    const t = (i / 64) * TAU;
    // classic teardrop: x = sin t * sin^m(t/2)
    const x = Math.sin(t) * Math.sin(t / 2) * 0.5;
    const y = Math.cos(t) * 0.5;
    pts.push([x, y]);
  }
  return pts;
}

export function isSolid(shape: string): boolean {
  return SHAPES[shape]?.group === 'solid';
}

// ------------------------------------------------------------------ packs (extensions)

const packShapeIds = new Set<string>();

/** Extension packs are pure data: formulas only. They register through the same catalog. */
export function syncPackShapes(packs: Pack[]): void {
  for (const id of packShapeIds) { delete SHAPES[id]; customShapes.delete(id); }
  packShapeIds.clear();
  for (const pk of packs) {
    for (const s of pk.shapes ?? []) {
      const id = `${pk.id}.${s.id}`;
      customShapes.set(id, { polar: s.polar });
      SHAPES[id] = { id, name: s.name, icon: s.icon ?? '🧩', group: 'math', desc: `From the ${pk.name} pack`, params: [] };
      packShapeIds.add(id);
    }
  }
}
