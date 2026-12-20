import { describe, expect, it } from "vitest";
import { bereichUmformen, DREHEN_180, DREHEN_LINKS, DREHEN_RECHTS, inhaltsRahmen, drehenUm, skalierenAuf, SPIEGELN_H, SPIEGELN_V } from "@/pixel/umformen";

const W = 10, H = 10;
const zelle = (punkte: [number, number, number][]) => { const z = new Uint8Array(W * H); for (const [x, y, v] of punkte) z[y * W + x] = v; return z; };
const bei = (z: Uint8Array, x: number, y: number) => z[y * W + x];

describe("Pixel-Studio: Spiegeln und Transformieren", () => {
  it("Spiegeln in der Auswahl lässt den Rest stehen", () => {
    const z = zelle([[1, 1, 5], [5, 5, 7]]);
    bereichUmformen(z, W, H, { x: 4, y: 4, w: 4, h: 2 }, SPIEGELN_H);
    expect(bei(z, 1, 1)).toBe(5);
    expect(bei(z, 5, 5)).toBe(0);
    expect(bei(z, 6, 5)).toBe(7); // 4 + 3 − (5 − 4)
  });

  it("Spiegeln oben/unten und die Maske wird mitgespiegelt", () => {
    const z = zelle([[2, 2, 3]]);
    const maske = new Uint8Array([1, 0, 0, 0]);
    const a = bereichUmformen(z, W, H, { x: 2, y: 2, w: 2, h: 2, maske }, SPIEGELN_V);
    expect(bei(z, 2, 3)).toBe(3);
    expect(bei(z, 2, 2)).toBe(0);
    expect(a).toMatchObject({ x: 2, y: 3, w: 1, h: 1 }); // die Auswahl wandert mit dem Pixel
  });

  it("90° drehen: aus 4×2 wird 2×4 um dieselbe Mitte, im Uhrzeigersinn", () => {
    const z = zelle([[2, 4, 1], [3, 4, 2], [4, 4, 3], [5, 4, 4]]);
    const a = bereichUmformen(z, W, H, { x: 2, y: 4, w: 4, h: 2 }, DREHEN_RECHTS);
    expect(a).toMatchObject({ w: 2, h: 4 });
    // Mitte (4, 5) → neuer Bereich x 3…4, y 3…6; die Zeile 1 2 3 4 steht nun von oben nach unten rechts
    expect([bei(z, 4, 3), bei(z, 4, 4), bei(z, 4, 5), bei(z, 4, 6)]).toEqual([1, 2, 3, 4]);
    expect(bei(z, 2, 4)).toBe(0);
  });

  it("links und rechts drehen heben sich auf", () => {
    const z = zelle([[2, 4, 1], [3, 4, 2], [4, 4, 3]]), vorher = z.slice();
    const r = { x: 2, y: 3, w: 3, h: 3 };
    bereichUmformen(z, W, H, r, DREHEN_RECHTS);
    bereichUmformen(z, W, H, r, DREHEN_LINKS);
    expect(z).toEqual(vorher);
  });

  it("Skalieren vergrößert ohne neue Farben, die Mitte bleibt, am Rand wird abgeschnitten", () => {
    const z = zelle([[4, 4, 2], [5, 4, 3], [4, 5, 2], [5, 5, 3]]);
    const a = bereichUmformen(z, W, H, { x: 4, y: 4, w: 2, h: 2 }, skalierenAuf(4, 4));
    expect(a).toMatchObject({ x: 3, y: 3, w: 4, h: 4 });
    expect([...new Set(z)].sort()).toEqual([0, 2, 3]);
    expect(bei(z, 3, 3)).toBe(2); expect(bei(z, 6, 6)).toBe(3);
    const rand = zelle([[8, 8, 1], [9, 8, 1], [8, 9, 1], [9, 9, 1]]);
    expect(bereichUmformen(rand, W, H, { x: 8, y: 8, w: 2, h: 2 }, skalierenAuf(6, 6))?.w).toBe(4); // x 6…11 → bis 9 abgeschnitten
  });

  it("Drehen um Winkel: Vielfache von 90° sind exakt, 360° und 0° ändern nichts", () => {
    const t = { teil: Uint8Array.from([1, 2, 3, 4, 5, 6]), w: 3, h: 2 };
    expect(drehenUm(90)(t)).toEqual(DREHEN_RECHTS(t));
    expect(drehenUm(-90)(t)).toEqual(DREHEN_LINKS(t));
    expect(drehenUm(270)(t)).toEqual(DREHEN_LINKS(t));
    expect(drehenUm(180)(t)).toEqual(DREHEN_180(t));
    expect(drehenUm(-180)(t)).toEqual(DREHEN_180(t));
    expect(drehenUm(360)(t)).toBe(t);
    expect(drehenUm(-360)(t)).toBe(t);
  });

  it("Drehen um 45°: der Ausschnitt wächst, es entstehen keine neuen Farben, die Fläche bleibt ungefähr", () => {
    const n = 8, teil = new Uint8Array(n * n).fill(3);
    const r = drehenUm(45)({ teil, w: n, h: n });
    expect(r.w).toBe(Math.ceil(n * Math.SQRT2)); expect(r.h).toBe(r.w);
    expect([...new Set(r.teil)].sort()).toEqual([0, 3]);
    const flaeche = r.teil.filter(v => v).length;
    expect(flaeche).toBeGreaterThan(n * n * 0.85); expect(flaeche).toBeLessThan(n * n * 1.15);
    // die Ecken des neuen Ausschnitts sind leer, die Mitte gefüllt
    expect(r.teil[0]).toBe(0); expect(r.teil[Math.floor(r.h / 2) * r.w + Math.floor(r.w / 2)]).toBe(3);
  });

  it("Drehen um +30° und −30° kippt einen waagrechten Balken in entgegengesetzte Richtungen", () => {
    const teil = new Uint8Array(12 * 3).fill(0); for (let x = 0; x < 12; x++) for (let y = 1; y < 2; y++) teil[y * 12 + x] = 1;
    const hoehe = (r: { teil: Uint8Array; w: number }, links: boolean) => { const x = links ? 1 : r.w - 2; for (let y = 0; y * r.w < r.teil.length; y++) if (r.teil[y * r.w + x]) return y; return -1; };
    const plus = drehenUm(30)({ teil, w: 12, h: 3 }), minus = drehenUm(-30)({ teil, w: 12, h: 3 });
    // im Uhrzeigersinn: das rechte Ende senkt sich, das linke hebt sich
    expect(hoehe(plus, false)).toBeGreaterThan(hoehe(plus, true));
    expect(hoehe(minus, false)).toBeLessThan(hoehe(minus, true));
  });

  it("Inhaltsrahmen umfasst mehrere Zellen, leer = null", () => {
    expect(inhaltsRahmen([zelle([[2, 3, 1]]), zelle([[6, 8, 1]])], W, H)).toEqual({ x: 2, y: 3, w: 5, h: 6 });
    expect(inhaltsRahmen([zelle([])], W, H)).toBeNull();
  });
});
