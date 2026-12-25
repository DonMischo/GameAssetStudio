import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { compareAudio, renderComparison } from '../src/core/compare';
import { STYLES, composeSong } from '../src/core/compose';
import { renderSong } from '../src/core/song';
import { applySongChanges, formatBars, parseBars, parseSongText, songToText } from '../src/core/songtext';
import type { Song } from '../src/core/types';
import { commitSong, songHistory, stepSong } from '../src/node/history';

const same = (a: Song, b: Song): boolean => {
  const x = renderSong(a, { sr: 11025 }), y = renderSong(b, { sr: 11025 });
  return x.l.length === y.l.length && x.l.every((v, i) => v === y.l[i]) && x.r.every((v, i) => v === y.r[i]);
};

const demo = (): Song =>
  parseSongText(`
    song title="Demo song" bpm=120 bars=4
    track kick patch=kick pitch=C4
      0-3: X . . . X . . . X . . . X . . .
    track bass patch=bass.synthwave duck={"by":"kick","amount":0.5,"release":0.25}
      0,2: A1 . A1 . A1 . A1 . A1 . A1 . A1 . A2 .
      1,3: F1 -*15
    track pad patch=pad.synthwave sends.reverb=0.3
      0: A3+C4+E4 -*31
  `);

test('bar lists round trip', () => {
  for (const spec of ['3', '0-7', '0,2,4', '0-14/2', '0,1,8-11,13']) assert.deepEqual(parseBars(formatBars(parseBars(spec))), parseBars(spec));
  assert.equal(formatBars([0, 1, 2, 3, 8]), '0-3,8');
  assert.equal(formatBars([0, 0, 1]), '0,0,1', 'doubled clips stay doubled');
  assert.throws(() => parseBars('3-1'));
});

test('every composer style survives the compact format sample for sample', () => {
  for (const style of STYLES) {
    const song = composeSong({ style, bars: 8, seed: 3 });
    const text = songToText(song);
    const back = parseSongText(text);
    assert.equal(songToText(back), text, `${style}: stable`);
    assert.ok(same(song, back), `${style}: same audio`);
    assert.ok(text.length < JSON.stringify(song).length * 0.7, `${style}: ${text.length} of ${JSON.stringify(song).length}`);
  }
});

test('repeat and notes clips are kept', () => {
  const song: Song = { bpm: 100, bars: 4, tracks: [{ name: 'my lead', patch: 'lead.saw', clips: [{ bar: 0, repeat: 2, notes: [{ t: 0, d: 1.5, n: 'C4', v: 0.6 }, { t: 2, d: 1, n: 64 }] }, { bar: 2, repeat: 2, transpose: 7, steps: 'C3 . . .' }] }] };
  const back = parseSongText(songToText(song));
  assert.equal(back.tracks[0].name, 'my lead');
  assert.ok(same(song, back));
});

test('changes replace only what they name', () => {
  const before = demo();
  const snapshot = JSON.stringify(before);
  const { song, log } = applySongChanges(before, `
    song bpm=110
    track bass gain=0.7 patch.filter.cutoff=900
      1: A1 . . .
    transpose pad -12
    copy kick 0-1 to 2
    clear bass 3
  `);
  assert.equal(JSON.stringify(before), snapshot, 'the original is untouched');
  assert.equal(song.bpm, 110);
  const bass = song.tracks.find((t) => t.name === 'bass')!;
  assert.equal(bass.gain, 0.7);
  assert.equal(typeof bass.patch === 'object' && bass.patch.filter?.cutoff, 900);
  assert.deepEqual(bass.clips.map((c) => c.bar), [0, 1, 2]);
  assert.equal(bass.clips[1].steps, 'A1 . . .');
  assert.equal(song.tracks.find((t) => t.name === 'pad')!.clips[0].transpose, -12);
  assert.ok(log.length >= 5);
  const gone = applySongChanges(before, 'remove track kick').song;
  assert.equal(gone.tracks.find((t) => t.name === 'bass')!.duck, undefined, 'ducking goes with its source');
  assert.equal(applySongChanges(before, 'rename track kick boom').song.tracks[1].duck!.by, 'boom');
});

test('a bad line changes nothing and says why', () => {
  const before = demo();
  const cases: [string, RegExp][] = [
    ['song bpm=110\ntrack bass gian=0.5', /line 2.*unknown key "gian"/],
    ['track bass patch=no.such.patch', /no\.such\.patch/],
    ['track bass\n  0: H9', /bad note name/],
    ['track bass\n  4: A1', /past the end/],
    ['track pad\n  1: A3', /inside a 2-bar clip/],
    ['track piano gain=1', /no track "piano"/],
    ['0: A1', /needs a "track NAME" line/],
    ['track bass patch.__proto__.x=1', /bad key/],
    ['song bpm=fast', /bpm must be/],
    ['explode', /unknown command/],
  ];
  for (const [changes, message] of cases) assert.throws(() => applySongChanges(before, changes), message, changes);
  assert.equal((Object.prototype as unknown as Record<string, unknown>).x, undefined);
  assert.throws(() => parseSongText('track x patch=kick'), /complete song/);
});

test('undo and redo walk the saved versions', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'synthforge-')), 'a.json');
  const v1 = demo();
  commitSong(file, null, v1, 'new');
  const v2 = applySongChanges(v1, 'song bpm=100').song;
  commitSong(file, v1, v2, 'slower');
  const v3 = applySongChanges(v2, 'remove track pad').song;
  commitSong(file, v2, v3, 'no pad');
  const read = (): Song => JSON.parse(readFileSync(file, 'utf8')) as Song;
  assert.equal(songHistory(file).undo.length, 2);
  assert.match(songHistory(file).undo[0], /no pad/);
  assert.deepEqual(stepSong(file, 'undo', 5).done, ['no pad', 'slower']);
  assert.equal(read().bpm, 120);
  assert.equal(read().tracks.length, 3);
  stepSong(file, 'redo');
  assert.equal(read().bpm, 100);
  writeFileSync(file, JSON.stringify({ ...read(), bpm: 77 }));
  const r = stepSong(file, 'undo');
  assert.match(r.warning!, /changed by something else/);
  stepSong(file, 'redo');
  assert.equal(read().bpm, 77, 'the outside change is not lost');
  assert.throws(() => stepSong(file, 'redo', 1) && stepSong(file, 'redo'), /nothing to redo/);
});

test('compare reports where and how two renders differ', () => {
  const a = renderSong(demo(), { sr: 22050 });
  const equal = compareAudio(a, a);
  assert.ok(equal.identical && !equal.changed.length && !equal.lintNew.length);
  const b = { l: a.l.slice(), r: a.r.slice(), sr: a.sr };
  for (let i = 2 * b.sr; i < 3 * b.sr; i++) { b.l[i] *= 0.5; b.r[i] *= 0.5; }
  const c = compareAudio(a, b);
  assert.equal(c.identical, false);
  assert.equal(c.changed.length, 1);
  assert.ok(Math.abs(c.changed[0].start - 2) < 0.15 && Math.abs(c.changed[0].end - 3) < 0.15 && Math.abs(c.changed[0].rmsDeltaDb + 6) < 0.3, JSON.stringify(c.changed));
  assert.ok(c.delta.rmsDb < 0);
  const im = renderComparison(a, { l: b.l.subarray(0, b.sr), r: b.r.subarray(0, b.sr), sr: b.sr }, { width: 500 });
  assert.equal(im.rgba.length, im.width * im.height * 4);
  assert.throws(() => compareAudio(a, { ...b, sr: 44100 }), /sample rates differ/);
});
