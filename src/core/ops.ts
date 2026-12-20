// One document, one op API. The UI, undo/redo, templates and the MCP bridge
// all change the document ONLY through these named ops.

import { LAYER_PARAMS, SHAPES, SPAWNS, shapeParams, syncPackShapes } from './catalog';
import type { ParamSpec } from './catalog';
import { cleanParam, layerSpecs, newDoc, newFilter, newLayer, newPower, sanitizeDoc, uid, validAsset } from './doc';
import { FILTERS } from './filters';
import { POWERS, syncPackPowers } from './powers';
import { specDefaults } from './engine';
import { LIMITS } from './types';
import type { Doc, FilterInst, Layer, PowerInst } from './types';

export type Op = { op: string; [k: string]: any };
export type Result = { ok: true; id?: string; data?: unknown } | { ok: false; error: string };

const ok = (id?: string, data?: unknown): Result => ({ ok: true, id, data });
const fail = (error: string): Result => ({ ok: false, error });

function nearest(name: string, options: string[]): string {
  const n = name.toLowerCase();
  const hit = options.find((o) => o.toLowerCase().includes(n) || n.includes(o.toLowerCase()));
  return hit ? ` Did you mean "${hit}"?` : ` Choose one of: ${options.slice(0, 12).join(', ')}.`;
}

export class Store {
  doc: Doc;
  rev = 0;
  private past: string[] = [];
  private future: string[] = [];
  private listeners = new Set<(why: string) => void>();
  private lastGroup = '';
  private lastGroupAt = 0;
  private depth = 0;

  constructor(doc?: Doc) {
    this.doc = doc ?? newDoc();
    syncPackShapes(this.doc.packs);
    syncPackPowers(this.doc.packs);
  }

  on(fn: (why: string) => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit(why: string) { this.rev++; for (const l of this.listeners) l(why); }

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  private snapshot() { return JSON.stringify(this.doc); }
  /** Returns true if a new history entry was pushed (false when coalesced into the previous drag). */
  private pushHistory(group?: string): boolean {
    const now = Date.now();
    if (group && group === this.lastGroup && now - this.lastGroupAt < 900) { this.lastGroupAt = now; return false; }
    this.lastGroup = group ?? ''; this.lastGroupAt = now;
    this.past.push(this.snapshot());
    if (this.past.length > 120) this.past.shift();
    this.future = [];
    return true;
  }

  undo(): boolean {
    const s = this.past.pop();
    if (!s) return false;
    this.future.push(this.snapshot());
    this.restore(s);
    return true;
  }
  redo(): boolean {
    const s = this.future.pop();
    if (!s) return false;
    this.past.push(this.snapshot());
    this.restore(s);
    return true;
  }
  private restore(s: string) {
    this.doc = JSON.parse(s) as Doc;
    syncPackShapes(this.doc.packs);
    syncPackPowers(this.doc.packs);
    this.lastGroup = '';
    this.emit('undo');
  }

  /** Replace the whole document (new project, template, pasted spell code). Undoable. */
  load(raw: unknown, label = 'load'): Doc {
    this.pushHistory();
    this.doc = sanitizeDoc(raw);
    this.emit(label);
    return this.doc;
  }

  /** Apply many ops as ONE undo step. If any fails, everything is rolled back. */
  batch(ops: Op[], opts: { group?: string } = {}): Result[] {
    const before = this.snapshot();
    const hadPast = this.past.length;
    const pushed = this.pushHistory(opts.group);
    this.depth++;
    const results: Result[] = [];
    let failed = false;
    for (const o of ops) {
      const r = this.run(o);
      results.push(r);
      if (!r.ok) { failed = true; break; }
    }
    this.depth--;
    if (failed) {
      this.doc = JSON.parse(before) as Doc;
      this.past.length = hadPast;
      syncPackShapes(this.doc.packs); syncPackPowers(this.doc.packs);
    } else if (pushed && this.snapshot() === before) { this.past.pop(); this.lastGroup = ''; } // nothing changed: no undo step
    this.emit(failed ? 'rollback' : 'batch');
    return results;
  }

  dispatch(op: Op, opts: { group?: string } = {}): Result {
    const before = this.snapshot();
    const hadPast = this.past.length;
    const pushed = this.pushHistory(opts.group);
    const r = this.run(op);
    if (!r.ok) {
      this.doc = JSON.parse(before) as Doc;
      this.past.length = hadPast;
    } else if (pushed && this.snapshot() === before) { this.past.pop(); this.lastGroup = ''; } // no-op (e.g. slider released without change)
    this.emit(op.op);
    return r;
  }

  // ------------------------------------------------------------ lookups
  findLayer(ref: unknown): Layer | undefined {
    const L = this.doc.layers;
    if (typeof ref === 'number') return L[ref];
    if (typeof ref !== 'string') return undefined;
    return L.find((l) => l.id === ref) ?? L.find((l) => l.name.toLowerCase() === ref.toLowerCase()) ?? (/^#\d+$/.test(ref) ? L[+ref.slice(1)] : undefined);
  }
  findPower(layer: Layer, ref: unknown): PowerInst | undefined {
    const P = layer.powers;
    if (typeof ref === 'number') return P[ref];
    if (typeof ref !== 'string') return undefined;
    return P.find((p) => p.id === ref) ?? P.find((p) => p.type === ref) ?? (/^#\d+$/.test(ref) ? P[+ref.slice(1)] : undefined);
  }
  findFilter(ref: unknown): FilterInst | undefined {
    const F = this.doc.stage.filters;
    if (typeof ref === 'number') return F[ref];
    if (typeof ref !== 'string') return undefined;
    return F.find((f) => f.id === ref) ?? F.find((f) => f.type === ref) ?? (/^#\d+$/.test(ref) ? F[+ref.slice(1)] : undefined);
  }

  // ------------------------------------------------------------ the ops
  private run(o: Op): Result {
    const d = this.doc;
    switch (o.op) {
      case 'addLayer': {
        if (d.layers.length >= LIMITS.layers) return fail(`You can have at most ${LIMITS.layers} layers.`);
        const shape = o.shape ?? 'circle';
        if (!SHAPES[shape]) return fail(`I don't know the shape "${shape}".${nearest(String(shape), Object.keys(SHAPES))}`);
        const mode = o.spawn ?? 'one';
        if (!SPAWNS[mode]) return fail(`I don't know the spawn pattern "${mode}".${nearest(String(mode), Object.keys(SPAWNS))}`);
        const layer = newLayer(shape, mode, o.name);
        const at = typeof o.index === 'number' ? Math.max(0, Math.min(d.layers.length, o.index)) : d.layers.length;
        d.layers.splice(at, 0, layer);
        for (const [k, v] of Object.entries(o.params ?? {})) { const r = this.setLayerParam(layer, k, v); if (!r.ok) return r; }
        for (const [k, v] of Object.entries(o.spawnParams ?? {})) { const r = this.setSpawnParam(layer, k, v); if (!r.ok) return r; }
        for (const p of o.powers ?? []) {
          const r = this.run({ op: 'addPower', layer: layer.id, ...(typeof p === 'string' ? { type: p } : p) });
          if (!r.ok) return r;
        }
        return ok(layer.id);
      }
      case 'removeLayer': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        d.layers = d.layers.filter((x) => x !== l); return ok();
      }
      case 'moveLayer': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        d.layers = d.layers.filter((x) => x !== l);
        d.layers.splice(Math.max(0, Math.min(d.layers.length, +o.to || 0)), 0, l); return ok();
      }
      case 'duplicateLayer': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        if (d.layers.length >= LIMITS.layers) return fail(`You can have at most ${LIMITS.layers} layers.`);
        const c: Layer = JSON.parse(JSON.stringify(l));
        c.id = uid('L'); c.name = l.name + ' copy'; c.powers.forEach((p) => (p.id = uid('P')));
        d.layers.splice(d.layers.indexOf(l) + 1, 0, c); return ok(c.id);
      }
      case 'setLayer': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        if (typeof o.name === 'string') l.name = o.name.slice(0, 40);
        if (typeof o.visible === 'boolean') l.visible = o.visible;
        return ok();
      }
      case 'setShape': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        if (!SHAPES[o.shape]) return fail(`I don't know the shape "${o.shape}".${nearest(String(o.shape), Object.keys(SHAPES))}`);
        const keepName = l.name === SHAPES[l.shape]?.name;
        l.shape = o.shape;
        const specs = [...LAYER_PARAMS, ...shapeParams(l.shape)];
        const fresh = specDefaults(specs);
        for (const s of specs) if (l.params[s.key] !== undefined && LAYER_PARAMS.some((p) => p.key === s.key)) fresh[s.key] = l.params[s.key];
        l.params = fresh;
        if (keepName) l.name = SHAPES[l.shape].name;
        return ok();
      }
      case 'setParam': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        return this.setLayerParam(l, o.key, o.value);
      }
      case 'setSpawn': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        const sd = SPAWNS[o.mode];
        if (!sd) return fail(`I don't know the spawn pattern "${o.mode}".${nearest(String(o.mode), Object.keys(SPAWNS))}`);
        const old = l.spawn.params;
        l.spawn = { mode: sd.id, params: specDefaults(sd.params) };
        for (const s of sd.params) if (old[s.key] !== undefined && typeof old[s.key] === typeof s.default) l.spawn.params[s.key] = cleanParam(s, old[s.key]);
        return ok();
      }
      case 'setSpawnParam': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        return this.setSpawnParam(l, o.key, o.value);
      }
      case 'addPower': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        if (!POWERS[o.type]) return fail(`I don't know the power "${o.type}".${nearest(String(o.type), Object.keys(POWERS))}`);
        if (l.powers.length >= LIMITS.powers) return fail(`A layer can have at most ${LIMITS.powers} powers.`);
        const p = newPower(o.type);
        const at = typeof o.index === 'number' ? Math.max(0, Math.min(l.powers.length, o.index)) : l.powers.length;
        l.powers.splice(at, 0, p);
        for (const [k, v] of Object.entries(o.params ?? {})) { const r = this.setPowerParam(p, k, v); if (!r.ok) return r; }
        return ok(p.id);
      }
      case 'removePower': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        const p = this.findPower(l, o.power); if (!p) return fail(`That layer has no power "${o.power}".`);
        l.powers = l.powers.filter((x) => x !== p); return ok();
      }
      case 'movePower': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        const p = this.findPower(l, o.power); if (!p) return fail(`That layer has no power "${o.power}".`);
        l.powers = l.powers.filter((x) => x !== p);
        l.powers.splice(Math.max(0, Math.min(l.powers.length, +o.to || 0)), 0, p); return ok();
      }
      case 'setPower': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        const p = this.findPower(l, o.power); if (!p) return fail(`That layer has no power "${o.power}".`);
        if (typeof o.on === 'boolean') p.on = o.on; return ok();
      }
      case 'setPowerParam': {
        const l = this.findLayer(o.layer); if (!l) return fail(`There is no layer "${o.layer}".`);
        const p = this.findPower(l, o.power); if (!p) return fail(`That layer has no power "${o.power}".`);
        return this.setPowerParam(p, o.key, o.value);
      }
      case 'addFilter': {
        if (!FILTERS[o.type]) return fail(`I don't know the filter "${o.type}".${nearest(String(o.type), Object.keys(FILTERS))}`);
        if (d.stage.filters.length >= LIMITS.filters) return fail(`You can have at most ${LIMITS.filters} filters.`);
        const f = newFilter(o.type);
        d.stage.filters.push(f);
        for (const [k, v] of Object.entries(o.params ?? {})) { const r = this.setFilterParam(f, k, v); if (!r.ok) return r; }
        return ok(f.id);
      }
      case 'removeFilter': {
        const f = this.findFilter(o.filter); if (!f) return fail(`There is no filter "${o.filter}".`);
        d.stage.filters = d.stage.filters.filter((x) => x !== f); return ok();
      }
      case 'moveFilter': {
        const f = this.findFilter(o.filter); if (!f) return fail(`There is no filter "${o.filter}".`);
        d.stage.filters = d.stage.filters.filter((x) => x !== f);
        d.stage.filters.splice(Math.max(0, Math.min(d.stage.filters.length, +o.to || 0)), 0, f); return ok();
      }
      case 'setFilter': {
        const f = this.findFilter(o.filter); if (!f) return fail(`There is no filter "${o.filter}".`);
        if (typeof o.on === 'boolean') f.on = o.on; return ok();
      }
      case 'setFilterParam': {
        const f = this.findFilter(o.filter); if (!f) return fail(`There is no filter "${o.filter}".`);
        return this.setFilterParam(f, o.key, o.value);
      }
      case 'setStage': {
        const probe = sanitizeDoc({ ...d, stage: { ...d.stage, [o.key]: o.value } });
        if (!(o.key in d.stage) || o.key === 'filters') return fail(`The stage has no setting "${o.key}". Try: view, bg, bg2, loop, grid, seed.`);
        const v = (probe.stage as any)[o.key];
        if (JSON.stringify(v) !== JSON.stringify(o.value) && o.key !== 'loop' && o.key !== 'seed') return fail(`"${o.value}" is not allowed for ${o.key}.`);
        (d.stage as any)[o.key] = v; return ok();
      }
      case 'setName': d.name = String(o.name ?? '').slice(0, 60) || 'My spell'; return ok();
      case 'addPack': {
        const next = sanitizeDoc({ ...d, packs: [...d.packs, o.pack] });
        if (next.packs.length === d.packs.length) return fail('That pack was not valid. It needs an id and at least one safe formula.');
        d.packs = next.packs; syncPackShapes(d.packs); syncPackPowers(d.packs); return ok(next.packs[next.packs.length - 1].id);
      }
      case 'removePack': {
        d.packs = d.packs.filter((p) => p.id !== o.id); syncPackShapes(d.packs); syncPackPowers(d.packs); return ok();
      }
      case 'addImage': {
        if (!validAsset(o.data)) return fail('That picture is not allowed. Use a small PNG, JPEG or WebP picture you uploaded (max about 120 KB).');
        const ids = Object.keys(d.assets);
        if (ids.length >= LIMITS.assets) return fail(`A spell can hold at most ${LIMITS.assets} pictures. Remove one first.`);
        const total = Object.values(d.assets).reduce((n, v) => n + v.length, 0);
        if (total + o.data.length > LIMITS.assetsTotal) return fail('That would make the spell too big. Try a smaller picture.');
        const id = typeof o.id === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(o.id) && !d.assets[o.id] ? o.id : uid('img');
        d.assets[id] = o.data;
        return ok(id);
      }
      case 'removeImage': {
        if (!d.assets[o.id]) return fail(`There is no picture "${o.id}".`);
        delete d.assets[o.id];
        for (const l of d.layers) if (l.params.fillImage === o.id) l.params.fillImage = '';
        return ok();
      }
      case 'replaceDoc': {
        this.doc = sanitizeDoc(o.doc); return ok();
      }
      default: return fail(`I don't know the operation "${o.op}".`);
    }
  }

  private setLayerParam(l: Layer, key: string, value: unknown): Result {
    const spec = layerSpecs(l).find((s) => s.key === key);
    if (!spec) return fail(`Layer "${l.name}" has no setting "${key}". Try: ${layerSpecs(l).map((s) => s.key).join(', ')}.`);
    return this.assign(l.params, spec, value);
  }
  private setSpawnParam(l: Layer, key: string, value: unknown): Result {
    const spec = SPAWNS[l.spawn.mode].params.find((s) => s.key === key);
    if (!spec) return fail(`The "${l.spawn.mode}" pattern has no setting "${key}". Try: ${SPAWNS[l.spawn.mode].params.map((s) => s.key).join(', ') || '(none)'}.`);
    return this.assign(l.spawn.params, spec, value);
  }
  private setPowerParam(p: PowerInst, key: string, value: unknown): Result {
    const spec = POWERS[p.type].params.find((s) => s.key === key);
    if (!spec) return fail(`Power "${p.type}" has no setting "${key}". Try: ${POWERS[p.type].params.map((s) => s.key).join(', ')}.`);
    return this.assign(p.params, spec, value);
  }
  private setFilterParam(f: FilterInst, key: string, value: unknown): Result {
    const spec = FILTERS[f.type].params.find((s) => s.key === key);
    if (!spec) return fail(`Filter "${f.type}" has no setting "${key}". Try: ${FILTERS[f.type].params.map((s) => s.key).join(', ')}.`);
    return this.assign(f.params, spec, value);
  }
  private assign(bag: Record<string, any>, spec: ParamSpec, value: unknown): Result {
    const v = cleanParam(spec, value);
    // cleanParam silently falls back to the default; make bad input visible to callers.
    if (v === spec.default && JSON.stringify(value) !== JSON.stringify(spec.default) && !(typeof value === 'number' && (spec.type === 'num' || spec.type === 'int'))) {
      return fail(`"${JSON.stringify(value)}" is not a valid value for "${spec.key}" (${spec.type}${spec.options ? ': ' + spec.options.map((o) => o.value).join(' | ') : ''}).`);
    }
    bag[spec.key] = v;
    return ok();
  }
}
