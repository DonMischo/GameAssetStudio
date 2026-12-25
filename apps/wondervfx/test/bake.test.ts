import { describe, expect, it } from 'vitest';
import { bakeLayout, bakeMeta, bakeTimes, cleanOptions, matteFromBlack, softenGlow } from '../src/core/bake';

describe('bake', () => {
  it('cleans and clamps options', () => {
    expect(cleanOptions({})).toEqual({ frames: 16, size: 128, cols: 4, duration: undefined, matte: 'alpha' });
    expect(cleanOptions({ frames: 1000, size: 5 })).toMatchObject({ frames: 64, size: 16 });
    expect(cleanOptions({ frames: 10 }).cols).toBe(4);
    expect(cleanOptions({ frames: 4, cols: 99 }).cols).toBe(4);
    expect(() => cleanOptions({ matte: 'x' as never })).toThrow(/matte/);
    expect(() => cleanOptions({ duration: -1 })).toThrow(/duration/);
    expect(() => cleanOptions({ frames: 64, size: 1024, cols: 64 })).toThrow(/larger than/);
  });
  it('spreads times without the end point (seamless loop)', () => {
    const o = cleanOptions({ frames: 4 });
    expect(bakeTimes(2, o)).toEqual([0, 0.5, 1, 1.5]);
    expect(bakeTimes(0, o)).toEqual([0, 1, 2, 3]);
    expect(bakeTimes(2, cleanOptions({ frames: 4, duration: 1 }))).toEqual([0, 0.25, 0.5, 0.75]);
  });
  it('lays frames out left to right, top to bottom', () => {
    const L = bakeLayout(cleanOptions({ frames: 6, size: 32, cols: 4 }));
    expect([L.cols, L.rows, L.width, L.height]).toEqual([4, 2, 128, 64]);
    expect(L.cell(5)).toEqual({ x: 32, y: 32 });
  });
  it('turns light-on-black into transparency without changing the look on black', () => {
    const px = new Uint8ClampedArray([0, 0, 0, 255, 255, 128, 0, 255, 50, 50, 50, 255]);
    matteFromBlack(px);
    expect([...px.slice(0, 4)]).toEqual([0, 0, 0, 0]);
    expect([...px.slice(4, 8)]).toEqual([255, 128, 0, 255]);
    expect([...px.slice(8, 12)]).toEqual([255, 255, 255, 50]);
    // composited over black again: colour * alpha equals the original
    expect(Math.round((px[8] * px[11]) / 255)).toBe(50);
  });
  it('fades a glow out before the edge of the frame, so no square shows around it', () => {
    for (const size of [16, 128]) {
      const px = new Uint8ClampedArray(size * size * 4).fill(255);
      softenGlow(px, size);
      const at = (x: number, y: number) => px[(y * size + x) * 4];
      for (let i = 0; i < size; i++) expect([at(i, 0), at(i, size - 1), at(0, i), at(size - 1, i)]).toEqual([0, 0, 0, 0]);
      const mid = size / 2;
      for (let x = mid; x < size - 1; x++) expect(at(x + 1, mid)).toBeLessThanOrEqual(at(x, mid));   // no visible step or ring
      for (let x = Math.ceil(size * 0.25); x < size * 0.75; x++) expect(at(x, mid)).toBe(255);       // the effect itself keeps its brightness
      expect(px[3]).toBe(255);                                                                       // a black sheet stays opaque
    }
  });
  it('takes away the faint light bloom spreads over the whole frame, and leaves a frame without it alone', () => {
    const size = 32, dot = (haze: number[]) => {
      const px = new Uint8ClampedArray(size * size * 4);
      for (let i = 0; i < px.length; i += 4) px.set([...haze, 255], i);
      for (let y = 14; y < 18; y++) for (let x = 14; x < 18; x++) px.set([255, 200, 90, 255], (y * size + x) * 4);
      px.set([255, 255, 255, 255], 0);                       // something crossing the border does not count as haze
      return px;
    };
    const hazy = dot([60, 40, 20]), clear = dot([0, 0, 0]), before = clear.slice();
    softenGlow(hazy, size); softenGlow(clear, size);
    expect([...hazy.slice((8 * size + 8) * 4, (8 * size + 8) * 4 + 4)]).toEqual([0, 0, 0, 255]);
    expect(hazy[(15 * size + 15) * 4]).toBe(255);
    before.set([0, 0, 0, 255], 0);
    expect(clear).toEqual(before);
  });
  it('describes the sheet for engines', () => {
    const m = bakeMeta('fire', 2, cleanOptions({ frames: 8, size: 64 }), 'fire.png');
    expect(m).toMatchObject({ frameWidth: 64, frames: 8, columns: 3, rows: 3, fps: 4, durationSeconds: 2, matte: 'alpha' });
    expect(m.phaser).toContain("frameRate: 4");
  });
});
