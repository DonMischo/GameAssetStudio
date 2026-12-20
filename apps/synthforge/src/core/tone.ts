// Fixed-frequency tones: "give me 40 Hz". No notes, no envelope shapes beyond a short fade;
// the frequency in Hz is the contract. Useful as sub-bass layers, reactor hum, test tones and drones.

import { applyFx } from './fx';
import { makeLoop } from './sfx';
import type { FxSpec, Stereo } from './types';
import { getWave } from './wavetable';
import { TAU, clamp, hashStr, makeNoise, mulberry32, peakOf } from './util';

export interface ToneSpec {
  /** frequency in Hz, 1..20000 */ hz: number;
  /** glide to this frequency over the whole tone */ hz2?: number;
  /** wavetable name ("sine" default, "tri", "square", "saw", ...) or "noise" */ wave?: string;
  level?: number;
  /** start phase 0..1 */ phase?: number;
  /** add a second copy this many Hz higher: the two beat against each other (slow pulsing) */ beat?: number;
}

export interface ToneDef {
  id?: string;
  tones: ToneSpec[];
  /** seconds, default 5 */ dur?: number;
  /** fade in and out in seconds, default 0.02 (0 with loop) */ fade?: number;
  /** make the result repeat without a click */ loop?: boolean;
  /** 0..1 soft saturation: adds harmonics so very low tones can be heard on small speakers */ sat?: number;
  /** slow amplitude swell: rate in Hz, depth 0..1 */ am?: { rate: number; depth: number };
  fx?: FxSpec[];
}

export interface ToneRenderOpts {
  sr?: number;
  /** peak to normalize to, default 0.85; 0 keeps the raw level */ peak?: number;
}

export const TONE_WAVES = ['sine', 'tri', 'square', 'saw', 'sub', 'soft_saw', 'noise'] as const;

export function renderTone(def: ToneDef, o: ToneRenderOpts = {}): Stereo {
  const sr = o.sr ?? 44100;
  if (!def.tones?.length) throw new Error('a tone needs at least one entry in "tones"');
  for (const t of def.tones) {
    if (!(t.hz >= 1 && t.hz <= 20000)) throw new Error(`frequency ${t.hz} Hz is outside 1..20000`);
  }
  let dur = clamp(def.dur ?? 5, 0.05, 600);
  const first = def.tones[0];
  // a loop of a pure tone is seamless when it holds a whole number of cycles
  if (def.loop && def.tones.length === 1 && !first.hz2 && !first.beat) dur = Math.max(1, Math.round(dur * first.hz)) / first.hz;
  const n = Math.max(2, Math.round(dur * sr));
  const out = new Float32Array(n);
  const rng = mulberry32(hashStr(def.id ?? 'tone'));

  for (const t of def.tones) {
    const lvl = t.level ?? 1;
    const wave = t.wave ?? 'sine';
    const copies = t.beat ? [0, t.beat] : [0];
    for (const off of copies) {
      const noise = wave === 'noise' ? makeNoise(rng, 'pink') : null;
      const ws = !noise && wave !== 'sine' ? getWave(wave, sr) : null;
      const f1 = t.hz2 ?? t.hz;
      let ph = t.phase ?? 0;
      for (let i = 0; i < n; i++) {
        const f = (t.hz * Math.pow(f1 / t.hz, i / n) + off) ;
        ph += f / sr;
        ph -= Math.floor(ph);
        let s: number;
        if (noise) s = noise() * 0.5;
        else if (ws) s = ws.read(ws.levelFor(f), ph);
        else s = Math.sin(TAU * ph);
        out[i] += s * lvl * (copies.length > 1 ? 0.5 : 1);
      }
    }
  }

  if (def.am) {
    const d = clamp(def.am.depth, 0, 1);
    for (let i = 0; i < n; i++) out[i] *= 1 - d * 0.5 * (1 - Math.sin(TAU * def.am.rate * (i / sr)));
  }
  const sat = clamp(def.sat ?? 0, 0, 1);
  if (sat > 0) {
    const g = 1 + sat * 7;
    const norm = 1 / Math.tanh(g);
    // gentle asymmetry gives even harmonics too, which is what makes a 40 Hz sine audible as a 80 Hz overtone
    for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * g + 0.15 * sat * out[i] * out[i]) * norm;
  }
  const fade = def.loop ? 0 : Math.min(def.fade ?? 0.02, dur / 2);
  const f = Math.round(fade * sr);
  for (let i = 0; i < f; i++) { const g = i / f; out[i] *= g; out[n - 1 - i] *= g; }

  let st: Stereo = { l: out, r: out.slice(), sr };
  if (def.fx?.length) st = applyFx(st, def.fx);
  if (def.loop && (def.tones.length > 1 || first.hz2 || first.beat || def.fx?.length)) st = makeLoop(st, Math.min(0.5, dur / 4));
  if (o.peak !== 0) {
    const peak = Math.max(peakOf(st.l), peakOf(st.r), 1e-9);
    const g = (o.peak ?? 0.85) / peak;
    for (let i = 0; i < st.l.length; i++) { st.l[i] *= g; st.r[i] *= g; }
  }
  return st;
}

/** Shorthand parser for the CLI and the UI: "40", "40+80+120", "40sine+80tri". */
export function parseToneList(text: string): ToneSpec[] {
  return text.split('+').map((part) => {
    const m = /^\s*([\d.]+)\s*(?:hz)?\s*([a-z_]*)\s*$/i.exec(part);
    if (!m) throw new Error(`cannot read "${part}": use e.g. 40 or 40+80 or 55saw`);
    return { hz: Number(m[1]), wave: m[2] || 'sine', level: 1 };
  });
}
