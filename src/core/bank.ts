// The tone bank: more than a thousand named patches, generated from instrument families
// crossed with parameter axes. Every patch is plain JSON and distinct in sound.

import type { Adsr, FxSpec, Patch } from './types';

type Opt<T> = [label: string, value: T];

function cart(axes: Opt<any>[][]): { labels: string[]; vals: any[] }[] {
  let acc: { labels: string[]; vals: any[] }[] = [{ labels: [], vals: [] }];
  for (const axis of axes) {
    const next: typeof acc = [];
    for (const a of acc) for (const [label, v] of axis) next.push({ labels: [...a.labels, label], vals: [...a.vals, v] });
    acc = next;
  }
  return acc;
}

const out: Patch[] = [];
const seen = new Set<string>();

function add(id: string, family: string, tags: string[], p: Patch): void {
  if (seen.has(id)) throw new Error(`duplicate patch id ${id}`);
  seen.add(id);
  out.push({ ...p, id, name: id, family, tags });
}

const A = (a: number, d: number, s: number, r: number): Adsr => ({ a, d, s, r });

// ------------------------------------------------------------------ leads
{
  const waves: Opt<Patch['osc']>[] = [
    ['saw', [{ wave: 'saw' }]],
    ['square', [{ wave: 'square' }]],
    ['pulse', [{ wave: 'pulse', pw: 0.33 }]],
    ['super', [{ wave: 'saw', unison: 7, spread: 28 }]],
    ['hollow', [{ wave: 'hollow' }, { wave: 'saw', octave: 1, level: 0.3 }]],
    ['digital', [{ wave: 'digital' }]],
    ['reed', [{ wave: 'reed' }]],
    ['bright', [{ wave: 'bright', unison: 2, spread: 10 }]],
  ];
  const cut: Opt<number>[] = [['dark', 900], ['warm', 2200], ['open', 5000], ['bite', 9000]];
  const fx: Opt<FxSpec[]>[] = [
    ['dry', []],
    ['wide', [{ type: 'chorus', mix: 0.4 }, { type: 'delay', time: 0.22, feedback: 0.3, mix: 0.2 }]],
    ['hall', [{ type: 'delay', time: 0.3, feedback: 0.35, mix: 0.25 }, { type: 'reverb', size: 0.75, mix: 0.3 }]],
    ['grit', [{ type: 'drive', amount: 0.4, mix: 0.6 }, { type: 'chorus', mix: 0.3 }]],
  ];
  const expr: Opt<Patch['vibrato'] | undefined>[] = [['plain', undefined], ['vib', { rate: 5.5, depth: 18, delay: 0.25 }]];
  for (const c of cart([waves, cut, fx, expr])) {
    add(`lead.${c.labels.join('.')}`, 'lead', ['synth', 'lead', 'monophonic'], {
      engine: 'sub', osc: c.vals[0], filter: { cutoff: c.vals[1], q: 1.2, env: 0.8, keytrack: 0.5 },
      fenv: A(0.005, 0.3, 0.4, 0.2), amp: A(0.008, 0.15, 0.75, 0.25), fx: c.vals[2], vibrato: c.vals[3],
    });
  }
}

// ------------------------------------------------------------------ bass
{
  const waves: Opt<string>[] = [['saw', 'saw'], ['square', 'square'], ['pulse', 'pulse'], ['sine', 'sine'], ['tri', 'tri'], ['digital', 'digital']];
  const cut: Opt<number>[] = [['sub', 300], ['warm', 700], ['bite', 1500], ['open', 3000]];
  const env: Opt<number>[] = [['soft', 0.5], ['pluck', 1.5], ['zap', 3]];
  const style: Opt<string>[] = [['mono', 'mono'], ['layer', 'layer'], ['drive', 'drive']];
  for (const c of cart([waves, cut, env, style])) {
    const w = c.vals[0] as string;
    const osc: Patch['osc'] = [w === 'pulse' ? { wave: 'pulse', pw: 0.4 } : { wave: w }];
    if (c.vals[3] === 'layer') osc.push({ wave: 'sine', octave: -1, level: 0.8 });
    add(`bass.${c.labels.join('.')}`, 'bass', ['synth', 'bass'], {
      engine: 'sub', osc, filter: { cutoff: c.vals[1], q: 2.5, env: c.vals[2], keytrack: 0.3 },
      fenv: A(0.001, 0.18, 0.1, 0.1), amp: A(0.004, 0.25, 0.7, 0.12),
      fx: c.vals[3] === 'drive' ? [{ type: 'drive', amount: 0.55, mix: 0.7 }] : [],
    });
  }
}

// ------------------------------------------------------------------ pads
{
  const waves: Opt<Patch['osc']>[] = [
    ['saw', [{ wave: 'saw', unison: 5, spread: 22 }]],
    ['square', [{ wave: 'square', unison: 3, spread: 16 }]],
    ['string', [{ wave: 'strings', unison: 4, spread: 18 }]],
    ['glass', [{ wave: 'glass', unison: 3, spread: 12 }, { wave: 'sine', octave: 1, level: 0.2 }]],
    ['choir', [{ wave: 'vox_a', unison: 3, spread: 14 }]],
    ['warm', [{ wave: 'soft_saw', unison: 5, spread: 20 }]],
  ];
  const att: Opt<number>[] = [['swell', 1.2], ['soft', 0.45], ['quick', 0.1]];
  const cut: Opt<number>[] = [['dark', 700], ['mid', 1800], ['bright', 4500]];
  const motion: Opt<string>[] = [['still', 'still'], ['sweep', 'sweep'], ['lush', 'lush']];
  for (const c of cart([waves, att, cut, motion])) {
    add(`pad.${c.labels.join('.')}`, 'pad', ['synth', 'pad', 'sustained'], {
      engine: 'sub', osc: c.vals[0], filter: { cutoff: c.vals[2], q: 0.9, keytrack: 0.4 },
      amp: A(c.vals[1], 0.5, 0.85, 1.2),
      lfo: c.vals[3] === 'sweep' ? { target: 'cutoff', rate: 0.15, depth: 0.8, shape: 'tri' } : undefined,
      fx: c.vals[3] === 'lush' ? [{ type: 'chorus', mix: 0.45, rate: 0.3 }, { type: 'reverb', size: 0.8, mix: 0.3 }] : [],
    });
  }
}

// ------------------------------------------------------------------ synth plucks / arps
{
  const waves: Opt<Patch['osc']>[] = [
    ['saw', [{ wave: 'saw' }]], ['square', [{ wave: 'square' }]], ['pulse', [{ wave: 'pulse', pw: 0.25 }]],
    ['tri', [{ wave: 'tri' }, { wave: 'sine', octave: 1, level: 0.3 }]], ['super', [{ wave: 'saw', unison: 3, spread: 14 }]],
  ];
  const dec: Opt<number>[] = [['tight', 0.12], ['snap', 0.22], ['mid', 0.4], ['long', 0.9]];
  const cut: Opt<number>[] = [['dull', 1200], ['mid', 3000], ['bright', 7000]];
  const fx: Opt<FxSpec[]>[] = [['dry', []], ['echo', [{ type: 'delay', beats: 0.75, feedback: 0.4, mix: 0.3 }]]];
  for (const c of cart([waves, dec, cut, fx])) {
    const d = c.vals[1] as number;
    add(`arp.${c.labels.join('.')}`, 'arp', ['synth', 'pluck', 'arp'], {
      engine: 'sub', osc: c.vals[0], filter: { cutoff: c.vals[2], q: 1.5, env: 1.5, keytrack: 0.4 },
      fenv: A(0.001, d * 0.8, 0, 0.1), amp: A(0.002, d, 0, 0.08), fx: c.vals[3],
    });
  }
}

// ------------------------------------------------------------------ FM: e-pianos, bells, bass, metal
{
  const ratio: Opt<number>[] = [['r1', 1], ['r2', 2], ['r3', 3], ['r3_5', 3.5], ['r5', 5], ['r7', 7], ['r1_41', 1.414], ['r0_5', 0.5]];
  const index: Opt<number>[] = [['i0_5', 0.5], ['i1', 1], ['i2', 2], ['i4', 4], ['i7', 7]];
  const dec: Opt<number>[] = [['snap', 0.08], ['mid', 0.3], ['long', 1.2]];
  for (const c of cart([ratio, index, dec])) {
    add(`fm.${c.labels.join('.')}`, 'fm', ['fm', 'keys', 'bell'], {
      engine: 'fm', fm: { ratio: c.vals[0], index: c.vals[1], indexDecay: c.vals[2], sustain: 0.12, feedback: c.vals[1] > 3 ? 0.15 : 0 },
      amp: A(0.002, 1.5, 0.3, 0.4),
    });
  }
}

// ------------------------------------------------------------------ Karplus-Strong strings
{
  const dec: Opt<number>[] = [['short', 0.6], ['mid', 1.5], ['long', 3], ['sustain', 6], ['ring', 10]];
  const damp: Opt<number>[] = [['bright', 0.05], ['nylon', 0.35], ['dull', 0.65], ['muted', 0.9]];
  const pos: Opt<number>[] = [['bridge', 0.08], ['mid', 0.22], ['neck', 0.45]];
  const exc: Opt<'noise' | 'saw'>[] = [['noise', 'noise'], ['saw', 'saw']];
  for (const c of cart([dec, damp, pos, exc])) {
    add(`string.${c.labels.join('.')}`, 'string', ['physical', 'plucked', 'acoustic'], {
      engine: 'pluck', pluck: { decay: c.vals[0], damp: c.vals[1], pos: c.vals[2], excite: c.vals[3] },
    });
  }
}

// ------------------------------------------------------------------ organs
{
  const regs: Opt<number[]>[] = [
    ['jazz', [8, 8, 8, 0, 0, 0, 0, 0, 0]], ['full', [8, 8, 8, 8, 8, 8, 8, 8, 8]], ['gospel', [8, 8, 8, 8, 0, 0, 0, 0, 0]],
    ['flute', [0, 0, 8, 0, 4, 0, 0, 0, 0]], ['rock', [8, 8, 8, 0, 0, 0, 0, 0, 8]], ['soft', [4, 0, 8, 4, 0, 0, 0, 0, 0]],
    ['bright', [0, 0, 8, 8, 8, 8, 8, 8, 8]], ['bass', [8, 4, 0, 0, 0, 0, 0, 0, 0]], ['reed', [0, 0, 8, 6, 8, 4, 6, 0, 0]],
    ['church', [8, 6, 8, 6, 4, 4, 2, 2, 0]], ['thin', [0, 0, 0, 8, 8, 0, 8, 0, 0]], ['dark', [8, 8, 6, 0, 0, 0, 0, 0, 0]],
  ];
  const vib: Opt<Patch['vibrato'] | undefined>[] = [['dry', undefined], ['vib', { rate: 6.2, depth: 14 }]];
  const fx: Opt<FxSpec[]>[] = [['plain', []], ['leslie', [{ type: 'phaser', rate: 0.8, depth: 0.5, stages: 2, mix: 0.4 }, { type: 'tremolo', rate: 6, depth: 0.25 }]]];
  for (const c of cart([regs, vib, fx])) {
    add(`organ.${c.labels.join('.')}`, 'organ', ['additive', 'organ', 'sustained'], {
      engine: 'additive', additive: { drawbars: c.vals[0], drift: 2 }, amp: A(0.01, 0.05, 1, 0.08), vibrato: c.vals[1], fx: c.vals[2],
    });
  }
}

// ------------------------------------------------------------------ modal percussion and bells
{
  type Modes = { r: number; t: number; g: number }[];
  const kinds: Opt<{ modes: Modes; drop?: { amount: number; time: number } }>[] = [
    ['marimba', { modes: [{ r: 1, t: 0.6, g: 1 }, { r: 3.9, t: 0.2, g: 0.4 }, { r: 9.2, t: 0.08, g: 0.2 }] }],
    ['vibes', { modes: [{ r: 1, t: 2.5, g: 1 }, { r: 4, t: 1.2, g: 0.35 }, { r: 10, t: 0.3, g: 0.1 }] }],
    ['glock', { modes: [{ r: 1, t: 1.8, g: 1 }, { r: 2.76, t: 1.2, g: 0.4 }, { r: 5.4, t: 0.8, g: 0.25 }, { r: 8.93, t: 0.4, g: 0.15 }] }],
    ['bell', { modes: [{ r: 0.5, t: 4, g: 0.5 }, { r: 1, t: 5, g: 1 }, { r: 1.19, t: 3.5, g: 0.6 }, { r: 1.5, t: 3, g: 0.4 }, { r: 2, t: 2.5, g: 0.6 }, { r: 2.5, t: 2, g: 0.3 }, { r: 3, t: 1.5, g: 0.3 }, { r: 4.2, t: 1, g: 0.2 }] }],
    ['tubular', { modes: [{ r: 1, t: 3.5, g: 1 }, { r: 2.76, t: 2.5, g: 0.5 }, { r: 5.4, t: 1.5, g: 0.3 }, { r: 8.9, t: 0.8, g: 0.15 }] }],
    ['kalimba', { modes: [{ r: 1, t: 1, g: 1 }, { r: 5.4, t: 0.35, g: 0.35 }, { r: 12, t: 0.1, g: 0.1 }] }],
    ['steeldrum', { modes: [{ r: 1, t: 1.2, g: 1 }, { r: 2.02, t: 0.9, g: 0.6 }, { r: 3, t: 0.7, g: 0.35 }, { r: 4.05, t: 0.5, g: 0.2 }] }],
    ['gong', { modes: [{ r: 1, t: 6, g: 0.8 }, { r: 1.5, t: 5, g: 0.5 }, { r: 2.14, t: 5, g: 0.6 }, { r: 2.6, t: 4, g: 0.4 }, { r: 3.3, t: 3, g: 0.3 }, { r: 4.7, t: 2.5, g: 0.25 }, { r: 6.9, t: 2, g: 0.2 }] }],
    ['woodblock', { modes: [{ r: 1, t: 0.08, g: 1 }, { r: 2.3, t: 0.05, g: 0.5 }, { r: 3.7, t: 0.03, g: 0.3 }] }],
    ['timpani', { modes: [{ r: 1, t: 1.2, g: 1 }, { r: 1.5, t: 0.9, g: 0.5 }, { r: 1.99, t: 0.8, g: 0.4 }, { r: 2.44, t: 0.6, g: 0.3 }, { r: 2.9, t: 0.4, g: 0.2 }], drop: { amount: 0.15, time: 0.06 } }],
    ['crotales', { modes: [{ r: 1, t: 3, g: 1 }, { r: 3, t: 2, g: 0.5 }, { r: 5.9, t: 1, g: 0.3 }, { r: 9, t: 0.5, g: 0.2 }] }],
    ['bowl', { modes: [{ r: 1, t: 8, g: 1 }, { r: 2.71, t: 6, g: 0.4 }, { r: 5.1, t: 4, g: 0.25 }] }],
  ];
  const scale: Opt<number>[] = [['short', 0.5], ['normal', 1], ['long', 2]];
  const strike: Opt<number>[] = [['soft', 1500], ['mid', 4000], ['hard', 9000]];
  for (const c of cart([kinds, scale, strike])) {
    const k = c.vals[0] as { modes: Modes; drop?: { amount: number; time: number } };
    add(`mallet.${c.labels.join('.')}`, 'mallet', ['modal', 'percussion', 'bell'], {
      engine: 'modal', modal: { modes: k.modes, strike: 0.3, strikeTone: c.vals[2], decayScale: c.vals[1], pitchDrop: k.drop },
      hold: Math.max(0.05, Math.max(...k.modes.map((m) => m.t)) * c.vals[1] * 0.35),
    });
  }
}

// ------------------------------------------------------------------ voices
{
  const vowels: Opt<'a' | 'e' | 'i' | 'o' | 'u'>[] = [['a', 'a'], ['e', 'e'], ['i', 'i'], ['o', 'o'], ['u', 'u']];
  const shift: Opt<number>[] = [['bass', 0.8], ['tenor', 1], ['child', 1.25]];
  const att: Opt<number>[] = [['hard', 0.03], ['soft', 0.25], ['swell', 0.8]];
  const vib: Opt<number>[] = [['flat', 0], ['vib', 22]];
  for (const c of cart([vowels, shift, att, vib])) {
    add(`voice.${c.labels.join('.')}`, 'voice', ['formant', 'voice', 'choir'], {
      engine: 'formant', formant: { vowel: c.vals[0], shift: c.vals[1], unison: 3, breath: 0.05 }, amp: A(c.vals[2], 0.3, 0.85, 0.3),
      vibrato: c.vals[3] ? { rate: 5.4, depth: c.vals[3], delay: 0.2 } : undefined,
    });
  }
}

// ------------------------------------------------------------------ orchestral sections
{
  const vib = (on: boolean): Patch['vibrato'] => (on ? { rate: 5.2, depth: 24, delay: 0.3 } : undefined);
  for (const c of cart([[['legato', 0.3], ['soft', 0.12], ['marcato', 0.03]], [['dark', 2500], ['bright', 6000]], [['flat', false], ['vib', true]]])) {
    add(`strings.${c.labels.join('.')}`, 'orchestra', ['strings', 'section', 'sustained'], {
      engine: 'sub', osc: [{ wave: 'strings', unison: 5, spread: 16 }], filter: { cutoff: c.vals[1], q: 0.8, keytrack: 0.5 },
      amp: A(c.vals[0], 0.3, 0.9, 0.35), vibrato: vib(c.vals[2]), fx: [{ type: 'chorus', mix: 0.3, rate: 0.4 }],
    });
  }
  for (const c of cart([[['swell', 0.25], ['punch', 0.04], ['stab', 0.01]], [['mellow', 1200], ['bright', 3500]], [['flat', false], ['vib', true]]])) {
    add(`brass.${c.labels.join('.')}`, 'orchestra', ['brass', 'section'], {
      engine: 'sub', osc: [{ wave: 'brass', unison: 2, spread: 8 }], filter: { cutoff: c.vals[1], q: 1, env: 1.8, keytrack: 0.4 },
      fenv: A(c.vals[0] * 0.8 + 0.01, 0.25, 0.5, 0.2), amp: A(c.vals[0], 0.2, 0.85, 0.2), vibrato: vib(c.vals[2]),
    });
  }
  const winds: Opt<{ osc: Patch['osc']; cut: number }>[] = [
    ['flute', { osc: [{ wave: 'flute' }], cut: 9000 }],
    ['clarinet', { osc: [{ wave: 'clarinet' }], cut: 4500 }],
    ['oboe', { osc: [{ wave: 'reed' }], cut: 3500 }],
    ['bassoon', { osc: [{ wave: 'reed', octave: -1 }], cut: 1800 }],
  ];
  for (const c of cart([winds, [['soft', 0.08], ['legato', 0.2]], [['flat', false], ['vib', true]]])) {
    const w = c.vals[0] as { osc: Patch['osc']; cut: number };
    add(`wind.${c.labels.join('.')}`, 'orchestra', ['woodwind', 'solo'], {
      engine: 'sub', osc: w.osc, noise: 0.03, filter: { cutoff: w.cut, q: 0.9, keytrack: 0.5 },
      amp: A(c.vals[1], 0.15, 0.85, 0.15), vibrato: vib(c.vals[2]),
    });
  }
}

// ------------------------------------------------------------------ drums
{
  const lab = (arr: number[], names: string[]): Opt<number>[] => arr.map((v, i) => [names[i], v]);
  const kickStyle: Opt<{ click: number; punch: number }>[] = [['clean', { click: 0.15, punch: 2.5 }], ['punchy', { click: 0.4, punch: 4.5 }], ['sub', { click: 0, punch: 1.2 }]];
  for (const c of cart([lab([40, 50, 60, 75], ['p40', 'p50', 'p60', 'p75']), lab([0.25, 0.45, 0.8], ['short', 'mid', 'long']), kickStyle, [['soft', 0], ['hard', 0.5]]])) {
    add(`kick.${c.labels.join('.')}`, 'drums', ['drum', 'kick'], {
      engine: 'drum', drum: { kind: 'kick', pitch: c.vals[0], decay: c.vals[1], click: c.vals[2].click, punch: c.vals[2].punch, drive: c.vals[3] },
    });
  }
  for (const c of cart([lab([160, 190, 230], ['lo', 'mid', 'hi']), lab([0.12, 0.22, 0.4], ['tight', 'mid', 'loose']), lab([0.1, 0.5, 0.9], ['body', 'balanced', 'snappy']), [['clean', 0], ['hard', 0.5]]])) {
    add(`snare.${c.labels.join('.')}`, 'drums', ['drum', 'snare'], { engine: 'drum', drum: { kind: 'snare', pitch: c.vals[0], decay: c.vals[1], tone: c.vals[2], drive: c.vals[3] } });
  }
  for (const c of cart([lab([0.15, 0.3, 0.6], ['tight', 'mid', 'hall']), lab([0.1, 0.5, 0.9], ['dark', 'mid', 'bright']), [['clean', 0], ['hard', 0.5]]])) {
    add(`clap.${c.labels.join('.')}`, 'drums', ['drum', 'clap'], { engine: 'drum', drum: { kind: 'clap', decay: c.vals[0], tone: c.vals[1], drive: c.vals[2] } });
  }
  for (const c of cart([lab([263, 340, 440], ['lo', 'mid', 'hi']), lab([0.03, 0.06, 0.1], ['tick', 'mid', 'loose']), lab([0.1, 0.5, 0.9], ['dark', 'mid', 'bright'])])) {
    add(`hat.${c.labels.join('.')}`, 'drums', ['drum', 'hat'], { engine: 'drum', drum: { kind: 'hat', pitch: c.vals[0], decay: c.vals[1], tone: c.vals[2] } });
  }
  for (const c of cart([lab([263, 340, 440], ['lo', 'mid', 'hi']), lab([0.2, 0.35, 0.6], ['short', 'mid', 'long']), lab([0.2, 0.8], ['dark', 'bright'])])) {
    add(`openhat.${c.labels.join('.')}`, 'drums', ['drum', 'hat', 'open'], { engine: 'drum', drum: { kind: 'openhat', pitch: c.vals[0], decay: c.vals[1], tone: c.vals[2] } });
  }
  for (const c of cart([lab([70, 95, 125, 160, 200, 260], ['t1', 't2', 't3', 't4', 't5', 't6']), lab([0.2, 0.35, 0.6], ['short', 'mid', 'long'])])) {
    add(`tom.${c.labels.join('.')}`, 'drums', ['drum', 'tom'], { engine: 'drum', drum: { kind: 'tom', pitch: c.vals[0], decay: c.vals[1] } });
  }
  for (const c of cart([lab([0.04, 0.08, 0.15], ['short', 'mid', 'long']), lab([0.2, 0.8], ['dark', 'bright'])])) {
    add(`rim.${c.labels.join('.')}`, 'drums', ['drum', 'rim'], { engine: 'drum', drum: { kind: 'rim', decay: c.vals[0], tone: c.vals[1] } });
    add(`snap.${c.labels.join('.')}`, 'drums', ['drum', 'snap'], { engine: 'drum', drum: { kind: 'snap', decay: c.vals[0], tone: c.vals[1] } });
  }
  for (const c of cart([lab([0.2, 0.35, 0.6], ['short', 'mid', 'long']), lab([1, 1.4], ['std', 'high'])])) {
    add(`cowbell.${c.labels.join('.')}`, 'drums', ['drum', 'perc'], { engine: 'drum', drum: { kind: 'cowbell', decay: c.vals[0], pitch: c.vals[1] } });
  }
  for (const c of cart([lab([0.8, 1.6, 2.6], ['short', 'mid', 'long']), lab([263, 340], ['lo', 'hi']), lab([0.3, 0.8], ['dark', 'bright'])])) {
    add(`crash.${c.labels.join('.')}`, 'drums', ['drum', 'cymbal'], { engine: 'drum', drum: { kind: 'crash', decay: c.vals[0], pitch: c.vals[1], tone: c.vals[2] } });
  }
  for (const c of cart([lab([0.08, 0.14, 0.25], ['short', 'mid', 'long']), lab([0.2, 0.8], ['dark', 'bright'])])) {
    add(`shaker.${c.labels.join('.')}`, 'drums', ['drum', 'shaker'], { engine: 'drum', drum: { kind: 'shaker', decay: c.vals[0], tone: c.vals[1] } });
  }
}

// ------------------------------------------------------------------ noise textures
{
  const kinds: Opt<{ color: 'white' | 'pink' | 'brown'; type: 'lp' | 'hp' | 'bp'; f0: number; f1: number; sweep: number; att: number; rel: number }>[] = [
    ['wind', { color: 'pink', type: 'bp', f0: 400, f1: 900, sweep: 4, att: 1.2, rel: 1.5 }],
    ['riser', { color: 'white', type: 'bp', f0: 200, f1: 8000, sweep: 3, att: 2.8, rel: 0.1 }],
    ['faller', { color: 'white', type: 'bp', f0: 8000, f1: 200, sweep: 3, att: 0.05, rel: 2.5 }],
    ['hiss', { color: 'white', type: 'hp', f0: 6000, f1: 6000, sweep: 1, att: 0.05, rel: 0.4 }],
    ['rumble', { color: 'brown', type: 'lp', f0: 120, f1: 80, sweep: 3, att: 0.6, rel: 1.2 }],
    ['swish', { color: 'pink', type: 'bp', f0: 1000, f1: 3500, sweep: 0.4, att: 0.1, rel: 0.2 }],
  ];
  const q: Opt<number>[] = [['soft', 0.7], ['narrow', 2], ['ring', 5], ['whistle', 10]];
  for (const c of cart([kinds, q])) {
    const k = c.vals[0] as (typeof kinds)[number][1];
    add(`noise.${c.labels.join('.')}`, 'noise', ['noise', 'texture', 'fx'], {
      engine: 'noise', noiseGen: { color: k.color, type: k.type, f0: k.f0, f1: k.f1, sweep: k.sweep, q: c.vals[1] }, amp: A(k.att, 0.2, 1, k.rel), hold: k.sweep,
    });
  }
}

// ------------------------------------------------------------------ dubstep: wobble basses
// The LFO rate is in Hz. The composer writes the same patches with the rate locked to the tempo.
{
  type Osc = NonNullable<Patch['osc']>;
  const waves: Opt<Osc>[] = [
    ['saw', [{ wave: 'saw' }, { wave: 'sine', octave: -1, level: 0.6 }]],
    ['square', [{ wave: 'square' }, { wave: 'sine', octave: -1, level: 0.6 }]],
    ['super', [{ wave: 'saw', unison: 5, spread: 30 }, { wave: 'sine', octave: -1, level: 0.6 }]],
    ['growl', [{ wave: 'growl' }, { wave: 'sine', octave: -1, level: 0.6 }]],
    ['wub', [{ wave: 'wub' }, { wave: 'sine', octave: -1, level: 0.5 }]],
    ['fold', [{ wave: 'fold' }, { wave: 'square', octave: -1, level: 0.4 }]],
  ];
  const rate: Opt<number>[] = [['r0_5', 0.5], ['r1', 1], ['r1_5', 1.5], ['r2', 2], ['r3', 3], ['r4', 4], ['r6', 6], ['r8', 8]];
  const depth: Opt<number>[] = [['mild', 1.6], ['deep', 3.2]];
  // a square LFO below 2 Hz would not have flipped yet within the first moments of a note, so it only gets the faster rates
  const combos = [
    ...cart([waves, rate, depth, [['sine', 'sine'] as Opt<'sine' | 'square'>]]),
    ...cart([waves, rate.filter((r) => r[1] >= 2), depth, [['square', 'square'] as Opt<'sine' | 'square'>]]),
  ];
  for (const c of combos) {
    add(`wobble.${c.labels.join('.')}`, 'dub', ['dubstep', 'wobble', 'bass'], {
      engine: 'sub', osc: c.vals[0], filter: { cutoff: 140, q: 5, keytrack: 0.45 },
      lfo: { target: 'cutoff', rate: c.vals[1], depth: c.vals[2], shape: c.vals[3] },
      amp: A(0.004, 0.1, 1, 0.1), fx: [{ type: 'drive', amount: 0.55, mix: 0.7 }],
    });
  }
}

// ------------------------------------------------------------------ dubstep: growls and talking basses
{
  // FM growl: a deep FM tone whose index is swept by an LFO
  const ratio: Opt<number>[] = [['r0_5', 0.5], ['r1', 1], ['r2', 2], ['r3', 3]];
  const idx: Opt<number>[] = [['i3', 3], ['i6', 6], ['i10', 10]];
  const rate: Opt<number>[] = [['r2', 2], ['r4', 4], ['r8', 8]];
  for (const c of cart([ratio, idx, rate])) {
    add(`growl.fm.${c.labels.join('.')}`, 'dub', ['dubstep', 'growl', 'fm', 'bass'], {
      engine: 'fm', fm: { ratio: c.vals[0], index: c.vals[1], feedback: 0.35 },
      lfo: { target: 'fm', rate: c.vals[2], depth: 0.7, shape: 'tri' },
      filter: { cutoff: 3500, q: 1.2 }, amp: A(0.004, 0.1, 1, 0.12), fx: [{ type: 'drive', amount: 0.7, mix: 0.8 }],
    });
  }
  // vowel growl: a resonant band-pass swept like a mouth saying "yoi-yoi"
  const wave: Opt<string>[] = [['saw', 'saw'], ['growl', 'growl'], ['square', 'square']];
  const q: Opt<number>[] = [['q4', 4], ['q9', 9]];
  const r: Opt<number>[] = [['r2', 2], ['r3', 3], ['r4', 4], ['r6', 6]];
  const sh: Opt<'sine' | 'tri'>[] = [['sine', 'sine'], ['tri', 'tri']];
  for (const c of cart([wave, q, r, sh])) {
    add(`growl.vowel.${c.labels.join('.')}`, 'dub', ['dubstep', 'growl', 'talking', 'bass'], {
      engine: 'sub', osc: [{ wave: c.vals[0], unison: 3, spread: 14 }],
      filter: { type: 'bp', cutoff: 700, q: c.vals[1], keytrack: 0.2 },
      lfo: { target: 'cutoff', rate: c.vals[2], depth: 1.3, shape: c.vals[3] },
      amp: A(0.004, 0.1, 1, 0.1), fx: [{ type: 'drive', amount: 0.75, mix: 0.85 }],
    });
  }
  // random stepped growl (sample and hold), the "robot talking" sound
  const rw: Opt<string>[] = [['saw', 'saw'], ['square', 'square'], ['growl', 'growl']];
  const rr: Opt<number>[] = [['r4', 4], ['r8', 8], ['r12', 12]];
  const rt: Opt<'bp' | 'lp'>[] = [['bp', 'bp'], ['lp', 'lp']];
  for (const c of cart([rw, rr, rt])) {
    add(`growl.robot.${c.labels.join('.')}`, 'dub', ['dubstep', 'growl', 'stepped', 'bass'], {
      engine: 'sub', osc: [{ wave: c.vals[0], unison: 2, spread: 10 }],
      filter: { type: c.vals[2], cutoff: 600, q: 7, keytrack: 0.2 },
      lfo: { target: 'cutoff', rate: c.vals[1], depth: 1.6, shape: 'sh' },
      amp: A(0.004, 0.1, 1, 0.1), fx: [{ type: 'crush', bits: 9, mix: 0.5 }, { type: 'drive', amount: 0.6, mix: 0.7 }],
    });
  }
}

// ------------------------------------------------------------------ reese basses
{
  type Lfo = Exclude<Patch['lfo'], undefined | unknown[]>;
  const waves: Opt<'saw' | 'square' | 'hoover'>[] = [['saw', 'saw'], ['square', 'square'], ['hoover', 'hoover']];
  const det: Opt<number>[] = [['d10', 10], ['d25', 25], ['d45', 45]];
  const cut: Opt<number>[] = [['dark', 500], ['mid', 1100], ['bright', 2500]];
  const motion: Opt<Lfo | undefined>[] = [
    ['still', undefined],
    ['slow', { target: 'cutoff', rate: 0.25, depth: 0.7, shape: 'tri' }],
    ['fast', { target: 'cutoff', rate: 1.5, depth: 1.1, shape: 'sine' }],
  ];
  for (const c of cart([waves, det, cut, motion])) {
    add(`reese.${c.labels.join('.')}`, 'dub', ['dnb', 'reese', 'bass'], {
      engine: 'sub', osc: [{ wave: c.vals[0], unison: 3, spread: (c.vals[1] as number) * 2 }, { wave: 'sine', octave: -1, level: 0.5 }],
      filter: { cutoff: c.vals[2], q: 2.2, keytrack: 0.4 }, lfo: c.vals[3],
      amp: A(0.01, 0.2, 0.9, 0.2), fx: [{ type: 'chorus', mix: 0.3, rate: 0.2 }, { type: 'drive', amount: 0.35, mix: 0.5 }],
    });
  }
}

// ------------------------------------------------------------------ screeches and hard leads
{
  const ratio: Opt<number>[] = [['r3', 3], ['r4', 4], ['r5', 5], ['r7', 7]];
  const idx: Opt<number>[] = [['i5', 5], ['i9', 9], ['i14', 14]];
  const fx: Opt<FxSpec[]>[] = [
    ['hard', [{ type: 'drive', amount: 0.85, mix: 1 }, { type: 'eq', low: -6, high: 3 }, { type: 'limiter', ceiling: -1.5 }]],
    ['crushed', [{ type: 'crush', bits: 7, down: 2, mix: 0.7 }, { type: 'drive', amount: 0.6, mix: 0.7 }]],
  ];
  for (const c of cart([ratio, idx, fx])) {
    add(`screech.${c.labels.join('.')}`, 'dub', ['dubstep', 'screech', 'lead'], {
      engine: 'fm', fm: { ratio: c.vals[0], index: c.vals[1], indexDecay: 0.6, sustain: 0.5, feedback: 0.4 },
      filter: { type: 'hp', cutoff: 260, q: 0.9 }, amp: A(0.003, 0.2, 0.85, 0.15), vibrato: { rate: 5.5, depth: 30, delay: 0.1 }, fx: c.vals[2],
    });
  }
}

// ------------------------------------------------------------------ pure sub tones (play them at a note; for a fixed frequency use the tone generator)
{
  const waves: Opt<Patch['osc']>[] = [
    ['sine', [{ wave: 'sine' }]],
    ['tri', [{ wave: 'tri' }]],
    ['third', [{ wave: 'h:1,0,0.22' }]],
    ['subsq', [{ wave: 'sub' }, { wave: 'sine', octave: 1, level: 0.12 }]],
  ];
  const sat: Opt<FxSpec[]>[] = [
    ['pure', []],
    ['warm', [{ type: 'drive', amount: 0.3, mix: 1 }]],
    ['hot', [{ type: 'drive', amount: 0.7, mix: 1 }, { type: 'eq', low: 2 }, { type: 'limiter', ceiling: -1.5 }]],
  ];
  const env: Opt<Adsr>[] = [['short', A(0.004, 0.12, 0.35, 0.1)], ['mid', A(0.006, 0.4, 0.8, 0.2)], ['long', A(0.01, 1, 1, 0.5)]];
  for (const c of cart([waves, sat, env])) {
    add(`sub.${c.labels.join('.')}`, 'dub', ['sub', 'bass', 'sine'], { engine: 'sub', osc: c.vals[0], amp: c.vals[2], fx: c.vals[1] });
  }
}

// ------------------------------------------------------------------ sub drops (play a note, hear the pitch fall)
{
  const pitch: Opt<number>[] = [['p30', 30], ['p38', 38], ['p48', 48]];
  const dec: Opt<number>[] = [['d0_8', 0.8], ['d1_6', 1.6], ['d3', 3]];
  const drv: Opt<number>[] = [['clean', 0], ['hard', 0.6]];
  const punch: Opt<number>[] = [['soft', 1.2], ['dive', 3.5]];
  for (const c of cart([pitch, dec, drv, punch])) {
    add(`subdrop.${c.labels.join('.')}`, 'dub', ['sub', 'drop', 'impact'], {
      engine: 'drum', drum: { kind: 'kick', pitch: c.vals[0], decay: c.vals[1], click: 0, punch: c.vals[3], drive: c.vals[2] }, hold: c.vals[1],
    });
  }
}

// ------------------------------------------------------------------ braams: big cinematic horns (the Inception / Pacific Rim blare)
{
  const waves: Opt<Patch['osc']>[] = [
    ['brass', [{ wave: 'brass', unison: 3, spread: 22 }, { wave: 'saw', octave: -1, level: 0.5 }]],
    ['saw', [{ wave: 'saw', unison: 5, spread: 30 }, { wave: 'square', octave: -1, level: 0.4 }]],
    ['strings', [{ wave: 'strings', unison: 4, spread: 24 }, { wave: 'saw', octave: -1, level: 0.5 }]],
    ['hoover', [{ wave: 'hoover', unison: 3, spread: 26 }, { wave: 'sine', octave: -1, level: 0.7 }]],
  ];
  const cut: Opt<number>[] = [['dark', 900], ['mid', 2200], ['bright', 5000]];
  const dist: Opt<number>[] = [['clean', 0.15], ['hard', 0.75]];
  const size: Opt<{ r: number; room: number }>[] = [['short', { r: 1.2, room: 0.7 }], ['long', { r: 3, room: 0.92 }]];
  for (const c of cart([waves, cut, dist, size])) {
    const sz = c.vals[3] as { r: number; room: number };
    add(`braam.${c.labels.join('.')}`, 'cinematic', ['braam', 'horn', 'cinematic'], {
      engine: 'sub', osc: c.vals[0], filter: { cutoff: c.vals[1] * 0.35, q: 1.1, env: 2.2, keytrack: 0.3 },
      fenv: A(0.18, 1.2, 0.6, 0.6), amp: A(0.1, 0.8, 0.85, sz.r), vibrato: { rate: 4.5, depth: 14, delay: 0.5 },
      fx: [{ type: 'drive', amount: c.vals[2], mix: 0.8 }, { type: 'reverb', size: sz.room, mix: 0.3 }, { type: 'limiter', ceiling: -1.5 }],
    });
  }
}

// ------------------------------------------------------------------ industrial / mech hits (giant robots, hulls, anvils)
{
  type Modes = { r: number; t: number; g: number }[];
  const kinds: Opt<Modes>[] = [
    ['anvil', [{ r: 1, t: 1.6, g: 1 }, { r: 2.32, t: 1.2, g: 0.7 }, { r: 3.9, t: 0.8, g: 0.5 }, { r: 6.1, t: 0.4, g: 0.35 }]],
    ['pipe', [{ r: 1, t: 2.4, g: 1 }, { r: 2.76, t: 1.6, g: 0.6 }, { r: 5.4, t: 0.9, g: 0.4 }, { r: 8.9, t: 0.5, g: 0.3 }]],
    ['plate', [{ r: 1, t: 2, g: 0.8 }, { r: 1.59, t: 1.8, g: 0.7 }, { r: 2.14, t: 1.6, g: 0.7 }, { r: 2.65, t: 1.4, g: 0.6 }, { r: 3.5, t: 1, g: 0.5 }, { r: 5.1, t: 0.8, g: 0.4 }]],
    ['girder', [{ r: 1, t: 3, g: 1 }, { r: 1.5, t: 2.5, g: 0.5 }, { r: 2.5, t: 1.6, g: 0.4 }, { r: 4.3, t: 1, g: 0.3 }]],
    ['chain', [{ r: 1, t: 0.4, g: 0.8 }, { r: 2.1, t: 0.3, g: 0.7 }, { r: 3.3, t: 0.25, g: 0.6 }, { r: 5.7, t: 0.2, g: 0.6 }, { r: 8.3, t: 0.15, g: 0.5 }]],
    ['hull', [{ r: 1, t: 4, g: 1 }, { r: 1.38, t: 3.2, g: 0.6 }, { r: 1.97, t: 2.6, g: 0.5 }, { r: 2.9, t: 1.8, g: 0.4 }, { r: 4.4, t: 1, g: 0.3 }]],
    ['container', [{ r: 1, t: 1.1, g: 1 }, { r: 1.7, t: 0.9, g: 0.7 }, { r: 2.9, t: 0.6, g: 0.5 }, { r: 4.8, t: 0.4, g: 0.4 }, { r: 7.4, t: 0.2, g: 0.3 }]],
    ['engine', [{ r: 1, t: 0.7, g: 1 }, { r: 2, t: 0.5, g: 0.9 }, { r: 3, t: 0.4, g: 0.7 }, { r: 4.01, t: 0.3, g: 0.6 }, { r: 5.02, t: 0.2, g: 0.4 }]],
  ];
  const scale: Opt<number>[] = [['short', 0.5], ['normal', 1], ['long', 2]];
  const strike: Opt<number>[] = [['dull', 1200], ['hard', 8000]];
  for (const c of cart([kinds, scale, strike])) {
    const modes = c.vals[0] as Modes;
    add(`machine.${c.labels.join('.')}`, 'cinematic', ['modal', 'industrial', 'metal', 'impact'], {
      engine: 'modal', modal: { modes, strike: 0.5, strikeTone: c.vals[2], decayScale: c.vals[1], inharm: 0.02 },
      hold: Math.max(0.05, Math.max(...modes.map((m) => m.t)) * c.vals[1] * 0.3), fx: [{ type: 'drive', amount: 0.2, mix: 0.4 }],
    });
  }
}

// ------------------------------------------------------------------ servos, motors and robot whines
{
  const waves: Opt<string>[] = [['saw', 'saw'], ['square', 'square']];
  const cut: Opt<number>[] = [['lo', 600], ['mid', 1400], ['hi', 3000]];
  const rate: Opt<number>[] = [['slow', 8], ['mid', 18], ['fast', 35]];
  const dep: Opt<number>[] = [['calm', 30], ['wild', 90]];
  for (const c of cart([waves, cut, rate, dep])) {
    add(`servo.${c.labels.join('.')}`, 'cinematic', ['servo', 'robot', 'mechanical'], {
      engine: 'sub', osc: [{ wave: c.vals[0], unison: 2, spread: 6 }], filter: { type: 'bp', cutoff: c.vals[1], q: 7, keytrack: 0.4 },
      lfo: { target: 'pitch', rate: c.vals[2], depth: c.vals[3], shape: 'sine' }, amp: A(0.06, 0.2, 0.9, 0.15), noise: 0.04,
      fx: [{ type: 'crush', bits: 10, mix: 0.3 }],
    });
  }
}

export const BANK: readonly Patch[] = out;

/** Friendly short names for the patches the composer and the docs use most. */
export const ALIASES: Record<string, string> = {
  'kick': 'kick.p50.mid.punchy.soft',
  'kick.808': 'kick.p40.long.sub.soft',
  'kick.hard': 'kick.p60.short.punchy.hard',
  'snare': 'snare.mid.mid.balanced.clean',
  'snare.tight': 'snare.hi.tight.snappy.clean',
  'snare.hard': 'snare.lo.mid.snappy.hard',
  'clap': 'clap.mid.mid.clean',
  'hat': 'hat.mid.tick.bright',
  'hat.loose': 'hat.mid.loose.mid',
  'openhat': 'openhat.mid.mid.bright',
  'tom': 'tom.t3.mid',
  'tom.lo': 'tom.t1.long',
  'rim': 'rim.short.bright',
  'shaker': 'shaker.mid.bright',
  'crash': 'crash.mid.lo.bright',
  'cowbell': 'cowbell.mid.std',
  'lead.synthwave': 'lead.super.open.wide.vib',
  'lead.saw': 'lead.saw.open.hall.vib',
  'lead.dark': 'lead.pulse.warm.grit.plain',
  'lead.square': 'lead.square.warm.wide.plain',
  'bass.synthwave': 'bass.saw.warm.pluck.layer',
  'bass.dark': 'bass.saw.bite.zap.drive',
  'bass.sub': 'bass.sine.sub.soft.mono',
  'bass.acid': 'bass.saw.open.zap.mono',
  'pad.synthwave': 'pad.saw.swell.mid.lush',
  'pad.dark': 'pad.square.soft.dark.sweep',
  'pad.glass': 'pad.glass.swell.bright.lush',
  'pad.choir': 'pad.choir.swell.mid.lush',
  'pad.strings': 'pad.string.soft.mid.lush',
  'arp.synthwave': 'arp.super.snap.bright.echo',
  'arp.pluck': 'arp.pulse.tight.mid.dry',
  'arp.bell': 'fm.r3_5.i2.long',
  'keys.ep': 'fm.r1.i1.long',
  'keys.organ': 'organ.jazz.vib.leslie',
  'guitar': 'string.long.nylon.mid.noise',
  'harp': 'string.sustain.bright.neck.noise',
  'pizz': 'string.short.nylon.mid.noise',
  'strings': 'strings.legato.dark.vib',
  'strings.staccato': 'strings.marcato.bright.flat',
  'brass': 'brass.swell.mellow.vib',
  'brass.stab': 'brass.stab.bright.flat',
  'flute': 'wind.flute.legato.vib',
  'clarinet': 'wind.clarinet.soft.flat',
  'oboe': 'wind.oboe.legato.vib',
  'bassoon': 'wind.bassoon.soft.flat',
  'choir': 'voice.a.tenor.swell.vib',
  'choir.oo': 'voice.u.bass.swell.vib',
  'bells': 'mallet.bell.normal.mid',
  'glock': 'mallet.glock.normal.hard',
  'marimba': 'mallet.marimba.normal.mid',
  'timpani': 'mallet.timpani.normal.soft',
  'gong': 'mallet.gong.long.soft',
  'wind': 'noise.wind.soft',
  'riser': 'noise.riser.soft',
};

const byId = new Map<string, Patch>(out.map((p) => [p.id as string, p]));

export function getPatch(id: string): Patch {
  const p = byId.get(ALIASES[id] ?? id);
  if (!p) throw new Error(`unknown patch "${id}" (try list_patches / --query)`);
  return p;
}

export function hasPatch(id: string): boolean {
  return byId.has(ALIASES[id] ?? id);
}

export function listPatches(opts: { query?: string; family?: string; limit?: number; offset?: number } = {}): { total: number; items: Patch[] } {
  const q = opts.query?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const all = BANK.filter(
    (p) => (!opts.family || p.family === opts.family) && q.every((w) => (p.id as string).includes(w) || (p.tags ?? []).some((t) => t.includes(w))),
  );
  const off = opts.offset ?? 0;
  return { total: all.length, items: all.slice(off, off + (opts.limit ?? 50)) };
}

export const FAMILIES = [...new Set(out.map((p) => p.family as string))];
