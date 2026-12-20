import { describe, expect, it } from "vitest";
import { blitzLinie, flug, schleife, schwarm, strom, zufall } from "@/pixel/teilchen";

describe("Pixel-Studio: Teilchen-Helfer", () => {
  it("zufall ist fest und liegt in 0…1", () => {
    expect(zufall(3, 4)).toBe(zufall(3, 4));
    expect(zufall(3, 4)).not.toBe(zufall(4, 3));
    for (let i = 0; i < 200; i++) { const v = zufall(i, 9); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });

  it("flug: geschlossene Formel, mit und ohne Luftwiderstand", () => {
    expect(flug(10, 20, 4, -6, 0.5)).toEqual([12, 17]);
    expect(flug(0, 0, 0, 0, 2, 10)).toEqual([0, 20]);                       // Fall: ½·g·u²
    const [x] = flug(0, 0, 100, 0, 50, 0, 2);                                // bremst auf v/drag aus
    expect(x).toBeCloseTo(50, 3);
    expect(flug(0, 0, 3, 3, 0.4, 5, 1e-9)[1]).toBeCloseTo(flug(0, 0, 3, 3, 0.4, 5, 0)[1], 3);
  });

  it("schleife: Teilchen kehren nach einer Periode wieder, ohne Sprung", () => {
    const lies = (t: number) => { const a: string[] = []; schleife(t, 1, 12, 7, 0.6, (u, i) => a.push(`${i}:${u.toFixed(6)}`)); return a; };
    expect(lies(0.25)).toEqual(lies(1.25));
    expect(lies(0.25).length).toBeGreaterThan(0);
    expect(lies(0.25).length).toBeLessThan(12);
  });

  it("strom: nur lebende Teilchen, Alter von 0 bis 1", () => {
    const u: number[] = [];
    strom(0.5, 0, 1, 10, 3, 0.2, a => u.push(a));
    expect(u.length).toBe(2);
    for (const v of u) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
    const n: number[] = [];
    strom(3, 0, 1, 10, 3, 0.2, a => n.push(a));   // lange nach Ende
    expect(n).toEqual([]);
  });

  it("schwarm würfelt je Teilchen gleich, egal wie oft man ihn malt", () => {
    const lies = () => { const a: number[] = []; schwarm(5, 2, (i, w) => a.push(w(1) + i)); return a; };
    expect(lies()).toEqual(lies());
  });

  it("blitzLinie: Start und Ziel bleiben, gleicher Seed gleiche Linie", () => {
    const l = blitzLinie(5, 0, 20, 40, 1);
    expect(l[0]).toEqual([5, 0]);
    expect(l[l.length - 1]).toEqual([20, 40]);
    expect(l.length).toBe(33);
    expect(blitzLinie(5, 0, 20, 40, 1)).toEqual(l);
    expect(blitzLinie(5, 0, 20, 40, 2)).not.toEqual(l);
  });
});
