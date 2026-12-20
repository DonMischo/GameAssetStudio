// Procedural composer: style + key + scale + seed -> a complete Song (JSON).
// It writes chord progressions, bass lines, arpeggios, drum grooves and melodies with a seeded RNG,
// so the same request always produces the same track, and the result is plain data you can edit.

import type { Clip, FxSpec, Patch, Song, Track } from './types';
import { getPatch } from './bank';
import { autoBalance } from './song';
import { midiToName, mulberry32 } from './util';

export const STYLES = ['synthwave', 'cyberpunk', 'techno', 'ambient', 'orchestral', 'boss', 'dubstep'] as const;
export type Style = (typeof STYLES)[number];

export const SCALES: Record<string, number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
};

const KEYS: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

export interface ComposeOpts {
  style: Style;
  key?: string;
  scale?: keyof typeof SCALES | string;
  bpm?: number;
  /** multiple of 4, default 16 */ bars?: number;
  seed?: number;
  title?: string;
  /** build up from a sparse intro (default). false = every layer plays from the start, good for loops */ intro?: boolean;
  /** make the render wrap its tail into the start */ loop?: boolean;
  /** measure every track and set gains for an even mix (default true) */ balance?: boolean;
}

type Layer = 'kick' | 'snare' | 'hat' | 'perc' | 'bass' | 'pad' | 'arp' | 'lead' | 'stab' | 'strings' | 'brass' | 'timp' | 'harp' | 'choir' | 'bells' | 'riser' | 'sub';

interface StyleCfg {
  bpm: [number, number];
  scales: string[];
  progs: number[][];
  chordBars: number;
  arrangement: Layer[][];
  tracks: Partial<Record<Layer, Omit<Track, 'clips' | 'name'> & { name?: string }>>;
  buses: Song['buses'];
  master: FxSpec[];
  bass: string[];
  arp: ('up' | 'updown' | 'random' | 'broken')[];
  drums: 'synthwave' | 'broken' | 'techno' | 'none' | 'orch' | 'boss' | 'dub';
  leadRange: number;
}

const duckKick = { by: 'kick', amount: 0.55, release: 0.28 };

const CFG: Record<Style, StyleCfg> = {
  synthwave: {
    bpm: [98, 116], scales: ['minor', 'dorian', 'major'],
    progs: [[0, 5, 2, 6], [0, 6, 5, 6], [0, 3, 5, 4], [0, 5, 3, 6]], chordBars: 1,
    arrangement: [['pad', 'hat'], ['pad', 'hat', 'kick', 'bass'], ['pad', 'hat', 'kick', 'snare', 'bass', 'arp'], ['pad', 'hat', 'kick', 'snare', 'bass', 'arp', 'lead']],
    tracks: {
      kick: { patch: 'kick', gain: 1 }, snare: { patch: 'snare.tight', gain: 0.8, sends: { reverb: 0.35 } }, hat: { patch: 'hat', gain: 0.45, pan: 0.2 },
      perc: { patch: 'tom', gain: 0.7, pan: -0.2, sends: { reverb: 0.3 } },
      bass: { patch: 'bass.synthwave', gain: 0.9, duck: duckKick },
      pad: { patch: 'pad.synthwave', gain: 0.55, duck: duckKick, sends: { reverb: 0.2 } },
      arp: { patch: 'arp.synthwave', gain: 0.5, pan: -0.3, sends: { delay: 0.35 } },
      lead: { patch: 'lead.synthwave', gain: 0.6, sends: { reverb: 0.25, delay: 0.25 } },
    },
    buses: { reverb: { type: 'reverb', size: 0.8, damp: 0.5 }, delay: { type: 'delay', beats: 0.75, feedback: 0.4, tone: 4500 } },
    master: [{ type: 'eq', low: 2, high: 1.5 }, { type: 'comp', threshold: -14, ratio: 2.5, attack: 15, release: 150, makeup: 2 }],
    bass: ['rolling', 'pump'], arp: ['up', 'updown'], drums: 'synthwave', leadRange: 5,
  },
  cyberpunk: {
    bpm: [108, 132], scales: ['phrygian', 'harmonic_minor', 'minor'],
    progs: [[0, 0, 5, 4], [0, 1, 0, 6], [0, 5, 3, 4], [0, 6, 5, 4]], chordBars: 1,
    arrangement: [['pad', 'perc'], ['pad', 'perc', 'kick', 'bass'], ['pad', 'kick', 'snare', 'hat', 'bass', 'perc', 'stab'], ['pad', 'kick', 'snare', 'hat', 'bass', 'arp', 'perc', 'stab', 'lead']],
    tracks: {
      kick: { patch: 'kick.hard', gain: 1 }, snare: { patch: 'snare.hard', gain: 0.85, sends: { reverb: 0.25 } }, hat: { patch: 'hat.loose', gain: 0.4, pan: 0.25 },
      perc: { patch: 'rim', gain: 0.55, pan: -0.3, sends: { delay: 0.3 } },
      bass: { patch: 'bass.dark', gain: 0.85, duck: duckKick, fx: [{ type: 'drive', amount: 0.3, mix: 0.4 }] },
      pad: { patch: 'pad.dark', gain: 0.5, duck: duckKick, sends: { reverb: 0.3 } },
      arp: { patch: 'arp.pluck', gain: 0.5, pan: 0.35, sends: { delay: 0.4 } },
      stab: { patch: 'lead.dark', gain: 0.45, pan: -0.2, sends: { reverb: 0.3, delay: 0.2 } },
      lead: { patch: 'lead.saw', gain: 0.55, sends: { reverb: 0.3, delay: 0.3 } },
    },
    buses: { reverb: { type: 'reverb', size: 0.7, damp: 0.6 }, delay: { type: 'delay', beats: 0.75, feedback: 0.45, tone: 3500 } },
    master: [{ type: 'eq', low: 2.5, high: 1 }, { type: 'drive', amount: 0.15, mix: 0.3 }, { type: 'comp', threshold: -13, ratio: 3, attack: 12, release: 120, makeup: 2 }],
    bass: ['acid', 'offbeat', 'pump'], arp: ['random', 'broken'], drums: 'broken', leadRange: 5,
  },
  techno: {
    bpm: [122, 134], scales: ['minor', 'phrygian', 'dorian'],
    progs: [[0, 0, 0, 0], [0, 0, 5, 6], [0, 3, 0, 4]], chordBars: 1,
    arrangement: [['kick', 'hat'], ['kick', 'hat', 'bass', 'perc'], ['kick', 'hat', 'bass', 'perc', 'snare', 'stab'], ['kick', 'hat', 'bass', 'perc', 'snare', 'stab', 'arp', 'pad']],
    tracks: {
      kick: { patch: 'kick.hard', gain: 1 }, snare: { patch: 'clap', gain: 0.7, sends: { reverb: 0.2 } }, hat: { patch: 'openhat', gain: 0.4, pan: 0.2 },
      perc: { patch: 'shaker', gain: 0.4, pan: -0.25 },
      bass: { patch: 'bass.acid', gain: 0.8, duck: duckKick },
      pad: { patch: 'pad.dark', gain: 0.4, duck: duckKick, sends: { reverb: 0.3 } },
      arp: { patch: 'arp.pluck', gain: 0.45, pan: 0.3, sends: { delay: 0.35 } },
      stab: { patch: 'lead.square', gain: 0.4, pan: -0.15, sends: { reverb: 0.35, delay: 0.3 } },
    },
    buses: { reverb: { type: 'reverb', size: 0.65, damp: 0.6 }, delay: { type: 'delay', beats: 0.75, feedback: 0.5, tone: 3000 } },
    master: [{ type: 'comp', threshold: -12, ratio: 3, attack: 10, release: 100, makeup: 2 }],
    bass: ['offbeat', 'acid'], arp: ['random', 'broken'], drums: 'techno', leadRange: 5,
  },
  ambient: {
    bpm: [58, 80], scales: ['lydian', 'major', 'dorian', 'minor'],
    progs: [[0, 4, 5, 3], [0, 3, 4, 0], [0, 5, 3, 4]], chordBars: 2,
    arrangement: [['pad'], ['pad', 'bells'], ['pad', 'bells', 'harp'], ['pad', 'bells', 'harp', 'choir', 'lead']],
    tracks: {
      pad: { patch: 'pad.glass', gain: 0.7, sends: { reverb: 0.4 } },
      choir: { patch: 'pad.choir', gain: 0.45, sends: { reverb: 0.5 } },
      bells: { patch: 'bells', gain: 0.5, pan: 0.3, sends: { reverb: 0.5, delay: 0.4 } },
      harp: { patch: 'harp', gain: 0.55, pan: -0.3, sends: { reverb: 0.4, delay: 0.3 } },
      lead: { patch: 'flute', gain: 0.5, sends: { reverb: 0.5, delay: 0.3 } },
    },
    buses: { reverb: { type: 'reverb', size: 0.95, damp: 0.35 }, delay: { type: 'delay', beats: 1.5, feedback: 0.5, tone: 3000 } },
    master: [{ type: 'eq', high: -1 }],
    bass: [], arp: ['up'], drums: 'none', leadRange: 5,
  },
  orchestral: {
    bpm: [76, 108], scales: ['minor', 'major', 'harmonic_minor', 'dorian'],
    progs: [[0, 5, 3, 4], [0, 3, 6, 2], [0, 4, 5, 3], [0, 2, 5, 4]], chordBars: 1,
    arrangement: [['strings', 'harp'], ['strings', 'harp', 'bass', 'timp'], ['strings', 'harp', 'bass', 'timp', 'lead', 'brass'], ['strings', 'harp', 'bass', 'timp', 'lead', 'brass', 'choir', 'bells', 'perc']],
    tracks: {
      strings: { patch: 'strings', gain: 0.75, sends: { reverb: 0.35 } },
      brass: { patch: 'brass', gain: 0.5, pan: 0.15, sends: { reverb: 0.4 } },
      bass: { patch: 'pizz', gain: 0.8, pan: -0.15, transpose: 0, sends: { reverb: 0.2 } },
      timp: { patch: 'timpani', gain: 0.8, sends: { reverb: 0.35 } },
      harp: { patch: 'harp', gain: 0.5, pan: -0.35, sends: { reverb: 0.4 } },
      choir: { patch: 'choir', gain: 0.45, sends: { reverb: 0.5 } },
      bells: { patch: 'glock', gain: 0.35, pan: 0.35, sends: { reverb: 0.5 } },
      lead: { patch: 'oboe', gain: 0.6, pan: 0.1, sends: { reverb: 0.4 } },
      perc: { patch: 'crash', gain: 0.3, sends: { reverb: 0.4 } },
    },
    buses: { reverb: { type: 'reverb', size: 0.9, damp: 0.45 }, delay: { type: 'delay', beats: 1, feedback: 0.3 } },
    master: [{ type: 'comp', threshold: -18, ratio: 2, attack: 25, release: 250, makeup: 2 }],
    bass: ['walk'], arp: ['updown'], drums: 'orch', leadRange: 5,
  },
  boss: {
    bpm: [140, 164], scales: ['phrygian', 'harmonic_minor', 'minor'],
    progs: [[0, 1, 0, 6], [0, 5, 6, 4], [0, 0, 5, 6]], chordBars: 1,
    arrangement: [['kick', 'snare', 'hat', 'bass', 'strings'], ['kick', 'snare', 'hat', 'bass', 'strings', 'brass', 'timp'], ['kick', 'snare', 'hat', 'bass', 'strings', 'brass', 'timp', 'choir', 'lead', 'stab']],
    tracks: {
      kick: { patch: 'kick.hard', gain: 1 }, snare: { patch: 'snare.hard', gain: 0.85, sends: { reverb: 0.25 } }, hat: { patch: 'hat', gain: 0.4, pan: 0.2 },
      bass: { patch: 'bass.dark', gain: 0.85, duck: duckKick, fx: [{ type: 'drive', amount: 0.4, mix: 0.5 }] },
      strings: { patch: 'strings.staccato', gain: 0.6, pan: -0.2, sends: { reverb: 0.25 } },
      brass: { patch: 'brass.stab', gain: 0.5, pan: 0.2, sends: { reverb: 0.3 } },
      timp: { patch: 'timpani', gain: 0.8, sends: { reverb: 0.3 } },
      choir: { patch: 'choir.oo', gain: 0.45, sends: { reverb: 0.5 } },
      stab: { patch: 'lead.dark', gain: 0.4, sends: { delay: 0.25 } },
      lead: { patch: 'lead.saw', gain: 0.55, sends: { reverb: 0.3, delay: 0.25 } },
    },
    buses: { reverb: { type: 'reverb', size: 0.75, damp: 0.5 }, delay: { type: 'delay', beats: 0.75, feedback: 0.35 } },
    master: [{ type: 'drive', amount: 0.12, mix: 0.3 }, { type: 'comp', threshold: -12, ratio: 3, attack: 8, release: 100, makeup: 2 }],
    bass: ['gallop', 'rolling'], arp: ['broken'], drums: 'boss', leadRange: 5,
  },
  dubstep: {
    // half-time: kick on 1, snare on 3. The wobble bass is built in composeSong so its LFO locks to the tempo.
    bpm: [136, 146], scales: ['minor', 'phrygian', 'harmonic_minor'],
    progs: [[0, 0, 5, 6], [0, 5, 3, 4], [0, 1, 0, 6], [0, 0, 6, 5]], chordBars: 1,
    arrangement: [['pad', 'hat', 'perc'], ['pad', 'hat', 'kick', 'snare', 'sub'], ['pad', 'hat', 'kick', 'snare', 'sub', 'bass', 'stab'], ['pad', 'hat', 'kick', 'snare', 'sub', 'bass', 'stab', 'lead', 'perc']],
    tracks: {
      kick: { patch: 'kick.hard', gain: 1 }, snare: { patch: 'snare.hard', gain: 1.1, sends: { reverb: 0.3 } }, hat: { patch: 'hat', gain: 0.7, pan: 0.2 },
      perc: { patch: 'rim', gain: 0.8, pan: -0.3, sends: { delay: 0.3 } },
      sub: { patch: 'sub.sine.warm.mid', gain: 0.45, duck: duckKick },
      bass: { patch: 'wobble.saw.r2.deep.sine', gain: 0.9, duck: duckKick },
      pad: { patch: 'pad.dark', gain: 0.45, duck: duckKick, sends: { reverb: 0.35 } },
      stab: { patch: 'screech.r4.i5.crushed', gain: 0.9, pan: -0.2, sends: { reverb: 0.25, delay: 0.25 } },
      lead: { patch: 'lead.saw', gain: 0.9, sends: { reverb: 0.3, delay: 0.3 } },
    },
    buses: { reverb: { type: 'reverb', size: 0.7, damp: 0.55 }, delay: { type: 'delay', beats: 0.75, feedback: 0.4, tone: 3500 } },
    master: [{ type: 'eq', low: 2, high: 1 }, { type: 'drive', amount: 0.2, mix: 0.35 }, { type: 'comp', threshold: -12, ratio: 3.5, attack: 8, release: 110, makeup: 2 }],
    bass: ['dub'], arp: ['broken'], drums: 'dub', leadRange: 5,
  },
};

// ------------------------------------------------------------------ helpers

const mod = (a: number, n: number) => ((a % n) + n) % n;

class Theory {
  constructor(readonly keyPc: number, readonly scale: number[]) {}
  /** MIDI note of a scale degree (may be negative or above 6) in the given octave. */
  degree(deg: number, oct: number): number {
    return 12 * (oct + 1) + this.keyPc + this.scale[mod(deg, 7)] + 12 * Math.floor(deg / 7);
  }
  chord(deg: number, oct: number, seventh = false): number[] {
    const d = [deg, deg + 2, deg + 4, ...(seventh ? [deg + 6] : [])];
    return d.map((x) => this.degree(x, oct));
  }
}

function fold(m: number, lo: number, hi: number): number {
  while (m > hi) m -= 12;
  while (m < lo) m += 12;
  return m;
}

const N = (m: number) => midiToName(m);
const blank = (n = 16): string[] => Array.from({ length: n }, () => '.');

function put(row: string[], step: number, len: number, notes: number[], vel?: number): void {
  if (step < 0 || step >= row.length) return;
  row[step] = notes.map(N).join('+') + (vel !== undefined ? `@${vel}` : '');
  for (let i = 1; i < len && step + i < row.length; i++) row[step + i] = '-';
}

// ------------------------------------------------------------------ patterns

const BASS_PATTERNS: Record<string, string[]> = {
  rolling: ['R . R R R . R R R . R R R . 8 R', 'R . R R R . 5 R R . R R R . 8 5'],
  pump: ['R . 8 . R . 8 . R . 8 . R . 8 .', 'R . R . 8 . R . R . R . 8 . 5 .'],
  offbeat: ['. . R . . . R . . . R . . . R .', '. R R . . R R . . R R . . R 5 .'],
  gallop: ['R R . R R R . R R R . R R R . R', 'R R . R R . 8 R R R . R R . 5 R'],
  sustain: ['R - - - - - - - 5 - - - - - R -'],
  walk: ['R - - - 5 - - - 3 - - - 5 - - -', 'R - - - - - R - 5 - - - 3 - 5 -'],
  // long wobble notes with a gap and a pickup before the next bar
  dub: ['R - - - - - - - - - R - - - - -', 'R - - - - - - - . . R - R - 5 -', 'R - - - - - - - R - - - . . 8 8', 'R - - - - - - - 5 - - - - - R -'],
};

function bassBar(kind: string, rng: () => number, th: Theory, deg: number, trans: number): string {
  let tokens: string[];
  if (kind === 'acid') {
    tokens = blank();
    let step = 0;
    while (step < 16) {
      const len = rng() < 0.3 ? 2 : 1;
      if (rng() < 0.82) {
        const d = deg + [0, 0, 0, 2, 4, 7, 1][Math.floor(rng() * 7)];
        const m = fold(th.degree(d, 2), 33, 52) + trans;
        put(tokens as string[], step, len, [m], rng() < 0.3 ? 1 : 0.7);
      }
      step += len;
    }
    return tokens.join(' ');
  }
  const pats = BASS_PATTERNS[kind] ?? BASS_PATTERNS.rolling;
  const pat = pats[Math.floor(rng() * pats.length)].split(' ');
  const root = fold(th.degree(deg, 2), 33, 46) + trans;
  const map: Record<string, number> = { R: root, '5': root + 7, '8': root + 12, '3': root + (th.scale[mod(deg + 2, 7)] - th.scale[mod(deg, 7)] + 12) % 12 };
  return pat.map((t) => (t in map ? N(map[t]) : t)).join(' ');
}

function arpBar(mode: string, rng: () => number, th: Theory, deg: number, oct: number): string {
  const chord = th.chord(deg, oct, true);
  const pool = [...chord, chord[0] + 12, chord[1] + 12];
  const row = blank();
  let idx = 0, dir = 1;
  for (let s = 0; s < 16; s++) {
    if (mode === 'random' && rng() < 0.2) continue;
    let n: number;
    if (mode === 'random') n = pool[Math.floor(rng() * pool.length)];
    else if (mode === 'broken') n = pool[[0, 2, 1, 3, 2, 4, 1, 5][s % 8]];
    else if (mode === 'updown') {
      n = pool[idx];
      idx += dir;
      if (idx >= pool.length - 1 || idx <= 0) dir = -dir;
    } else n = pool[s % 6];
    put(row, s, 1, [n], s % 4 === 0 ? 0.9 : 0.65);
  }
  return row.join(' ');
}

const RHYTHMS: [number, number][][] = [
  [[0, 3], [3, 1], [4, 4], [8, 3], [11, 1], [12, 4]],
  [[0, 2], [2, 2], [4, 4], [8, 2], [10, 2], [12, 4]],
  [[0, 6], [6, 2], [8, 4], [12, 2], [14, 2]],
  [[0, 1], [2, 1], [4, 2], [6, 2], [8, 2], [10, 2], [12, 4]],
  [[0, 4], [4, 4], [8, 8]],
  [[2, 2], [6, 2], [10, 2], [14, 2]],
  [[0, 2], [4, 2], [6, 2], [8, 4], [14, 2]],
];

interface Motif { rhythm: [number, number][][]; walk: number[][] }

function makeMotif(rng: () => number): Motif {
  const r1 = RHYTHMS[Math.floor(rng() * RHYTHMS.length)];
  const r2 = rng() < 0.5 ? r1 : RHYTHMS[Math.floor(rng() * RHYTHMS.length)];
  const walk = [r1, r2].map((r) => r.map(() => [-2, -1, -1, 0, 1, 1, 2][Math.floor(rng() * 7)]));
  return { rhythm: [r1, r2], walk };
}

function leadBar(motif: Motif, half: number, th: Theory, deg: number, prevDeg: { v: number }, oct: number, varied: boolean, rng: () => number): string {
  const row = blank();
  const tones = [0, 2, 4].map((o) => mod(deg + o, 7));
  motif.rhythm[half].forEach(([step, len], i) => {
    let d = prevDeg.v + motif.walk[half][i] + (varied && rng() < 0.25 ? 1 : 0);
    if (step % 4 === 0 || i === motif.rhythm[half].length - 1) {
      // land on the nearest chord tone on strong beats
      let best = d, bd = 99;
      for (let k = d - 3; k <= d + 3; k++) if (tones.includes(mod(k, 7)) && Math.abs(k - d) < bd) { bd = Math.abs(k - d); best = k; }
      d = best;
    }
    d = Math.max(deg - 3, Math.min(deg + 9, d));
    prevDeg.v = d;
    put(row, step, len, [th.degree(d, oct)], step === 0 ? 0.95 : 0.8);
  });
  return row.join(' ');
}

function drumPatterns(kind: StyleCfg['drums'], rng: () => number, bar: number, fill: boolean): Record<'kick' | 'snare' | 'hat' | 'perc', string> {
  const p = (s: string) => s;
  let kick = '', snare = '', hat = '', perc = '';
  switch (kind) {
    case 'synthwave':
      kick = p('X . . . X . . . X . . . X . . .');
      snare = p('. . . . X . . . . . . . X . . .');
      hat = p('x . x . x . x . x . x . x . x x');
      perc = fill ? p('. . . . . . . . . . . . X X x x') : blank().join(' ');
      break;
    case 'broken': {
      const ks = [['X . . X . . X . X . . . . X . .'], ['X . . . . X . . X . X . . . . X'], ['X . . X . . . X . . X . . . X .']];
      kick = ks[bar % 3][0];
      snare = '. . . . . . . . X . . . . . . o';
      hat = Array.from({ length: 16 }, (_, i) => (rng() < 0.85 ? (i % 4 === 2 ? 'X' : rng() < 0.3 ? 'o' : 'x') : '.')).join(' ');
      perc = Array.from({ length: 16 }, () => (rng() < 0.22 ? 'x' : '.')).join(' ');
      break;
    }
    case 'techno':
      kick = 'X . . . X . . . X . . . X . . .';
      snare = '. . . . X . . . . . . . X . . .';
      hat = '. . x . . . x . . . x . . . x .';
      perc = 'x o x x o x x o x o x x x o x x';
      break;
    case 'orch':
      kick = '.'; snare = '.'; hat = '.';
      perc = bar % 4 === 0 ? 'X . . . . . . . . . . . . . . .' : blank().join(' ');
      break;
    case 'dub':
      kick = bar % 4 === 3 ? 'X . . . . . . . . . X . . . X .' : 'X . . . . . . . . . X . . . . .';
      snare = '. . . . . . . . X . . . . . . .';
      hat = 'x . x x x . x . x . x x x . x o';
      perc = bar % 2 ? '. . . . . . x . . . . . . x . .' : '.';
      break;
    case 'boss':
      kick = 'X . X . X . X X X . X . X . X X'.replace(/X \./g, (m) => m);
      snare = '. . . . X . . . . . . . X . . X';
      hat = 'x x x x x x x x x x x x x x x x';
      perc = '.';
      break;
    default:
      kick = snare = hat = perc = blank().join(' ');
  }
  if (fill && kind !== 'none' && kind !== 'orch') snare = 'x . x . x x x x X . X x X X X X';
  return { kick, snare, hat, perc };
}

// ------------------------------------------------------------------ composer

export function composeSong(o: ComposeOpts): Song {
  const cfg = CFG[o.style];
  const seed = o.seed ?? 1;
  const rng = mulberry32(seed * 104729 + o.style.length * 31);
  const pick = <T>(xs: T[]): T => xs[Math.floor(rng() * xs.length)];
  const keyName = o.key ?? pick(['A', 'C', 'D', 'E', 'F#', 'G', 'F', 'B', 'C#']);
  const scaleName = (o.scale as string) ?? pick(cfg.scales);
  const scale = SCALES[scaleName];
  if (!scale) throw new Error(`unknown scale "${scaleName}" (known: ${Object.keys(SCALES).join(', ')})`);
  if (!(keyName in KEYS)) throw new Error(`unknown key "${keyName}"`);
  const th = new Theory(KEYS[keyName], scale);
  const bpm = o.bpm ?? Math.round(cfg.bpm[0] + rng() * (cfg.bpm[1] - cfg.bpm[0]));
  const bars = Math.max(4, Math.round((o.bars ?? 16) / 4) * 4);
  const prog = pick(cfg.progs);
  const bassKind = cfg.bass.length ? pick(cfg.bass) : 'sustain';
  const arpMode = pick(cfg.arp);
  const motifA = makeMotif(rng), motifB = makeMotif(rng);
  const intro = o.intro !== false;

  const layersFor = (phrase: number): Set<Layer> => {
    const full = cfg.arrangement[cfg.arrangement.length - 1];
    if (!intro) return new Set(full);
    return new Set(cfg.arrangement[Math.min(phrase, cfg.arrangement.length - 1)]);
  };

  const clips: Partial<Record<Layer, Clip[]>> = {};
  const addClip = (layer: Layer, bar: number, steps: string) => {
    (clips[layer] ??= []).push({ bar, steps });
  };
  const prevDeg = { v: 7 + 2 };

  for (let b = 0; b < bars; b++) {
    const phrase = Math.floor(b / 4);
    const layers = layersFor(phrase);
    const barInPhrase = b % 4;
    const deg = prog[Math.floor(b / cfg.chordBars) % prog.length];
    const fill = barInPhrase === 3 && phrase < Math.ceil(bars / 4) - 1 + 1 && b % 8 === 7;
    const chordStart = b % cfg.chordBars === 0;
    const lastPhrase = phrase === Math.ceil(bars / 4) - 1;

    const d = drumPatterns(cfg.drums, rng, b, fill);
    if (layers.has('kick') && cfg.drums !== 'none') addClip('kick', b, d.kick);
    if (layers.has('snare')) addClip('snare', b, d.snare);
    if (layers.has('hat')) addClip('hat', b, d.hat);
    if (layers.has('perc')) addClip('perc', b, d.perc);

    if (layers.has('bass')) {
      addClip('bass', b, bassBar(bassKind, rng, th, deg, 0));
    }
    if (layers.has('sub')) {
      const r = blank();
      put(r, 0, 16, [fold(th.degree(deg, 1), 29, 41)], 1);
      addClip('sub', b, r.join(' '));
    }
    if (layers.has('arp')) addClip('arp', b, arpBar(arpMode, rng, th, deg, 4));

    if (chordStart && (layers.has('pad') || layers.has('strings') || layers.has('choir'))) {
      const len = cfg.chordBars * 16;
      const row = blank(len);
      const ch = th.chord(deg, 4, true).map((m) => fold(m, 55, 77));
      put(row, 0, len, ch);
      if (layers.has('pad')) addClip('pad', b, row.join(' '));
      if (layers.has('strings')) {
        if (o.style === 'boss') {
          // driving staccato ostinato on the root
          for (let k = 0; k < cfg.chordBars; k++) {
            const r = blank();
            const root = fold(th.degree(deg, 3), 48, 60);
            for (let s = 0; s < 16; s++) put(r, s, 1, [s % 4 === 3 ? root + 12 : root], s % 4 === 0 ? 0.95 : 0.7);
            addClip('strings', b + k, r.join(' '));
          }
        } else addClip('strings', b, row.join(' '));
      }
      if (layers.has('choir')) {
        const cr = blank(len);
        put(cr, 0, len, th.chord(deg, 3).map((m) => fold(m, 48, 64)).slice(0, 3));
        addClip('choir', b, cr.join(' '));
      }
    }

    if (layers.has('brass')) {
      const r = blank();
      const ch = th.chord(deg, 3).map((m) => fold(m, 46, 66));
      if (o.style === 'boss') {
        put(r, 0, 2, ch, 1);
        put(r, 6, 2, ch, 0.9);
        put(r, 10, 2, ch, 0.9);
      } else if (barInPhrase % 2 === 0) put(r, 0, 12, ch, 0.9);
      addClip('brass', b, r.join(' '));
    }
    if (layers.has('stab')) {
      const r = blank();
      const ch = th.chord(deg, 4).map((m) => fold(m, 58, 74));
      const pat = o.style === 'techno' ? [2, 6, 10, 14] : pick([[3, 6, 10], [2, 7, 11], [4, 10, 13]]);
      for (const s of pat) if (rng() < 0.85) put(r, s, 1, ch, 0.75);
      addClip('stab', b, r.join(' '));
    }
    if (layers.has('timp')) {
      const r = blank();
      const root = fold(th.degree(deg, 2), 40, 52);
      if (o.style === 'boss') for (const s of [0, 4, 8, 12]) put(r, s, 1, [root], s === 0 ? 1 : 0.7);
      else if (barInPhrase % 2 === 0) put(r, 0, 4, [root], 1);
      addClip('timp', b, r.join(' '));
    }
    if (layers.has('harp')) {
      const r = blank();
      const pool = th.chord(deg, o.style === 'ambient' ? 4 : 3, true);
      const ext = [...pool, pool[0] + 12, pool[1] + 12, pool[2] + 12];
      const density = o.style === 'ambient' ? 0.3 : 0.6;
      for (let s = 0; s < 16; s += 2) if (rng() < density) put(r, s, 2, [ext[Math.floor(rng() * ext.length)]], 0.7);
      addClip('harp', b, r.join(' '));
    }
    if (layers.has('bells')) {
      const r = blank();
      const ext = th.chord(deg, 6, true);
      for (const s of [0, 6, 10]) if (rng() < 0.45) put(r, s, 2, [ext[Math.floor(rng() * ext.length)]], 0.55);
      addClip('bells', b, r.join(' '));
    }
    if (layers.has('lead')) {
      const motif = Math.floor(b / 2) % 2 === 0 ? motifA : motifB;
      const varied = phrase % 2 === 1 || lastPhrase;
      if (o.style === 'ambient' || o.style === 'orchestral') {
        // slower, held phrases
        const r = blank();
        const base = th.degree(deg + 7, cfg.leadRange - 1);
        if (barInPhrase % 2 === 0) put(r, 0, 8, [base], 0.8), put(r, 8, 8, [th.degree(deg + 9, cfg.leadRange - 1)], 0.7);
        else put(r, 0, 6, [th.degree(deg + 8, cfg.leadRange - 1)], 0.75), put(r, 8, 8, [th.degree(deg + 7, cfg.leadRange - 1)], 0.7);
        addClip('lead', b, r.join(' '));
      } else addClip('lead', b, leadBar(motif, b % 2, th, deg, prevDeg, cfg.leadRange - 1, varied, rng));
    }
  }

  // orchestral and ambient bass: simple pizzicato / none handled through the 'bass' layer
  const names: Record<string, string> = { kick: 'kick', snare: 'snare', hat: 'hat', perc: 'perc' };
  const tracks: Track[] = [];
  for (const layer of Object.keys(clips) as Layer[]) {
    const t = cfg.tracks[layer];
    const cl = clips[layer];
    if (!t || !cl || !cl.length) continue;
    const track: Track = { ...t, name: names[layer] ?? layer, clips: cl, patch: t.patch };
    if (layer === 'kick' || layer === 'snare' || layer === 'hat' || layer === 'perc') track.pitch = 'C4';
    if (layer === 'timp') track.pitch = undefined;
    if (layer === 'bass' && o.style === 'orchestral') track.transpose = 0;
    if (layer === 'bass' && o.style === 'dubstep') {
      // the wobble speed is a whole fraction or multiple of the beat, so it stays in time with the drums
      const beatHz = bpm / 60;
      const k = pick([0.5, 1, 1.5, 2]);
      const base = getPatch('wobble.saw.r2.deep.sine');
      track.patch = { ...base, id: undefined, name: 'wobble.synced', lfo: { target: 'cutoff', rate: beatHz * k, depth: pick([2.4, 3, 3.4]), shape: pick(['sine', 'sine', 'tri'] as const) } } satisfies Patch;
    }
    tracks.push(track);
  }
  // duck references point at the kick; drop them when there is no kick track
  const hasKick = tracks.some((t) => t.name === 'kick');
  if (!hasKick) for (const t of tracks) delete t.duck;

  const song: Song = {
    title: o.title ?? `${o.style[0].toUpperCase()}${o.style.slice(1)} in ${keyName} ${scaleName.replace('_', ' ')}`,
    bpm,
    bars,
    swing: o.style === 'synthwave' ? 0.05 : o.style === 'ambient' ? 0 : 0.03,
    tracks,
    buses: cfg.buses,
    master: { fx: cfg.master, normalize: -1.5 },
    loop: o.loop,
    seed,
    meta: { style: o.style, key: keyName, scale: scaleName, progression: prog },
  };
  return o.balance === false ? song : autoBalance(song);
}
