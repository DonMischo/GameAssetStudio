// Note rendering: one patch + one pitch -> one mono buffer. Eight engines, no samples.

import { Svf, adsr, lfoValue, softClip } from './dsp';
import { getWave } from './wavetable';
import type { Adsr, LfoSpec, Patch } from './types';
import { TAU, clamp, hashStr, makeNoise, mulberry32, peakOf } from './util';

export interface NoteOpts {
  /** Hz */ freq: number;
  /** gate length in seconds */ dur: number;
  vel?: number;
  sr?: number;
  seed?: number;
}

interface Ctx {
  sr: number;
  n: number;
  freq: number;
  gate: number;
  rng: () => number;
  /** per-sample pitch multiplier (vibrato, pitch lfo), null when static */ pm: Float32Array | null;
  fenv: Float32Array | null;
}

const DEFAULT_AMP: Adsr = { a: 0.005, d: 0.2, s: 0.8, r: 0.15 };
const RING_AMP: Adsr = { a: 0, d: 10, s: 1, r: 0.3 };
const DRUM_AMP: Adsr = { a: 0, d: 10, s: 1, r: 0.03 };
const REF_FREQ = 261.6256;
const BLOCK = 16;

function lfoList(p: Patch): LfoSpec[] {
  return !p.lfo ? [] : Array.isArray(p.lfo) ? p.lfo : [p.lfo];
}

/** sum of all LFOs aimed at a target, per sample; null when none */
function lfoArray(p: Patch, target: LfoSpec['target'], n: number, sr: number): Float32Array | null {
  const list = lfoList(p).filter((l) => l.target === target);
  if (!list.length) return null;
  const out = new Float32Array(n);
  for (const l of list) {
    const delay = l.delay ?? 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const fade = delay > 0 ? clamp((t - delay) / 0.3, 0, 1) : 1;
      out[i] += l.depth * fade * lfoValue(l.shape, t * l.rate);
    }
  }
  return out;
}

function pitchMod(p: Patch, n: number, sr: number): Float32Array | null {
  const cents = lfoArray(p, 'pitch', n, sr);
  const v = p.vibrato;
  if (!cents && !v) return null;
  const pm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let c = cents ? cents[i] : 0;
    if (v) c += v.depth * clamp((t - (v.delay ?? 0)) / 0.3, 0, 1) * Math.sin(TAU * v.rate * t);
    pm[i] = Math.pow(2, c / 1200);
  }
  return pm;
}

// ------------------------------------------------------------------ engines

function renderSub(p: Patch, c: Ctx): Float32Array {
  const specs = p.osc?.length ? p.osc : [{ wave: 'saw' }];
  interface V { ws: ReturnType<typeof getWave>; pulse: boolean; ph: number; mult: number; lvl: number; pw: number; lev: number; inc: number }
  const voices: V[] = [];
  for (const s of specs) {
    const u = Math.max(1, Math.round(s.unison ?? 1));
    const spread = s.spread ?? 18;
    for (let i = 0; i < u; i++) {
      const det = u > 1 ? (i / (u - 1) - 0.5) * spread : 0;
      voices.push({
        ws: getWave(s.wave, c.sr),
        pulse: s.wave === 'pulse',
        ph: u > 1 ? c.rng() : 0,
        mult: Math.pow(2, (s.octave ?? 0) + ((s.detune ?? 0) + det) / 1200),
        lvl: (s.level ?? 1) / Math.sqrt(u),
        pw: s.pw ?? 0.5,
        lev: 0,
        inc: 0,
      });
    }
  }
  const noiseLvl = p.noise ?? 0;
  const noise = makeNoise(c.rng, 'white');
  const pwm = lfoArray(p, 'pwm', c.n, c.sr);
  const out = new Float32Array(c.n);
  for (let i0 = 0; i0 < c.n; i0 += BLOCK) {
    const i1 = Math.min(c.n, i0 + BLOCK);
    const pm = c.pm ? c.pm[i0] : 1;
    for (const v of voices) {
      const f = c.freq * v.mult * pm;
      v.inc = f / c.sr;
      v.lev = v.ws.levelFor(f);
    }
    const pwOff = pwm ? pwm[i0] : 0;
    for (let i = i0; i < i1; i++) {
      let s = 0;
      for (const v of voices) {
        v.ph += v.inc;
        if (v.ph >= 1) v.ph -= 1;
        if (v.pulse) {
          const pw = clamp(v.pw + pwOff, 0.05, 0.95);
          let q = v.ph + pw;
          if (q >= 1) q -= 1;
          s += v.lvl * 0.7 * (v.ws.read(v.lev, v.ph) - v.ws.read(v.lev, q));
        } else s += v.lvl * v.ws.read(v.lev, v.ph);
      }
      if (noiseLvl) s += noiseLvl * noise();
      out[i] = s;
    }
  }
  return out;
}

function renderFm(p: Patch, c: Ctx): Float32Array {
  const f = p.fm ?? { ratio: 1, index: 1 };
  const out = new Float32Array(c.n);
  let pc = 0, pm1 = 0, pm2 = 0, prev = 0;
  const sus = f.sustain ?? 0;
  const fb = f.feedback ?? 0;
  const idxLfo = lfoArray(p, 'fm', c.n, c.sr);
  for (let i = 0; i < c.n; i++) {
    const t = i / c.sr;
    const fr = c.freq * (c.pm ? c.pm[i] : 1);
    pc += fr / c.sr;
    pm1 += (fr * f.ratio) / c.sr;
    pm2 += (fr * (f.ratio2 ?? 1)) / c.sr;
    if (pc >= 1) pc -= 1;
    if (pm1 >= 1) pm1 -= 1;
    if (pm2 >= 1) pm2 -= 1;
    const idx = (f.indexDecay ? f.index * (sus + (1 - sus) * Math.exp(-t / f.indexDecay)) : f.index) * (idxLfo ? Math.max(0, 1 + idxLfo[i]) : 1);
    const m2 = f.index2 ? f.index2 * Math.sin(TAU * pm2) : 0;
    const mod = Math.sin(TAU * pm1 + m2 + fb * prev);
    prev = mod;
    out[i] = Math.sin(TAU * pc + idx * mod);
  }
  return out;
}

function renderPluck(p: Patch, c: Ctx): Float32Array {
  const k = p.pluck ?? { decay: 2, damp: 0.4 };
  const b = 1 - clamp(k.damp, 0, 1) * 0.5; // loop low-pass blend, 0.5 dullest .. 1 bright
  const D = c.sr / c.freq - (1 - b);
  let N = Math.floor(D);
  let frac = D - N;
  if (frac < 0.5) { N -= 1; frac += 1; }
  N = Math.max(2, N);
  const ap = (1 - frac) / (1 + frac);
  const buf = new Float32Array(N);
  const kind = k.excite ?? 'noise';
  const noise = makeNoise(c.rng, 'white');
  let lp = 0;
  const bright = 1 - clamp(k.damp, 0, 1) * 0.85;
  for (let i = 0; i < N; i++) {
    const x = kind === 'noise' ? noise() : kind === 'saw' ? (i / N) * 2 - 1 : i < N / 2 ? 1 : -1;
    lp += bright * (x - lp);
    buf[i] = lp;
  }
  const pos = Math.round(clamp(k.pos ?? 0.2, 0.02, 0.5) * N);
  for (let i = N - 1; i >= pos; i--) buf[i] -= buf[i - pos] * 0.8;
  const g = Math.pow(0.001, 1 / (Math.max(0.02, k.decay) * c.freq));
  const out = new Float32Array(c.n);
  let idx = 0, prevX = 0, apX = 0, apY = 0;
  for (let i = 0; i < c.n; i++) {
    const x = buf[idx];
    out[i] = x;
    const lpv = b * x + (1 - b) * prevX;
    prevX = x;
    const y = ap * lpv + apX - ap * apY;
    apX = lpv;
    apY = y;
    buf[idx] = y * g;
    idx++;
    if (idx >= N) idx = 0;
  }
  return out;
}

function renderAdditive(p: Patch, c: Ctx): Float32Array {
  const a = p.additive ?? { count: 8 };
  let parts = a.partials;
  if (!parts) {
    parts = [];
    if (a.drawbars) {
      const ratios = [0.5, 1.5, 1, 2, 3, 4, 5, 6, 8];
      a.drawbars.forEach((lv, i) => lv > 0 && parts!.push({ r: ratios[i] ?? 1, a: Math.pow(10, ((lv - 8) * 3) / 20) }));
    } else {
      const cnt = a.count ?? 8;
      for (let h = 1; h <= cnt; h++) {
        if (a.odd && h % 2 === 0) continue;
        parts.push({ r: h, a: 1 / Math.pow(h, a.rolloff ?? 1), d: a.tilt ? 4 / (1 + a.tilt * h) : 0 });
      }
    }
  }
  const B = a.inharm ?? 0;
  const drift = a.drift ?? 0;
  const list = parts
    .map((pt) => {
      const r = pt.r * Math.sqrt(1 + B * pt.r * pt.r);
      return { r: r * Math.pow(2, ((c.rng() * 2 - 1) * drift) / 1200), a: pt.a, d: pt.d ?? 0, ph: 0 };
    })
    .filter((pt) => c.freq * pt.r < c.sr * 0.45);
  const out = new Float32Array(c.n);
  for (const pt of list) {
    let ph = 0;
    const dec = pt.d > 0 ? Math.exp(-1 / (pt.d * c.sr)) : 1;
    let env = pt.a;
    for (let i = 0; i < c.n; i++) {
      ph += (c.freq * pt.r * (c.pm ? c.pm[i] : 1)) / c.sr;
      if (ph >= 1) ph -= 1;
      out[i] += env * Math.sin(TAU * ph);
      env *= dec;
    }
  }
  return out;
}

const VOWELS: Record<string, [number, number, number]> = {
  a: [800, 1150, 2900], e: [400, 1600, 2700], i: [350, 1700, 2700], o: [450, 800, 2830], u: [325, 700, 2530],
};

function renderFormant(p: Patch, c: Ctx): Float32Array {
  const f = p.formant ?? { vowel: 'a' as const };
  const ws = getWave(f.wave ?? 'saw', c.sr);
  const u = Math.max(1, f.unison ?? 3);
  const ph = Array.from({ length: u }, () => c.rng());
  const mult = Array.from({ length: u }, (_, i) => Math.pow(2, (u > 1 ? (i / (u - 1) - 0.5) * (f.spread ?? 14) : 0) / 1200));
  const filters = [new Svf(c.sr), new Svf(c.sr), new Svf(c.sr)];
  const gains = [1, 0.7, 0.4];
  const shift = f.shift ?? 1;
  const q = f.q ?? 8;
  const noise = makeNoise(c.rng, 'white');
  const out = new Float32Array(c.n);
  const from = VOWELS[f.vowel];
  const to = f.morph ? VOWELS[f.morph.to] : from;
  for (let i0 = 0; i0 < c.n; i0 += BLOCK) {
    const i1 = Math.min(c.n, i0 + BLOCK);
    const t = i0 / c.sr;
    const m = f.morph ? clamp(t / Math.max(0.01, f.morph.time), 0, 1) : 0;
    for (let k = 0; k < 3; k++) filters[k].set((from[k] + (to[k] - from[k]) * m) * shift, q);
    const pm = c.pm ? c.pm[i0] : 1;
    const lev = ws.levelFor(c.freq * pm * 1.01);
    for (let i = i0; i < i1; i++) {
      let s = 0;
      for (let v = 0; v < u; v++) {
        ph[v] += (c.freq * pm * mult[v]) / c.sr;
        if (ph[v] >= 1) ph[v] -= 1;
        s += ws.read(lev, ph[v]);
      }
      s = s / Math.sqrt(u) + (f.breath ?? 0.04) * noise();
      let y = 0;
      for (let k = 0; k < 3; k++) y += gains[k] * filters[k].process(s, 'bp');
      out[i] = y * 0.35;
    }
  }
  return out;
}

function renderModal(p: Patch, c: Ctx): Float32Array {
  const m = p.modal ?? { modes: [{ r: 1, t: 1, g: 1 }] };
  const out = new Float32Array(c.n);
  const scale = m.decayScale ?? 1;
  const B = m.inharm ?? 0;
  for (const mode of m.modes) {
    const r = mode.r * Math.sqrt(1 + B * mode.r * mode.r);
    const base = c.freq * r;
    if (base > c.sr * 0.45) continue;
    const tau = (mode.t * scale * c.sr) / 6.9078;
    let ph = 0;
    for (let i = 0; i < c.n; i++) {
      const t = i / c.sr;
      const drop = m.pitchDrop ? 1 + m.pitchDrop.amount * Math.exp(-t / m.pitchDrop.time) : 1;
      ph += (base * drop * (c.pm ? c.pm[i] : 1)) / c.sr;
      if (ph >= 1) ph -= 1;
      out[i] += mode.g * Math.sin(TAU * ph) * Math.exp(-i / tau);
    }
  }
  if (m.strike) {
    const noise = makeNoise(c.rng, 'white');
    const lp = new Svf(c.sr);
    lp.set(m.strikeTone ?? 3000, 0.8);
    const len = Math.min(c.n, Math.round(0.006 * c.sr));
    for (let i = 0; i < len; i++) out[i] += m.strike * lp.process(noise(), 'lp') * (1 - i / len);
  }
  return out;
}

function renderNoise(p: Patch, c: Ctx): Float32Array {
  const s = p.noiseGen ?? { f0: 2000 };
  const noise = makeNoise(c.rng, s.color ?? 'white');
  const f = new Svf(c.sr);
  const out = new Float32Array(c.n);
  const type = s.type ?? 'lp';
  const sweep = s.sweep ?? 1;
  const curve = s.curve ?? 1;
  const f1 = s.f1 ?? s.f0;
  let ph = 0;
  for (let i0 = 0; i0 < c.n; i0 += BLOCK) {
    const i1 = Math.min(c.n, i0 + BLOCK);
    const k = Math.pow(clamp(i0 / c.sr / Math.max(0.001, sweep), 0, 1), curve);
    f.set(s.f0 * Math.pow(f1 / s.f0, k), s.q ?? 0.8);
    for (let i = i0; i < i1; i++) {
      let y = f.process(noise(), type);
      if (s.tone) {
        ph += c.freq / c.sr;
        if (ph >= 1) ph -= 1;
        y += s.tone * Math.sin(TAU * ph);
      }
      out[i] = y;
    }
  }
  return out;
}

const METAL = [263, 400, 421, 474, 587, 845];

function metalBank(c: Ctx, scale: number, n: number): Float32Array {
  const out = new Float32Array(n);
  const ph = METAL.map(() => 0);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < 6; k++) {
      ph[k] += (METAL[k] * scale) / c.sr;
      if (ph[k] >= 1) ph[k] -= 1;
      s += ph[k] < 0.5 ? 1 : -1;
    }
    out[i] = s / 6;
  }
  return out;
}

function renderDrum(p: Patch, c: Ctx): Float32Array {
  const d = p.drum ?? { kind: 'kick' as const };
  const out = new Float32Array(c.n);
  const noise = makeNoise(c.rng, 'white');
  const mult = c.freq / REF_FREQ;
  const sr = c.sr;
  const dec = (def: number) => (d.decay ?? def) / 6.9078;
  const drive = (x: number) => (d.drive ? Math.tanh(x * (1 + d.drive * 5)) / Math.tanh(1 + d.drive * 5) : x);
  const tone = d.tone ?? 0.5;
  switch (d.kind) {
    case 'kick':
    case 'tom': {
      const isTom = d.kind === 'tom';
      const f0 = (d.pitch ?? (isTom ? 120 : 52)) * mult;
      const punch = d.punch ?? (isTom ? 1.0 : 3.5);
      const tau = dec(isTom ? 0.35 : 0.45);
      let ph = 0;
      const hp = new Svf(sr);
      hp.set(2500, 0.7);
      for (let i = 0; i < c.n; i++) {
        const t = i / sr;
        ph += (f0 * (1 + punch * Math.exp(-t / 0.035))) / sr;
        let s = Math.sin(TAU * ph) * Math.exp(-t / tau);
        s += (d.click ?? 0.25) * hp.process(noise(), 'hp') * Math.exp(-t / 0.0025);
        out[i] = drive(s);
      }
      break;
    }
    case 'snare': {
      const f0 = (d.pitch ?? 190) * mult;
      const tau = dec(0.22);
      const bp = new Svf(sr), hp = new Svf(sr);
      bp.set(2800 + tone * 2500, 0.9);
      hp.set(1400, 0.7);
      let p1 = 0, p2 = 0;
      for (let i = 0; i < c.n; i++) {
        const t = i / sr;
        const f = f0 * (1 + 0.35 * Math.exp(-t / 0.018));
        p1 += f / sr; p2 += (f * 1.83) / sr;
        const body = (Math.sin(TAU * p1) + 0.5 * Math.sin(TAU * p2)) * Math.exp(-t / 0.07);
        const nz = (hp.process(noise(), 'hp') * 0.6 + bp.process(noise(), 'bp') * 0.8) * Math.exp(-t / tau);
        out[i] = drive(body * (0.9 - tone * 0.5) + nz * (0.35 + tone * 0.6));
      }
      break;
    }
    case 'clap': {
      const bp = new Svf(sr);
      bp.set(1300 + tone * 900, 1.4);
      const tau = dec(0.3);
      const bursts = [0, 0.009, 0.019, 0.031];
      for (let i = 0; i < c.n; i++) {
        const t = i / sr;
        let e = Math.exp(-Math.max(0, t - 0.031) / tau) * (t >= 0.031 ? 1 : 0);
        for (const b of bursts) if (t >= b) e += Math.exp(-(t - b) / 0.0035) * 0.8;
        out[i] = drive(bp.process(noise(), 'bp') * e);
      }
      break;
    }
    case 'hat':
    case 'openhat':
    case 'crash': {
      const scale = (d.pitch ?? 263) / 263;
      const m = metalBank(c, scale, c.n);
      const hp = new Svf(sr), hp2 = new Svf(sr);
      hp.set(6500 + tone * 3000, 0.9);
      hp2.set(5000, 0.7);
      const def = d.kind === 'hat' ? 0.06 : d.kind === 'openhat' ? 0.35 : 1.6;
      const tau = dec(def);
      for (let i = 0; i < c.n; i++) {
        const t = i / sr;
        const s = hp.process(m[i], 'hp') * 0.8 + hp2.process(noise(), 'hp') * (d.kind === 'crash' ? 0.5 : 0.15);
        out[i] = s * Math.exp(-t / tau);
      }
      break;
    }
    case 'rim': {
      let p1 = 0, p2 = 0;
      for (let i = 0; i < c.n; i++) {
        const t = i / sr;
        p1 += (1750 * mult) / sr; p2 += (480 * mult) / sr;
        out[i] = (Math.sin(TAU * p1) * 0.6 + Math.sin(TAU * p2) * 0.5 + noise() * 0.2) * Math.exp(-t / dec(0.04));
      }
      break;
    }
    case 'cowbell': {
      const bp = new Svf(sr);
      bp.set(1500, 1.2);
      let p1 = 0, p2 = 0;
      for (let i = 0; i < c.n; i++) {
        const t = i / sr;
        const sc = d.pitch ?? 1;
        p1 += (540 * mult * sc) / sr; p2 += (800 * mult * sc) / sr;
        const s = (p1 % 1 < 0.5 ? 1 : -1) + (p2 % 1 < 0.5 ? 1 : -1);
        out[i] = bp.process(s, 'bp') * Math.exp(-t / dec(0.35));
      }
      break;
    }
    case 'shaker': {
      const bp = new Svf(sr);
      bp.set(5500 + tone * 2000, 1.6);
      for (let i = 0; i < c.n; i++) {
        const t = i / sr;
        const e = Math.min(1, t / 0.012) * Math.exp(-t / dec(0.12));
        out[i] = bp.process(noise(), 'bp') * e;
      }
      break;
    }
    case 'snap': {
      const bp = new Svf(sr);
      bp.set(2400, 1.6);
      let ph = 0;
      for (let i = 0; i < c.n; i++) {
        const t = i / sr;
        ph += (1100 * mult * (1 + 0.4 * Math.exp(-t / 0.01))) / sr;
        out[i] = (bp.process(noise(), 'bp') * 0.9 + Math.sin(TAU * ph) * 0.4) * Math.exp(-t / dec(0.07));
      }
      break;
    }
  }
  return out;
}

// ------------------------------------------------------------------ pipeline

function postFilter(buf: Float32Array, p: Patch, c: Ctx): void {
  const fs = p.filter;
  if (!fs) return;
  const f = new Svf(c.sr);
  const lfo = lfoArray(p, 'cutoff', c.n, c.sr);
  const type = fs.type ?? 'lp';
  const key = (fs.keytrack ?? 0) * Math.log2(c.freq / REF_FREQ);
  for (let i0 = 0; i0 < c.n; i0 += BLOCK) {
    const i1 = Math.min(c.n, i0 + BLOCK);
    const oct = key + (fs.env ? fs.env * (c.fenv ? c.fenv[i0] : 0) : 0) + (lfo ? lfo[i0] : 0);
    f.set(fs.cutoff * Math.pow(2, oct), fs.q ?? 0.707);
    for (let i = i0; i < i1; i++) buf[i] = f.process(buf[i], type);
  }
}

function patchSeed(p: Patch, freq: number, seed: number): number {
  return (hashStr(p.id ?? p.name ?? p.engine) ^ Math.round(freq * 100) ^ (seed * 2654435761)) >>> 0;
}

/** Unity-ish raw render: engine -> filter -> amp envelope. No velocity, gain or normalization. */
function renderRaw(p: Patch, o: NoteOpts): Float32Array {
  const sr = o.sr ?? 44100;
  const amp = p.amp ?? (p.engine === 'drum' ? DRUM_AMP : p.engine === 'modal' || p.engine === 'pluck' ? RING_AMP : DEFAULT_AMP);
  const hold = p.hold ?? (p.engine === 'drum' ? (p.drum?.decay ?? 0.5) * 1.1 + 0.02 : 0);
  const gate = Math.max(o.dur, hold);
  const n = Math.max(32, Math.ceil((gate + amp.r) * sr) + 8);
  const rng = mulberry32(patchSeed(p, o.freq, o.seed ?? 0));
  const c: Ctx = {
    sr, n, freq: o.freq, gate, rng,
    pm: pitchMod(p, n, sr),
    fenv: p.fenv ? adsr(p.fenv, gate, n, sr) : null,
  };
  let buf: Float32Array;
  switch (p.engine) {
    case 'fm': buf = renderFm(p, c); break;
    case 'pluck': buf = renderPluck(p, c); break;
    case 'additive': buf = renderAdditive(p, c); break;
    case 'formant': buf = renderFormant(p, c); break;
    case 'modal': buf = renderModal(p, c); break;
    case 'noise': buf = renderNoise(p, c); break;
    case 'drum': buf = renderDrum(p, c); break;
    default: buf = renderSub(p, c);
  }
  postFilter(buf, p, c);
  const env = adsr(amp, gate, n, sr);
  const tremolo = lfoArray(p, 'amp', n, sr);
  for (let i = 0; i < n; i++) buf[i] *= env[i] * (tremolo ? Math.max(0, 1 + 0.5 * tremolo[i]) : 1);
  const fade = Math.min(n, 48);
  for (let i = 0; i < fade; i++) buf[n - 1 - i] *= i / fade;
  return buf;
}

const normCache = new WeakMap<Patch, number>();

/** Gain that brings a patch to a common loudness (peak 0.4 on a reference note). */
export function patchNorm(p: Patch): number {
  let g = normCache.get(p);
  if (g === undefined) {
    const ref = renderRaw(p, { freq: REF_FREQ, dur: 0.7, sr: 22050 });
    g = clamp(0.4 / Math.max(1e-6, peakOf(ref)), 0.02, 40);
    normCache.set(p, g);
  }
  return g;
}

export function renderNote(p: Patch, o: NoteOpts, normalize = true): Float32Array {
  const buf = renderRaw(p, o);
  const g = (normalize ? patchNorm(p) : 1) * (p.gain ?? 1) * Math.pow(o.vel ?? 0.8, 1.3);
  for (let i = 0; i < buf.length; i++) buf[i] = softClip(buf[i] * g);
  return buf;
}
