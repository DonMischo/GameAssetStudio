// Layered sound-effect synthesis: pitch sweeps, noise bursts, FM, metal, arpeggios.
// An effect is just JSON (SfxDef); makeSfx() invents new ones from a kind and a seed.

import { Svf, lfoValue } from './dsp';
import { applyFx } from './fx';
import type { SfxDef, SfxLayer, Stereo } from './types';
import { getWave } from './wavetable';
import { TAU, clamp, dbToGain, hashStr, makeNoise, mulberry32, peakOf } from './util';

export interface SfxRenderOpts {
  sr?: number;
  seed?: number;
  /** peak to normalize to, default 0.85; 0 disables */ peak?: number;
}

const METAL = [263, 400, 421, 474, 587, 845];

function renderLayer(L: SfxLayer, sr: number, rng: () => number): Float32Array {
  const n = Math.max(1, Math.ceil(L.dur * sr));
  const out = new Float32Array(n);
  const f0 = L.f0 ?? 440;
  const f1 = L.f1 ?? f0;
  const curve = L.curve ?? 1;
  const ratio = f1 / f0;
  const wave = L.wave ?? 'sine';
  const isPulse = wave === 'pulse';
  const ws = getWave(wave, sr);
  const jitterSemis = L.jitter ?? 0;
  const jitterRate = L.rate ?? 30;
  let jitterVal = 0, jitterIdx = -1;
  let ph = 0, pm = 0;
  const ph6 = METAL.map(() => 0);
  const noise = makeNoise(rng, L.color ?? 'white');
  const flt = L.filter ? new Svf(sr) : null;

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const prog = Math.pow(i / n, curve);
    let f = f0 * Math.pow(ratio, prog);
    if (L.steps && L.steps.length) f *= Math.pow(2, L.steps[Math.floor(t * (L.rate ?? 12)) % L.steps.length] / 12);
    if (jitterSemis) {
      const k = Math.floor(t * jitterRate);
      if (k !== jitterIdx) { jitterIdx = k; jitterVal = (rng() * 2 - 1) * jitterSemis; }
      f *= Math.pow(2, jitterVal / 12);
    }
    if (L.vibrato) f *= Math.pow(2, (L.vibrato.depth * Math.sin(TAU * L.vibrato.rate * t)) / 1200);
    let s = 0;
    if (flt && i % 8 === 0) {
      const fl = L.filter!;
      const k = Math.pow(i / n, fl.curve ?? 1);
      const wob = fl.lfo ? fl.lfo.depth * lfoValue(fl.lfo.shape, t * fl.lfo.rate) : 0;
      flt.set(fl.f0 * Math.pow((fl.f1 ?? fl.f0) / fl.f0, k) * Math.pow(2, wob), fl.q ?? 0.8);
    }
    switch (L.type) {
      case 'osc': {
        ph += f / sr;
        if (ph >= 1) ph -= 1;
        const lev = ws.levelFor(f);
        if (isPulse) {
          const pw = L.pw ?? 0.5;
          let q = ph + pw;
          if (q >= 1) q -= 1;
          s = 0.7 * (ws.read(lev, ph) - ws.read(lev, q));
        } else s = ws.read(lev, ph);
        break;
      }
      case 'fm': {
        const fm = L.fm ?? { ratio: 2, index: 2 };
        ph += f / sr;
        pm += (f * fm.ratio) / sr;
        if (ph >= 1) ph -= 1;
        if (pm >= 1) pm -= 1;
        const idx = fm.index + ((fm.indexEnd ?? fm.index) - fm.index) * (i / n);
        s = Math.sin(TAU * ph + idx * Math.sin(TAU * pm));
        break;
      }
      case 'metal': {
        const sc = f / 263;
        for (let k = 0; k < 6; k++) {
          ph6[k] += (METAL[k] * sc) / sr;
          if (ph6[k] >= 1) ph6[k] -= 1;
          s += ph6[k] < 0.5 ? 1 : -1;
        }
        s /= 6;
        break;
      }
      default:
        s = noise();
    }
    if (flt) s = flt.process(s, L.filter!.type);
    out[i] = s;
  }

  // amplitude envelope
  const e = L.env ?? {};
  const a = Math.max(0.0008, e.a ?? 0.002);
  const hold = e.hold ?? 0;
  const shape = e.shape ?? 'exp';
  const decay = Math.max(0.004, e.decay ?? L.dur - a - hold);
  const rel = e.r ?? 0.03;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let g: number;
    if (t < a) g = t / a;
    else if (shape === 'gate') g = clamp((L.dur - t) / rel, 0, 1);
    else if (t < a + hold) g = 1;
    else if (shape === 'lin') g = Math.max(0, 1 - (t - a - hold) / decay);
    else g = Math.exp((-(t - a - hold) * 6.9078) / decay);
    // always finish at silence
    const tail = Math.min(1, (n - 1 - i) / (0.004 * sr));
    out[i] *= g * tail * (L.level ?? 1);
  }
  if (L.tremolo) {
    for (let i = 0; i < n; i++) out[i] *= 1 - L.tremolo.depth * 0.5 * (1 - Math.sin(TAU * L.tremolo.rate * (i / sr)));
  }
  if (L.drive) {
    const g = 1 + L.drive * 10;
    for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * g) / Math.tanh(g);
  }
  if (L.crush) {
    const q = Math.pow(2, clamp(L.crush.bits, 2, 16) - 1);
    const down = Math.max(1, Math.round(L.crush.down ?? 1));
    let hld = 0;
    for (let i = 0; i < n; i++) {
      if (i % down === 0) hld = Math.round(out[i] * q) / q;
      out[i] = hld;
    }
  }
  return out;
}

/** Wrap the last `fade` seconds onto the start so the buffer loops without a click. */
export function makeLoop(st: Stereo, fade = 0.35): Stereo {
  const F = Math.min(Math.floor(fade * st.sr), Math.floor(st.l.length / 3));
  const N = st.l.length - F;
  const fold = (x: Float32Array) => {
    const o = x.slice(0, N);
    for (let i = 0; i < F; i++) {
      const w = (i / F) * (Math.PI / 2);
      o[i] = x[i] * Math.sin(w) + x[N + i] * Math.cos(w);
    }
    return o;
  };
  return { l: fold(st.l), r: fold(st.r), sr: st.sr };
}

/** Cut the silent end of a render (everything below -60 dB of the peak). */
export function trimTail(st: Stereo, minLen = 0): Stereo {
  const pk = Math.max(peakOf(st.l), peakOf(st.r), 1e-9);
  const thr = pk * 0.001;
  let last = st.l.length - 1;
  while (last > minLen && Math.abs(st.l[last]) < thr && Math.abs(st.r[last]) < thr) last--;
  const len = Math.min(st.l.length, last + 1 + 512);
  const l = st.l.slice(0, len), r = st.r.slice(0, len);
  const fade = Math.min(512, len);
  for (let i = 0; i < fade; i++) { const g = i / fade; l[len - 1 - i] *= g; r[len - 1 - i] *= g; }
  return { l, r, sr: st.sr };
}

/** Hard cut at `seconds` with a short fade so the end never clicks. */
export function cutTo(st: Stereo, seconds: number): Stereo {
  const n = Math.min(st.l.length, Math.round(seconds * st.sr));
  const l = st.l.slice(0, n), r = st.r.slice(0, n);
  const f = Math.min(n, Math.round(0.03 * st.sr));
  for (let i = 0; i < f; i++) { const g = i / f; l[n - 1 - i] *= g; r[n - 1 - i] *= g; }
  return { l, r, sr: st.sr };
}

export function renderSfx(def: SfxDef, o: SfxRenderOpts = {}): Stereo {
  const sr = o.sr ?? 44100;
  const rng = mulberry32((o.seed ?? 1) ^ hashStr(def.id ?? 'sfx'));
  let end = 0;
  for (const L of def.layers) end = Math.max(end, (L.at ?? 0) + L.dur);
  const total = Math.ceil((def.length ?? end) * sr) + 1;
  const l = new Float32Array(total), r = new Float32Array(total);
  for (const L of def.layers) {
    const buf = renderLayer(L, sr, rng);
    const start = Math.round((L.at ?? 0) * sr);
    const pan = clamp(L.pan ?? 0, -1, 1);
    const gl = Math.cos(((pan + 1) * Math.PI) / 4), gr = Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = 0; i < buf.length && start + i < total; i++) {
      l[start + i] += buf[i] * gl * 1.4142;
      r[start + i] += buf[i] * gr * 1.4142;
    }
  }
  let st = applyFx({ l, r, sr }, def.fx);
  st = def.loop ? makeLoop(st) : trimTail(st);
  if (def.maxDur && st.l.length > def.maxDur * sr) st = cutTo(st, def.maxDur);
  const peak = Math.max(peakOf(st.l), peakOf(st.r), 1e-9);
  const target = (o.peak ?? 0.85) * (def.gain ?? 1);
  if (def.rmsDb !== undefined && o.peak !== 0) {
    let e = 0;
    for (let i = 0; i < st.l.length; i++) { const m = (st.l[i] + st.r[i]) * 0.5; e += m * m; }
    const rms = Math.sqrt(e / Math.max(1, st.l.length)) || 1e-9;
    const g = Math.min(dbToGain(def.rmsDb) / rms, 0.89 / peak);
    for (let i = 0; i < st.l.length; i++) { st.l[i] *= g; st.r[i] *= g; }
  } else if (o.peak !== 0) {
    const g = target / peak;
    for (let i = 0; i < st.l.length; i++) { st.l[i] *= g; st.r[i] *= g; }
  }
  return st;
}

export function toMono(st: Stereo): Float32Array {
  const m = new Float32Array(st.l.length);
  for (let i = 0; i < m.length; i++) m[i] = (st.l[i] + st.r[i]) * 0.5;
  return m;
}

// ------------------------------------------------------------------ generators

export const SFX_KINDS = [
  'laser', 'shot', 'explosion', 'hit', 'hurt', 'pickup', 'jump', 'powerup', 'zap', 'whoosh', 'charge',
  'shield', 'heal', 'glitch', 'vent', 'step', 'click', 'tick', 'death', 'fall', 'splash', 'parry',
  'sparkle', 'hack_ok', 'hack_fail', 'hack_open', 'blip', 'alarm', 'rain', 'rail', 'thump', 'execute',
  'jingle',
  // giant machines
  'transform', 'servo', 'braam', 'roar', 'stomp', 'cannon', 'clang', 'scrape', 'horn', 'reactor', 'drone', 'riser', 'impact', 'beam',
  // derelict ship
  'airlock', 'creak', 'ping', 'comm',
  // dubstep
  'wobble', 'sub_drop', 'siren',
] as const;
export type SfxKind = (typeof SFX_KINDS)[number];

export interface MakeSfxOpts {
  /** multiplies every frequency */ pitch?: number;
  /** multiplies every duration */ length?: number;
}

const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19];

export function makeSfx(kind: SfxKind, seed = 1, opts: MakeSfxOpts = {}): SfxDef {
  const rng = mulberry32(seed * 7919 + hashStr(kind));
  const R = (a: number, b: number) => a + (b - a) * rng();
  const pick = <T>(xs: T[]): T => xs[Math.floor(rng() * xs.length)];
  let layers: SfxLayer[] = [];
  let fx: SfxDef['fx'];
  let loop = false;
  switch (kind) {
    case 'laser': {
      const d = R(0.16, 0.3);
      const f0 = R(1800, 3600);
      layers = [
        { type: 'osc', wave: 'saw', dur: d, f0, f1: R(120, 300), curve: 0.6, env: { a: 0.001, decay: d }, filter: { type: 'lp', f0: 6000, f1: 1200, q: 1.5 } },
        { type: 'osc', wave: 'square', dur: d, f0: f0 * 1.01, f1: R(120, 300), curve: 0.6, level: 0.4, env: { a: 0.001, decay: d } },
        { type: 'noise', dur: 0.03, level: 0.4, filter: { type: 'hp', f0: 4000 } },
      ];
      fx = [{ type: 'delay', time: 0.07, feedback: 0.3, mix: 0.2 }];
      break;
    }
    case 'shot':
      layers = [
        { type: 'noise', dur: 0.1, level: 1, filter: { type: 'bp', f0: R(3800, 5200), f1: 700, q: 0.9 }, env: { a: 0.001 } },
        { type: 'osc', wave: 'saw', dur: 0.14, f0: R(900, 1300), f1: 120, curve: 0.5, level: 0.55, filter: { type: 'lp', f0: 5000 } },
        { type: 'osc', dur: 0.12, f0: 170, f1: 48, curve: 0.5, level: 0.3 },
      ];
      break;
    case 'explosion':
      layers = [
        { type: 'noise', color: 'pink', dur: 1.4, level: 1, filter: { type: 'lp', f0: R(3500, 5500), f1: 90, q: 0.9, curve: 0.4 }, env: { a: 0.004, decay: 1.2 } },
        { type: 'noise', dur: 0.09, level: 0.6, filter: { type: 'hp', f0: 1500 } },
        { type: 'osc', dur: 0.9, f0: 90, f1: 24, curve: 0.5, level: 0.55, env: { decay: 0.8 } },
      ];
      fx = [{ type: 'drive', amount: 0.35, mix: 0.6 }, { type: 'reverb', size: 0.45, mix: 0.18 }];
      break;
    case 'hit':
      layers = [
        { type: 'noise', dur: 0.12, filter: { type: 'bp', f0: R(800, 1400), f1: 250, q: 1 }, env: { a: 0.001 } },
        { type: 'osc', dur: 0.14, f0: R(200, 280), f1: 60, curve: 0.5, level: 0.9 },
      ];
      break;
    case 'hurt':
      layers = [
        { type: 'osc', wave: 'saw', dur: 0.28, f0: R(340, 440), f1: R(110, 160), curve: 0.7, vibrato: { rate: 28, depth: 60 }, crush: { bits: 6, down: 2 } },
        { type: 'noise', dur: 0.08, level: 0.5, filter: { type: 'bp', f0: 1500, q: 1 } },
      ];
      break;
    case 'pickup': {
      const f0 = R(740, 990);
      layers = [
        { type: 'osc', wave: 'square', dur: 0.24, f0, steps: [0, 7], rate: 14, level: 0.8, env: { a: 0.001, hold: 0.1, decay: 0.12 }, filter: { type: 'lp', f0: 5000 } },
        { type: 'osc', dur: 0.24, f0: f0 * 2, steps: [0, 7], rate: 14, level: 0.3, env: { decay: 0.2 } },
      ];
      break;
    }
    case 'jump':
      layers = [{ type: 'osc', wave: 'square', dur: 0.2, f0: R(200, 280), f1: R(560, 760), curve: 0.7, env: { decay: 0.2 }, filter: { type: 'lp', f0: 3500 } }];
      break;
    case 'powerup': {
      const f0 = R(330, 440);
      layers = [
        { type: 'osc', wave: 'square', dur: 0.5, f0, steps: [0, 4, 7, 12, 16, 19], rate: 16, env: { a: 0.002, hold: 0.3, decay: 0.2 }, filter: { type: 'lp', f0: 5000 } },
        { type: 'osc', wave: 'saw', dur: 0.5, f0: f0 * 2.005, steps: [0, 4, 7, 12, 16, 19], rate: 16, level: 0.35, env: { hold: 0.3, decay: 0.2 }, filter: { type: 'lp', f0: 3000 } },
      ];
      fx = [{ type: 'delay', beats: 0.25, feedback: 0.35, mix: 0.25 }, { type: 'reverb', size: 0.4, mix: 0.12 }];
      break;
    }
    case 'zap':
      layers = [
        { type: 'osc', wave: 'saw', dur: 0.32, f0: R(500, 900), jitter: 14, rate: 48, drive: 0.5, env: { decay: 0.3 } },
        { type: 'noise', dur: 0.32, level: 0.8, filter: { type: 'bp', f0: 7000, f1: 900, q: 2 } },
      ];
      fx = [{ type: 'delay', time: 0.05, feedback: 0.4, mix: 0.25 }];
      break;
    case 'whoosh':
      layers = [{ type: 'noise', color: 'pink', dur: R(0.28, 0.4), filter: { type: 'bp', f0: R(600, 900), f1: R(5000, 6500), q: 1.2, curve: 0.8 }, env: { a: 0.08, decay: 0.22 } }];
      break;
    case 'charge':
      layers = [
        { type: 'osc', wave: 'saw', dur: 0.8, f0: 90, f1: 900, curve: 1.8, env: { a: 0.05, hold: 0.7, decay: 0.05 }, filter: { type: 'lp', f0: 400, f1: 6000, q: 2 }, vibrato: { rate: 9, depth: 25 } },
        { type: 'noise', dur: 0.8, level: 0.3, filter: { type: 'hp', f0: 1500, f1: 7000 }, env: { a: 0.3, hold: 0.45, decay: 0.05 } },
      ];
      break;
    case 'shield':
      layers = [
        { type: 'osc', dur: 0.7, f0: 220, level: 0.8, env: { shape: 'gate', a: 0.04, r: 0.2 } },
        { type: 'osc', wave: 'square', dur: 0.7, f0: 221.5, level: 0.25, tremolo: { rate: 9, depth: 0.8 }, env: { shape: 'gate', a: 0.04, r: 0.2 }, filter: { type: 'lp', f0: 1200 } },
        { type: 'fm', dur: 0.7, f0: 880, fm: { ratio: 1.5, index: 3, indexEnd: 0.5 }, level: 0.25, env: { decay: 0.6 } },
      ];
      fx = [{ type: 'chorus', mix: 0.4 }, { type: 'reverb', size: 0.3, mix: 0.12 }];
      break;
    case 'heal':
      layers = [
        { type: 'osc', dur: 0.7, f0: R(440, 523), steps: [0, 4, 7, 12], rate: 9, env: { a: 0.004, hold: 0.3, decay: 0.3 } },
        { type: 'osc', dur: 0.7, f0: R(880, 1046), steps: [0, 4, 7, 12], rate: 9, level: 0.3, env: { decay: 0.5 } },
      ];
      fx = [{ type: 'chorus', mix: 0.5 }, { type: 'reverb', size: 0.55, mix: 0.25 }];
      break;
    case 'glitch': {
      const n = Math.floor(R(6, 11));
      for (let i = 0; i < n; i++) {
        const noisy = rng() < 0.5;
        layers.push({
          type: noisy ? 'noise' : 'osc', wave: pick(['square', 'saw', 'digital']), at: i * R(0.025, 0.05), dur: R(0.02, 0.07),
          f0: R(100, 3000), f1: R(100, 3000), level: R(0.5, 1), pan: R(-0.7, 0.7),
          crush: { bits: Math.floor(R(3, 6)), down: Math.floor(R(2, 12)) },
          filter: noisy ? { type: 'bp', f0: R(500, 6000), q: 2 } : undefined, env: { a: 0.001 },
        });
      }
      break;
    }
    case 'vent':
      layers = [{ type: 'noise', dur: 0.9, filter: { type: 'hp', f0: 2800, f1: 2000, q: 0.9 }, tremolo: { rate: 18, depth: 0.3 }, env: { shape: 'gate', a: 0.12, r: 0.3 } }];
      break;
    case 'step':
      layers = [
        { type: 'noise', color: 'brown', dur: 0.09, filter: { type: 'lp', f0: R(700, 1100), f1: 200 }, env: { a: 0.002 } },
        { type: 'osc', dur: 0.08, f0: R(80, 110), f1: 50, level: 0.7 },
      ];
      break;
    case 'click':
      layers = [{ type: 'osc', dur: 0.02, f0: R(2200, 2800), f1: 1200, env: { a: 0.0008, decay: 0.02 } }];
      break;
    case 'tick':
      layers = [{ type: 'osc', wave: 'square', dur: 0.014, f0: R(1600, 2000), filter: { type: 'hp', f0: 900 }, env: { a: 0.0008 } }];
      break;
    case 'death':
      layers = [
        { type: 'osc', wave: 'saw', dur: 1.0, f0: R(380, 480), f1: 34, curve: 0.8, crush: { bits: 7, down: 2 }, filter: { type: 'lp', f0: 3000, f1: 200 }, env: { decay: 1.0 } },
        { type: 'noise', color: 'brown', dur: 1.0, level: 0.8, filter: { type: 'lp', f0: 2000, f1: 100 }, env: { decay: 0.9 } },
      ];
      fx = [{ type: 'reverb', size: 0.5, mix: 0.2 }];
      break;
    case 'fall':
      layers = [{ type: 'osc', dur: 1.1, f0: R(900, 1200), f1: 110, curve: 0.9, vibrato: { rate: 6, depth: 35 }, env: { a: 0.02, decay: 1.0 } }];
      break;
    case 'splash': {
      layers = [{ type: 'noise', dur: 0.55, filter: { type: 'bp', f0: 1900, f1: 450, q: 0.9 }, env: { a: 0.006, decay: 0.5 } }];
      for (let i = 0; i < 4; i++) {
        const f = R(300, 700);
        layers.push({ type: 'osc', dur: 0.07, at: R(0.04, 0.4), f0: f, f1: f * 2, level: 0.35, env: { a: 0.002 }, pan: R(-0.5, 0.5) });
      }
      fx = [{ type: 'reverb', size: 0.3, mix: 0.15 }];
      break;
    }
    case 'parry': {
      const f = R(700, 950);
      layers = [
        { type: 'metal', dur: 0.55, f0: f, filter: { type: 'hp', f0: 1500 }, env: { a: 0.001, decay: 0.5 } },
        { type: 'noise', dur: 0.04, level: 0.7, filter: { type: 'hp', f0: 3000 } },
        { type: 'osc', dur: 0.4, f0: f * 2.7, level: 0.25, env: { decay: 0.4 } },
      ];
      fx = [{ type: 'reverb', size: 0.25, mix: 0.15 }];
      break;
    }
    case 'sparkle':
      layers = [
        { type: 'osc', dur: 0.6, f0: R(1046, 1318), steps: [0, 7, 12, 19, 24], rate: 22, env: { a: 0.001, decay: 0.55 } },
        { type: 'osc', dur: 0.6, f0: R(2093, 2637), steps: [0, 7, 12, 19, 24], rate: 22, level: 0.3, env: { decay: 0.5 } },
      ];
      fx = [{ type: 'reverb', size: 0.6, mix: 0.3 }];
      break;
    case 'hack_ok':
      layers = [{ type: 'osc', wave: 'square', dur: 0.32, f0: R(440, 560), steps: [0, 4, 7, 12], rate: 18, env: { hold: 0.2, decay: 0.1 }, filter: { type: 'lp', f0: 4500 } }];
      break;
    case 'hack_fail':
      layers = [0, 0.17].map((at) => ({
        type: 'osc' as const, wave: 'saw', at, dur: 0.15, f0: R(170, 210), f1: 85, crush: { bits: 5, down: 3 }, env: { hold: 0.1, decay: 0.05 },
      }));
      break;
    case 'hack_open':
      layers = [
        { type: 'osc', dur: 0.4, f0: 300, f1: R(1600, 2200), curve: 0.7, env: { a: 0.01, hold: 0.3, decay: 0.08 }, filter: { type: 'lp', f0: 6000 } },
        { type: 'osc', wave: 'square', dur: 0.4, f0: 600, steps: [0, 5, 12], rate: 24, level: 0.3, env: { decay: 0.35 } },
      ];
      break;
    case 'blip': {
      const f = R(130, 280);
      layers = [{ type: 'osc', wave: 'square', dur: R(0.045, 0.08), f0: f, f1: f * R(0.9, 1.3), filter: { type: 'bp', f0: R(500, 1800), q: 3 }, env: { a: 0.004, decay: 0.05 } }];
      break;
    }
    case 'alarm':
      layers = [{ type: 'osc', wave: 'square', dur: 0.9, f0: 660, steps: [0, -4], rate: 4, filter: { type: 'lp', f0: 2200 }, env: { shape: 'gate', a: 0.01, r: 0.1 } }];
      break;
    case 'rain': {
      layers = [
        { type: 'noise', color: 'pink', dur: 8, level: 1, filter: { type: 'hp', f0: 600, q: 0.7 }, env: { shape: 'gate', a: 0.01, r: 0.01 } },
        { type: 'noise', color: 'white', dur: 8, level: 0.18, filter: { type: 'bp', f0: 5500, q: 0.5 }, env: { shape: 'gate', a: 0.01, r: 0.01 } },
      ];
      for (let i = 0; i < 90; i++) {
        layers.push({ type: 'noise', at: R(0, 7.9), dur: R(0.004, 0.012), level: R(0.1, 0.5), filter: { type: 'bp', f0: R(2500, 9000), q: 3 }, pan: R(-1, 1), env: { a: 0.0008 } });
      }
      loop = true;
      break;
    }
    case 'rail':
      layers = [
        { type: 'osc', wave: 'saw', dur: 0.2, f0: 90, f1: R(1200, 1700), curve: 2, env: { a: 0.002, hold: 0.1, decay: 0.08 }, filter: { type: 'lp', f0: 5000 } },
        { type: 'noise', dur: 0.5, at: 0.19, level: 1.3, filter: { type: 'bp', f0: 7000, f1: 400, q: 1.0 }, env: { a: 0.001, decay: 0.45 } },
        { type: 'osc', dur: 0.5, at: 0.19, f0: 120, f1: 30, curve: 0.5, level: 0.45, env: { decay: 0.45 } },
      ];
      fx = [{ type: 'reverb', size: 0.45, mix: 0.2 }];
      break;
    case 'thump':
      layers = [{ type: 'osc', dur: 0.32, f0: R(90, 130), f1: 34, curve: 0.5, env: { decay: 0.3 } }, { type: 'noise', dur: 0.03, level: 0.4, filter: { type: 'lp', f0: 1500 } }];
      break;
    case 'execute':
      layers = [
        { type: 'noise', dur: 0.25, filter: { type: 'bp', f0: 600, f1: 5000, q: 1.5, curve: 0.5 }, env: { a: 0.05, decay: 0.2 } },
        { type: 'metal', at: 0.2, dur: 0.6, f0: 500, filter: { type: 'hp', f0: 1200 }, level: 0.7, env: { decay: 0.55 } },
        { type: 'osc', at: 0.2, dur: 0.5, f0: 110, f1: 28, curve: 0.5, env: { decay: 0.45 } },
      ];
      fx = [{ type: 'drive', amount: 0.3, mix: 0.5 }, { type: 'reverb', size: 0.5, mix: 0.2 }];
      break;
    case 'jingle': {
      const f0 = R(262, 392);
      const steps = Array.from({ length: 10 }, () => pick(PENTA));
      layers = [
        { type: 'osc', wave: 'tri', dur: 4, f0, steps, rate: 3.2, env: { decay: 3.8 }, level: 0.8 },
        { type: 'fm', dur: 4, f0: f0 * 2, steps, rate: 3.2, fm: { ratio: 3.5, index: 1.5, indexEnd: 0.2 }, level: 0.25, env: { decay: 3.6 } },
      ];
      fx = [{ type: 'delay', beats: 0.75, feedback: 0.4, mix: 0.3 }, { type: 'reverb', size: 0.7, mix: 0.3 }];
      break;
    }
    // ------------------------------------------------------------ giant machines (Transformers, Pacific Rim)
    case 'transform': {
      layers = [];
      for (let i = 0; i < 8; i++) {
        const at = R(0, 1.3);
        layers.push(
          { type: 'metal', at, dur: R(0.18, 0.4), f0: R(160, 520), level: R(0.35, 0.8), pan: R(-0.7, 0.7), filter: { type: 'hp', f0: 700 }, env: { a: 0.001, decay: R(0.15, 0.35) } },
          { type: 'osc', at, dur: 0.14, f0: R(90, 160), f1: 50, curve: 0.5, level: 0.5, env: { decay: 0.12 } },
        );
      }
      const servo = { type: 'bp' as const, f0: R(900, 1600), q: 7 };
      layers.push(
        { type: 'osc', wave: 'saw', at: 0.05, dur: 0.8, f0: R(260, 380), f1: R(900, 1500), curve: 0.8, level: 0.45, filter: servo, vibrato: { rate: R(14, 24), depth: 60 }, env: { a: 0.05, hold: 0.55, decay: 0.2 } },
        { type: 'osc', wave: 'saw', at: 0.7, dur: 0.9, f0: R(1100, 1700), f1: R(300, 500), curve: 0.8, level: 0.4, filter: servo, vibrato: { rate: R(14, 24), depth: 60 }, env: { a: 0.05, hold: 0.65, decay: 0.2 } },
        { type: 'noise', at: 0.2, dur: 0.7, level: 0.35, filter: { type: 'bp', f0: 3200, q: 3 }, tremolo: { rate: 34, depth: 1 }, env: { shape: 'gate', a: 0.01, r: 0.05 } },
        { type: 'noise', color: 'brown', dur: 1.8, level: 0.7, filter: { type: 'lp', f0: 240 }, env: { a: 0.05, decay: 1.6 } },
      );
      fx = [{ type: 'drive', amount: 0.25, mix: 0.5 }, { type: 'reverb', size: 0.45, mix: 0.2 }];
      break;
    }
    case 'servo':
      layers = [
        { type: 'osc', wave: 'saw', dur: 0.9, f0: R(240, 380), f1: R(800, 1400), curve: 0.8, level: 0.8, filter: { type: 'bp', f0: 1200, f1: 2400, q: 8 }, vibrato: { rate: R(12, 20), depth: 70 }, env: { a: 0.05, hold: 0.6, decay: 0.25 } },
        { type: 'osc', wave: 'square', dur: 0.9, f0: R(480, 760), f1: R(1600, 2800), curve: 0.8, level: 0.2, filter: { type: 'lp', f0: 4000 }, env: { a: 0.05, hold: 0.6, decay: 0.25 } },
        { type: 'noise', dur: 0.9, level: 0.1, filter: { type: 'hp', f0: 5000 }, env: { shape: 'gate', a: 0.03, r: 0.1 } },
      ];
      fx = [{ type: 'reverb', size: 0.3, mix: 0.1 }];
      break;
    case 'braam': {
      const f = R(46, 58);
      const lp = { type: 'lp' as const, f0: 300, f1: 3200, q: 1.2, curve: 0.35 };
      const env = { a: 0.1, hold: 0.5, decay: 2.8 };
      layers = [
        { type: 'osc', wave: 'brass', dur: 3.4, f0: f, f1: f * 0.96, level: 1, filter: lp, env, vibrato: { rate: 4.5, depth: 10 } },
        { type: 'osc', wave: 'saw', dur: 3.4, f0: f * 1.005, f1: f * 0.965, level: 0.7, filter: lp, env },
        { type: 'osc', wave: 'saw', dur: 3.4, f0: f * 2.01, f1: f * 1.94, level: 0.35, filter: lp, env },
        { type: 'fm', dur: 3, f0: f * 0.5, fm: { ratio: 1, index: 5, indexEnd: 1 }, level: 0.5, env: { a: 0.05, decay: 2.8 } },
        { type: 'osc', dur: 3.4, f0: f * 0.5, level: 0.8, env },
        { type: 'noise', dur: 1.2, level: 0.25, filter: { type: 'lp', f0: 800 }, env: { a: 0.05, decay: 1 } },
      ];
      fx = [{ type: 'drive', amount: 0.55, mix: 0.7 }, { type: 'reverb', size: 0.88, mix: 0.35 }];
      break;
    }
    case 'roar': {
      const d = R(1.8, 2.6);
      const env = { a: 0.15, hold: 0.5, decay: d - 0.6 };
      layers = [
        { type: 'osc', wave: 'growl', dur: d, f0: R(95, 130), f1: R(38, 55), curve: 0.7, level: 1, vibrato: { rate: R(22, 30), depth: 140 }, drive: 0.5, filter: { type: 'bp', f0: 500, f1: 1500, q: 2.5, curve: 0.5, lfo: { rate: R(6, 9), depth: 0.8 } }, env },
        { type: 'noise', color: 'pink', dur: d, level: 0.7, filter: { type: 'bp', f0: 700, f1: 2200, q: 2, curve: 0.5 }, tremolo: { rate: R(14, 22), depth: 0.6 }, env },
        { type: 'fm', dur: d, f0: R(55, 75), f1: R(30, 40), curve: 0.7, fm: { ratio: 0.5, index: 9, indexEnd: 2 }, level: 0.6, env: { a: 0.1, decay: d - 0.2 } },
        { type: 'noise', dur: 0.15, level: 0.5, filter: { type: 'bp', f0: 3000, q: 1 }, env: { a: 0.001 } },
      ];
      fx = [{ type: 'drive', amount: 0.6, mix: 0.8 }, { type: 'reverb', size: 0.6, mix: 0.25 }];
      break;
    }
    case 'stomp':
      layers = [
        { type: 'osc', dur: 0.9, f0: R(60, 80), f1: 26, curve: 0.5, level: 1, env: { a: 0.002, decay: 0.8 } },
        { type: 'noise', color: 'brown', dur: 1.3, level: 0.9, filter: { type: 'lp', f0: 260, f1: 70, q: 0.8 }, env: { a: 0.004, decay: 1.1 } },
        { type: 'metal', dur: 0.6, f0: R(180, 300), level: 0.4, filter: { type: 'hp', f0: 900 }, env: { a: 0.001, decay: 0.5 }, pan: R(-0.3, 0.3) },
        { type: 'noise', dur: 0.05, level: 0.5, filter: { type: 'bp', f0: 2500, q: 1 }, env: { a: 0.0008 } },
      ];
      fx = [{ type: 'drive', amount: 0.2, mix: 0.4 }, { type: 'reverb', size: 0.6, mix: 0.25 }];
      break;
    case 'cannon':
      layers = [
        { type: 'osc', wave: 'saw', dur: 0.9, f0: 70, f1: R(1200, 1800), curve: 2.2, level: 0.5, filter: { type: 'lp', f0: 400, f1: 5000, curve: 2 }, env: { a: 0.05, hold: 0.8, decay: 0.05 } },
        { type: 'noise', dur: 0.9, level: 0.25, filter: { type: 'bp', f0: 500, f1: 6000, q: 3, curve: 2 }, env: { a: 0.1, hold: 0.7, decay: 0.1 } },
        { type: 'osc', at: 0.9, dur: 1.4, f0: 110, f1: 24, curve: 0.5, level: 1.1, env: { decay: 1.2 } },
        { type: 'noise', color: 'pink', at: 0.9, dur: 1.5, level: 1, filter: { type: 'lp', f0: 4500, f1: 80, q: 0.9, curve: 0.4 }, env: { a: 0.002, decay: 1.4 } },
        { type: 'metal', at: 0.9, dur: 0.5, f0: 300, level: 0.3, filter: { type: 'hp', f0: 1500 }, env: { a: 0.001, decay: 0.4 } },
      ];
      fx = [{ type: 'drive', amount: 0.4, mix: 0.6 }, { type: 'reverb', size: 0.7, mix: 0.3 }];
      break;
    case 'clang':
      layers = [
        { type: 'metal', dur: 2.4, f0: R(130, 240), level: 1, filter: { type: 'hp', f0: 500 }, env: { a: 0.001, decay: 2.2 } },
        { type: 'fm', dur: 2.4, f0: R(180, 320), fm: { ratio: 2.76, index: 4, indexEnd: 0.2 }, level: 0.6, env: { a: 0.001, decay: 2 } },
        { type: 'fm', dur: 1.8, f0: R(420, 700), fm: { ratio: 1.41, index: 3, indexEnd: 0.1 }, level: 0.35, env: { decay: 1.5 } },
        { type: 'noise', dur: 0.04, level: 0.7, filter: { type: 'hp', f0: 3000 }, env: { a: 0.0005 } },
        { type: 'osc', dur: 0.3, f0: 90, f1: 45, level: 0.5, env: { decay: 0.25 } },
      ];
      fx = [{ type: 'reverb', size: 0.7, mix: 0.3 }];
      break;
    case 'scrape': {
      const d = R(1, 1.6);
      const env = { a: 0.05, hold: d - 0.4, decay: 0.3 };
      layers = [
        { type: 'noise', dur: d, level: 1, filter: { type: 'bp', f0: R(900, 1400), f1: R(2400, 3600), q: 6, curve: 0.8 }, tremolo: { rate: R(28, 40), depth: 0.7 }, env },
        { type: 'osc', wave: 'saw', dur: d, f0: R(280, 440), f1: R(200, 520), jitter: 3, rate: 55, level: 0.3, crush: { bits: 6 }, filter: { type: 'bp', f0: 1500, q: 3 }, env },
      ];
      fx = [{ type: 'reverb', size: 0.4, mix: 0.15 }];
      break;
    }
    case 'horn': {
      const f = R(52, 72);
      const env = { a: 0.35, hold: 1.9, decay: 0.8 };
      layers = [
        { type: 'osc', wave: 'saw', dur: 3.2, f0: f, f1: f * 0.995, level: 1, filter: { type: 'lp', f0: 600, f1: 900, q: 1.5 }, env, vibrato: { rate: 5, depth: 6 } },
        { type: 'osc', wave: 'square', dur: 3.2, f0: f * 2.003, level: 0.4, filter: { type: 'lp', f0: 800 }, env },
        { type: 'osc', dur: 3.2, f0: f * 0.5, level: 0.6, env },
        { type: 'noise', color: 'pink', dur: 3.2, level: 0.08, filter: { type: 'bp', f0: 500, q: 1 }, env },
      ];
      fx = [{ type: 'reverb', size: 0.88, mix: 0.4 }];
      break;
    }
    case 'reactor': {
      const g = { shape: 'gate' as const, a: 0.01, r: 0.01 };
      layers = [
        { type: 'osc', dur: 8, f0: 40, level: 1, env: g },
        { type: 'osc', dur: 8, f0: 40.8, level: 0.9, env: g },
        { type: 'osc', wave: 'saw', dur: 8, f0: 80, level: 0.25, filter: { type: 'lp', f0: 170, q: 1.2 }, tremolo: { rate: 0.4, depth: 0.5 }, env: g },
        { type: 'noise', color: 'brown', dur: 8, level: 0.5, filter: { type: 'lp', f0: 130 }, env: g },
        { type: 'osc', dur: 8, f0: 160.5, level: 0.08, env: g },
      ];
      loop = true;
      break;
    }
    case 'drone': {
      const g = { shape: 'gate' as const, a: 0.01, r: 0.01 };
      layers = [
        { type: 'osc', wave: 'saw', dur: 10, f0: 55, level: 0.7, filter: { type: 'lp', f0: 350, q: 0.9 }, tremolo: { rate: 0.15, depth: 0.4 }, env: g },
        { type: 'osc', wave: 'saw', dur: 10, f0: 55.35, level: 0.7, filter: { type: 'lp', f0: 350, q: 0.9 }, env: g },
        { type: 'osc', wave: 'saw', dur: 10, f0: 82.4, level: 0.4, filter: { type: 'lp', f0: 300 }, env: g },
        { type: 'osc', wave: 'tri', dur: 10, f0: 110.7, level: 0.3, tremolo: { rate: 0.22, depth: 0.5 }, env: g },
        { type: 'noise', color: 'pink', dur: 10, level: 0.12, filter: { type: 'lp', f0: 500 }, env: g },
      ];
      fx = [{ type: 'chorus', mix: 0.3, rate: 0.15 }];
      loop = true;
      break;
    }
    case 'riser': {
      const env = { a: 3.4, decay: 0.2 };
      layers = [
        { type: 'noise', dur: 3.6, level: 1, filter: { type: 'bp', f0: 200, f1: 9000, q: 2.2, curve: 1.6 }, env },
        { type: 'osc', wave: 'saw', dur: 3.6, f0: 70, f1: R(700, 900), curve: 2.2, level: 0.5, filter: { type: 'lp', f0: 400, f1: 6000, curve: 2 }, env },
        { type: 'osc', wave: 'square', dur: 3.6, f0: 140, f1: R(1400, 1800), curve: 2.2, level: 0.2, tremolo: { rate: 8, depth: 0.8 }, env },
      ];
      fx = [{ type: 'reverb', size: 0.6, mix: 0.25 }];
      break;
    }
    case 'impact':
      layers = [
        { type: 'osc', dur: 2.2, f0: 70, f1: 22, curve: 0.5, level: 1.1, env: { decay: 2 } },
        { type: 'noise', color: 'pink', dur: 1.8, level: 0.9, filter: { type: 'lp', f0: 3500, f1: 60, q: 0.8, curve: 0.4 }, env: { a: 0.003, decay: 1.6 } },
        { type: 'metal', dur: 1.4, f0: R(120, 200), level: 0.35, filter: { type: 'hp', f0: 700 }, env: { decay: 1.2 } },
        { type: 'noise', dur: 0.06, level: 0.6, filter: { type: 'bp', f0: 2500, q: 1 }, env: { a: 0.0005 } },
      ];
      fx = [{ type: 'drive', amount: 0.25, mix: 0.5 }, { type: 'reverb', size: 0.85, mix: 0.4 }];
      break;
    case 'beam': {
      const d = R(1.6, 2.2);
      const env = { a: 0.15, hold: d - 0.55, decay: 0.35 };
      layers = [
        { type: 'osc', wave: 'saw', dur: d, f0: R(160, 230), f1: R(200, 280), level: 0.7, vibrato: { rate: 7, depth: 25 }, filter: { type: 'lp', f0: 1500, f1: 5000, q: 2.5 }, env },
        { type: 'fm', dur: d, f0: R(320, 460), fm: { ratio: 1.005, index: 4, indexEnd: 2 }, level: 0.4, env },
        { type: 'noise', dur: d, level: 0.25, filter: { type: 'bp', f0: 4500, q: 2 }, tremolo: { rate: 40, depth: 0.5 }, env },
        { type: 'osc', dur: d, f0: 55, level: 0.5, env },
      ];
      fx = [{ type: 'phaser', rate: 0.6, depth: 0.7, mix: 0.4 }, { type: 'reverb', size: 0.4, mix: 0.18 }];
      break;
    }
    // ------------------------------------------------------------ derelict ship: air, hull, sensors
    case 'airlock':
      layers = [
        { type: 'noise', dur: 1, level: 0.8, filter: { type: 'hp', f0: 2600, f1: 900, q: 0.7 }, env: { a: 0.02, hold: 0.3, decay: 0.6 } },
        { type: 'noise', at: 0.1, dur: 0.8, level: 0.3, filter: { type: 'bp', f0: 5500, q: 1.5 }, env: { decay: 0.7 } },
        { type: 'osc', at: 0.95, dur: 0.5, f0: R(58, 70), f1: 36, curve: 0.5, level: 1, env: { decay: 0.45 } },
        { type: 'metal', at: 0.95, dur: 0.5, f0: R(140, 200), level: 0.45, filter: { type: 'hp', f0: 900 }, env: { a: 0.001, decay: 0.4 } },
        { type: 'noise', at: 0.95, dur: 0.05, level: 0.5, filter: { type: 'bp', f0: 2000, q: 1 }, env: { a: 0.0008 } },
      ];
      fx = [{ type: 'reverb', size: 0.5, mix: 0.25 }];
      break;
    case 'creak': {
      const d = R(1.6, 2.6);
      const env = { a: 0.3, hold: d - 0.9, decay: 0.5 };
      layers = [
        { type: 'osc', wave: 'saw', dur: d, f0: R(150, 260), f1: R(95, 200), jitter: 2.5, rate: 20, level: 0.8, filter: { type: 'bp', f0: R(500, 900), f1: R(300, 600), q: 10 }, tremolo: { rate: R(7, 11), depth: 0.5 }, env },
        { type: 'noise', color: 'brown', dur: d, level: 0.25, filter: { type: 'lp', f0: 300 }, env },
        { type: 'osc', wave: 'square', dur: d, f0: R(60, 90), f1: R(45, 70), jitter: 1.5, rate: 14, level: 0.25, filter: { type: 'lp', f0: 400 }, env },
      ];
      fx = [{ type: 'reverb', size: 0.7, mix: 0.3 }];
      break;
    }
    case 'ping': {
      const f = R(900, 1300);
      layers = [
        { type: 'osc', dur: 2.6, f0: f, level: 1, env: { a: 0.003, decay: 2.3 } },
        { type: 'fm', dur: 1.6, f0: f, fm: { ratio: 2.01, index: 1.2, indexEnd: 0.05 }, level: 0.35, env: { decay: 1.3 } },
      ];
      fx = [{ type: 'delay', time: 0.46, feedback: 0.5, mix: 0.4 }, { type: 'reverb', size: 0.85, mix: 0.4 }];
      break;
    }
    case 'comm': {
      const steps = Array.from({ length: 12 }, () => pick(PENTA));
      layers = [
        { type: 'osc', dur: 1.1, f0: R(500, 700), steps, rate: 11, level: 0.8, filter: { type: 'bp', f0: 1800, q: 1.5 }, tremolo: { rate: 11, depth: 1 }, env: { shape: 'gate', a: 0.004, r: 0.03 } },
        { type: 'fm', dur: 1.1, f0: R(1000, 1400), steps, rate: 11, fm: { ratio: 3, index: 2 }, level: 0.25, tremolo: { rate: 11, depth: 1 }, env: { shape: 'gate', a: 0.004, r: 0.03 } },
        { type: 'noise', dur: 1.1, level: 0.06, filter: { type: 'hp', f0: 4000 }, env: { shape: 'gate', a: 0.004, r: 0.03 } },
      ];
      fx = [{ type: 'crush', bits: 9, down: 2, mix: 0.35 }, { type: 'delay', time: 0.17, feedback: 0.3, mix: 0.25 }, { type: 'reverb', size: 0.5, mix: 0.2 }];
      break;
    }
    // ------------------------------------------------------------ dubstep
    case 'wobble': {
      const f = R(38, 52);
      const wob = { type: 'lp' as const, f0: 150, q: 6, lfo: { rate: R(2.2, 3.6), depth: 3 } };
      const env = { a: 0.004, hold: 1.9, decay: 0.3 };
      layers = [
        { type: 'osc', wave: 'saw', dur: 2.4, f0: f, level: 1, filter: wob, env, drive: 0.5 },
        { type: 'osc', wave: 'square', dur: 2.4, f0: f * 1.004, level: 0.7, filter: wob, env },
        { type: 'osc', dur: 2.4, f0: f, level: 0.8, env },
      ];
      fx = [{ type: 'drive', amount: 0.5, mix: 0.7 }];
      break;
    }
    case 'sub_drop':
      layers = [
        { type: 'osc', dur: 1.8, f0: R(140, 180), f1: 28, curve: 0.35, level: 1.1, env: { a: 0.002, hold: 0.3, decay: 1.4 } },
        { type: 'osc', wave: 'saw', dur: 1.2, f0: R(120, 160), f1: 30, curve: 0.35, level: 0.3, filter: { type: 'lp', f0: 500, f1: 80 }, drive: 0.5, env: { decay: 1 } },
        { type: 'noise', dur: 0.08, level: 0.4, filter: { type: 'lp', f0: 2000 } },
      ];
      fx = [{ type: 'drive', amount: 0.25, mix: 0.5 }];
      break;
    case 'siren':
      layers = [
        { type: 'osc', wave: 'saw', dur: 3.2, f0: 420, vibrato: { rate: 0.8, depth: 600 }, level: 1, filter: { type: 'lp', f0: 2400, q: 1.3 }, env: { shape: 'gate', a: 0.1, r: 0.2 } },
        { type: 'osc', wave: 'square', dur: 3.2, f0: 841, vibrato: { rate: 0.8, depth: 600 }, level: 0.25, filter: { type: 'lp', f0: 3000 }, env: { shape: 'gate', a: 0.1, r: 0.2 } },
      ];
      fx = [{ type: 'drive', amount: 0.3, mix: 0.5 }, { type: 'reverb', size: 0.6, mix: 0.25 }, { type: 'delay', time: 0.22, feedback: 0.25, mix: 0.2 }];
      break;
  }
  const pitch = opts.pitch ?? 1, len = opts.length ?? 1;
  if (pitch !== 1 || len !== 1) {
    layers = layers.map((L) => ({
      ...L,
      f0: L.f0 !== undefined ? L.f0 * pitch : undefined,
      f1: L.f1 !== undefined ? L.f1 * pitch : undefined,
      dur: L.dur * len,
      at: L.at !== undefined ? L.at * len : undefined,
      env: L.env && len !== 1 ? { ...L.env, hold: L.env.hold !== undefined ? L.env.hold * len : undefined, decay: L.env.decay !== undefined ? L.env.decay * len : undefined } : L.env,
    }));
  }
  return { id: `${kind}.${seed}`, layers, fx, loop: loop || undefined };
}
