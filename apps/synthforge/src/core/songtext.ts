// The compact song format: the same data as the song JSON in a fraction of the space, one line per idea.
// An assistant reads a whole track with it, and changes a track by writing only the lines that differ.
//
//   song title="Night drive" bpm=104 bars=8
//   reverb type=reverb size=0.8
//   track kick patch=kick pitch=C4
//     0-7: X . . . X . . . X . . . X . . .
//   track bass patch=bass.synthwave duck={"by":"kick","amount":0.5,"release":0.25}
//     0,2,4,6: F#2 . F#2 F#2 F#2 . F#2 F#2 F#2 . F#2 F#2 F#2 . F#3 F#2
//     1,3,5,7: A2 -*15
//
// Edits are a transaction: applySongChanges works on a copy and throws on the first problem.

import { getPatch } from './bank';
import { parseSteps } from './song';
import type { Clip, NoteEvent, Patch, Song, Track } from './types';
import { noteToMidi } from './util';

type Obj = Record<string, unknown>;
type Kind = 'string' | 'number' | 'boolean' | 'object' | 'array' | 'patch' | 'note';

const SONG_KEYS: Record<string, Kind> = { title: 'string', bpm: 'number', bars: 'number', swing: 'number', stepsPerBar: 'number', sampleRate: 'number', loop: 'boolean', tail: 'number', seed: 'number', meta: 'object' };
const TRACK_KEYS: Record<string, Kind> = { patch: 'patch', pitch: 'note', gain: 'number', pan: 'number', gate: 'number', transpose: 'number', mute: 'boolean', solo: 'boolean', sends: 'object', duck: 'object', fx: 'array' };
const MASTER_KEYS: Record<string, Kind> = { fx: 'array', gain: 'number', normalize: 'number', rms: 'number' };
const BUSES = ['reverb', 'delay'] as const;
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);

// ------------------------------------------------------------------ values and tokens

function encode(v: unknown): string {
  if (typeof v === 'string') return /^[A-Za-z_][\w.#+-]*$/.test(v) && !['true', 'false', 'null'].includes(v) ? v : JSON.stringify(v);
  return JSON.stringify(v);
}

function decode(s: string): unknown {
  if (/^[[{"]/.test(s)) {
    try {
      return JSON.parse(s);
    } catch {
      throw new Error(`bad JSON value: ${s}`);
    }
  }
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null') return null;
  if (/^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(s)) return Number(s);
  return s;
}

/** Splits at white space outside quotes and brackets. */
function tokenize(line: string): string[] {
  const out: string[] = [];
  let cur = '', depth = 0, quote = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      cur += c;
      if (c === '\\') cur += line[++i] ?? '';
      else if (c === '"') quote = false;
      continue;
    }
    if (c === '"') quote = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') depth--;
    if (/\s/.test(c) && depth <= 0) {
      if (cur) out.push(cur);
      cur = '';
    } else cur += c;
  }
  if (quote || depth !== 0) throw new Error('unbalanced quotes or brackets');
  if (cur) out.push(cur);
  return out;
}

function attrs(tokens: string[]): [string, unknown][] {
  return tokens.map((t) => {
    const i = t.indexOf('=');
    if (i < 1) throw new Error(`expected key=value, got "${t}"`);
    return [t.slice(0, i), decode(t.slice(i + 1))];
  });
}

function checkKind(key: string, v: unknown, kind: Kind): void {
  const ok =
    kind === 'array' ? Array.isArray(v)
    : kind === 'object' ? typeof v === 'object' && !Array.isArray(v)
    : kind === 'patch' ? typeof v === 'string' || (typeof v === 'object' && !Array.isArray(v))
    : kind === 'note' ? typeof v === 'string' || typeof v === 'number'
    : kind === 'number' ? typeof v === 'number' && Number.isFinite(v)
    : typeof v === kind;
  if (!ok) throw new Error(`${key} must be ${kind === 'patch' ? 'a patch id or object' : kind === 'note' ? 'a note' : `of type ${kind}`}, got ${JSON.stringify(v)}`);
}

/** `key=value` onto an object. null removes; `a.b=value` reaches inside (patch.filter.cutoff=900). */
function setAttr(target: Obj, key: string, value: unknown, kinds: Record<string, Kind> | null): void {
  const path = key.split('.');
  if (path.some((p) => !p || FORBIDDEN.has(p))) throw new Error(`bad key "${key}"`);
  const root = path[0];
  if (key === 'title' && typeof value === 'number') value = String(value);
  if (kinds && !(root in kinds)) throw new Error(`unknown key "${root}" (known: ${Object.keys(kinds).join(', ')})`);
  if (path.length === 1) {
    if (value === null) delete target[root];
    else {
      if (kinds) checkKind(root, value, kinds[root]);
      target[root] = value;
    }
    return;
  }
  if (kinds && !['object', 'array', 'patch'].includes(kinds[root])) throw new Error(`${root} has no fields, so "${key}" makes no sense`);
  // changing a field of a bank patch turns it into a private copy of that patch
  if (kinds?.[root] === 'patch') {
    const p = target[root];
    if (typeof p === 'string') {
      const copy = structuredClone(getPatch(p)) as Patch;
      delete copy.id;
      copy.name = `${p}*`;
      target[root] = copy;
    } else target[root] = structuredClone(p);
  }
  let at = target;
  for (const k of path.slice(0, -1)) {
    if (at[k] === undefined) at[k] = {};
    if (typeof at[k] !== 'object' || at[k] === null) throw new Error(`"${k}" in "${key}" is not an object`);
    at = at[k] as Obj;
  }
  const last = path[path.length - 1];
  if (value === null) delete at[last];
  else at[last] = value;
}

// ------------------------------------------------------------------ bars and steps

/** "0-3,8,10-16/2" -> [0,1,2,3,8,10,12,14,16] */
export function parseBars(spec: string): number[] {
  const out: number[] = [];
  for (const part of spec.split(',')) {
    const m = /^(\d+)(?:-(\d+)(?:\/(\d+))?)?$/.exec(part);
    if (!m) throw new Error(`bad bar list "${spec}" (examples: 3  0-7  0,2,4  0-14/2)`);
    const a = Number(m[1]), b = m[2] === undefined ? a : Number(m[2]), step = Number(m[3] ?? 1);
    if (b < a || step < 1 || b > 9999) throw new Error(`bad bar range "${part}"`);
    for (let i = a; i <= b; i += step) out.push(i);
  }
  return out;
}

export function formatBars(bars: number[]): string {
  const s = [...bars].sort((a, b) => a - b);
  const out: string[] = [];
  let i = 0;
  while (i < s.length) {
    const step = s[i + 1] - s[i];
    let j = i;
    while (step > 0 && j + 1 < s.length && s[j + 1] - s[j] === step) j++;
    const len = j - i + 1;
    if ((step === 1 && len >= 3) || (step > 1 && len >= 4)) {
      out.push(`${s[i]}-${s[j]}${step > 1 ? `/${step}` : ''}`);
      i = j + 1;
    } else out.push(String(s[i++]));
  }
  return out.join(',');
}

const tokensOf = (steps: string): string[] => steps.split(/\s+/).filter((t) => t && t !== '|');

function packSteps(steps: string): string {
  const t = tokensOf(steps);
  const out: string[] = [];
  for (let i = 0; i < t.length; ) {
    let j = i;
    while (j + 1 < t.length && t[j + 1] === t[i]) j++;
    const n = j - i + 1;
    if (n >= 4) out.push(`${t[i]}*${n}`);
    else for (let k = 0; k < n; k++) out.push(t[i]);
    i = j + 1;
  }
  return out.join(' ');
}

function unpackSteps(text: string): string {
  return tokensOf(text)
    .flatMap((tok) => {
      const m = /^(.+)\*(\d{1,4})$/.exec(tok);
      return m ? Array<string>(Number(m[2])).fill(m[1]) : [tok];
    })
    .join(' ');
}

/** how many bars a clip without `repeat` occupies */
function clipSpan(song: Song, c: Clip): number {
  if (c.steps) return Math.max(1, Math.ceil(tokensOf(c.steps).length / (song.stepsPerBar ?? 16)));
  return Math.max(1, Math.ceil(Math.max(0, ...(c.notes ?? []).map((n) => n.t + n.d)) / 4));
}

/** The same music as plain clips: no `repeat`, no empty ones, either steps or notes, sorted by bar. */
export function flatClips(song: Song, clips: Clip[]): Clip[] {
  const out: Clip[] = [];
  for (const c of clips) {
    const repeat = Math.max(1, c.repeat ?? 1);
    const base = c.transpose ? { transpose: c.transpose } : {};
    const parts: Clip[] = [];
    if (c.steps && parseSteps(c.steps).steps.length) parts.push({ bar: c.bar, steps: tokensOf(c.steps).join(' '), ...base });
    if (c.notes?.length) parts.push({ bar: c.bar, notes: c.notes, ...base });
    for (const p of parts) {
      const span = clipSpan(song, p);
      for (let r = 0; r < repeat; r++) out.push({ ...p, bar: c.bar + r * span });
    }
  }
  return out.sort((a, b) => a.bar - b.bar);
}

// ------------------------------------------------------------------ writing

const line = (head: string, obj: Obj, keys: string[]): string => [head, ...keys.filter((k) => obj[k] !== undefined).map((k) => `${k}=${encode(obj[k])}`)].join(' ');

export interface TextOpts {
  /** show only these tracks */ tracks?: string[];
  /** show only clips that sound in these bars, e.g. "8-15" */ bars?: string;
}

export function songToText(song: Song, o: TextOpts = {}): string {
  const out = [line('song', song as unknown as Obj, Object.keys(SONG_KEYS))];
  for (const bus of BUSES) {
    const spec = song.buses?.[bus] as Obj | undefined;
    if (spec) out.push(line(bus, spec, Object.keys(spec)));
  }
  if (song.master) out.push(line('master', song.master as Obj, Object.keys(MASTER_KEYS)));
  for (const name of o.tracks ?? []) if (!song.tracks.some((t) => t.name === name)) throw new Error(`no track "${name}" (tracks: ${song.tracks.map((t) => t.name).join(', ')})`);
  const only = o.bars ? new Set(parseBars(o.bars)) : null;
  for (const t of song.tracks) {
    if (o.tracks && !o.tracks.includes(t.name)) continue;
    out.push(line(`track ${encode(t.name)}`, t as unknown as Obj, Object.keys(TRACK_KEYS)));
    const groups = new Map<string, number[]>();
    for (const c of flatClips(song, t.clips)) {
      if (only && !Array.from({ length: clipSpan(song, c) }, (_, i) => c.bar + i).some((b) => only.has(b))) continue;
      const head = `${c.notes ? ' notes' : ''}${c.transpose ? ` transpose=${c.transpose}` : ''}`;
      const body = c.notes ? c.notes.map((n) => `${n.t}/${n.d}/${n.n}${n.v === undefined ? '' : `/${n.v}`}`).join(' ') : packSteps(c.steps!);
      const key = `${head}: ${body}`;
      groups.set(key, [...(groups.get(key) ?? []), c.bar]);
    }
    for (const [key, bars] of groups) out.push(`  ${formatBars(bars)}${key}`);
  }
  return out.join('\n') + '\n';
}

// ------------------------------------------------------------------ reading and editing

interface ClipLine {
  bars: number[];
  clip: Omit<Clip, 'bar'> | null;
}

function parseClipLine(text: string): ClipLine {
  const colon = text.indexOf(':');
  const head = tokenize(text.slice(0, colon)), body = text.slice(colon + 1).trim();
  const bars = parseBars(head[0]);
  const isNotes = head[1] === 'notes';
  const clip: Omit<Clip, 'bar'> = {};
  for (const [k, v] of attrs(head.slice(isNotes ? 2 : 1))) {
    if (k !== 'transpose' && k !== 'repeat') throw new Error(`a clip line knows transpose= and repeat=, not ${k}=`);
    checkKind(k, v, 'number');
    clip[k] = v as number;
  }
  if (isNotes) {
    clip.notes = tokensOf(body).map((tok): NoteEvent => {
      const [t, d, n, v] = tok.split('/');
      if (n === undefined || !Number.isFinite(Number(t)) || !(Number(d) > 0)) throw new Error(`bad note "${tok}" (beat/length/note[/velocity], e.g. 0/1/C4/0.8)`);
      return { t: Number(t), d: Number(d), n: decode(n) as string | number, ...(v === undefined ? {} : { v: Number(v) }) };
    });
    return { bars, clip: clip.notes.length ? clip : null };
  }
  const steps = unpackSteps(body);
  if (!parseSteps(steps).steps.length) return { bars, clip: null };
  return { bars, clip: { ...clip, steps } };
}

function findTrack(song: Song, name: string): Track {
  const t = song.tracks.find((x) => x.name === name);
  if (!t) throw new Error(`no track "${name}" (tracks: ${song.tracks.map((x) => x.name).join(', ') || 'none'})`);
  return t;
}

/** Removes the clips that start in `bars`. Refuses to leave behind half of a longer clip. */
function cut(song: Song, track: Track, bars: Set<number>): Clip[] {
  for (const c of track.clips) {
    if (bars.has(c.bar)) continue;
    const span = clipSpan(song, c);
    for (let b = c.bar + 1; b < c.bar + span; b++) {
      if (bars.has(b)) throw new Error(`track "${track.name}": bar ${b} is inside a ${span}-bar clip that starts at bar ${c.bar}; include bar ${c.bar} and rewrite bars ${c.bar}-${c.bar + span - 1}`);
    }
  }
  const removed = track.clips.filter((c) => bars.has(c.bar));
  track.clips = track.clips.filter((c) => !bars.has(c.bar));
  return removed;
}

const covered = (song: Song, clips: Clip[]): number[] => clips.flatMap((c) => Array.from({ length: clipSpan(song, c) }, (_, i) => c.bar + i));

function checkRange(song: Song, bars: number[]): void {
  const past = bars.find((b) => b >= song.bars);
  if (past !== undefined) throw new Error(`bar ${past} is past the end: the song has bars 0-${song.bars - 1} (raise it with "song bars=${Math.ceil((past + 1) / 4) * 4}")`);
}

function isDrum(t: Track): boolean {
  return (typeof t.patch === 'string' ? getPatch(t.patch) : t.patch).engine === 'drum';
}

/** Throws with a plain reason when the song cannot be rendered as written. */
export function validateSong(song: Song): void {
  if (!(song.bpm >= 20 && song.bpm <= 400)) throw new Error(`bpm must be 20 to 400 (song bpm=${song.bpm})`);
  if (!Number.isInteger(song.bars) || song.bars < 1 || song.bars > 4000) throw new Error(`bars must be a whole number from 1 to 4000 (song bars=${song.bars})`);
  const sp = song.stepsPerBar ?? 16;
  if (!Number.isInteger(sp) || sp < 1 || sp > 128) throw new Error(`stepsPerBar must be a whole number from 1 to 128 (song stepsPerBar=${sp})`);
  if (!Array.isArray(song.tracks)) throw new Error('a song needs tracks');
  const names = new Set<string>();
  for (const t of song.tracks) {
    if (!t.name) throw new Error('every track needs a name');
    if (names.has(t.name)) throw new Error(`two tracks are called "${t.name}"`);
    names.add(t.name);
    try {
      if (t.patch === undefined) throw new Error('no patch given');
      const p = typeof t.patch === 'string' ? getPatch(t.patch) : t.patch;
      if (!p.engine) throw new Error('the inline patch has no engine');
      if (t.pitch !== undefined) noteToMidi(t.pitch);
      for (const c of t.clips) {
        if (!Number.isInteger(c.bar) || c.bar < 0) throw new Error(`bad clip bar ${c.bar}`);
        if (c.steps) parseSteps(c.steps);
        for (const n of c.notes ?? []) noteToMidi(n.n);
      }
      if (t.duck && !(typeof t.duck.by === 'string' && Number.isFinite(t.duck.amount) && Number.isFinite(t.duck.release))) throw new Error('duck needs by, amount and release');
    } catch (e) {
      throw new Error(`track "${t.name}": ${(e as Error).message}`);
    }
  }
}

/**
 * Applies change lines to a copy of the song and returns it with a log of what happened.
 * Any problem throws, and the original stays as it was.
 *
 *   song|master|reverb|delay key=value ...      change settings (key=null removes one)
 *   track NAME key=value ...                    change a track, or add it (needs patch=)
 *     BARS: steps                               replace what that track plays in those bars (`.` = nothing)
 *   remove track NAME | remove reverb|delay
 *   rename track OLD NEW
 *   clear NAME|* BARS
 *   transpose NAME|* +N [BARS]                  `*` leaves drum tracks alone
 *   copy NAME|* BARS to BAR
 */
export function applySongChanges(original: Song, changes: string): { song: Song; log: string[] } {
  const song = structuredClone(original);
  const log: string[] = [];
  let current: Track | null = null;
  let pending: ClipLine[] = [];
  const touched = new Set<Track>();
  const flat = (t: Track): Track => {
    if (!touched.has(t)) {
      t.clips = flatClips(song, t.clips);
      touched.add(t);
    }
    return t;
  };
  const chosen = (name: string, skipDrums = false): Track[] => (name === '*' ? song.tracks.filter((t) => !skipDrums || !isDrum(t)) : [findTrack(song, name)]);

  const flush = (): void => {
    if (!current || !pending.length) return;
    const t = flat(current);
    const bars = pending.flatMap((p) => p.bars);
    const added = pending.flatMap((p) => (p.clip ? p.bars.map((bar) => ({ bar, ...structuredClone(p.clip!) })) : []));
    const expanded = flatClips(song, added);
    checkRange(song, [...bars, ...covered(song, expanded)]);
    cut(song, t, new Set([...bars, ...covered(song, expanded)]));
    t.clips = [...t.clips, ...expanded].sort((a, b) => a.bar - b.bar);
    log.push(`track ${t.name}: ${expanded.length ? 'wrote' : 'cleared'} bars ${formatBars([...new Set(bars)])}`);
    pending = [];
  };

  const lines = changes.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i].trim();
    if (!text || text.startsWith('#')) continue;
    try {
      if (/^\d[\d,/-]*(\s[^:]*)?:/.test(text)) {
        if (!current) throw new Error('a bar line needs a "track NAME" line above it');
        pending.push(parseClipLine(text));
        continue;
      }
      flush();
      const [word, ...rest] = tokenize(text);
      if (word !== 'track') current = null;
      if (word === 'song' || word === 'master') {
        const target = (word === 'song' ? song : (song.master ??= {})) as unknown as Obj;
        for (const [k, v] of attrs(rest)) {
          if (word === 'song' && v === null && (k === 'bpm' || k === 'bars')) throw new Error(`${k} cannot be removed`);
          setAttr(target, k, v, word === 'song' ? SONG_KEYS : MASTER_KEYS);
        }
        log.push(`${word}: ${rest.join(' ')}`);
      } else if (word === 'reverb' || word === 'delay') {
        const bus = ((song.buses ??= {})[word] ??= { type: word }) as unknown as Obj;
        for (const [k, v] of attrs(rest)) setAttr(bus, k, v, null);
        log.push(`${word}: ${rest.join(' ')}`);
      } else if (word === 'track') {
        const name = String(decode(rest[0] ?? ''));
        if (!name) throw new Error('track needs a name');
        let t = song.tracks.find((x) => x.name === name);
        const isNew = !t;
        if (!t) song.tracks.push((t = { name, clips: [] } as unknown as Track));
        for (const [k, v] of attrs(rest.slice(1))) setAttr(t as unknown as Obj, k, v, TRACK_KEYS);
        if (isNew && t.patch === undefined) throw new Error(`there is no track "${name}" yet; to add it, give patch= (tracks: ${song.tracks.filter((x) => x !== t).map((x) => x.name).join(', ') || 'none'})`);
        current = t;
        if (isNew) log.push(`added track ${name}`);
        else if (rest.length > 1) log.push(`track ${name}: ${rest.slice(1).join(' ')}`);
      } else if (word === 'remove') {
        if (rest[0] === 'reverb' || rest[0] === 'delay') delete song.buses?.[rest[0]];
        else {
          if (rest[0] !== 'track') throw new Error('use "remove track NAME", "remove reverb" or "remove delay"');
          const t = findTrack(song, String(decode(rest[1] ?? '')));
          song.tracks = song.tracks.filter((x) => x !== t);
          for (const other of song.tracks) if (other.duck?.by === t.name) { delete other.duck; log.push(`track ${other.name}: ducking removed with its source`); }
        }
        log.push(`removed ${rest.join(' ')}`);
      } else if (word === 'rename') {
        if (rest[0] !== 'track' || rest.length !== 3) throw new Error('use "rename track OLD NEW"');
        const from = String(decode(rest[1])), to = String(decode(rest[2]));
        const t = findTrack(song, from);
        for (const other of song.tracks) if (other.duck?.by === from) other.duck = { ...other.duck, by: to };
        t.name = to;
        log.push(`renamed track ${from} to ${to}`);
      } else if (word === 'clear') {
        if (rest.length !== 2) throw new Error('use "clear NAME|* BARS"');
        const bars = parseBars(rest[1]);
        for (const t of chosen(String(decode(rest[0])))) cut(song, flat(t), new Set(bars));
        log.push(`cleared ${rest[0]} bars ${rest[1]}`);
      } else if (word === 'transpose') {
        const semi = Number(rest[1]);
        if (rest.length < 2 || rest.length > 3 || !Number.isInteger(semi) || Math.abs(semi) > 48) throw new Error('use "transpose NAME|* +N [BARS]" with whole semitones up to 48');
        for (const t of chosen(String(decode(rest[0])), true)) {
          flat(t);
          const bars = rest[2] ? new Set(parseBars(rest[2])) : new Set(t.clips.map((c) => c.bar));
          const moved = cut(song, t, bars).map((c) => ({ ...c, transpose: (c.transpose ?? 0) + semi }));
          t.clips = [...t.clips, ...moved].sort((a, b) => a.bar - b.bar);
        }
        log.push(`transposed ${rest[0]} by ${rest[1]}${rest[2] ? ` in bars ${rest[2]}` : ''}`);
      } else if (word === 'copy') {
        if (rest.length !== 4 || rest[2] !== 'to' || !/^\d+$/.test(rest[3])) throw new Error('use "copy NAME|* BARS to BAR"');
        const src = parseBars(rest[1]);
        const offset = Number(rest[3]) - Math.min(...src);
        for (const t of chosen(String(decode(rest[0])))) {
          flat(t);
          const picked = cut(song, { ...t, clips: [...t.clips] }, new Set(src));
          const copies = picked.map((c) => ({ ...structuredClone(c), bar: c.bar + offset }));
          const dest = [...src.map((b) => b + offset), ...covered(song, copies)];
          checkRange(song, dest);
          cut(song, t, new Set(dest));
          t.clips = [...t.clips, ...copies].sort((a, b) => a.bar - b.bar);
        }
        log.push(`copied ${rest[0]} bars ${rest[1]} to bar ${rest[3]}`);
      } else throw new Error(`unknown command "${word}" (song, master, reverb, delay, track, remove, rename, clear, transpose, copy)`);
    } catch (e) {
      throw new Error(`line ${i + 1} "${text.length > 60 ? `${text.slice(0, 57)}...` : text}": ${(e as Error).message}`);
    }
  }
  try {
    flush();
  } catch (e) {
    throw new Error(`last bar lines: ${(e as Error).message}`);
  }
  validateSong(song);
  return { song, log };
}

/** A whole song written in the compact format. */
export function parseSongText(text: string): Song {
  const blank = { bpm: 0, bars: 10000, tracks: [] } as Song;
  if (!/^\s*song\s[^\n]*\bbpm=/m.test(text) || !/^\s*song\s[^\n]*\bbars=/m.test(text)) throw new Error('a complete song starts with a "song" line that sets bpm= and bars=');
  return applySongChanges(blank, text).song;
}
