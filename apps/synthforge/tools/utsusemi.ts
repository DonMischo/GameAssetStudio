// "Utsusemi" (the empty shell): a 60 minute piece for choir, taiko, bells and synthesizers.
// Everything is computed by the SynthForge core, no recorded sound anywhere.
//
//   node --import tsx tools/utsusemi.ts            writes out/utsusemi/utsusemi_60min.wav + chapters + song files
//   ONLY=m1 node --import tsx tools/utsusemi.ts    one movement only (out/utsusemi/only_m1.wav)
//   TEST_BARS=6 node --import tsx tools/utsusemi.ts   the first bars of every movement, to test the pipeline
//
// Ten movements. Three of them are a chant that returns (a three to five part choir of formant voices singing
// vowels over slow taiko and bells), the others are colder electronic and ambient music around it. Every movement
// is written here note by note or by a small seeded generator, rendered on its own, levelled against a target and
// placed in one master buffer, which is mastered once.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  analyze, applyFx, autoBalance, encodeFlac, limit, makeSfx, mulberry32, noteToMidi, renderSfx, renderSong,
  type FxSpec, type Patch, type Song, type Stereo, type Track,
} from '../src/core';
import { OUT_DIR, writeAudioFile, writeWavFile } from '../src/node/io';

const SR = 44100;
const ONLY = process.env.ONLY ?? '';
const TEST_BARS = Number(process.env.TEST_BARS ?? 0);
const T0 = Date.now();
const log = (m: string) => console.error(`[${((Date.now() - T0) / 1000).toFixed(0)}s] ${m}`);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const M = (n: string | number) => noteToMidi(n);

// ------------------------------------------------------------------ score helpers

interface Ev { t: number; d: number; n: number; v: number }
type Opt = Partial<Omit<Track, 'name' | 'patch' | 'clips'>>;

/** One track. Times and lengths are in beats (quarter notes) from the start of the movement. */
class Part {
  ev: Ev[] = [];
  constructor(public name: string, public patch: string | Patch, public o: Opt = {}) {}
  add(t: number, d: number, n: number | string, v = 0.8): this {
    if (t >= 0) this.ev.push({ t, d: Math.max(0.05, d), n: M(n), v: clamp(v, 0.05, 1) });
    return this;
  }
  hold(t: number, d: number, notes: (number | string)[], v = 0.7): this {
    for (const n of notes) this.add(t, d, n, v);
    return this;
  }
  /** 16th grid: "." rest, "X x o" hits on `note`, or note names; one token per 16th */
  grid(bar: number, tokens: string, note: number | string = 60, d16 = 1, vs = 1): this {
    tokens.split(/\s+/).filter((x) => x && x !== '|').forEach((tok, i) => {
      if (tok === '.' || tok === '-') return;
      const t = bar * 4 + i * 0.25;
      if (tok === 'X') this.add(t, d16 * 0.25, note, 1 * vs);
      else if (tok === 'x') this.add(t, d16 * 0.25, note, 0.72 * vs);
      else if (tok === 'o') this.add(t, d16 * 0.25, note, 0.42 * vs);
      else { const [n, v] = tok.split('@'); this.add(t, d16 * 0.25, n, (v ? Number(v) : 0.8) * vs); }
    });
    return this;
  }
}

const bt = (bar: number, beat = 0) => bar * 4 + beat;
const scale = (root: number, steps: number[]) => (i: number) =>
  root + 12 * Math.floor(i / steps.length) + steps[((i % steps.length) + steps.length) % steps.length];
const MINYO = [0, 3, 5, 7, 10]; // D F G A C
const IN = [0, 1, 5, 7, 8]; // D Eb G A Bb
const MAJP = [0, 2, 4, 7, 9]; // D E F# A B

type Hit = [bar: number, beat: number, vel: number];
/** repeat a cycle of hits (cycleBars long) from bar0 for `bars` bars */
function cycle(p: Part, bar0: number, bars: number, hits: Hit[], cycleBars: number, note: number | string, d = 1, vs = 1): void {
  for (let b = 0; b < bars; b += cycleBars) {
    for (const [hb, beat, v] of hits) if (b + hb < bars) p.add(bt(bar0 + b + hb, beat), d, note, v * vs);
  }
}
/** strokes that get closer and louder, the way a drummer lets a stick bounce */
function accel(p: Part, t0: number, beats: number, n: number, note: number | string, v0 = 0.35, v1 = 0.95, r = 0.84): void {
  const total = (1 - Math.pow(r, n)) / (1 - r);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    p.add(t0 + (beats * acc) / total, 0.5, note, v0 + ((v1 - v0) * i) / (n - 1));
    acc += Math.pow(r, i);
  }
}
/** an even roll of 16ths that swells */
function roll(p: Part, t0: number, beats: number, note: number | string, v0: number, v1: number, step = 0.25): void {
  const n = Math.round(beats / step);
  for (let i = 0; i < n; i++) p.add(t0 + i * step, step, note, v0 + ((v1 - v0) * i) / Math.max(1, n - 1));
}

// ------------------------------------------------------------------ instruments

/** a large drum: the modes of a round skin, a soft beater, the pitch sagging as it rings */
const ODAIKO: Patch = {
  engine: 'modal',
  modal: {
    modes: [{ r: 1, t: 1.9, g: 1 }, { r: 1.59, t: 1.0, g: 0.55 }, { r: 2.14, t: 0.65, g: 0.36 }, { r: 2.3, t: 0.5, g: 0.25 }, { r: 2.65, t: 0.38, g: 0.2 }, { r: 3.16, t: 0.26, g: 0.12 }],
    strike: 0.9, strikeTone: 900, decayScale: 1, pitchDrop: { amount: 0.22, time: 0.05 },
  },
  hold: 1.4,
};
/** the same drum smaller and drier, for fast playing */
const NAGADO: Patch = {
  engine: 'modal',
  modal: {
    modes: [{ r: 1, t: 0.55, g: 1 }, { r: 1.59, t: 0.32, g: 0.5 }, { r: 2.14, t: 0.22, g: 0.32 }, { r: 2.65, t: 0.15, g: 0.2 }],
    strike: 1, strikeTone: 1800, decayScale: 1, pitchDrop: { amount: 0.18, time: 0.03 },
  },
  hold: 0.4,
};
/** a small tight drum */
const SHIME: Patch = {
  engine: 'modal',
  modal: {
    modes: [{ r: 1, t: 0.22, g: 1 }, { r: 1.59, t: 0.14, g: 0.6 }, { r: 2.14, t: 0.1, g: 0.45 }, { r: 2.92, t: 0.07, g: 0.3 }],
    strike: 1.2, strikeTone: 5000, decayScale: 1, pitchDrop: { amount: 0.08, time: 0.02 },
  },
  hold: 0.15,
};
const KOTO: Patch = { engine: 'pluck', pluck: { decay: 2.8, damp: 0.2, pos: 0.1, excite: 'noise' } };
const BELL = 'mallet.bell.long.mid';
const GONG = 'mallet.gong.long.soft';
const WOOD = 'mallet.woodblock.short.hard';
const CROT = 'mallet.crotales.long.soft';

type Vowel = 'a' | 'e' | 'i' | 'o' | 'u';
const VOWELS: Record<string, { vowel: Vowel; to?: Vowel; time?: number }> = {
  a: { vowel: 'a' }, e: { vowel: 'e' }, i: { vowel: 'i' }, o: { vowel: 'o' }, u: { vowel: 'u' },
  ao: { vowel: 'a', to: 'o', time: 1.6 }, ea: { vowel: 'e', to: 'a', time: 1.0 }, ua: { vowel: 'u', to: 'a', time: 2.4 }, oa: { vowel: 'o', to: 'a', time: 0.5 },
};
function voicePatch(key: string, shift: number, soft: boolean): Patch {
  const s = VOWELS[key];
  return {
    engine: 'formant',
    formant: { vowel: s.vowel, shift, unison: 4, spread: 26, breath: soft ? 0.07 : 0.045, q: soft ? 6 : 7.5, ...(s.to ? { morph: { to: s.to, time: s.time ?? 1 } } : {}) },
    amp: soft ? { a: 0.7, d: 0.6, s: 0.9, r: 1.4 } : { a: 0.05, d: 0.3, s: 0.88, r: 0.45 },
    vibrato: soft ? { rate: 5.0, depth: 11, delay: 1.0 } : { rate: 4.6, depth: 4, delay: 1.6 },
  };
}
/** A group of singers. Every vowel is its own track, so a line can be sung as syllables. */
class Choir {
  private parts = new Map<string, Part>();
  constructor(private prefix: string, private shift: number, private o: Opt = {}, private soft = false) {}
  sing(vowel: string, t: number, d: number, n: number | string, v = 0.8): void {
    let p = this.parts.get(vowel);
    if (!p) {
      p = new Part(`${this.prefix}_${vowel}`, voicePatch(vowel, this.shift, this.soft), {
        sends: { reverb: 0.5 }, fx: [{ type: 'eq', low: -2, mid: 3, midFreq: 2900, midQ: 0.9, high: 1.5, highFreq: 7000 }], ...this.o,
      });
      this.parts.set(vowel, p);
    }
    p.add(t, d, n, v);
  }
  all(): Part[] { return [...this.parts.values()]; }
}

// ------------------------------------------------------------------ the chant

interface Ph { notes: [number, number][]; rest: number }
const ph = (s: string, rest: number): Ph => ({ notes: s.trim().split(/\s+/).map((x) => { const [d, b] = x.split(':'); return [Number(d), Number(b)] as [number, number]; }), rest });
// degrees of the five-note scale (0 = the root), beats. Every theme is 76 beats = 19 bars.
const THEME_A = [ph('3:3 4:1 3:1 2:1.5 3:5.5', 4), ph('3:1 4:1 5:3 4:1 3:2 2:1 1:1 2:4', 2), ph('5:2 6:1 5:1 4:2 3:1 4:1 3:1.5 2:.5 1:1 0:5', 4), ph('0:1 1:1 2:3 3:1 2:2 1:1 0:1 -1:2 0:6', 6)];
const THEME_B = [ph('5:4 6:1 7:1 6:2 5:1 4:1 5:4', 2), ph('7:2 6:1 5:1 6:3 5:1 4:1 3:1 4:4', 2), ph('5:1 4:1 3:2 4:1 5:1 4:1 3:1 2:2 3:1 2:1 1:1 2:5', 2), ph('3:2 4:1 3:1 2:2 1:1 2:1 1:1 0:1 -1:1 0:7', 6)];
const THEME_C = [ph('0:4 1:2 0:2 -1:1 0:5', 2), ph('2:3 3:1 2:1 1:2 2:1 3:4', 4), ph('3:2 4:2 5:4 4:1 3:1 2:2 3:4', 4), ph('2:2 1:1 0:1 1:2 0:1 -1:1 0:8', 8)];
const themeBeats = (th: Ph[]) => th.reduce((s, p) => s + p.rest + p.notes.reduce((a, x) => a + x[1], 0), 0);
const stretch = (th: Ph[], k: number): Ph[] => th.map((p) => ({ rest: p.rest * k, notes: p.notes.map(([d, b]) => [d, b * k] as [number, number]) }));

interface ChantO {
  S: (i: number) => number; rng: () => number; text: string; vel: number; orn: number;
  second?: boolean; drone?: boolean; fourth?: boolean; men?: Choir;
}
/** Sings a theme. Returns the beat every phrase starts on, and the end. */
function chant(hi: Choir, lo: Choir, t0: number, theme: Ph[], o: ChantO): number[] {
  const starts: number[] = [];
  let t = t0, syl = Math.floor(o.rng() * o.text.length);
  const j = () => (o.rng() - 0.5) * 0.05;
  theme.forEach((p, pi) => {
    starts.push(t);
    const lastPh = pi === theme.length - 1;
    const len = p.notes.reduce((s, x) => s + x[1], 0);
    let u = t;
    p.notes.forEach(([deg, b], ni) => {
      const fin = ni === p.notes.length - 1;
      const vw = fin ? (lastPh ? 'ao' : pi % 2 ? 'ea' : 'a') : o.text[syl++ % o.text.length];
      const v = o.vel * (0.84 + 0.16 * Math.sin((Math.PI * (u - t + b / 2)) / len)) + (o.rng() - 0.5) * 0.06;
      // the tune, with turns and grace notes
      if (!fin && b >= 2 && o.rng() < o.orn) {
        hi.sing(vw, u + j(), b - 1, o.S(deg), v); hi.sing(vw, u + b - 1, 0.25, o.S(deg + 1), v * 0.8); hi.sing(vw, u + b - 0.75, 0.75, o.S(deg), v * 0.9);
      } else if (!fin && b >= 1 && o.rng() < o.orn * 0.5) {
        hi.sing(vw, u, 0.2, o.S(deg - 1), v * 0.7); hi.sing(vw, u + 0.2, b - 0.2, o.S(deg), v);
      } else hi.sing(vw, Math.max(0, u + j()), b, o.S(deg), v);
      // a second voice one step under it: seconds and thirds, left unresolved except at the very end
      if (o.second) lo.sing(vw, u + j(), b, o.S(fin && lastPh ? deg : deg - 1), v * 0.86);
      // a third voice a fourth under it
      if (o.fourth) lo.sing(vw, u + j(), b, o.S(deg - 2), v * 0.74);
      if (o.men) o.men.sing(vw, u + j(), b, o.S(deg) - 12, v * 0.8);
      u += b;
    });
    // the cry at the end of a line
    if (!lastPh && o.orn > 0 && o.rng() < 0.3) hi.sing('i', u - 0.14, 0.14, o.S(p.notes[p.notes.length - 1][0] + 2), o.vel * 0.45);
    if (o.drone) {
      lo.sing(pi % 2 ? 'o' : 'u', t + j(), len, o.S(0), o.vel * 0.68);
      if (o.men) o.men.sing('o', t + j(), len, o.S(0) - 12, o.vel * 0.6);
    }
    t = u + p.rest;
  });
  starts.push(t);
  return starts;
}

const TAIKO_SPARSE: Hit[] = [[0, 0, 1], [2, 0, 0.8], [2, 2.5, 0.5]];
const TAIKO_A: Hit[] = [[0, 0, 1], [1, 2, 0.55], [1, 3, 0.8], [2, 0, 1], [2, 1.5, 0.45], [3, 2, 0.7], [3, 3, 0.6], [3, 3.5, 0.85]];
const TAIKO_BIG: Hit[] = [[0, 0, 1], [0, 1.5, 0.5], [0, 2, 0.8], [1, 0, 1], [1, 3, 0.7], [1, 3.5, 0.8], [2, 0, 1], [2, 1, 0.6], [2, 2, 0.9], [2, 3, 0.6], [3, 0, 1], [3, 1.5, 0.7], [3, 2.5, 0.8], [3, 3, 0.9], [3, 3.5, 1]];

interface Mv {
  id: string; title: string; bpm: number; bars: number; parts: Part[];
  reverb: FxSpec; delay?: FxSpec;
  /** how loud the loudest ten seconds of the movement sit, in dB against the loudest movement */ level: number;
  /** shape over the movement in dB: [bar, dB] */ db: [number, number][];
  /** sound effects, placed once the music is mixed */ fxEvents?: (c: Ship) => void;
  note: string;
}
interface Ship {
  at: (bar: number, beat?: number) => number;
  rng: () => number;
  bed: (kind: Parameters<typeof makeSfx>[0], seed: number, from: number, to: number, points: [number, number][], fx?: FxSpec[]) => void;
  event: (kind: Parameters<typeof makeSfx>[0], seed: number, at: number, db: number, o?: { pan?: number; pitch?: number; fx?: FxSpec[] }) => void;
}
const distant = (cut: number, wet: number): FxSpec[] => [{ type: 'filter', mode: 'lp', cutoff: cut, q: 0.7 }, { type: 'reverb', size: 0.92, mix: wet }];

interface Verse {
  theme: Ph[]; pre: number; taiko: Hit[] | null; vel: number; orn: number;
  second?: boolean; drone?: boolean; fourth?: boolean; men?: boolean; strings?: boolean; bells?: boolean; synth?: boolean;
}
function chantMv(o: { id: string; title: string; note: string; bpm: number; root: string; intro: number; outro: number; verses: Verse[]; level: number; seed: number; text: string; gong?: boolean }): Mv {
  const rng = mulberry32(o.seed);
  const r4 = M(o.root); // the root in the fourth octave
  const S = scale(r4, MINYO);
  const hi = new Choir('hi', 1.2, { pan: 0.2, gain: 1.45 });
  const lo = new Choir('lo', 1.1, { pan: -0.22, gain: 1.2 });
  const men = new Choir('men', 0.84, { pan: 0.02 });
  const dai = new Part('odaiko', ODAIKO, { sends: { reverb: 0.4 }, gain: 1.15 });
  const shime = new Part('shime', SHIME, { sends: { reverb: 0.35 }, gain: 0.55, pan: 0.3 });
  const wood = new Part('hyoshigi', WOOD, { sends: { reverb: 0.5 }, gain: 0.5, pan: -0.35 });
  const bell = new Part('bell', BELL, { sends: { reverb: 0.6, delay: 0.15 }, gain: 0.6, pan: -0.1 });
  const suzu = new Part('suzu', CROT, { sends: { reverb: 0.6 }, gain: 0.3, pan: 0.4 });
  const shake = new Part('suzu_shake', 'shaker.long.bright', { sends: { reverb: 0.5 }, gain: 0.22, pan: 0.4 });
  const gong = new Part('gong', GONG, { sends: { reverb: 0.6 }, gain: 0.8 });
  const pad = new Part('drone', 'pad.warm.swell.dark.sweep', { sends: { reverb: 0.4 }, gain: 0.28 });
  const sub = new Part('sub', 'bass.sine.sub.soft.mono', { gain: 0.16 });
  const sbass = new Part('synth_bass', 'bass.synthwave', { gain: 0.5, fx: [{ type: 'filter', mode: 'lp', cutoff: 900, q: 1.2, rate: 0.03, depth: 1.2 }] });
  const sarp = new Part('synth_arp', 'arp.synthwave', { sends: { reverb: 0.5, delay: 0.35 }, gain: 0.3, pan: -0.3 });
  const str = new Part('strings', 'pad.string.soft.dark.lush', { sends: { reverb: 0.5 }, gain: 0.5 });
  const dn = r4 - 24; // the drum sits two octaves under the root
  const ring = (t: number, v = 0.6) => {
    suzu.hold(t, 3, [r4 + 36, r4 + 31, r4 + 38], v); shake.add(t, 0.5, 60, v); shake.add(t + 0.25, 0.5, 60, v * 0.6); shake.add(t + 0.5, 0.5, 60, v * 0.4);
  };

  let bar = 0;
  // intro: the room, a bell, then the drum
  const I = o.intro;
  if (o.gong) gong.add(0, 8, r4 - 24, 0.9);
  bell.add(bt(2), 6, r4 + 12, 0.7).add(bt(4, 2), 6, r4 + 7, 0.5);
  if (I >= 8) bell.add(bt(I - 3), 6, r4 + 12, 0.6);
  for (let b = Math.max(2, I - 4); b < I; b++) { dai.add(bt(b), 2, dn, b % 2 ? 0.65 : 1); if (b === I - 1) dai.add(bt(b, 2), 2, dn, 0.7).add(bt(b, 3), 2, dn, 0.85); }
  accel(wood, bt(I - 2, 2), 5.2, 9, r4 + 31, 0.3, 0.9);
  bar = I;
  o.verses.forEach((v, vi) => {
    // interlude before the verse: drum cycle, a bouncing roll, bells
    if (v.pre > 0) {
      cycle(dai, bar, v.pre, vi % 2 ? TAIKO_BIG : TAIKO_A, 4, dn, 2, 0.95);
      accel(shime, bt(bar + v.pre - 2), 7.4, 13, r4 - 5, 0.3, 1);
      bell.add(bt(bar), 6, r4 + 12, 0.6).add(bt(bar + 1, 2), 6, r4 + 7, 0.45);
      ring(bt(bar + v.pre - 1, 3.5), 0.5);
      bar += v.pre;
    }
    const starts = chant(hi, lo, bt(bar), v.theme, { S, rng, text: o.text, vel: v.vel, orn: v.orn, second: v.second, drone: v.drone, fourth: v.fourth, men: v.men ? men : undefined });
    const vb = themeBeats(v.theme) / 4;
    if (v.taiko) cycle(dai, bar, vb - 1, v.taiko, 4, dn, 2, 0.9);
    if (v.bells !== false) starts.slice(0, -1).forEach((t, k) => { bell.add(t, 6, r4 + (k % 2 ? 7 : 12), 0.55); if (k === 0 || v.taiko === TAIKO_BIG) ring(t, 0.5); });
    if (v.synth) {
      // the machine under the choir: an analog pulse in eighths, an arpeggio in sixteenths that comes and goes
      for (let b = 0; b < vb - 1; b++) {
        [0, 0, 12, 0, 0, 12, 0, 10].forEach((x, i) => sbass.add(bt(bar + b) + i * 0.5, 0.4, r4 - 24 + x, i % 4 === 0 ? 0.85 : 0.6));
        const swell = 0.3 + 0.4 * Math.sin((Math.PI * ((b % 8) + 0.5)) / 8);
        [0, 2, 3, 5, 7, 5, 3, 2, 0, 3, 5, 7, 8, 7, 5, 3].forEach((d, i) => sarp.add(bt(bar + b) + i * 0.25, 0.22, S(d), swell * (i % 4 === 0 ? 1.2 : 0.9)));
      }
    }
    if (v.strings) {
      const chords = [[0, 7, 12], [-4, 3, 8], [-2, 5, 10], [0, 7, 12]];
      starts.slice(0, -1).forEach((t, k) => str.hold(t, starts[k + 1] - t + 0.5, chords[k % 4].map((x) => r4 - 12 + x), 0.7));
    }
    if (v.taiko && v.taiko !== TAIKO_SPARSE) for (let b = 2; b < vb - 1; b += 4) shime.add(bt(bar + b, 2.5), 0.5, r4 - 5, 0.5).add(bt(bar + b, 3), 0.5, r4 - 5, 0.7);
    bar += vb;
  });
  // outro: the drum walks off
  const O = o.outro;
  dai.add(bt(bar), 2, dn, 0.9).add(bt(bar + 2), 2, dn, 0.6);
  if (O >= 8) dai.add(bt(bar + 5), 2, dn, 0.4);
  bell.add(bt(bar + 1), 6, r4 + 12, 0.55).add(bt(bar + 4), 6, r4 + 7, 0.45);
  if (O >= 8) bell.add(bt(bar + 7), 6, r4 + 12, 0.35);
  bar += O;
  for (let b = 0; b < bar; b += 4) pad.hold(bt(b), Math.min(4, bar - b) * 4 + 0.6, [r4 - 24, r4 - 17, r4 - 12], 0.7);
  for (let b = 4; b < bar - 4; b += 4) sub.add(bt(b), 15.6, r4 - 24, 0.7);
  return {
    id: o.id, title: o.title, note: o.note, bpm: o.bpm, bars: bar, level: o.level,
    parts: [...hi.all(), ...lo.all(), ...men.all(), dai, shime, wood, bell, suzu, shake, gong, pad, sub, sbass, sarp, str],
    reverb: { type: 'reverb', size: 0.93, damp: 0.38, predelay: 0.03 }, delay: { type: 'delay', beats: 1.5, feedback: 0.35, tone: 0.5 },
    db: [[0, -5], [o.intro, 0], [bar - O, 0], [bar, -6]],
  };
}

// ------------------------------------------------------------------ the movements

function m1(): Mv {
  return chantMv({
    id: 'm1', title: 'Utsusemi', note: 'first chant: one voice over a drone, then two, then three', bpm: 62, root: 'D4', intro: 10, outro: 10, level: -4, seed: 101, text: 'aoieauoaeioua',
    verses: [
      { theme: THEME_A, pre: 0, taiko: TAIKO_SPARSE, vel: 0.7, orn: 0, drone: true },
      { theme: THEME_A, pre: 5, taiko: TAIKO_A, vel: 0.8, orn: 0.25, second: true, drone: true },
      { theme: THEME_B, pre: 6, taiko: TAIKO_A, vel: 0.9, orn: 0.5, second: true, drone: true, fourth: true, synth: true },
    ],
  });
}

function m2(): Mv {
  const rng = mulberry32(202);
  const bars = 96;
  const pad = new Part('pad', 'pad.warm.swell.dark.lush', { sends: { reverb: 0.4 }, gain: 0.8 });
  const glass = new Part('glass', 'pad.glass.swell.mid.lush', { sends: { reverb: 0.5 }, gain: 0.42, pan: 0.2 });
  const sub = new Part('sub', 'bass.sine.sub.soft.mono', { gain: 0.28 });
  const ep = new Part('keys', 'keys.ep', { sends: { reverb: 0.45, delay: 0.45 }, gain: 0.75, pan: -0.15 });
  const bell = new Part('bells', 'arp.bell', { sends: { reverb: 0.5, delay: 0.35 }, gain: 0.4, pan: 0.3 });
  const kick = new Part('pulse', 'kick.p40.long.sub.soft', { gain: 0.55 });
  const hat = new Part('ticks', 'hat.hi.tick.dark', { sends: { reverb: 0.3, delay: 0.25 }, gain: 0.2, pan: -0.3 });
  const sbass = new Part('synth_bass', 'bass.synthwave', { gain: 0.75 });
  const sarp = new Part('synth_arp', 'arp.synthwave', { sends: { reverb: 0.4, delay: 0.35 }, gain: 0.4, pan: 0.25 });
  const snare = new Part('snare', 'snare.lo.loose.body.clean', { sends: { reverb: 0.7 }, gain: 0.55 });
  const lead = new Part('lead', 'lead.synthwave', { sends: { reverb: 0.5, delay: 0.35 }, gain: 0.45, pan: 0.05 });
  const CH = [
    { r: 'D2', lo: ['D3', 'A3'], hi: ['E4', 'F4', 'C5'] },
    { r: 'Bb1', lo: ['Bb2', 'F3'], hi: ['A3', 'D4', 'E4'] },
    { r: 'G1', lo: ['G2', 'D3'], hi: ['F3', 'A3', 'C4'] },
    { r: 'A1', lo: ['A2', 'E3'], hi: ['G3', 'Bb3', 'D4'] },
  ];
  const MOT: [string, number][][] = [
    [['A4', 1.5], ['C5', 0.5], ['A4', 1], ['G4', 1], ['A4', 3], ['F4', 1], ['E4', 4]],
    [['D5', 2], ['C5', 1], ['A4', 1], ['Bb4', 3], ['A4', 1], ['G4', 2], ['A4', 5]],
    [['E5', 3], ['D5', 1], ['C5', 2], ['A4', 2], ['D5', 6]],
    [['A4', 1], ['D5', 1], ['E5', 2], ['F5', 3], ['E5', 1], ['D5', 1], ['C5', 1], ['A4', 6]],
  ];
  const play = (bar: number, m: [string, number][], v: number) => { let t = bt(bar, 1); for (const [n, b] of m) { ep.add(t + (rng() - 0.5) * 0.06, b * 1.1, n, v + (rng() - 0.5) * 0.12); t += b; } };
  for (let c = 0; c < 6; c++) {
    for (let k = 0; k < 4; k++) {
      const bar = c * 16 + k * 4, ch = CH[k];
      pad.hold(bt(bar), 16.6, [...ch.lo, ...ch.hi], 0.7);
      if (c >= 1) glass.hold(bt(bar, 2), 14, ch.hi.map((n) => M(n) + 12), 0.55);
      if (c >= 1 && c <= 4) sub.add(bt(bar), 15.6, ch.r, 0.8);
      if (c >= 2) [...ch.lo, ...ch.hi].forEach((n, i) => bell.add(bt(bar + 2) + i * 0.5, 2, M(n) + 12, 0.55 - i * 0.04));
      if (c >= 2 && c <= 4) for (let b = 0; b < 4; b++) kick.add(bt(bar + b), 1, 60, 0.8).add(bt(bar + b, 0.75), 1, 60, 0.5);
      if (c >= 2 && c <= 4) for (let b = 0; b < 4; b++) {
        [0, 0, 12, 0, 0, 0, 12, 7].forEach((x, i) => sbass.add(bt(bar + b) + i * 0.5, 0.42, M(ch.r) + x, i % 2 ? 0.6 : 0.85));
        const pool = [...ch.lo, ...ch.hi].map((n) => M(n));
        [0, 2, 1, 3, 4, 3, 2, 1, 0, 2, 3, 4, 2, 4, 3, 1].forEach((x, i) => sarp.add(bt(bar + b) + i * 0.25, 0.22, pool[x] + 12, i % 4 === 0 ? 0.75 : 0.5));
        if (c >= 3) snare.add(bt(bar + b, 2), 1, 60, 0.85);
      }
      if (c >= 3 && c <= 4) for (let s = 0; s < 64; s++) if (rng() > 0.45) hat.add(bt(bar) + s * 0.25, 0.2, 60, 0.3 + rng() * 0.35);
    }
    if (c >= 1) { play(c * 16, MOT[(c - 1) % 4], 0.7); play(c * 16 + 8, MOT[c % 4], 0.62); }
  }
  for (const [bar, k] of [[56, 2], [64, 0], [72, 1]]) { let t = bt(bar, 1); for (const [n, b] of MOT[k]) { lead.add(t, b, n, 0.75); t += b; } }
  return {
    id: 'm2', title: 'Rain on Glass', note: 'the city at night: slow chords, an electric piano, a pulse like a heartbeat, rain', bpm: 58, bars, level: -7,
    parts: [pad, glass, sub, ep, bell, kick, hat, sbass, sarp, snare, lead],
    reverb: { type: 'reverb', size: 0.9, damp: 0.5 }, delay: { type: 'delay', beats: 1.5, feedback: 0.45, tone: 0.45, pingpong: true },
    db: [[0, -6], [12, 0], [80, 0], [96, -7]],
    fxEvents: (c) => {
      c.bed('rain', 4, c.at(0), c.at(96) + 6, [[c.at(0), -30], [c.at(6), -15], [c.at(48), -12], [c.at(84), -15], [c.at(96) + 6, -34]]);
      for (let i = 0; i < 7; i++) c.event('ping', 200 + i, c.at(10 + i * 12) + c.rng() * 6, -19, { pan: c.rng() * 1.6 - 0.8, pitch: [1, 0.75, 1.5, 0.5][i % 4], fx: distant(3500, 0.5) });
      for (let i = 0; i < 4; i++) c.event('comm', 210 + i, c.at(22 + i * 19) + c.rng() * 5, -19, { pan: c.rng() * 1.2 - 0.6, fx: distant(3200, 0.5) });
      c.event('horn', 3, c.at(60), -22, { pan: -0.4, fx: distant(800, 0.7) });
    },
  };
}

function m3(): Mv {
  const rng = mulberry32(303);
  const bars = 112;
  const koto = new Part('koto', KOTO, { sends: { reverb: 0.35, delay: 0.12 }, gain: 0.95, pan: -0.15 });
  const koto2 = new Part('koto_high', KOTO, { sends: { reverb: 0.45, delay: 0.3 }, gain: 0.6, pan: 0.35 });
  const wood = new Part('woodblock', WOOD, { sends: { reverb: 0.4 }, gain: 0.4, pan: 0.25 });
  const dai = new Part('odaiko', ODAIKO, { sends: { reverb: 0.4 }, gain: 1.15 });
  const shime = new Part('shime', SHIME, { sends: { reverb: 0.35 }, gain: 0.4, pan: -0.3 });
  const flute = new Part('flute', 'wind.flute.legato.vib', { sends: { reverb: 0.55, delay: 0.2 }, gain: 0.75, pan: 0.1 });
  const pad = new Part('pad', 'pad.dark', { sends: { reverb: 0.4 }, gain: 0.45 });
  const sub = new Part('sub', 'bass.sine.sub.soft.mono', { gain: 0.5 });
  const bell = new Part('bell', BELL, { sends: { reverb: 0.6, delay: 0.2 }, gain: 0.45 });
  const K = {
    A: 'D3 . A3 . D4 . Eb4 D4 . A3 . G3 . A3 . .',
    B: 'D3 . A3 . D4 . G4 . Eb4 . D4 . A3 Bb3 A3 .',
    C: 'G2 . G3 . D4 . Eb4 D4 . Bb3 . A3 . G3 . .',
    D: 'A2 . A3 . Eb4 . D4 . Bb3 . A3 . G3 A3 Bb3 A3',
  };
  const SEQ = [K.A, K.B, K.A, K.B, K.C, K.B, K.D, K.A];
  const inS = scale(M('D4'), IN);
  const full = (b: number) => (b >= 24 && b < 56) || (b >= 72 && b < 104);
  for (let b = 0; b < bars; b++) {
    const quiet = b >= 56 && b < 72;
    const thin = b >= 104 ? 0.55 : quiet ? 0.5 : b < 8 ? 0.15 : 0;
    const toks = SEQ[b % 8].split(' ').map((tk, i) => (tk !== '.' && i > 0 && rng() < thin ? '.' : tk));
    toks.forEach((tk, i) => { if (tk !== '.') koto.add(bt(b) + i * 0.25 + (rng() - 0.5) * 0.02, 2, tk, (i % 4 === 0 ? 0.85 : 0.62) + (rng() - 0.5) * 0.1); });
    if (b >= 8 && !quiet && b < 104) wood.grid(b, b % 4 === 3 ? 'x . . x . . x . . x . x x . x .' : 'x . . x . . x . . . x . x . . .', b % 2 ? 'A5' : 'E5');
    if (full(b)) {
      dai.add(bt(b), 2, 'D2', 1);
      if (b % 2) dai.add(bt(b, 2.5), 2, 'D2', 0.5);
      if (b % 4 === 3) dai.add(bt(b, 3), 2, 'D2', 0.7).add(bt(b, 3.5), 2, 'D2', 0.85);
    }
    if (b >= 72 && b < 104) shime.grid(b, 'o . x . o . x x o . x . o x x .', 'A3');
    if (b >= 72 && b < 104) SEQ[(b + 1) % 8].split(' ').forEach((tk, i) => { if (tk !== '.' && rng() > 0.45) koto2.add(bt(b) + i * 0.25, 2, M(tk) + 12, 0.55); });
  }
  // the breakdown: tremolo on the high koto, bells
  for (let b = 56; b < 72; b += 2) {
    const n = inS([3, 4, 5, 3, 6, 5, 4, 3][(b - 56) / 2]);
    for (let i = 0; i < 12; i++) koto2.add(bt(b) + i * 0.125, 0.5, n, 0.3 + i * 0.05);
    koto2.add(bt(b, 1.5), 4, inS([4, 5, 6, 4, 7, 6, 5, 5][(b - 56) / 2]), 0.85);
    if ((b - 56) % 4 === 0) bell.add(bt(b, 3), 6, b % 8 ? 'A5' : 'D5', 0.6);
  }
  // a breathy flute line
  const F: [string, number][][] = [
    [['A4', 6], ['Bb4', 1], ['A4', 1], ['G4', 3], ['A4', 5]],
    [['D5', 4], ['Eb5', 1.5], ['D5', 0.5], ['Bb4', 2], ['A4', 4], ['G4', 1], ['A4', 1], ['Bb4', 1], ['A4', 7]],
    [['D5', 3], ['Eb5', 1], ['G5', 6], ['Eb5', 1], ['D5', 1], ['Bb4', 2], ['A4', 2], ['G4', 2], ['Eb4', 1], ['D4', 9]],
  ];
  const fl = (bar: number, k: number, tr = 0) => {
    let t = bt(bar);
    for (const [n, b] of F[k]) {
      const m = M(n) + tr;
      if (b >= 2 && rng() < 0.4) { flute.add(t, 0.18, m - (rng() < 0.5 ? 2 : 1), 0.5); flute.add(t + 0.18, b - 0.18, m, 0.8); } else flute.add(t, b, m, 0.75 + (rng() - 0.5) * 0.1);
      t += b;
    }
  };
  fl(24, 0); fl(32, 1); fl(40, 2); fl(48, 0, 12); fl(72, 1); fl(80, 2); fl(88, 0); fl(96, 2);
  for (let b = 8; b < 104; b += 8) {
    pad.hold(bt(b), 16.5, ['D2', 'A2', 'D3', 'A3'], 0.7); pad.hold(bt(b + 4), 8.5, ['G2', 'D3', 'G3', 'Bb3'], 0.65); pad.hold(bt(b + 6), 8.5, ['A2', 'Eb3', 'G3', 'A3'], 0.65);
    if (full(b) && b >= 40) { sub.add(bt(b), 15.6, 'D2', 0.8); sub.add(bt(b + 4), 7.6, 'G1', 0.8); sub.add(bt(b + 6), 7.6, 'A1', 0.8); }
  }
  return {
    id: 'm3', title: 'Threads', note: 'a plucked ostinato in the dark Japanese mode, woodblocks, a flute, the drum underneath', bpm: 76, bars, level: -5,
    parts: [koto, koto2, wood, dai, shime, flute, pad, sub, bell],
    reverb: { type: 'reverb', size: 0.86, damp: 0.42 }, delay: { type: 'delay', beats: 0.75, feedback: 0.35, tone: 0.5, pingpong: true },
    db: [[0, -4], [24, 0], [56, -2], [72, 0], [104, 0], [112, -5]],
    fxEvents: (c) => {
      for (let i = 0; i < 4; i++) c.event('creak', 300 + i, c.at(4 + i * 30) + c.rng() * 6, -20, { pan: c.rng() * 1.4 - 0.7, fx: distant(1800, 0.5) });
    },
  };
}

function m4(): Mv {
  const rng = mulberry32(404);
  const bars = 152;
  const bass = new Part('bass', 'bass.synthwave', { gain: 0.95, fx: [{ type: 'filter', mode: 'lp', cutoff: 1400, q: 1.4, rate: 0.021, depth: 1.6 }] });
  const bassSoft = new Part('bass_soft', 'bass.sine.warm.pluck.mono', { gain: 0.7 });
  const kick = new Part('kick', 'kick.p50.mid.punchy.soft', { gain: 1.0 });
  const clap = new Part('clap', 'clap.hall.dark.clean', { sends: { reverb: 0.35 }, gain: 0.55 });
  const rim = new Part('rim', 'rim.short.dark', { sends: { reverb: 0.3, delay: 0.2 }, gain: 0.35, pan: 0.3 });
  const hat = new Part('hat', 'hat.hi.tick.dark', { gain: 0.3, pan: -0.2 });
  const ohat = new Part('openhat', 'openhat.mid.short.dark', { gain: 0.22, pan: -0.2 });
  const pipe = new Part('pipe', 'machine.pipe.short.hard', { sends: { reverb: 0.5, delay: 0.3 }, gain: 0.35, pan: 0.4 });
  const anvil = new Part('anvil', 'machine.anvil.normal.dull', { sends: { reverb: 0.6 }, gain: 0.45, pan: -0.4 });
  const arp = new Part('arp', 'arp.synthwave', { sends: { reverb: 0.35, delay: 0.3 }, gain: 0.42, pan: 0.15 });
  const pad = new Part('pad', 'pad.saw.swell.dark.sweep', { sends: { reverb: 0.45 }, gain: 0.55 });
  const braam = new Part('braam', 'braam.brass.dark.hard.long', { sends: { reverb: 0.35 }, gain: 0.6 });
  const dai = new Part('odaiko', ODAIKO, { sends: { reverb: 0.4 }, gain: 1.0 });
  const crash = new Part('crash', 'crash.long.lo.dark', { sends: { reverb: 0.4 }, gain: 0.35 });
  const vox = new Choir('vox', 1.15, { sends: { reverb: 0.65 }, pan: 0, gain: 0.55 }, true);
  const ROOT = [0, 0, 0, 0, -4, -4, -2, -2];
  const P1 = [0, 0, null, 0, 12, null, 0, 0, null, 0, null, 1, 0, null, -2, 0];
  const P2 = [0, 0, null, 0, 12, null, 0, 3, null, 0, 12, null, 1, 0, -2, 0];
  const PADS = [['D3', 'A3', 'D4', 'G4'], ['Bb2', 'F3', 'Bb3', 'D4'], ['C3', 'G3', 'C4', 'Eb4']];
  const ARP = [0, 2, 4, 5, 7, 5, 4, 2, 1, 2, 4, 5, 6, 5, 4, 2];
  const inS = scale(M('D4'), IN);
  const sec = (b: number) => (b < 16 ? 'intro' : b < 48 ? 'g1' : b < 64 ? 'br1' : b < 112 ? 'g2' : b < 128 ? 'br2' : b < 148 ? 'g3' : 'out');
  for (let b = 0; b < bars; b++) {
    const s = sec(b), r = ROOT[b % 8], groove = s === 'g1' || s === 'g2' || s === 'g3';
    const pat = b % 4 === 3 ? P2 : P1;
    if (groove) pat.forEach((x, i) => { if (x !== null) bass.add(bt(b) + i * 0.25, 0.22, 38 + r + x, i % 4 === 0 ? 0.92 : 0.66); });
    if (s === 'intro') pat.forEach((x, i) => { if (x !== null && (b >= 8 || i % 2 === 0)) bassSoft.add(bt(b) + i * 0.25, 0.22, 38 + r + x, i % 4 === 0 ? 0.85 : 0.6); });
    if (s === 'br1' || s === 'br2') { bassSoft.add(bt(b), 3.5, 38 + r, 0.8); kick.add(bt(b), 1, 60, 0.7); if (b % 2) kick.add(bt(b, 0.75), 1, 60, 0.45); }
    if (groove) {
      const ks = s === 'g3' ? [[0, 1], [4, 0.85], [8, 0.95], [11, 0.6], [12, 0.85]] : [[0, 1], [6, 0.7], [8, 0.9], [11, 0.6]];
      for (const [st, v] of ks) kick.add(bt(b) + st * 0.25, 1, 60, v);
      if (s !== 'g1' || b % 2) clap.add(bt(b, 3), 1, 60, 0.8);
      if (s !== 'g1') clap.add(bt(b, 1), 1, 60, 0.5);
      for (const st of b % 2 ? [4, 7, 15] : [4, 10]) rim.add(bt(b) + st * 0.25, 0.25, 60, 0.6);
      if (rng() < 0.35) pipe.add(bt(b) + [3, 7, 10, 14][Math.floor(rng() * 4)] * 0.25, 1, ['D4', 'Eb4', 'A4', 'G3'][Math.floor(rng() * 4)], 0.7);
      if (b % 8 === 0) anvil.add(bt(b), 2, 'D3', 0.8);
      if (b % 16 === 0) braam.hold(bt(b), 8, [26 + r, 33 + r], 0.8);
      if (b % 4 === 3) ohat.add(bt(b, 3.5), 0.5, 60, 0.7);
    }
    if (groove || (s === 'intro' && b >= 4)) for (let i = 0; i < 16; i++) if (rng() > 0.1) hat.add(bt(b) + i * 0.25, 0.2, 60, [0.5, 0.25, 0.7, 0.3][i % 4] * (s === 'intro' ? 0.7 : 1));
    if (s === 'g2' || s === 'g3' || (s === 'br1' && b >= 56)) ARP.forEach((d, i) => arp.add(bt(b) + i * 0.25, 0.22, inS(d + (s === 'g3' && b % 2 ? 5 : 0)), (i % 4 === 0 ? 0.8 : 0.55) * (s === 'br1' ? 0.6 : 1)));
    if (s === 'g3') { if (b % 2 === 0) dai.add(bt(b), 2, 'D2', 1); if (b % 8 === 7) accel(dai, bt(b), 3.9, 9, 'D2', 0.4, 1); }
    if (b % 8 === 0 && s !== 'out') pad.hold(bt(b), 16.5, PADS[0], 0.7).hold(bt(b + 4), 8.5, PADS[1], 0.7).hold(bt(b + 6), 8.5, PADS[2], 0.7);
  }
  for (const b of [16, 64, 128]) crash.add(bt(b), 4, 60, 0.9);
  crash.add(bt(148), 4, 60, 1); dai.add(bt(148), 4, 'D2', 1); braam.hold(bt(148), 10, ['D2', 'A2'], 0.9);
  const V1: [string[], string][] = [[['D4', 'A4'], 'u'], [['Eb4', 'Bb4'], 'o'], [['D4', 'G4'], 'a'], [['D4', 'A4'], 'ua']];
  const V2: [string[], string][] = [[['A4', 'D5'], 'u'], [['Bb4', 'Eb5'], 'o'], [['G4', 'D5'], 'a'], [['A4', 'D5'], 'ua']];
  V1.forEach(([ns, vw], i) => ns.forEach((n) => vox.sing(vw, bt(48 + i * 4), 15, n, 0.75)));
  V2.forEach(([ns, vw], i) => ns.forEach((n) => vox.sing(vw, bt(112 + i * 4), 15, n, 0.8)));
  for (let b = 128; b < 148; b += 8) ['D5', 'A5'].forEach((n) => vox.sing('a', bt(b), 30, n, 0.6));
  return {
    id: 'm4', title: 'Dive', note: 'the net: a sequenced bass, broken kick, metal, voices in the breaks', bpm: 104, bars, level: -2.5,
    parts: [bass, bassSoft, kick, clap, rim, hat, ohat, pipe, anvil, arp, pad, braam, dai, crash, ...vox.all()],
    reverb: { type: 'reverb', size: 0.8, damp: 0.5 }, delay: { type: 'delay', beats: 0.75, feedback: 0.4, tone: 0.5, pingpong: true },
    db: [[0, -7], [14, -4], [16, 0], [48, 0], [49, -4], [63, -3], [64, 0.5], [112, 0.5], [113, -4], [127, -3], [128, 1], [148, 1], [152, -3]],
    fxEvents: (c) => {
      for (const b of [16, 64, 128]) { c.event('riser', b, c.at(b) - 3.6, -13); c.event('impact', b, c.at(b), -6); }
      c.event('sub_drop', 2, c.at(64), -8); c.event('sub_drop', 3, c.at(128), -8);
      for (let i = 0; i < 5; i++) c.event('comm', 400 + i, c.at([4, 50, 58, 114, 122][i]) + c.rng() * 3, -15, { pan: c.rng() * 1.2 - 0.6, fx: distant(4800, 0.3) });
      c.event('alarm', 2, c.at(52), -18, { pan: 0.6, fx: distant(1600, 0.6) });
      c.event('transform', 1, c.at(116), -17, { pan: -0.3, fx: distant(4000, 0.4) });
    },
  };
}

function m5(): Mv {
  return chantMv({
    id: 'm5', title: 'Vessel', note: 'second chant, a tone higher: four voices and the full drum cycle', bpm: 64, root: 'E4', intro: 8, outro: 8, level: -2.5, seed: 505, text: 'oaeuaioeauioa',
    verses: [
      { theme: THEME_C, pre: 0, taiko: TAIKO_SPARSE, vel: 0.72, orn: 0.1, second: true, drone: true },
      { theme: THEME_A, pre: 4, taiko: TAIKO_A, vel: 0.85, orn: 0.3, second: true, drone: true, fourth: true },
      { theme: THEME_B, pre: 6, taiko: TAIKO_BIG, vel: 0.95, orn: 0.5, second: true, drone: true, fourth: true, strings: true, synth: true },
      { theme: THEME_A, pre: 4, taiko: TAIKO_A, vel: 0.88, orn: 0.35, second: true, drone: true, fourth: true, strings: true, synth: true },
    ],
  });
}

function m6(): Mv {
  const rng = mulberry32(606);
  const bars = 88;
  const lowPad = new Part('pad_low', 'pad.warm.swell.dark.still', { sends: { reverb: 0.4 }, gain: 0.7 });
  const glass = new Part('glass', 'pad.glass.swell.mid.lush', { sends: { reverb: 0.55 }, gain: 0.7 });
  const bowl = new Part('bowls', 'mallet.bowl.long.soft', { sends: { reverb: 0.65, delay: 0.3 }, gain: 0.6, pan: -0.25 });
  const kal = new Part('kalimba', 'mallet.kalimba.long.soft', { sends: { reverb: 0.55, delay: 0.4 }, gain: 0.45, pan: 0.35 });
  const sub = new Part('sub', 'bass.sine.sub.soft.mono', { gain: 0.45 });
  const solo = new Choir('solo', 1.22, { sends: { reverb: 0.75, delay: 0.2 }, pan: 0.05, gain: 0.8 }, true);
  const CH: Record<string, { lo: string[]; up: string[] }> = {
    G: { lo: ['G2', 'D3'], up: ['A3', 'B3', 'F#4'] }, Em: { lo: ['E2', 'B2'], up: ['G3', 'A3', 'D4'] },
    C: { lo: ['C2', 'G2'], up: ['E3', 'B3', 'F#4'] }, D: { lo: ['D2', 'A2'], up: ['F#3', 'B3', 'E4'] },
  };
  const ORDER = ['G', 'Em', 'C', 'D', 'G', 'Em', 'C', 'D', 'G', 'C', 'G'];
  const LINES: Record<number, [string, number][]> = {
    2: [['B4', 8], ['E5', 6], ['F#5', 10]], 3: [['A4', 6], ['B4', 4], ['D5', 4], ['E5', 12]], 4: [['D5', 8], ['B4', 4], ['A4', 4], ['B4', 12]],
    5: [['G4', 6], ['A4', 4], ['B4', 6], ['E5', 10]], 6: [['G5', 10], ['F#5', 4], ['E5', 12]], 7: [['F#5', 6], ['E5', 4], ['D5', 4], ['A4', 12]], 8: [['B4', 10], ['A4', 6], ['G4', 12]],
  };
  const POOL = ['D4', 'G4', 'A4', 'B4', 'D5', 'E5', 'G5', 'A5'];
  ORDER.forEach((name, k) => {
    const bar = k * 8, ch = CH[name];
    lowPad.hold(bt(bar), 33, ch.lo, 0.7);
    glass.hold(bt(bar, 1), 32, ch.up, 0.65);
    if (k >= 1) glass.hold(bt(bar, 3), 28, [M(ch.up[2]) + 12], 0.4);
    sub.add(bt(bar), 31.5, ch.lo[0], 0.7);
    const line = LINES[k];
    if (line) { let t = bt(bar, 2); line.forEach(([n, b], i) => { solo.sing(i === line.length - 1 ? 'ua' : ['u', 'a', 'o'][(k + i) % 3], t, b + 0.6, n, 0.7 + (i === line.length - 1 ? 0.1 : 0)); t += b; }); }
  });
  for (let b = 1; b < bars - 2; b++) {
    const n = rng() < 0.55 ? 1 : rng() < 0.45 ? 2 : 0;
    for (let i = 0; i < n; i++) bowl.add(bt(b) + rng() * 4, 6, POOL[Math.floor(rng() * POOL.length)], 0.35 + rng() * 0.4);
  }
  for (let b = 10; b < bars - 6; b += 6) {
    const start = 4 + Math.floor(rng() * 4);
    for (let i = 0; i < 4; i++) kal.add(bt(b, 1) + i * 0.5, 3, POOL[start - i], 0.6 - i * 0.07);
  }
  return {
    id: 'm6', title: 'Floating', note: 'stillness: singing bowls, glass chords, one voice far above', bpm: 48, bars, level: -10,
    parts: [lowPad, glass, bowl, kal, sub, ...solo.all()],
    reverb: { type: 'reverb', size: 0.95, damp: 0.35, predelay: 0.04 }, delay: { type: 'delay', beats: 1.5, feedback: 0.5, tone: 0.4, pingpong: true },
    db: [[0, -5], [8, 0], [80, 0], [88, -6]],
    fxEvents: (c) => {
      for (let i = 0; i < 5; i++) c.event('ping', 600 + i, c.at(6 + i * 17) + c.rng() * 8, -22, { pan: c.rng() * 1.6 - 0.8, pitch: [0.5, 0.75, 1, 0.5, 0.75][i], fx: distant(2600, 0.6) });
    },
  };
}

function m7(): Mv {
  const rng = mulberry32(707);
  const bars = 80;
  const bassv = new Choir('deep', 0.8, { sends: { reverb: 0.6 }, pan: -0.1, gain: 0.9 }, true);
  const tenor = new Choir('tenor', 0.92, { sends: { reverb: 0.65 }, pan: 0.2, gain: 0.55 }, true);
  const pad = new Part('pad', 'pad.dark', { sends: { reverb: 0.45 }, gain: 0.5 });
  const gong = new Part('gong', GONG, { sends: { reverb: 0.6 }, gain: 0.9 });
  const timp = new Part('timpani', 'mallet.timpani.normal.soft', { sends: { reverb: 0.5 }, gain: 0.6 });
  const hull = new Part('hull', 'machine.hull.long.dull', { sends: { reverb: 0.75, delay: 0.25 }, gain: 0.4, pan: 0.45 });
  const chain = new Part('chain', 'machine.chain.normal.dull', { sends: { reverb: 0.7 }, gain: 0.22, pan: -0.5 });
  const tub = new Part('tubular', 'mallet.tubular.long.soft', { sends: { reverb: 0.65, delay: 0.35 }, gain: 0.5, pan: 0.15 });
  const kick = new Part('pulse', 'kick.p40.long.sub.soft', { gain: 0.6 });
  const wind = new Part('air', 'noise.wind.soft', { sends: { reverb: 0.5 }, gain: 0.3, pan: -0.3 });
  const DY: [string, string][] = [['D2', 'A2'], ['D2', 'A2'], ['Eb2', 'Bb2'], ['D2', 'A2'], ['C2', 'G2'], ['D2', 'A2'], ['Eb2', 'Bb2'], ['D2', 'A2']];
  for (let b = 4, k = 0; b < 76; b += 4, k++) {
    const d = DY[k % 8];
    d.forEach((n) => bassv.sing(k % 2 ? 'o' : 'u', bt(b), 15, n, 0.8));
    if (b >= 32 && b < 68) d.forEach((n) => tenor.sing(k % 2 ? 'u' : 'o', bt(b, 2), 13, M(n) + 12, 0.7));
    if (b >= 8 && b < 72 && k % 2 === 1) pad.hold(bt(b), 32.5, k % 4 === 1 ? ['D3', 'Eb3', 'A3'] : ['D3', 'G3', 'A3'], 0.65);
  }
  for (const b of [0, 16, 32, 48, 64]) {
    gong.add(bt(b), 8, b === 32 ? 'D2' : 'D3', 0.9); gong.add(bt(b), 8, 'D2', 0.6);
    if (b > 0) roll(timp, bt(b - 2), 8, 'D2', 0.15, 0.85);
  }
  for (let b = 2; b < bars - 2; b++) {
    if (rng() < 0.22) hull.add(bt(b) + rng() * 4, 4, ['D2', 'A2', 'D3', 'Eb3'][Math.floor(rng() * 4)], 0.5 + rng() * 0.4);
    if (rng() < 0.1) chain.add(bt(b) + rng() * 4, 2, 'A3', 0.6);
    if (b >= 32 && b < 64) kick.add(bt(b), 1, 60, 0.8).add(bt(b, 0.75), 1, 60, 0.5).add(bt(b, 2), 1, 60, 0.7).add(bt(b, 2.75), 1, 60, 0.45);
  }
  // the chant, remembered: its first line on a far bell
  for (const b of [20, 44, 68]) { let t = bt(b); for (const [n, d] of [['A4', 3], ['C5', 1], ['A4', 1], ['G4', 1.5], ['A4', 5.5]] as [string, number][]) { tub.add(t, 4, n, 0.7); t += d; } }
  for (const b of [8, 24, 40, 56]) wind.add(bt(b), 30, b % 16 ? 'A4' : 'D5', 0.6);
  return {
    id: 'm7', title: 'Ghost Line', note: 'the dark middle: deep voices, gongs, the hull, the chant as a memory on a bell', bpm: 54, bars, level: -6.5,
    parts: [...bassv.all(), ...tenor.all(), pad, gong, timp, hull, chain, tub, kick, wind],
    reverb: { type: 'reverb', size: 0.95, damp: 0.45, predelay: 0.05 }, delay: { type: 'delay', beats: 1.5, feedback: 0.45, tone: 0.35, pingpong: true },
    db: [[0, -3], [16, 0], [64, 0], [80, -5]],
    fxEvents: (c) => {
      c.bed('drone', 1, c.at(0), c.at(80) + 4, [[c.at(0), -32], [c.at(8), -20], [c.at(40), -17], [c.at(72), -21], [c.at(80) + 4, -40]]);
      c.bed('reactor', 1, c.at(0), c.at(80) + 4, [[c.at(0), -34], [c.at(16), -22], [c.at(64), -20], [c.at(80) + 4, -44]]);
      for (let i = 0; i < 6; i++) c.event('creak', 700 + i, c.at(5 + i * 12) + c.rng() * 6, -15, { pan: c.rng() * 1.6 - 0.8, fx: distant(1900, 0.5) });
      for (let i = 0; i < 4; i++) c.event('comm', 710 + i, c.at(12 + i * 18) + c.rng() * 5, -17, { pan: c.rng() * 1.2 - 0.6, fx: distant(3000, 0.5) });
      c.event('scrape', 7, c.at(28), -18, { pan: -0.6, fx: distant(2000, 0.6) });
      c.event('horn', 5, c.at(50), -15, { pan: 0.4, fx: distant(900, 0.65) });
      c.event('scrape', 9, c.at(60), -18, { pan: 0.6, fx: distant(2000, 0.6) });
    },
  };
}

function m8(): Mv {
  const rng = mulberry32(808);
  const bars = 168;
  const tLow = new Part('taiko_low', NAGADO, { sends: { reverb: 0.3 }, gain: 1.1, pan: -0.15 });
  const tMid = new Part('taiko_mid', NAGADO, { sends: { reverb: 0.3 }, gain: 0.75, pan: 0.25 });
  const tHi = new Part('taiko_high', NAGADO, { sends: { reverb: 0.3 }, gain: 0.6, pan: -0.4 });
  const shime = new Part('shime', SHIME, { sends: { reverb: 0.3 }, gain: 0.4, pan: 0.4 });
  const dai = new Part('odaiko', ODAIKO, { sends: { reverb: 0.4 }, gain: 1.3 });
  const bass = new Part('bass', 'bass.synthwave', { gain: 0.95 });
  const sarp = new Part('synth_arp', 'arp.synthwave', { sends: { reverb: 0.35, delay: 0.25 }, gain: 0.42, pan: -0.1 });
  const str = new Part('strings', 'strings.marcato.dark.flat', { sends: { reverb: 0.35 }, gain: 0.6, pan: -0.2 });
  const brass = new Part('brass', 'brass.swell.mellow.flat', { sends: { reverb: 0.4 }, gain: 0.6, pan: 0.2 });
  const glock = new Part('glock', 'mallet.glock.normal.hard', { sends: { reverb: 0.45, delay: 0.25 }, gain: 0.3, pan: 0.35 });
  const crash = new Part('crash', 'crash.long.lo.dark', { sends: { reverb: 0.4 }, gain: 0.35 });
  const gong = new Part('gong', GONG, { sends: { reverb: 0.6 }, gain: 1.0 });
  const hi = new Choir('hi', 1.2, { pan: 0.2, gain: 0.9 });
  const lo = new Choir('lo', 1.1, { pan: -0.22, gain: 0.9 });
  const soft = new Choir('soft', 1.15, { sends: { reverb: 0.65 }, gain: 0.6 }, true);
  const LOW = 'X . . x . . X . . . x . X . . . X . . x . . X . . x . . X . X x';
  const MID = '. . x . . x . . x . . x . . x . . . x . . x . . x . . x . x . .';
  const HIGH = '. x . . x . . x . x . . . x . x . x . . x . . x . . x . x . . .';
  const SH = 'X . x . x . X . x . x . X . x .';
  const tri = (r: number): number[] => (r === -2 ? [0, 4, 7] : r === -4 ? [0, 4, 7] : r === 3 ? [0, 4, 7] : [0, 3, 7]); // D minor, Bb, C and F major
  for (let b = 0; b < 160; b += 2) {
    const brk = b >= 80 && b < 96;
    const peak = b >= 96;
    const R = peak ? [0, 3, -4, -2] : [0, 0, -4, -2];
    if (!brk) {
      tLow.grid(b, LOW, 'D2');
      if (b >= 4) tMid.grid(b, MID, 'A2');
      if (b >= 8) tHi.grid(b, HIGH, 'D3');
      if (b >= 12) shime.grid(b, `${SH} ${SH}`, 'A3');
    } else { dai.add(bt(b), 2, 'A1', 0.9); shime.grid(b, 'x . . . . . . . x . . . . . o o', 'A3'); }
    for (let k = 0; k < 2; k++) {
      const bar = b + k, r = R[Math.floor(bar / 4) % 4];
      if (bar >= 16 && bar % 8 === 0) dai.add(bt(bar), 2, 'A1', 1);
      if (bar >= 16 && bar % 8 === 4 && !brk) dai.add(bt(bar), 2, 'A1', 0.7);
      if (bar >= 16 && !brk) [0, 0, 0, 12, 0, 0, 7, 0].forEach((x, i) => bass.add(bt(bar) + i * 0.5, 0.42, 38 + r + x, i % 2 ? 0.65 : 0.9));
      if (brk) bass.add(bt(bar), 3.6, 38 + r, 0.7);
      if (bar >= 48) {
        const t3 = tri(r), base = 62 + r;
        [0, 1, 2, 1, 0, 1, 2, 1].forEach((x, i) => { str.add(bt(bar) + i * 0.5, 0.35, base + t3[x], i % 4 === 0 ? 0.85 : 0.6); if (peak) str.add(bt(bar) + i * 0.5, 0.35, base + 12 + t3[(x + 1) % 3], 0.5); });
      }
      if ((bar >= 32 && bar < 80) || (peak && bar < 152)) { const t3 = tri(r); for (let i = 0; i < 16; i++) sarp.add(bt(bar) + i * 0.25, 0.2, 62 + r + t3[i % 3] + (i % 6 > 2 ? 12 : 0), i % 4 === 0 ? 0.8 : 0.55); }
      if (bar >= 80 && bar % 4 === 0) { const t3 = tri(r); brass.hold(bt(bar), 15.5, [50 + r, 57 + r, 62 + r, 62 + r + t3[1]], 0.75); }
      if (peak && bar % 8 < 4 && bar < 152) { const t3 = tri(r); [2, 1, 0, 2, 1, 0, 2, 1, 0, 2, 1, 0, 2, 1, 0, 1].forEach((x, i) => { if (rng() > 0.2) glock.add(bt(bar) + i * 0.25, 0.5, 86 + r + t3[x] - (i > 8 ? 12 : 0), 0.6); }); }
      if (peak && bar < 128 && bar % 4 === 0) { ['D4', 'G4', 'A4'].forEach((n) => hi.sing('a', bt(bar), 1.5, n, 0.95)); ['D4', 'A4'].forEach((n) => lo.sing('e', bt(bar + 2, 2.5), 0.6, n, 0.8)); }
    }
  }
  ['D4', 'A4'].forEach((n) => { soft.sing('u', bt(80), 30, n, 0.7); soft.sing('ua', bt(88), 30, n === 'D4' ? 'F4' : 'C5', 0.75); });
  // the chant rides over the drums, twice as slow
  const S = scale(M('D4'), MINYO);
  chant(hi, lo, bt(128), stretch([THEME_A[0], THEME_A[1], THEME_B[0]], 2), { S, rng, text: 'aoeaiou', vel: 0.95, orn: 0, second: true, fourth: true });
  for (const b of [16, 48, 96, 128]) crash.add(bt(b), 4, 60, 0.9);
  // the last eight bars: everything rolls
  roll(tLow, bt(152), 32, 'D2', 0.35, 1, 0.25); roll(tMid, bt(154), 24, 'A2', 0.3, 1, 0.25); roll(tHi, bt(156), 16, 'D3', 0.3, 1, 0.25); roll(shime, bt(158), 8, 'A3', 0.4, 1, 0.125);
  gong.add(bt(160), 16, 'D2', 1).add(bt(160), 16, 'D3', 0.7); dai.add(bt(160), 4, 'A1', 1); crash.add(bt(160), 4, 60, 1);
  return {
    id: 'm8', title: 'Pursuit', note: 'a drum ensemble at speed, strings and brass, the chant riding over it', bpm: 126, bars, level: -1,
    parts: [tLow, tMid, tHi, shime, dai, bass, sarp, str, brass, glock, crash, gong, ...hi.all(), ...lo.all(), ...soft.all()],
    reverb: { type: 'reverb', size: 0.82, damp: 0.45 }, delay: { type: 'delay', beats: 0.75, feedback: 0.3, tone: 0.5 },
    db: [[0, -8], [16, -3], [48, -1.5], [80, -1.5], [81, -5], [95, -4], [96, 0], [152, 0.5], [160, 1.5], [168, 0]],
    fxEvents: (c) => {
      c.event('riser', 8, c.at(96) - 3.6, -12); c.event('impact', 8, c.at(96), -7);
      c.event('riser', 9, c.at(160) - 5, -10, { pitch: 0.8 }); c.event('impact', 9, c.at(160), -4);
    },
  };
}

function m9(): Mv {
  const mv = chantMv({
    id: 'm9', title: 'Becoming', note: 'third chant: men and women, strings, the whole drum, then the voices alone', bpm: 60, root: 'D4', intro: 8, outro: 12, level: 0, seed: 909, text: 'aoieaouaeoiau', gong: true,
    verses: [
      { theme: THEME_A, pre: 0, taiko: TAIKO_A, vel: 0.85, orn: 0.3, second: true, drone: true, fourth: true, men: true },
      { theme: THEME_B, pre: 6, taiko: TAIKO_BIG, vel: 0.95, orn: 0.5, second: true, drone: true, fourth: true, men: true, strings: true },
      { theme: THEME_A, pre: 8, taiko: TAIKO_BIG, vel: 1, orn: 0.4, second: true, drone: true, fourth: true, men: true, strings: true, synth: true },
      { theme: [THEME_C[3]], pre: 0, taiko: null, vel: 0.7, orn: 0, second: true, drone: true, men: true, bells: false },
    ],
  });
  return mv;
}

function m10(): Mv {
  const rng = mulberry32(1010);
  const bars = 84;
  const warm = new Part('pad_warm', 'pad.warm.swell.dark.lush', { sends: { reverb: 0.45 }, gain: 0.75 });
  const glass = new Part('glass', 'pad.glass.swell.mid.lush', { sends: { reverb: 0.55 }, gain: 0.5, pan: 0.2 });
  const crot = new Part('crotales', CROT, { sends: { reverb: 0.6, delay: 0.45 }, gain: 0.5, pan: -0.25 });
  const harp = new Part('harp', 'harp', { sends: { reverb: 0.5, delay: 0.25 }, gain: 0.5, pan: 0.3 });
  const sub = new Part('sub', 'bass.sine.sub.soft.mono', { gain: 0.45 });
  const bell = new Part('bell', BELL, { sends: { reverb: 0.65, delay: 0.2 }, gain: 0.5 });
  const dai = new Part('odaiko', ODAIKO, { sends: { reverb: 0.6 }, gain: 0.7 });
  const solo = new Choir('solo', 1.2, { sends: { reverb: 0.8, delay: 0.25 }, gain: 0.75 }, true);
  const CH = [
    { lo: ['D2', 'A2'], up: ['F#3', 'A3', 'E4'] }, { lo: ['B1', 'F#2'], up: ['D3', 'A3', 'F#4'] },
    { lo: ['G1', 'D2'], up: ['B2', 'A3', 'D4'] }, { lo: ['A1', 'E2'], up: ['E3', 'B3', 'D4'] },
  ];
  const S5 = scale(M('D5'), MAJP), S4 = scale(M('D4'), MAJP);
  const MOTS = [THEME_A[0], THEME_A[1], THEME_C[1], THEME_C[2], THEME_C[0]];
  for (let k = 0; k < 21; k++) {
    const bar = k * 4, ch = k === 20 ? CH[0] : CH[k % 4];
    warm.hold(bt(bar), 16.8, [...ch.lo, ...ch.up], 0.7);
    if (k >= 2) glass.hold(bt(bar, 2), 14, ch.up.map((n) => M(n) + 12), 0.55);
    sub.add(bt(bar), 15.6, ch.lo[0], 0.7);
    if (k >= 4 && k <= 17) [...ch.lo, ...ch.up, M(ch.up[0]) + 12].forEach((n, i) => harp.add(bt(bar) + i * 0.5 + (rng() - 0.5) * 0.03, 3, M(n) + 12, 0.6 - i * 0.03));
    if (k % 4 === 0 && k < 20) { let t = bt(bar + 1); for (const [d, b] of MOTS[(k / 4) % 5].notes) { crot.add(t, 4, S5(d), 0.65); t += b; } }
  }
  const sing = (bar: number, p: Ph, S: (i: number) => number) => { let t = bt(bar, 1); p.notes.forEach(([d, b], i) => { solo.sing(i === p.notes.length - 1 ? 'ua' : ['u', 'a', 'o'][i % 3], t, b + 0.5, S(d), 0.75); t += b; }); };
  sing(16, THEME_C[0], S5); sing(48, THEME_C[1], S4); sing(64, THEME_C[3], S5);
  bell.add(bt(0, 2), 8, 'D5', 0.6).add(bt(40), 8, 'A4', 0.5).add(bt(76), 8, 'D5', 0.5);
  dai.add(bt(72), 4, 'D2', 0.6).add(bt(78), 4, 'D2', 0.45);
  return {
    id: 'm10', title: 'Afterimage', note: 'the same notes turned to major: bells, a harp, one voice, rain, and out', bpm: 56, bars, level: -8,
    parts: [warm, glass, crot, harp, sub, bell, dai, ...solo.all()],
    reverb: { type: 'reverb', size: 0.94, damp: 0.38, predelay: 0.04 }, delay: { type: 'delay', beats: 1.5, feedback: 0.5, tone: 0.4, pingpong: true },
    db: [[0, -4], [8, 0], [60, 0], [76, -6], [84, -26]],
    fxEvents: (c) => {
      c.bed('rain', 4, c.at(4), c.at(84) + 4, [[c.at(4), -36], [c.at(16), -17], [c.at(60), -15], [c.at(80), -22], [c.at(84) + 4, -44]]);
      c.event('ping', 1001, c.at(30), -22, { pan: -0.5, pitch: 0.75, fx: distant(3000, 0.6) });
      c.event('ping', 1002, c.at(80), -20, { pan: 0.2, pitch: 0.5, fx: distant(3000, 0.6) });
    },
  };
}

// ------------------------------------------------------------------ render

function toSong(mv: Mv): Song {
  const tracks: Track[] = mv.parts.filter((p) => p.ev.length).map((p) => ({
    name: p.name, patch: p.patch, gate: 1, ...p.o,
    clips: [{ bar: 0, notes: p.ev.map((e) => ({ t: +e.t.toFixed(4), d: +e.d.toFixed(4), n: e.n, v: +e.v.toFixed(2) })) }],
  }));
  const names = new Set<string>();
  for (const t of tracks) { if (names.has(t.name)) throw new Error(`${mv.id}: two tracks named ${t.name}`); names.add(t.name); }
  const bars = TEST_BARS ? Math.min(mv.bars, TEST_BARS) : mv.bars;
  return { title: mv.title, bpm: mv.bpm, bars, tracks, buses: { reverb: mv.reverb, ...(mv.delay ? { delay: mv.delay } : {}) }, tail: 14 };
}
function dbAt(points: [number, number][], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (x <= points[i][0]) { const [b0, d0] = points[i - 1], [b1, d1] = points[i]; return d0 + ((d1 - d0) * (x - b0)) / Math.max(1e-9, b1 - b0); }
  }
  return points[points.length - 1][1];
}
/** RMS of the loudest window of `sec` seconds */
function loudestRms(l: Float32Array, r: Float32Array, sec: number): number {
  const w = Math.min(l.length, Math.round(sec * SR)), hop = Math.round(w / 4);
  let best = 0;
  for (let a = 0; a + w <= l.length; a += hop) {
    let e = 0;
    for (let i = a; i < a + w; i += 3) e += l[i] * l[i] + r[i] * r[i];
    best = Math.max(best, Math.sqrt(e / (2 * Math.ceil(w / 3))));
  }
  return best || 1e-9;
}
function rmsOf(l: Float32Array, from: number, to: number): number {
  let e = 0, n = 0;
  for (let i = from; i < to; i += 7) { e += l[i] * l[i]; n++; }
  return Math.sqrt(e / Math.max(1, n));
}

const ALL = [m1, m2, m3, m4, m5, m6, m7, m8, m9, m10].map((f) => f());
const MOVEMENTS = ONLY ? ALL.filter((m) => ONLY.split(',').includes(m.id)) : ALL;
if (!MOVEMENTS.length) throw new Error(`no movement called ${ONLY}`);
/** bars taken off the end of a movement: the next one enters while the last hit still rings */
const EARLY: Record<string, number> = { m8: 2 };
const secOf = (mv: Mv) => ((TEST_BARS ? Math.min(mv.bars, TEST_BARS) : mv.bars - (EARLY[mv.id] ?? 0)) * 240) / mv.bpm;
const totalSec = MOVEMENTS.reduce((s, m) => s + secOf(m), 0);
log(`${MOVEMENTS.length} movements, ${(totalSec / 60).toFixed(2)} minutes`);
if (!ONLY && !TEST_BARS && totalSec < 3600) throw new Error(`only ${totalSec.toFixed(0)} s of music, an hour was asked for`);

/** [low shelf dB below 120 Hz, high shelf dB above 2.5 kHz] */
const TONE: Record<string, [number, number]> = {
  m1: [-4, 2], m2: [-5, 1], m3: [-4, 1.5], m4: [-7, 3], m5: [-4, 2], m6: [-4, 2], m7: [-4, 2], m8: [-6, 2.5], m9: [-4, 2], m10: [-4, 2],
};
const REF = 0.1; // rms of the loudest ten seconds of the loudest movement, before mastering
const N = Math.ceil((totalSec + 16) * SR);
const mix = { l: new Float32Array(N), r: new Float32Array(N) };
const starts: number[] = [];
const dir = join(OUT_DIR, 'utsusemi');
mkdirSync(dir, { recursive: true });

let at0 = 0;
for (const mv of MOVEMENTS) {
  starts.push(at0);
  const raw = toSong(mv);
  log(`${mv.id} ${mv.title}: ${raw.tracks.length} tracks, ${raw.tracks.reduce((s, t) => s + (t.clips[0].notes?.length ?? 0), 0)} notes, ${secOf(mv).toFixed(0)} s, balancing`);
  // a rendered movement is kept, keyed by its notes and patches, so changing one does not re-render the others
  const stem = join(dir, 'stems', `${mv.id}_${createHash('sha1').update(JSON.stringify(raw)).digest('hex').slice(0, 12)}`);
  let song: Song, st: Stereo;
  if (existsSync(`${stem}.f32`) && existsSync(`${stem}.json`)) {
    song = JSON.parse(readFileSync(`${stem}.json`, 'utf8')) as Song;
    const b = readFileSync(`${stem}.f32`);
    const all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    st = { l: all.slice(0, all.length / 2), r: all.slice(all.length / 2), sr: SR };
  } else {
    song = autoBalance(raw);
    if (ONLY) console.log(song.tracks.map((t) => `  ${t.name.padEnd(14)} gain ${String(t.gain).padEnd(6)} notes ${t.clips[0].notes?.length}`).join('\n'));
    log(`${mv.id} rendering`);
    st = renderSong(song, { sr: SR, raw: true });
    mkdirSync(join(dir, 'stems'), { recursive: true });
    const all = new Float32Array(st.l.length * 2);
    all.set(st.l); all.set(st.r, st.l.length);
    writeFileSync(`${stem}.json`, JSON.stringify(song));
    writeFileSync(`${stem}.f32`, new Uint8Array(all.buffer));
  }
  const [lowDb, highDb] = TONE[mv.id];
  st = applyFx(st, [{ type: 'filter', mode: 'hp', cutoff: 32, q: 0.7 }, { type: 'eq', low: lowDb, lowFreq: 120, mid: 0, high: highDb, highFreq: 2500 }], {}, false);
  const bar = 240 / mv.bpm;
  for (let i = 0; i < st.l.length; i += 64) {
    const g = Math.pow(10, dbAt(mv.db, i / SR / bar) / 20);
    for (let k = i; k < Math.min(st.l.length, i + 64); k++) { st.l[k] *= g; st.r[k] *= g; }
  }
  const body = Math.min(st.l.length, Math.round(secOf(mv) * SR));
  const g = (REF * Math.pow(10, mv.level / 20)) / loudestRms(st.l.subarray(0, body), st.r.subarray(0, body), 10);
  const off = Math.round(at0 * SR);
  const n = Math.min(st.l.length, N - off);
  for (let i = 0; i < n; i++) { mix.l[off + i] += st.l[i] * g; mix.r[off + i] += st.r[i] * g; }
  if (!TEST_BARS) writeFileSync(join(dir, `${mv.id}_${mv.title.toLowerCase().replace(/[^a-z]+/g, '_')}.json`), JSON.stringify(song));
  at0 += secOf(mv);
}

// ------------------------------------------------------------------ rooms, weather, machines

const musicRms = rmsOf(mix.l, 0, Math.floor(totalSec * SR));
log(`music rms ${(20 * Math.log10(musicRms)).toFixed(1)} dBFS`);
const sfxCache = new Map<string, Stereo>();
let cur = 0;
function sfx(kind: Parameters<typeof makeSfx>[0], seed: number, pitch = 1): Stereo {
  const key = `${kind}.${seed}.${pitch}`;
  let st = sfxCache.get(key);
  if (!st) { st = renderSfx(makeSfx(kind, seed, { pitch }), { sr: SR, seed }); sfxCache.set(key, st); }
  return st;
}
MOVEMENTS.forEach((mv, mi) => {
  if (!mv.fxEvents) return;
  const bar = 240 / mv.bpm, endSec = starts[mi] + secOf(mv) + 8;
  const rng = mulberry32(9000 + mi);
  mv.fxEvents({
    rng,
    at: (b, beat = 0) => starts[mi] + (b + beat / 4) * bar,
    bed: (kind, seed, from, to, points, fx) => {
      let st = sfx(kind, seed);
      if (fx) st = applyFx(st, fx);
      const r = rmsOf(st.l, 0, st.l.length), len = st.l.length, xf = Math.min(SR, len >> 2), hop = len - xf;
      const stop = Math.min(to, endSec + 8, N / SR);
      const off = Math.round(from * SR), n = Math.round((stop - from) * SR);
      for (let i = 0; i < n && off + i < N; i++) {
        const pos = i % hop;
        let a = st.l[pos], b = st.r[pos];
        if (pos < xf && i >= hop) { const w = pos / xf; a = a * w + st.l[hop + pos] * (1 - w); b = b * w + st.r[hop + pos] * (1 - w); }
        const gain = (i & 255) === 0 || i === 0 ? (cur = (musicRms * Math.pow(10, dbAt(points, from + i / SR) / 20)) / r) : cur;
        mix.l[off + i] += a * gain; mix.r[off + i] += b * gain;
      }
    },
    event: (kind, seed, at, db, o = {}) => {
      if (at < starts[mi] || at > endSec) return;
      let st = sfx(kind, seed, o.pitch ?? 1);
      if (o.fx) st = applyFx(st, o.fx);
      let peak = 1e-6;
      for (let i = 0; i < st.l.length; i += 3) peak = Math.max(peak, Math.abs(st.l[i]));
      const gain = (musicRms * Math.pow(10, db / 20)) / peak, pan = o.pan ?? 0;
      const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4) * 1.4142, gr = gain * Math.sin(((pan + 1) * Math.PI) / 4) * 1.4142;
      const off = Math.round(at * SR), n = Math.min(st.l.length, N - off);
      for (let i = 0; i < n; i++) { mix.l[off + i] += st.l[i] * gl; mix.r[off + i] += st.r[i] * gr; }
    },
  });
});

// ------------------------------------------------------------------ master

log('mastering');
const fadeIn = 3 * SR;
for (let i = 0; i < Math.min(fadeIn, N); i++) { const g = i / fadeIn; mix.l[i] *= g; mix.r[i] *= g; }
const tail0 = Math.floor(totalSec * SR), tailLen = N - tail0;
for (let i = tail0; i < N; i++) { const g = Math.max(0, 1 - (i - tail0) / tailLen); mix.l[i] *= g * g; mix.r[i] *= g * g; }
// bring the loudest ten seconds to -15 dBFS rms, then catch the drum peaks
const lr = loudestRms(mix.l, mix.r, 10);
const pre = Math.pow(10, -15 / 20) / lr;
for (let i = 0; i < N; i++) { mix.l[i] *= pre; mix.r[i] *= pre; }
{
  const ceil = Math.pow(10, -1.5 / 20);
  let over = 0, worst = 0;
  for (let i = 0; i < N; i++) { const a = Math.max(Math.abs(mix.l[i]), Math.abs(mix.r[i])); if (a > ceil) over++; if (a > worst) worst = a; }
  log(`limiter: ${((100 * over) / N).toFixed(3)} % of samples over the ceiling, worst ${(20 * Math.log10(worst / ceil)).toFixed(1)} dB`);
}
limit(mix.l, mix.r, SR, -1.5, 200);
let end = N;
while (end > 0 && Math.abs(mix.l[end - 1]) < 2e-5 && Math.abs(mix.r[end - 1]) < 2e-5) end--;
const master: Stereo = { l: mix.l.subarray(0, end), r: mix.r.subarray(0, end), sr: SR };
const name = ONLY ? `only_${ONLY.replace(/,/g, '_')}.wav` : TEST_BARS ? 'test.wav' : 'utsusemi_60min.wav';
log(`writing ${name}`);
writeWavFile(join(dir, name), master);
if (!ONLY && !TEST_BARS) {
  log('encoding flac and mp3');
  writeFileSync(join(dir, name.replace('.wav', '.flac')), encodeFlac([master.l, master.r], SR, 16));
  await writeAudioFile(join(dir, name.replace('.wav', '.mp3')), master, { bitrate: 320 });
}

// ------------------------------------------------------------------ report

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const chapters = MOVEMENTS.map((m, i) => ({ start: mmss(starts[i]), length: mmss(secOf(m)), title: m.title, bpm: m.bpm, bars: m.bars, about: m.note }));
if (!ONLY && !TEST_BARS) writeFileSync(join(dir, 'chapters.json'), JSON.stringify({ title: 'Utsusemi', durationSec: +(end / SR).toFixed(1), chapters }, null, 1));
let pk = 0;
for (let i = 0; i < end; i++) pk = Math.max(pk, Math.abs(master.l[i]), Math.abs(master.r[i]));
console.log(`\n${name}  ${mmss(end / SR)}  peak ${(20 * Math.log10(pk)).toFixed(2)} dB`);
for (const c of chapters) console.log(`  ${c.start.padStart(5)}  ${c.title.padEnd(14)} ${String(c.bpm).padStart(3)} bpm  ${c.length}`);
console.log('\ntone per movement:');
MOVEMENTS.forEach((m, i) => {
  const a = Math.floor(starts[i] * SR), b = Math.min(end, a + Math.floor(secOf(m) * SR));
  const an = analyze(master.l.subarray(a, b), master.r.subarray(a, b), SR);
  console.log(`  ${m.id.padEnd(4)} centroid ${an.centroidHz} Hz  ${JSON.stringify(an.bands)}  nan ${an.hasNaN}`);
});
console.log('\nrms and peak per 30 s:');
const rows: string[] = [];
for (let t = 0; t < end / SR; t += 30) {
  const a = Math.floor(t * SR), b = Math.min(end, Math.floor((t + 30) * SR));
  let e = 0, p = 0;
  for (let i = a; i < b; i += 2) { e += master.l[i] * master.l[i] + master.r[i] * master.r[i]; p = Math.max(p, Math.abs(master.l[i])); }
  rows.push(`${mmss(t).padStart(5)} ${(10 * Math.log10(e / (b - a) + 1e-12)).toFixed(1).padStart(6)} ${(20 * Math.log10(p + 1e-9)).toFixed(1).padStart(6)}`);
}
console.log(rows.join('\n'));
log('done');
