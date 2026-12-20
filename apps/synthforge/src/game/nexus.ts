// The sound pack for NexusCrawler: same file names the game loads from res://assets/sfx/.
// Every sound is synthesized from a kind and a seed. Nothing is recorded.
//
// Levels (`rms`) are the RMS of the game's existing assets/sfx files, so the volume offsets the game
// code passes to Sfx.play() keep working. Tempos of the music loops follow tools/build_audio.mjs.

import { composeSong, type ComposeOpts } from '../core/compose';
import { makeSfx, type MakeSfxOpts, type SfxKind } from '../core/sfx';
import type { SfxDef, Song } from '../core/types';

interface Entry { kind: SfxKind; seed: number; rms: number; maxDur?: number; opts?: MakeSfxOpts }

export const NEXUS_SFX: Record<string, Entry> = {
  bolt: { kind: 'zap', seed: 2, rms: -17.2, maxDur: 0.25 },
  charge: { kind: 'charge', seed: 1, rms: -18.7, maxDur: 0.7 },
  click: { kind: 'click', seed: 1, rms: -16.7 },
  dash: { kind: 'whoosh', seed: 3, rms: -18, maxDur: 0.3, opts: { length: 0.7 } },
  die: { kind: 'death', seed: 2, rms: -13.3, maxDur: 0.6 },
  execute: { kind: 'execute', seed: 1, rms: -14, maxDur: 0.7 },
  explosion: { kind: 'explosion', seed: 4, rms: -15, maxDur: 1.0 },
  fall: { kind: 'fall', seed: 2, rms: -15.4, maxDur: 0.4 },
  glitch: { kind: 'glitch', seed: 5, rms: -17.9, maxDur: 0.3 },
  hack_fail: { kind: 'hack_fail', seed: 1, rms: -13 },
  hack_ok: { kind: 'hack_ok', seed: 1, rms: -13.4, maxDur: 0.4 },
  hack_open: { kind: 'hack_open', seed: 1, rms: -12.6, maxDur: 0.5 },
  heal: { kind: 'heal', seed: 2, rms: -15.1, maxDur: 0.7 },
  hit: { kind: 'hit', seed: 3, rms: -13.2, maxDur: 0.16 },
  hurt: { kind: 'hurt', seed: 2, rms: -13.9, maxDur: 0.26 },
  levelup: { kind: 'powerup', seed: 2, rms: -15.3, maxDur: 0.9 },
  parry: { kind: 'parry', seed: 3, rms: -16.5, maxDur: 0.7 },
  perfect: { kind: 'sparkle', seed: 2, rms: -16.9, maxDur: 0.5 },
  pickup: { kind: 'pickup', seed: 5, rms: -16.9 },
  rail: { kind: 'rail', seed: 2, rms: -16.6, maxDur: 0.9 },
  rain: { kind: 'rain', seed: 1, rms: -20.4 },
  shield: { kind: 'shield', seed: 1, rms: -17.9, maxDur: 0.45 },
  shot: { kind: 'shot', seed: 1, rms: -17.8 },
  shot_enemy: { kind: 'shot', seed: 7, rms: -18.6, opts: { pitch: 0.75 } },
  song: { kind: 'jingle', seed: 3, rms: -15.9, maxDur: 1.6 },
  splash: { kind: 'splash', seed: 2, rms: -22, maxDur: 0.3 },
  step: { kind: 'step', seed: 4, rms: -18 },
  swing: { kind: 'whoosh', seed: 8, rms: -17, maxDur: 0.3, opts: { length: 0.8 } },
  talk: { kind: 'blip', seed: 3, rms: -19.5, maxDur: 0.08 },
  tick: { kind: 'tick', seed: 2, rms: -16.7 },
  vent: { kind: 'vent', seed: 1, rms: -19.8, maxDur: 0.7 },
  // played by the game (intrusion.gd) but missing from assets/sfx so far
  alarm: { kind: 'alarm', seed: 1, rms: -18, maxDur: 0.9 },
  shot_player: { kind: 'shot', seed: 9, rms: -18.2, opts: { pitch: 1.1 } },
};

export const NEXUS_MUSIC: Record<string, ComposeOpts & { rms: number }> = {
  music_boss: { style: 'boss', key: 'A', scale: 'phrygian', bpm: 126, bars: 16, seed: 11, intro: false, loop: true, title: 'Nexus boss', rms: -20.3 },
  music_calm: { style: 'ambient', key: 'C', scale: 'lydian', bpm: 84, bars: 8, seed: 4, intro: false, loop: true, title: 'Nexus calm', rms: -18.3 },
  music_choir: { style: 'ambient', key: 'A', scale: 'minor', bpm: 60, bars: 8, seed: 6, intro: false, loop: true, title: 'Nexus choir', rms: -17.9 },
  music_spire: { style: 'synthwave', key: 'C', scale: 'major', bpm: 96, bars: 8, seed: 21, intro: false, loop: true, title: 'Nexus spire', rms: -19.9 },
  music_sumps: { style: 'ambient', key: 'D', scale: 'minor', bpm: 66, bars: 8, seed: 9, intro: false, loop: true, title: 'Nexus sumps', rms: -18.6 },
};

export function nexusSfxDef(id: string): SfxDef {
  const e = NEXUS_SFX[id];
  if (!e) throw new Error(`unknown Nexus sfx "${id}"`);
  return { ...makeSfx(e.kind, e.seed, e.opts), id, rmsDb: e.rms, maxDur: e.maxDur };
}

export function nexusSong(id: string): Song {
  const o = NEXUS_MUSIC[id];
  if (!o) throw new Error(`unknown Nexus music "${id}"`);
  const { rms, ...compose } = o;
  const song = composeSong(compose);
  return { ...song, master: { ...song.master, rms } };
}
