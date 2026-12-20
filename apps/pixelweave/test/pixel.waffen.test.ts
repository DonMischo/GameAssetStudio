import { describe, expect, it } from "vitest";
import { bewegungsBild, STANDARD_BEWEGUNG, waffenAchse, type BewegungsOptionen } from "@/pixel/animation";

// 24×24: Schwert schräg von unten links (Griff, Farbe 2) nach oben rechts (Klinge, Farbe 1)
const W = 24, schwert = new Uint8Array(W * W);
for (let i = 0; i < 9; i++) schwert[(18 - i) * W + 8 + i] = i < 2 ? 2 : 1;
const bild = (art: BewegungsOptionen["art"], k: number, extra: Partial<BewegungsOptionen> = {}) =>
  bewegungsBild(schwert, W, W, { ...STANDARD_BEWEGUNG, art, bilder: 8, winkel: 140, weite: 4, spur: false, ...extra }, k);
const belegt = (z: Uint8Array) => z.filter(Boolean).length;

describe("Waffen-Bewegungen", () => {
  it("findet Griff unten links und die Richtung zur Spitze", () => {
    const a = waffenAchse(schwert, W, W)!;
    expect(a.gx).toBeLessThan(10); expect(a.gy).toBeGreaterThan(17);
    expect(a.rx).toBeGreaterThan(0.6); expect(a.ry).toBeLessThan(-0.6);
    const b = waffenAchse(schwert, W, W, true)!;
    expect(b.gy).toBeLessThan(12);
  });
  it("Hieb: Bild 1 ist das Original, der Griff bleibt, die Spitze wandert", () => {
    expect([...bild("hieb", 0)]).toEqual([...schwert]);
    const mitte = bild("hieb", 4);
    expect(mitte[18 * W + 8]).toBe(2);
    expect(mitte[10 * W + 16]).toBe(0);
    expect(belegt(mitte)).toBeGreaterThan(5);
  });
  it("Stich schiebt entlang der Klinge nach oben rechts, keine neuen Farben", () => {
    const vor = bild("stich", 4);
    const a = waffenAchse(vor, W, W)!, b = waffenAchse(schwert, W, W)!;
    expect(a.mx - b.mx).toBeGreaterThan(1.5);
    expect(a.my - b.my).toBeLessThan(-1.5);
    expect(new Set(vor)).toEqual(new Set([0, 1, 2]));
  });
  it("Piek stößt zweimal und ist dazwischen zurück", () => {
    const x = (k: number) => waffenAchse(bild("piek", k), W, W)!.mx;
    expect(x(2)).toBeGreaterThan(x(0) + 1);
    expect(x(3)).toBeCloseTo(x(0), 0);
    expect(x(5)).toBeGreaterThan(x(0) + 1);
  });
  it("Wischspur füllt beim schnellen Schwung Zwischenlagen", () => {
    expect(belegt(bild("hieb", 3, { spur: true, winkel: -140 }))).toBeGreaterThan(belegt(bild("hieb", 3, { winkel: -140 })));
  });
});
