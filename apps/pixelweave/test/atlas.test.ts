import { describe, it, expect } from "vitest";
import { unzlibSync } from "fflate";
import { packAtlas, trimBounds, type AtlasInput } from "@/pixel/atlas";
import { encodePng } from "@/pixel/png";

const sprite = (name: string, w: number, h: number, fill: [number, number, number, number], inner?: { x: number; y: number; w: number; h: number }): AtlasInput => {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (inner && !(x >= inner.x && x < inner.x + inner.w && y >= inner.y && y < inner.y + inner.h)) continue;
    rgba.set(fill, (y * w + x) * 4);
  }
  return { name, w, h, rgba };
};
const px = (a: { width: number; rgba: Uint8Array }, x: number, y: number) => [...a.rgba.slice((y * a.width + x) * 4, (y * a.width + x) * 4 + 4)];

describe("atlas packer", () => {
  it("trims transparent borders and remembers the offset", () => {
    const f = sprite("a", 16, 16, [255, 0, 0, 255], { x: 3, y: 5, w: 4, h: 2 });
    expect(trimBounds(f.rgba, 16, 16)).toEqual({ x: 3, y: 5, w: 4, h: 2 });
    const a = packAtlas([f]);
    expect(a.frames[0]).toMatchObject({ w: 4, h: 2, offsetX: 3, offsetY: 5, sourceW: 16, sourceH: 16, trimmed: true });
    expect(px(a, a.frames[0].x, a.frames[0].y)).toEqual([255, 0, 0, 255]);
  });
  it("never overlaps frames, keeps padding and stays inside the atlas", () => {
    const ins = Array.from({ length: 40 }, (_, i) => sprite(`s${i}`, 8 + (i % 7) * 3, 6 + (i % 5) * 4, [i * 5, 10, 200, 255]));
    const a = packAtlas(ins, { padding: 2, extrude: 1, trim: false });
    for (const f of a.frames) { expect(f.x).toBeGreaterThanOrEqual(1); expect(f.y).toBeGreaterThanOrEqual(1); expect(f.x + f.w + 1).toBeLessThanOrEqual(a.width); expect(f.y + f.h + 1).toBeLessThanOrEqual(a.height); }
    for (let i = 0; i < a.frames.length; i++) for (let j = i + 1; j < a.frames.length; j++) {
      const p = a.frames[i], q = a.frames[j];
      const gap = 2; // padding between the pixel rectangles, extrusion included
      const apart = p.x + p.w + gap <= q.x || q.x + q.w + gap <= p.x || p.y + p.h + gap <= q.y || q.y + q.h + gap <= p.y;
      expect(apart, `${p.name} overlaps ${q.name}`).toBe(true);
    }
    // every frame's pixels are intact
    ins.forEach((f, i) => expect(px(a, a.frames[i].x, a.frames[i].y)).toEqual([f.rgba[0], f.rgba[1], f.rgba[2], 255]));
  });
  it("is reasonably tight", () => {
    const ins = Array.from({ length: 64 }, (_, i) => sprite(`s${i}`, 16, 16, [i, i, i, 255]));
    const a = packAtlas(ins, { padding: 0, extrude: 0, trim: false });
    expect(a.width * a.height).toBeLessThanOrEqual(64 * 256 * 1.15);
  });
  it("extrudes the edge pixels into the padding", () => {
    const a = packAtlas([sprite("a", 4, 4, [9, 8, 7, 255])], { padding: 2, extrude: 1, trim: false });
    const f = a.frames[0];
    expect(px(a, f.x - 1, f.y - 1)).toEqual([9, 8, 7, 255]);
    expect(px(a, f.x + 4, f.y + 4)).toEqual([9, 8, 7, 255]);
  });
  it("shares the pixels of identical frames", () => {
    const a = packAtlas([sprite("a", 8, 8, [1, 2, 3, 255]), sprite("b", 8, 8, [1, 2, 3, 255]), sprite("c", 8, 8, [4, 5, 6, 255])]);
    expect(a.unique).toBe(2);
    expect(a.frames[1].sameAs).toBe(0);
    expect([a.frames[1].x, a.frames[1].y]).toEqual([a.frames[0].x, a.frames[0].y]);
    expect(packAtlas([sprite("a", 8, 8, [1, 2, 3, 255]), sprite("b", 8, 8, [1, 2, 3, 255])], { dedupe: false }).unique).toBe(2);
  });
  it("honours power-of-two, square and max size", () => {
    const ins = Array.from({ length: 10 }, (_, i) => sprite(`s${i}`, 20, 12, [i * 9, 1, 1, 255]));
    const a = packAtlas(ins, { pot: true });
    expect([a.width, a.height].every(n => (n & (n - 1)) === 0)).toBe(true);
    expect(packAtlas(ins, { square: true }).width).toBe(packAtlas(ins, { square: true }).height);
    expect(() => packAtlas(ins, { maxSize: 32 })).toThrow(/fit/);
    expect(() => packAtlas([sprite("big", 100, 100, [1, 1, 1, 255])], { maxSize: 64 })).toThrow(/does not fit/);
  });
  it("keeps fully transparent frames as a 1×1 placeholder", () => {
    const a = packAtlas([sprite("empty", 8, 8, [0, 0, 0, 0]), sprite("x", 8, 8, [1, 1, 1, 255])]);
    expect(a.frames[0]).toMatchObject({ w: 1, h: 1, sourceW: 8, sourceH: 8 });
  });
});

describe("png encoder", () => {
  it("writes a valid PNG whose pixels decode back", () => {
    const rgba = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 1, 2, 3, 4]);
    const png = encodePng(2, 2, rgba);
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const dv = new DataView(png.buffer);
    expect([dv.getUint32(16), dv.getUint32(20)]).toEqual([2, 2]);
    let at = 8, idat = new Uint8Array(0);
    while (at < png.length) { const len = dv.getUint32(at), type = String.fromCharCode(...png.slice(at + 4, at + 8)); if (type === "IDAT") idat = png.slice(at + 8, at + 8 + len); at += 12 + len; }
    const raw = unzlibSync(idat), got: number[] = [];
    for (let y = 0; y < 2; y++) got.push(...raw.slice(y * 9 + 1, y * 9 + 9));
    expect(got).toEqual([...rgba]);
  });
});
