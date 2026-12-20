import { describe, expect, it } from "vitest";
import { form2d, FORMEN_2D, imVieleck, koerper3d, KOERPER, type FormErgebnis } from "@/pixel/formen";

const alle = (e: FormErgebnis) => [...e.rand, ...e.flaechen.map(f => f[0])];
const schluessel = (e: FormErgebnis) => alle(e).map(([x, y]) => `${x},${y}`);

describe("Formen", () => {
  it("jede Form bleibt im Rahmen, hat Rand und Fläche, kein Pixel doppelt", () => {
    for (const f of FORMEN_2D) {
      const e = form2d(f.id, 3, 2, 22, 17);
      expect(e.rand.length, f.id).toBeGreaterThan(0);
      expect(e.flaechen.length, f.id).toBeGreaterThan(0);
      expect(alle(e).every(([x, y]) => x >= 3 && x <= 22 && y >= 2 && y <= 17), f.id).toBe(true);
      expect(new Set(schluessel(e)).size, f.id).toBe(alle(e).length);
    }
    for (const k of KOERPER) {
      const e = koerper3d(k.id, 22, 21, 3, 2); // Rahmen auch rückwärts aufgezogen
      expect(e.flaechen.length, k.id).toBeGreaterThan(0);
      expect(alle(e).every(([x, y]) => x >= 3 && x <= 22 && y >= 2 && y <= 21), k.id).toBe(true);
    }
  });

  it("Herz und Kugel sind links-rechts symmetrisch", () => {
    for (const e of [form2d("herz", 0, 0, 19, 15), koerper3d("kugel", 0, 0, 19, 19)]) {
      const s = new Set(schluessel(e));
      expect(alle(e).every(([x, y]) => s.has(`${19 - x},${y}`))).toBe(true);
    }
  });

  it("Stern: Spitzen bleiben auch klein erhalten, Ecken werden begrenzt", () => {
    const e = form2d("stern", 0, 0, 10, 10, { ecken: 5, innen: 40, drehung: 0 });
    expect(schluessel(e)).toContain("5,0"); // obere Spitze
    expect(form2d("vieleck", 0, 0, 9, 9, { ecken: 1, innen: 50, drehung: 0 }).rand.length).toBeGreaterThan(0);
  });

  it("Quader: Deckel heller, linke Seite Grundton, rechte dunkler", () => {
    const e = koerper3d("quader", 0, 0, 19, 19), ton = new Map(e.flaechen.map(([[x, y], t]) => [`${x},${y}`, t]));
    expect(ton.get("10,3")).toBe(-1);
    expect(ton.get("4,12")).toBe(0);
    expect(ton.get("15,12")).toBe(1);
  });

  it("Kugel: das Licht kommt von oben links", () => {
    const e = koerper3d("kugel", 0, 0, 19, 19);
    const hellste = e.flaechen.filter(f => f[1] === Math.min(...e.flaechen.map(g => g[1])));
    expect(hellste.every(([[x, y]]) => x < 10 && y < 10)).toBe(true);
  });

  it("Punkt-im-Vieleck", () => {
    const q: [number, number][] = [[0, 0], [4, 0], [4, 4], [0, 4]];
    expect(imVieleck(q, 2, 2)).toBe(true);
    expect(imVieleck(q, 5, 2)).toBe(false);
  });
});
