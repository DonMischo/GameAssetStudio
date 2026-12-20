// Parameter controls generated from ParamSpec. Every number can become a
// wave, a formula, or a hand-drawn curve: the "make it move" ladder.

import { curveToFormula, describeAnim, evalAnim, isAnim, waveToFormula } from '../core/anim';
import type { ParamSpec } from '../core/catalog';
import { compile, FUNCTIONS, VARIABLES } from '../core/expr';
import { firstColor, GRADIENT_MAX, GRADIENT_MIN, isGradient, normalizeHex, shiftHue } from '../core/color';
import type { Anim, Gradient, ParamValue, WaveShape } from '../core/types';
import { tr } from '../i18n';
import { h } from './dom';

/** Variables and functions offered as one-tap chips in the formula editor. */
export const FORMULA_CHIPS = ['t', 'i', 'u', 'n', 'sin(', 'cos(', 'abs(', 'noise(', 'tau', 'pi'];

export interface Ctx {
  /** commit a new value. live=true while a slider is being dragged */
  set(key: string, value: ParamValue, live: boolean): void;
  showMath(): boolean;
  loopLen(): number;
}

const fmt = (x: number, step = 0.01) => {
  const d = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  return (Math.round(x * 10 ** d) / 10 ** d).toString();
};

export function paramRow(spec: ParamSpec, value: ParamValue, ctx: Ctx): HTMLElement {
  switch (spec.type) {
    case 'num':
    case 'int': return numRow(spec, value, ctx);
    case 'color': return colorRow(spec, value, ctx);
    case 'select': return selectRow(spec, String(value), ctx);
    case 'bool': return boolRow(spec, !!value, ctx);
    case 'text': return textRow(spec, String(value), ctx);
  }
}

// ------------------------------------------------------------------ numbers

function numRow(spec: ParamSpec, value: ParamValue, ctx: Ctx): HTMLElement {
  const min = spec.min ?? 0, max = spec.max ?? 1, step = spec.step ?? 0.01;
  const row = h('div.prow');
  const animated = isAnim(value) && typeof value !== 'number';
  const head = h('div.plabel', null, h('span', { title: spec.hint ? tr(spec.hint) : '' }, tr(spec.label)));

  if (!animated) {
    const num = typeof value === 'number' ? value : Number(spec.default);
    const out = h('input.pnum', { type: 'number', min, max, step, value: fmt(num, step) });
    const range = h('input.prange', { type: 'range', min, max, step, value: num, 'aria-label': tr(spec.label) });
    const paint = () => { const p = ((+range.value - min) / (max - min || 1)) * 100; range.style.setProperty('--p', p + '%'); };
    paint();
    range.addEventListener('input', () => { const v = +range.value; out.value = fmt(v, step); paint(); ctx.set(spec.key, v, true); });
    range.addEventListener('change', () => ctx.set(spec.key, +range.value, false));
    out.addEventListener('change', () => {
      const v = Math.min(max, Math.max(min, parseFloat(out.value) || 0));
      range.value = String(v); out.value = fmt(v, step); paint(); ctx.set(spec.key, v, false);
    });
    head.append(out, spec.unit ? h('span.unit', null, spec.unit) : '');
    if (spec.anim) {
      head.append(h('button.wavebtn', {
        title: tr('Make it move: wave, formula, or draw it!'),
        onclick: () => ctx.set(spec.key, { kind: 'wave', base: num, amp: (max - min) * 0.1, speed: 0.5, phase: 0, shape: 'sin' }, false),
      }, '∿'));
    }
    row.append(head, range);
    return row;
  }

  // animated: show the editor
  const a = value as Exclude<Anim, number>;
  const icon = a.kind === 'wave' ? tr('∿ Wave') : a.kind === 'expr' ? tr('ƒ Formula') : tr('✎ Drawn');
  head.append(
    h('span.chip.on', null, icon),
    h('button.wavebtn.off', {
      title: tr('Back to a plain number'),
      onclick: () => ctx.set(spec.key, a.kind === 'wave' ? a.base : a.kind === 'curve' ? a.from : evalAnim(a, { t: 0, i: 0, n: 1, u: 0 }), false),
    }, '✕'),
  );
  row.append(head);
  const tabs = h('div.seg.mini', null,
    (['wave', 'expr', 'curve'] as const).map((k) =>
      h('button' + (a.kind === k ? '.on' : ''), {
        onclick: () => {
          if (k === a.kind) return;
          const cur = evalAnim(a, { t: 0, i: 0, n: 1, u: 0 });
          if (k === 'wave') ctx.set(spec.key, { kind: 'wave', base: cur, amp: (max - min) * 0.1, speed: 0.5, phase: 0, shape: 'sin' }, false);
          else if (k === 'expr') ctx.set(spec.key, { kind: 'expr', src: a.kind === 'wave' ? waveToFormula(a) : a.kind === 'curve' ? curveToFormula(a).src : String(cur) }, false);
          else ctx.set(spec.key, defaultCurve(spec), false);
        },
      }, k === 'wave' ? tr('∿ Wave') : k === 'expr' ? tr('ƒ Formula') : tr('✎ Draw'))),
  );
  row.append(tabs);
  if (a.kind === 'wave') row.append(waveEditor(spec, a, ctx));
  else if (a.kind === 'expr') row.append(exprEditor(spec, a, ctx));
  else row.append(curveEditor(spec, a, ctx));
  if (ctx.showMath()) row.append(h('div.math', null, '= ', describeAnim(a)));
  return row;
}

function defaultCurve(spec: ParamSpec): Anim {
  const min = spec.min ?? 0, max = spec.max ?? 1;
  const pts: [number, number][] = [];
  for (let i = 0; i <= 24; i++) { const x = i / 24; pts.push([x, 0.5 - 0.4 * Math.sin(x * Math.PI * 2)]); }
  return { kind: 'curve', pts, from: min + (max - min) * 0.1, to: min + (max - min) * 0.9, period: 2, loop: true };
}

const SHAPE_ICONS: [WaveShape, string][] = [['sin', '∿'], ['tri', '⩘'], ['saw', '⟋'], ['square', '⊓'], ['bounce', '⌒']];

function waveEditor(spec: ParamSpec, a: Extract<Anim, { kind: 'wave' }>, ctx: Ctx): HTMLElement {
  const min = spec.min ?? 0, max = spec.max ?? 1, span = max - min;
  const cur = { ...a };
  const plot = h('canvas.plot', { width: 280, height: 64 });
  const redraw = () => drawPlot(plot, (t) => evalAnim(cur, { t }), 2 / Math.max(0.05, cur.speed), min, max);
  const mini = (label: string, key: 'base' | 'amp' | 'speed' | 'phase', lo: number, hi: number, st: number, unit = '') => {
    const out = h('span.mval', null, fmt(cur[key], st) + unit);
    const r = h('input.prange', { type: 'range', min: lo, max: hi, step: st, value: cur[key], 'aria-label': label });
    const paint = () => r.style.setProperty('--p', ((+r.value - lo) / (hi - lo || 1)) * 100 + '%');
    paint();
    r.addEventListener('input', () => { (cur as any)[key] = +r.value; out.textContent = fmt(+r.value, st) + unit; paint(); redraw(); ctx.set(spec.key, { ...cur }, true); });
    r.addEventListener('change', () => ctx.set(spec.key, { ...cur }, false));
    return h('label.mini', null, h('span', null, label), r, out);
  };
  const shapes = h('div.seg.mini', null, SHAPE_ICONS.map(([s, ic]) =>
    h('button' + (cur.shape === s ? '.on' : ''), { title: s, onclick: () => ctx.set(spec.key, { ...cur, shape: s }, false) }, ic)));
  const box = h('div.ed', null, plot, shapes,
    mini(tr('Middle'), 'base', min, max, spec.step ?? 0.01),
    mini(tr('Swing'), 'amp', 0, Math.max(span, 0.01), spec.step ?? 0.01),
    mini(tr('Speed'), 'speed', 0.05, 6, 0.05, '/s'),
    mini(tr('Start'), 'phase', 0, 1, 0.01));
  requestAnimationFrame(redraw);
  return box;
}

function exprEditor(spec: ParamSpec, a: Extract<Anim, { kind: 'expr' }>, ctx: Ctx): HTMLElement {
  const min = spec.min ?? 0, max = spec.max ?? 1;
  const plot = h('canvas.plot', { width: 280, height: 64 });
  const msg = h('div.err');
  const input = h('input.code', { type: 'text', value: a.src, spellcheck: false, 'aria-label': tr('Formula') });
  const check = () => {
    const c = compile(input.value);
    msg.textContent = c.ok ? '' : '🙈 ' + c.error;
    input.classList.toggle('bad', !c.ok);
    if (c.ok) drawPlot(plot, (t) => c.fn({ t, i: 0, n: 1, u: 0, age: t, life: 0, r1: 0.5, r2: 0.5, r3: 0.5, x: 0, y: 0, z: 0 }), Math.max(2, ctx.loopLen() || 4), min, max);
    return c.ok;
  };
  input.addEventListener('input', () => { if (check()) ctx.set(spec.key, { kind: 'expr', src: input.value }, true); });
  input.addEventListener('change', () => { if (check()) ctx.set(spec.key, { kind: 'expr', src: input.value }, false); });
  const vars = h('div.chips', null, FORMULA_CHIPS.map((v) =>
    h('button.chip', { title: tr(v in VARIABLES ? VARIABLES[v] : FUNCTIONS[v.replace('(', '')]?.help ?? ''), onclick: () => {
      const s = input.selectionStart ?? input.value.length;
      input.value = input.value.slice(0, s) + v + input.value.slice(input.selectionEnd ?? s);
      input.focus(); input.setSelectionRange(s + v.length, s + v.length); input.dispatchEvent(new Event('input'));
    } }, v)));
  const box = h('div.ed', null, input, msg, plot, vars);
  requestAnimationFrame(check);
  return box;
}

function curveEditor(spec: ParamSpec, a: Extract<Anim, { kind: 'curve' }>, ctx: Ctx): HTMLElement {
  const W = 280, H = 110;
  const cvs = h('canvas.pad', { width: W, height: H, title: tr('Draw with your mouse or finger!') });
  const g = cvs.getContext('2d')!;
  let cur = a;
  let drawing: [number, number][] | null = null;
  const paint = () => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.04)'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,0.1)'; g.lineWidth = 1;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo((W * i) / 4, 0); g.lineTo((W * i) / 4, H); g.stroke(); g.beginPath(); g.moveTo(0, (H * i) / 4); g.lineTo(W, (H * i) / 4); g.stroke(); }
    const pts = drawing ?? cur.pts;
    g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round';
    const grad = g.createLinearGradient(0, 0, W, 0); grad.addColorStop(0, '#7df9ff'); grad.addColorStop(1, '#ff6ec7');
    g.strokeStyle = grad; g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * W, (1 - y) * H) : g.moveTo(x * W, (1 - y) * H)));
    g.stroke();
    if (!drawing && !pts.length) { g.fillStyle = '#aaa'; g.fillText(tr('draw here ✎'), 10, 20); }
  };
  const pos = (e: PointerEvent): [number, number] => {
    const r = cvs.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))];
  };
  cvs.addEventListener('pointerdown', (e: PointerEvent) => { cvs.setPointerCapture(e.pointerId); drawing = [pos(e)]; paint(); });
  cvs.addEventListener('pointermove', (e: PointerEvent) => {
    if (!drawing) return;
    const p = pos(e);
    // only move forward in time; going back erases what was ahead of the pen
    while (drawing.length > 1 && drawing[drawing.length - 1][0] >= p[0]) drawing.pop();
    drawing.push(p);
    paint();
  });
  const finish = () => {
    if (!drawing) return;
    const pts = smooth(drawing);
    drawing = null;
    if (pts.length >= 2) { cur = { ...cur, pts }; ctx.set(spec.key, cur, false); } else paint();
  };
  cvs.addEventListener('pointerup', finish);
  cvs.addEventListener('pointercancel', finish);

  const min = spec.min ?? 0, max = spec.max ?? 1, st = spec.step ?? 0.01;
  const nb = (label: string, v: number, onv: (x: number) => void, lo: number, hi: number, s: number) => {
    const i = h('input.pnum', { type: 'number', min: lo, max: hi, step: s, value: fmt(v, s), 'aria-label': label });
    i.addEventListener('change', () => onv(Math.min(hi, Math.max(lo, parseFloat(i.value) || 0))));
    return h('label.mini', null, h('span', null, label), i);
  };
  const reveal = curveToFormula(cur, 3);
  const box = h('div.ed', null, cvs,
    h('div.row2', null,
      nb(tr('Top ='), cur.to, (x) => ctx.set(spec.key, { ...cur, to: x }, false), min - (max - min), max + (max - min), st),
      nb(tr('Bottom ='), cur.from, (x) => ctx.set(spec.key, { ...cur, from: x }, false), min - (max - min), max + (max - min), st)),
    h('div.row2', null,
      nb(tr('Takes (s)'), cur.period, (x) => ctx.set(spec.key, { ...cur, period: Math.max(0.1, x) }, false), 0.1, 60, 0.1),
      h('label.mini', null, h('input', { type: 'checkbox', checked: cur.loop, onchange: (e: Event) => ctx.set(spec.key, { ...cur, loop: (e.target as HTMLInputElement).checked }, false) }), ' ' + tr('repeat'))),
    h('details.reveal', null,
      h('summary', null, tr('🔍 Reveal the math')),
      h('div.math', null, tr('Your drawing is roughly:')),
      h('code', null, reveal.src),
      h('button.chip', { onclick: () => ctx.set(spec.key, { kind: 'expr', src: reveal.src }, false) }, tr('Turn into a formula'))),
  );
  paint();
  return box;
}

/** Light smoothing + resample to ≤48 points so drawings feel like smooth motion. */
function smooth(raw: [number, number][]): [number, number][] {
  if (raw.length < 2) return raw;
  const N = Math.min(48, Math.max(8, raw.length));
  const out: [number, number][] = [];
  const x0 = raw[0][0], x1 = raw[raw.length - 1][0];
  const span = Math.max(0.05, x1 - x0);
  const at = (x: number) => {
    let lo = 0;
    while (lo < raw.length - 2 && raw[lo + 1][0] < x) lo++;
    const [ax, ay] = raw[lo], [bx, by] = raw[lo + 1];
    const t = bx === ax ? 0 : (x - ax) / (bx - ax);
    return ay + (by - ay) * Math.min(1, Math.max(0, t));
  };
  for (let i = 0; i < N; i++) out.push([x0 + (span * i) / (N - 1), at(x0 + (span * i) / (N - 1))]);
  // pad to 0..1 so the curve covers the whole period
  if (out[0][0] > 0.001) out.unshift([0, out[0][1]]);
  if (out[out.length - 1][0] < 0.999) out.push([1, out[out.length - 1][1]]);
  // 3-tap blur twice
  for (let pass = 0; pass < 2; pass++) for (let i = 1; i < out.length - 1; i++) out[i][1] = (out[i - 1][1] + 2 * out[i][1] + out[i + 1][1]) / 4;
  return out;
}

export function drawPlot(cvs: HTMLCanvasElement, f: (t: number) => number, span: number, lo: number, hi: number) {
  const g = cvs.getContext('2d');
  if (!g) return;
  const W = cvs.width, H = cvs.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,0.04)'; g.fillRect(0, 0, W, H);
  const vals: number[] = [];
  for (let i = 0; i <= 96; i++) vals.push(f((i / 96) * span));
  let a = Math.min(lo, ...vals), b = Math.max(hi, ...vals);
  if (b - a < 1e-6) { a -= 1; b += 1; }
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  const y0 = H - ((0 - a) / (b - a)) * H;
  if (y0 > 0 && y0 < H) { g.beginPath(); g.moveTo(0, y0); g.lineTo(W, y0); g.stroke(); }
  g.lineWidth = 2.5; g.lineJoin = 'round';
  const grad = g.createLinearGradient(0, 0, W, 0); grad.addColorStop(0, '#7df9ff'); grad.addColorStop(1, '#ff6ec7');
  g.strokeStyle = grad; g.beginPath();
  vals.forEach((v, i) => { const x = (i / 96) * W, y = H - ((v - a) / (b - a)) * (H - 6) - 3; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.stroke();
}

// ------------------------------------------------------------------ other types

const SWATCHES = ['#ffd23f', '#ff3d6e', '#7df9ff', '#9d7bff', '#5dffa0', '#ff8a3d', '#ffffff', '#ff6ec7'];

/** A small text box for typing a color code like #ff8800 (also accepts #f80 or ff8800). */
function hexField(initial: string, label: string, on: (hex: string, live: boolean) => void) {
  const input = h('input.hexf', { type: 'text', value: initial, maxLength: 9, spellcheck: false, placeholder: '#rrggbb', title: tr('Type a color like #ff8800'), 'aria-label': label });
  let good = initial;
  input.addEventListener('input', () => {
    const n = normalizeHex(input.value);
    input.classList.toggle('bad', !n);
    if (n) { good = n; on(n, true); }
  });
  input.addEventListener('change', () => {
    const n = normalizeHex(input.value);
    input.value = n ?? good; // a typo goes back to the last good color
    input.classList.remove('bad');
    if (n) { good = n; on(n, false); }
  });
  return { el: input, set(hex: string) { good = hex; input.value = hex; input.classList.remove('bad'); } };
}

function colorRow(spec: ParamSpec, value: ParamValue, ctx: Ctx): HTMLElement {
  const grad = isGradient(value) ? value : null;
  const label = tr(spec.label);
  const plain = firstColor(value);

  /** 🎨 Color | 🌈 Gradient switch (only for params that may hold a gradient) */
  const modes = !spec.gradient ? false : h('div.seg.mini.modes', null,
    h('button' + (grad ? '' : '.on'), { onclick: () => { if (grad) ctx.set(spec.key, normalizeHex(grad.stops[0]) ?? plain, false); } }, tr('🎨 Color')),
    h('button' + (grad ? '.on' : ''), { onclick: () => { if (!grad) ctx.set(spec.key, { kind: 'gradient', stops: [plain, shiftHue(plain, 70)], by: 'copy', speed: 0, angle: 0 }, false); } }, tr('🌈 Gradient')));

  if (!grad) {
    const input = h('input.pcolor', { type: 'color', value: plain, 'aria-label': label });
    const hx = hexField(plain, label, (c, live) => { input.value = c; ctx.set(spec.key, c, live); });
    input.addEventListener('input', () => { hx.set(input.value); ctx.set(spec.key, input.value, true); });
    input.addEventListener('change', () => ctx.set(spec.key, input.value, false));
    return h('div.prow.color', null,
      h('div.plabel', null, h('span', null, label), hx.el, input),
      h('div.swatches', null, SWATCHES.map((c) => h('button.sw', { style: { background: c }, title: c, 'aria-label': c, onclick: () => { input.value = c; hx.set(c); ctx.set(spec.key, c, false); } }))),
      modes);
  }

  // ---- gradient editor
  const cur: Gradient = { ...grad, stops: [...grad.stops] };
  const emit = (live: boolean) => ctx.set(spec.key, { ...cur, stops: [...cur.stops] }, live);
  const css = () => 'linear-gradient(90deg, ' + [...cur.stops, ...(cur.speed !== 0 || cur.by === 'time' ? [cur.stops[0]] : [])].join(', ') + ')';
  const bar = h('div.gradbar', { style: { background: css() }, title: tr('The colors blend from the first to the last') });
  const stopRows = cur.stops.map((c, i) => {
    const pick = h('input.pcolor', { type: 'color', value: c, 'aria-label': label + ' ' + (i + 1) });
    const hx = hexField(c, label + ' ' + (i + 1), (n, live) => { cur.stops[i] = n; pick.value = n; bar.style.background = css(); emit(live); });
    pick.addEventListener('input', () => { cur.stops[i] = pick.value; hx.set(pick.value); bar.style.background = css(); emit(true); });
    pick.addEventListener('change', () => emit(false));
    return h('div.gstop', null, pick, hx.el,
      h('button.icon-btn.s.danger', { disabled: cur.stops.length <= GRADIENT_MIN, title: tr('Remove this color'), onclick: () => { cur.stops.splice(i, 1); emit(false); } }, '✕'));
  });
  const slider = (name: string, v: number, lo: number, hi: number, st: number, unit: string, set: (x: number) => void) => {
    const out = h('span.mval', null, fmt(v, st) + unit);
    const r = h('input.prange', { type: 'range', min: lo, max: hi, step: st, value: v, 'aria-label': name });
    const paint = () => r.style.setProperty('--p', ((+r.value - lo) / (hi - lo || 1)) * 100 + '%');
    paint();
    r.addEventListener('input', () => { set(+r.value); out.textContent = fmt(+r.value, st) + unit; paint(); bar.style.background = css(); emit(true); });
    r.addEventListener('change', () => emit(false));
    return h('label.mini', null, h('span', null, name), r, out);
  };
  const extras: any[] = [];
  if (spec.gradient === 'layer') {
    extras.push(
      h('div.seg.mini', null,
        h('button' + (cur.by === 'copy' ? '.on' : ''), { onclick: () => { cur.by = 'copy'; emit(false); } }, tr('↔ Across the copies')),
        h('button' + (cur.by === 'time' ? '.on' : ''), { onclick: () => { cur.by = 'time'; if (cur.speed === 0) cur.speed = 0.25; emit(false); } }, tr('⏱ Over time'))),
      slider(tr('Drift'), cur.speed, -2, 2, 0.05, '/s', (x) => { cur.speed = x; }));
  } else {
    extras.push(slider(tr('Direction'), cur.angle, -180, 180, 5, '°', (x) => { cur.angle = x; }));
  }
  return h('div.prow.color.grad', null,
    h('div.plabel', null, h('span', null, label)),
    bar,
    h('div.gstops', null, stopRows),
    h('button.btn.add-stop', { disabled: cur.stops.length >= GRADIENT_MAX, onclick: () => { cur.stops.push(shiftHue(cur.stops[cur.stops.length - 1], 50)); emit(false); } }, tr('＋ Add a color')),
    ...extras,
    modes);
}

function selectRow(spec: ParamSpec, value: string, ctx: Ctx): HTMLElement {
  const opts = spec.options ?? [];
  return h('div.prow', null,
    h('div.plabel', null, h('span', null, tr(spec.label))),
    h('div.seg' + (opts.length > 4 ? '.wrap' : ''), null, opts.map((o) =>
      h('button' + (o.value === value ? '.on' : ''), { onclick: () => ctx.set(spec.key, o.value, false) }, tr(o.label)))));
}

function boolRow(spec: ParamSpec, value: boolean, ctx: Ctx): HTMLElement {
  const id = 'b' + Math.random().toString(36).slice(2, 7);
  return h('div.prow.bool', null,
    h('label', { htmlFor: id }, tr(spec.label)),
    h('input.switch', { type: 'checkbox', id, checked: value, onchange: (e: Event) => ctx.set(spec.key, (e.target as HTMLInputElement).checked, false) }));
}

function textRow(spec: ParamSpec, value: string, ctx: Ctx): HTMLElement {
  const input = h('input.code', { type: 'text', value, spellcheck: false, placeholder: spec.hint ? tr(spec.hint) : '', 'aria-label': tr(spec.label) });
  const msg = h('div.err');
  const check = () => {
    const isFormula = spec.key === 'formula' || /^f[xyzsrh]$/.test(spec.key);
    if (!isFormula || !input.value.trim()) { msg.textContent = ''; input.classList.remove('bad'); return true; }
    const c = compile(input.value, spec.key === 'formula' ? ['a'] : []);
    msg.textContent = c.ok ? '' : '🙈 ' + c.error;
    input.classList.toggle('bad', !c.ok);
    return c.ok;
  };
  input.addEventListener('input', () => { if (check()) ctx.set(spec.key, input.value, true); });
  input.addEventListener('change', () => { if (check()) ctx.set(spec.key, input.value, false); });
  return h('div.prow', null, h('div.plabel', { title: spec.hint ? tr(spec.hint) : '' }, h('span', null, tr(spec.label))), input, msg);
}
