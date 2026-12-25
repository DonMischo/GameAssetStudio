// Undo and redo for song files. Next to `name.json` lives `name.history.json` with whole snapshots:
// songs are small, and a snapshot cannot drift out of step with the file.

import { createHash } from 'node:crypto';
import { existsSync, renameSync, writeFileSync } from 'node:fs';
import type { Song } from '../core/types';
import { readJsonFile, writeJsonFile } from './io';

const LIMIT = 50;

interface Entry {
  at: string;
  /** what the change was */ note: string;
  song: Song;
}

interface History {
  /** fingerprint of the file as we last wrote it */ last: string;
  undo: Entry[];
  redo: Entry[];
}

const historyPath = (file: string): string => `${file.replace(/\.json$/i, '')}.history.json`;
const fingerprint = (song: Song): string => createHash('sha1').update(JSON.stringify(song)).digest('hex');

function load(file: string): History {
  const p = historyPath(file);
  return existsSync(p) ? readJsonFile<History>(p) : { last: '', undo: [], redo: [] };
}

// written aside and renamed, so a crash cannot leave half a file
function store(file: string, data: unknown): void {
  writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 1));
  renameSync(`${file}.tmp`, file);
}

/** Saves `after` over the song file and remembers `before`. */
export function commitSong(file: string, before: Song | null, after: Song, note: string): { undoSteps: number } {
  if (!before) {
    writeJsonFile(file, after);
    store(historyPath(file), { last: fingerprint(after), undo: [], redo: [] } satisfies History);
    return { undoSteps: 0 };
  }
  const h = load(file);
  h.undo.push({ at: new Date().toISOString(), note, song: before });
  if (h.undo.length > LIMIT) h.undo.splice(0, h.undo.length - LIMIT);
  h.redo = [];
  h.last = fingerprint(after);
  store(historyPath(file), h);
  store(file, after);
  return { undoSteps: h.undo.length };
}

export function songHistory(file: string): { undo: string[]; redo: string[] } {
  const h = load(file);
  const label = (e: Entry) => `${e.at.slice(0, 19).replace('T', ' ')}  ${e.note}`;
  // the newest change first: that is the one `undo` takes back
  return { undo: h.undo.map(label).reverse(), redo: h.redo.map(label).reverse() };
}

export function stepSong(file: string, direction: 'undo' | 'redo', steps = 1): { done: string[]; song: Song; undoSteps: number; redoSteps: number; warning?: string } {
  const h = load(file);
  const from = direction === 'undo' ? h.undo : h.redo;
  const to = direction === 'undo' ? h.redo : h.undo;
  if (!from.length) throw new Error(`nothing to ${direction} for ${file}`);
  let song = readJsonFile<Song>(file);
  const warning = fingerprint(song) === h.last ? undefined : `the file had been changed by something else since the last edit; that version is kept and can be brought back with ${direction === 'undo' ? 'redo' : 'undo'}`;
  const done: string[] = [];
  for (let i = 0; i < steps && from.length; i++) {
    const e = from.pop()!;
    to.push({ at: e.at, note: e.note, song });
    song = e.song;
    done.push(e.note);
  }
  h.last = fingerprint(song);
  store(historyPath(file), h);
  store(file, song);
  return { done, song, undoSteps: h.undo.length, redoSteps: h.redo.length, ...(warning ? { warning } : {}) };
}
