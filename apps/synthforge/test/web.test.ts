import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Player } from '../web/audio';
import { keyLabel, OCTAVE_KEYS, PIANO_KEYS } from '../web/keys';

/** Just enough Web Audio to see what is still sounding. */
class FakeSource {
  buffer: unknown; loop = false; onended: (() => void) | null = null; on = false;
  connect(): void {}
  start(): void { this.on = true; }
  stop(): void { if (!this.on) throw new Error('not playing'); this.on = false; }
  end(): void { this.on = false; this.onended?.(); }
}
const sources: FakeSource[] = [];
const node = () => ({ gain: { value: 0 }, connect() {} });
(globalThis as any).AudioContext = class {
  state = 'running'; currentTime = 0; destination = {};
  createGain = node; createAnalyser = node;
  createBuffer = () => ({ copyToChannel() {} });
  createBufferSource = () => { const s = new FakeSource(); sources.push(s); return s; };
};

test('stopAll silences overlapping notes and effects as well as the song', () => {
  const p = new Player(), st = { l: new Float32Array(100), r: new Float32Array(100), sr: 100 };
  p.shot(st); p.shot(st); p.playTransport(st);
  sources[0].end();                                            // one is over already
  assert.deepEqual(sources.map((s) => s.on), [false, true, true]);
  p.stopAll();
  assert.deepEqual(sources.map((s) => s.on), [false, false, false]);
  assert.equal(p.playing, false);
  p.shot(st);
  assert.equal(sources.at(-1)!.on, true);                      // and the next note plays again
});

test('the piano goes by the place of a key, and the hint by what is printed on it', () => {
  assert.equal(PIANO_KEYS.indexOf('KeyY'), 8);                 // right of T: "Y" on an English keyboard, "Z" on a German one
  assert.deepEqual(OCTAVE_KEYS, ['KeyZ', 'KeyX']);
  const german = new Map([['KeyY', 'z'], ['KeyZ', 'y'], ['KeyA', 'a']]), french = new Map([['KeyA', 'q'], ['KeyW', 'z']]);
  assert.deepEqual(['A', 'Y', 'Z'].map((k) => keyLabel(k, german)), ['A', 'Z', 'Y']);
  assert.deepEqual(['A', 'W'].map((k) => keyLabel(k, french)), ['Q', 'Z']);
  assert.equal(keyLabel('Y', null), 'Y');                      // layout unknown
});
