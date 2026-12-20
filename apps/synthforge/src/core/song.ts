// Sequencer and mixer: songs are JSON, every track plays a patch, everything renders offline.

import { applyFx, fxTail, limit } from './fx';
import { getPatch } from './bank';
import type { Clip, FxSpec, NoteEvent, Patch, Song, Stereo, Track } from './types';
import { mtof, noteToMidi, peakOf, hashStr, dbToGain, clamp } from './util';
import { renderNote } from './voice';
import { analyze, momentaryLoudness } from './analyze';

export interface ParsedStep {
  step: number;
  /** length in steps, ties included */ len: number;
  midi: number[];
  vel: number;
}

/**
 * Step notation, one token per step, whitespace separated, "|" ignored:
 *   .        rest
 *   -        hold the previous note one more step
 *   x X o    drum hit: normal, accent, ghost
 *   C3  F#2  note;  C3+E3+G3  chord;  C3@0.6  with velocity
 */
export function parseSteps(text: string, hitNote: number = 60): { steps: ParsedStep[]; length: number } {
  const tokens = text.split(/\s+/).filter((t) => t && t !== '|');
  const steps: ParsedStep[] = [];
  let last: ParsedStep | null = null;
  tokens.forEach((tok, i) => {
    if (tok === '.' || tok === '_') {
      last = null;
    } else if (tok === '-') {
      if (last) last.len++;
    } else if (tok === 'x' || tok === 'X' || tok === 'o') {
      last = { step: i, len: 1, midi: [hitNote], vel: tok === 'X' ? 1 : tok === 'o' ? 0.45 : 0.8 };
      steps.push(last);
    } else {
      const [notes, vel] = tok.split('@');
      last = { step: i, len: 1, midi: notes.split('+').map((n) => noteToMidi(n)), vel: vel ? clamp(Number(vel), 0, 1) : 0.8 };
      steps.push(last);
    }
  });
  return { steps, length: tokens.length };
}

export interface FlatNote {
  /** 1/sqrt(chord size) so chords do not get louder than single notes */ weight?: number;
  start: number;
  dur: number;
  midi: number;
  vel: number;
}

export function resolvePatch(p: string | Patch): Patch {
  return typeof p === 'string' ? getPatch(p) : p;
}

function clipNotes(song: Song, track: Track, clip: Clip, stepSec: number, bpm: number): FlatNote[] {
  const spBar = song.stepsPerBar ?? 16;
  const spb = 60 / bpm;
  const swing = song.swing ?? 0;
  const gate = track.gate ?? 0.9;
  const trans = (track.transpose ?? 0) + (clip.transpose ?? 0);
  const hit = track.pitch !== undefined ? noteToMidi(track.pitch) : 60;
  const out: FlatNote[] = [];
  const repeat = Math.max(1, clip.repeat ?? 1);
  if (clip.steps) {
    const { steps, length } = parseSteps(clip.steps, hit);
    const tile = Math.ceil(length / spBar) * spBar;
    for (let r = 0; r < repeat; r++) {
      for (const s of steps) {
        const idx = clip.bar * spBar + r * tile + s.step;
        const t = idx * stepSec + (s.step % 2 === 1 ? swing * stepSec : 0);
        for (const m of s.midi) out.push({ weight: 1 / Math.sqrt(s.midi.length), start: t, dur: Math.max(0.03, s.len * stepSec * gate), midi: m + trans, vel: s.vel });
      }
    }
  }
  if (clip.notes) {
    const bars = Math.max(1, Math.ceil(Math.max(...clip.notes.map((n: NoteEvent) => n.t + n.d), 0) / 4));
    for (let r = 0; r < repeat; r++) {
      for (const n of clip.notes) {
        out.push({
          start: (clip.bar * 4 + r * bars * 4 + n.t) * spb,
          dur: Math.max(0.03, n.d * spb * gate),
          midi: noteToMidi(n.n) + trans,
          vel: n.v ?? 0.8,
        });
      }
    }
  }
  return out;
}

export function trackNotes(song: Song, track: Track): FlatNote[] {
  const stepSec = (60 / song.bpm) * (4 / (song.stepsPerBar ?? 16));
  return track.clips.flatMap((c) => clipNotes(song, track, c, stepSec, song.bpm));
}

export function songSeconds(song: Song): number {
  return (song.bars * 4 * 60) / song.bpm;
}

export interface SongRenderOpts {
  sr?: number;
  onProgress?: (fraction: number, label: string) => void;
  /** skip the final limiter and peak normalization (for level measurements) */
  raw?: boolean;
}

export function renderSong(song: Song, opts: SongRenderOpts = {}): Stereo {
  const sr = opts.sr ?? song.sampleRate ?? 44100;
  const bpm = song.bpm;
  const total = songSeconds(song);
  const masterFx = song.master?.fx ?? [];
  const buses = song.buses ?? {};
  const tailSec = song.tail ?? Math.max(2, fxTail(masterFx, { bpm }) + 1, buses.reverb ? 4 : 0, buses.delay ? 3 : 0);
  const len = Math.ceil((total + tailSec) * sr);
  const mixL = new Float32Array(len), mixR = new Float32Array(len);
  const hasReverb = song.tracks.some((t) => t.sends?.reverb);
  const hasDelay = song.tracks.some((t) => t.sends?.delay);
  const revL = hasReverb ? new Float32Array(len) : null, revR = hasReverb ? new Float32Array(len) : null;
  const dlyL = hasDelay ? new Float32Array(len) : null, dlyR = hasDelay ? new Float32Array(len) : null;

  const soloOn = song.tracks.some((t) => t.solo);
  const active = song.tracks.filter((t) => (soloOn ? t.solo : !t.mute));
  const notesByTrack = new Map<string, FlatNote[]>();
  for (const t of song.tracks) notesByTrack.set(t.name, trackNotes(song, t));

  active.forEach((track, ti) => {
    opts.onProgress?.(ti / active.length, track.name);
    const patch = resolvePatch(track.patch);
    const notes = notesByTrack.get(track.name) ?? [];
    const tl = new Float32Array(len), tr = new Float32Array(len);
    const pan = clamp(track.pan ?? 0, -1, 1);
    const gl = Math.cos(((pan + 1) * Math.PI) / 4) * 1.4142, gr = Math.sin(((pan + 1) * Math.PI) / 4) * 1.4142;
    const tg = track.gain ?? 1;
    const cache = new Map<string, Float32Array>();
    const baseSeed = hashStr(track.name);
    notes.sort((a, b) => a.start - b.start);
    notes.forEach((n, ni) => {
      if (n.start >= total) return;
      const variant = ni % 4;
      const dq = Math.round(n.dur * 50) / 50;
      const vq = Math.round(n.vel * 20) / 20;
      const key = `${n.midi}|${dq}|${vq}|${variant}`;
      let buf = cache.get(key);
      if (!buf) {
        buf = renderNote(patch, { freq: mtof(n.midi), dur: dq, vel: vq, sr, seed: baseSeed + variant });
        cache.set(key, buf);
      }
      const s0 = Math.round(n.start * sr);
      const m = Math.min(buf.length, len - s0);
      for (let i = 0; i < m; i++) {
        const v = buf[i] * (n.weight ?? 1);
        tl[s0 + i] += v * gl;
        tr[s0 + i] += v * gr;
      }
    });

    if (track.duck) {
      const src = notesByTrack.get(track.duck.by) ?? [];
      const trig = src.map((n) => n.start).sort((a, b) => a - b);
      const rel = Math.max(0.01, track.duck.release);
      const amt = clamp(track.duck.amount, 0, 1);
      let k = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        while (k + 1 < trig.length && trig[k + 1] <= t) k++;
        if (trig.length && trig[k] <= t) {
          const g = 1 - amt * Math.exp((-(t - trig[k]) * 5) / rel);
          tl[i] *= g;
          tr[i] *= g;
        }
      }
    }

    const chain: FxSpec[] = [...(patch.fx ?? []), ...(track.fx ?? [])];
    const st = applyFx({ l: tl, r: tr, sr }, chain, { bpm }, false);
    // the track fader sits after the insert effects, so a driven track still obeys its gain
    if (tg !== 1) for (let i = 0; i < len; i++) { st.l[i] *= tg; st.r[i] *= tg; }
    const sr1 = track.sends?.reverb ?? 0, sd1 = track.sends?.delay ?? 0;
    for (let i = 0; i < len; i++) {
      mixL[i] += st.l[i];
      mixR[i] += st.r[i];
      if (revL && sr1) { revL[i] += st.l[i] * sr1; revR![i] += st.r[i] * sr1; }
      if (dlyL && sd1) { dlyL[i] += st.l[i] * sd1; dlyR![i] += st.r[i] * sd1; }
    }
  });

  opts.onProgress?.(0.9, 'mix');
  if (revL) {
    const spec = buses.reverb ?? { type: 'reverb', size: 0.7, damp: 0.45 };
    const r = applyFx({ l: revL, r: revR!, sr }, [{ ...spec, type: 'reverb', mix: 1, dry: 0 } as FxSpec], { bpm }, false);
    for (let i = 0; i < len; i++) { mixL[i] += r.l[i]; mixR[i] += r.r[i]; }
  }
  if (dlyL) {
    const spec = buses.delay ?? { type: 'delay', beats: 0.75, feedback: 0.4 };
    const d = applyFx({ l: dlyL, r: dlyR!, sr }, [{ ...spec, type: 'delay', mix: 1, dry: 0 } as FxSpec], { bpm }, false);
    for (let i = 0; i < len; i++) { mixL[i] += d.l[i]; mixR[i] += d.r[i]; }
  }

  let st: Stereo = applyFx({ l: mixL, r: mixR, sr }, masterFx, { bpm }, false);
  const mg = song.master?.gain ?? 1;
  if (mg !== 1) for (let i = 0; i < len; i++) { st.l[i] *= mg; st.r[i] *= mg; }

  if (song.loop) {
    const n = Math.round(total * sr);
    const l = st.l.slice(0, n), r = st.r.slice(0, n);
    for (let i = 0; i < len - n && i < n; i++) { l[i] += st.l[n + i]; r[i] += st.r[n + i]; }
    st = { l, r, sr };
  } else {
    // trim silence past the last audible sample, keep at least the song itself
    let last = len - 1;
    const pk = Math.max(peakOf(st.l), peakOf(st.r), 1e-9) * 0.001;
    const min = Math.round(total * sr);
    while (last > min && Math.abs(st.l[last]) < pk && Math.abs(st.r[last]) < pk) last--;
    const end = Math.min(len, last + 1 + 1024);
    st = { l: st.l.slice(0, end), r: st.r.slice(0, end), sr };
    const f = Math.min(2048, end);
    for (let i = 0; i < f; i++) { st.l[end - 1 - i] *= i / f; st.r[end - 1 - i] *= i / f; }
  }

  if (opts.raw) return st;
  limit(st.l, st.r, sr, -1, 200);
  if (song.master?.rms !== undefined) {
    let e = 0;
    for (let i = 0; i < st.l.length; i++) { const m = (st.l[i] + st.r[i]) * 0.5; e += m * m; }
    const g = dbToGain(song.master.rms) / (Math.sqrt(e / Math.max(1, st.l.length)) || 1e-9);
    for (let i = 0; i < st.l.length; i++) { st.l[i] *= g; st.r[i] *= g; }
    limit(st.l, st.r, sr, -1, 200);
  } else {
    const target = dbToGain(song.master?.normalize ?? -1.5);
    const pk = Math.max(peakOf(st.l), peakOf(st.r), 1e-9);
    const g = target / pk;
    for (let i = 0; i < st.l.length; i++) { st.l[i] *= g; st.r[i] *= g; }
  }
  opts.onProgress?.(1, 'done');
  return st;
}

/** One note of a patch, with the patch's own effects, as stereo. */
export function renderPatch(patch: Patch, o: { note?: string | number; dur?: number; vel?: number; sr?: number; seed?: number }): Stereo {
  const sr = o.sr ?? 44100;
  const midi = noteToMidi(o.note ?? 'A4');
  const buf = renderNote(patch, { freq: mtof(midi), dur: o.dur ?? 1, vel: o.vel ?? 0.8, sr, seed: o.seed ?? 0 });
  return applyFx({ l: buf, r: buf.slice(), sr }, patch.fx);
}

export interface TrackReport {
  name: string;
  patch: string;
  notes: number;
  rmsDb: number;
  peakDb: number;
  /** loudest 400 ms, perceptually weighted */ loudnessDb: number;
  centroidHz: number;
  bands: { sub: number; low: number; mid: number; high: number; air: number };
}

/** Level and tone of every track on its own (post track-fx, pre master), so a mix can be judged without listening. */
export function mixReport(song: Song, sr = 22050): { tracks: TrackReport[]; master: ReturnType<typeof analyze> } {
  const tracks: TrackReport[] = [];
  for (const t of song.tracks) {
    if (t.mute) continue;
    const solo: Song = { ...song, tracks: [{ ...t, solo: false, mute: false, duck: t.duck && song.tracks.some((x) => x.name === t.duck!.by) ? t.duck : undefined }], master: { fx: [] } };
    // ducking needs the source track's notes, so keep the source as a muted track
    const src = t.duck ? song.tracks.find((x) => x.name === t.duck!.by) : undefined;
    if (src && src.name !== t.name) solo.tracks.push({ ...src, mute: true });
    const st = renderSong(solo, { sr, raw: true });
    const a = analyze(st.l, st.r, st.sr);
    tracks.push({
      name: t.name, patch: typeof t.patch === 'string' ? t.patch : (t.patch.id ?? 'inline'), notes: trackNotes(song, t).length,
      rmsDb: a.rmsDb, peakDb: a.peakDb, loudnessDb: momentaryLoudness(st.l, st.r, st.sr), centroidHz: a.centroidHz, bands: a.bands,
    });
  }
  const full = renderSong(song, { sr });
  return { tracks, master: analyze(full.l, full.r, full.sr) };
}

/**
 * Gain staging: measure every track at unity gain, bring each to the same momentary loudness,
 * then apply the track's own gain as a relative trim. Returns a new song.
 */
export function autoBalance(song: Song, anchorDb = -21): Song {
  const unity: Song = { ...song, tracks: song.tracks.map((t) => ({ ...t, gain: 1 })) };
  const rep = mixReport(unity).tracks;
  const trims = new Map(song.tracks.map((t) => [t.name, t.gain ?? 1]));
  return {
    ...song,
    tracks: song.tracks.map((t) => {
      const m = rep.find((x) => x.name === t.name);
      if (!m || m.loudnessDb < -60) return t;
      const g = Math.min(4, Math.max(0.05, (trims.get(t.name) ?? 1) * dbToGain(anchorDb - m.loudnessDb)));
      return { ...t, gain: +g.toFixed(3) };
    }),
  };
}
