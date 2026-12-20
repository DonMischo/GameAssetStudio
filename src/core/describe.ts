// A machine-readable catalog, so an AI helper (via MCP) can discover every
// shape, pattern, power, filter and formula function without guessing.

import { LAYER_PARAMS, SHAPES, SPAWNS } from './catalog';
import type { ParamSpec } from './catalog';
import { FUNCTIONS, VARIABLES } from './expr';
import { FILTERS } from './filters';
import { POWERS } from './powers';
import { TEMPLATES } from './templates';

const p = (s: ParamSpec) => ({
  key: s.key, label: s.label, type: s.type, default: s.default,
  ...(s.min !== undefined ? { min: s.min, max: s.max } : {}),
  ...(s.options ? { options: s.options.map((o) => o.value) } : {}),
  ...(s.anim ? { animatable: true } : {}),
  ...(s.hint ? { hint: s.hint } : {}),
  ...(s.gradient ? { gradient: s.gradient } : {}),
  ...(s.group === 'dice' ? { group: 'dice' } : {}),
});

export function describeCatalog() {
  return {
    how_to: [
      'A spell is JSON: stage + layers. Layers have a shape, a spawn pattern (how many copies and where), and powers (movement/looks).',
      'Change it only with ops via apply_ops. All ops in one call are ONE undo step for the user.',
      'Any parameter marked animatable can be a number, {kind:"wave",base,amp,speed,phase,shape}, {kind:"expr",src:"sin(t*2)"} or {kind:"curve",pts:[[x,y]..],from,to,period,loop}.',
      'Refer to layers/powers/filters by id, by name, or by "#index".',
      'Fills: layer param fill = solid|stripes|dots|checker|gradient|shape|image (with fillColor, fillShape, fillCount, fillScroll). A shape can be filled with other shapes!',
      'Colors are "#rrggbb" ("#f80" also works). Params marked gradient may instead hold {kind:"gradient",stops:["#ff0000","#0000ff",...2-6 colors],by:"copy"|"time",speed:0,angle:0}: by copy spreads the colors across the copies, by time cycles them; speed = laps per second; angle = direction across a shape (fills).',
      'Randomizer: fixed layouts (ring, line, grid, sphere, spiral) have spawn params jitter, random, every, glide, chance, live (group dice). They keep the same overall shape but copies find new places; every>0 re-rolls every N seconds; live = different on every play.',
      'Timing: every layer has startAt, lasts (0 = until the end) and soften (fade in/out seconds, group time). Powers such as grow by time then use the layer own clock, so layers can run as a sequence.',
      'Trail spawn: copies show the head path a moment ago (length seconds), thinning (taper) and fading (fade); use it with orbit or spin for slashes and comets. Shockwave power grows once and fades (repeat = seconds between waves). Turbulence moves neighbours together (smoke, flames). Streams and bursts also take wind, bounce and floorY.',
      'Fills soft (a soft glow blob) and noise (scrolling clouds) have see-through edges; they work best on circles. Doc-wide: the app has a Remix button (colors, sizes and speeds nudged together).',
      'Axes: x right, y up, z toward the viewer. "wall" plane = x/y, "floor" plane = x/z. Emitter aim 90° is straight up.',
    ],
    ops: {
      addLayer: '{op,shape,spawn?,name?,params?,spawnParams?,powers?:[type|{type,params}],index?}',
      removeLayer: '{op,layer}', moveLayer: '{op,layer,to}', duplicateLayer: '{op,layer}',
      setLayer: '{op,layer,name?,visible?}', setShape: '{op,layer,shape}', setParam: '{op,layer,key,value}',
      setSpawn: '{op,layer,mode}', setSpawnParam: '{op,layer,key,value}',
      addPower: '{op,layer,type,params?,index?}', removePower: '{op,layer,power}', movePower: '{op,layer,power,to}',
      setPower: '{op,layer,power,on}', setPowerParam: '{op,layer,power,key,value}',
      addFilter: '{op,type,params?}', removeFilter: '{op,filter}', moveFilter: '{op,filter,to}', setFilter: '{op,filter,on}', setFilterParam: '{op,filter,key,value}',
      setStage: '{op,key:view|bg|bg2|loop|grid|seed,value}', setName: '{op,name}',
      addImage: '{op,data:"data:image/png;base64,...",id?} small png/jpeg/webp only; then set layer params fill:"image", fillImage:<id>',
      removeImage: '{op,id}',
      addPack: '{op,pack:{id,name,shapes?:[{id,name,polar}],powers?:[{id,name,params?,dx?,dy?,dz?,ds?,drot?}]}}',
    },
    layerParams: LAYER_PARAMS.map(p),
    shapes: Object.values(SHAPES).map((s) => ({ id: s.id, name: s.name, group: s.group, desc: s.desc, params: s.params.map(p) })),
    spawns: Object.values(SPAWNS).map((s) => ({ id: s.id, name: s.name, desc: s.desc, emitter: !!s.emitter, params: s.params.map(p) })),
    powers: Object.values(POWERS).map((s) => ({ id: s.id, name: s.name, group: s.group, desc: s.desc, params: s.params.map(p) })),
    filters: Object.values(FILTERS).map((s) => ({ id: s.id, name: s.name, desc: s.desc, params: s.params.map(p) })),
    formula: {
      variables: VARIABLES,
      functions: Object.fromEntries(Object.entries(FUNCTIONS).map(([k, v]) => [k, `${v.args} arg${v.args > 1 ? 's' : ''}: ${v.help}`])),
      constants: ['pi', 'tau', 'e'],
    },
    templates: TEMPLATES.map((t) => ({ id: t.id, name: t.name, blurb: t.blurb, view: t.view })),
  };
}
