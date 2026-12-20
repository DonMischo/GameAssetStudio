import { describe, expect, it } from "vitest";
import { klonen, neuesProjekt } from "@/pixel/dokument";
import { leinwandGroesse } from "@/pixel/werkzeuge";
import { anwenden, unterschied, zeitrafferBilder, zeitrafferProjekt } from "@/pixel/zeitraffer";
import { gif } from "@/pixel/export";

describe("Zeitraffer", () => {
  const start = neuesProjekt(4, 4, ["#000000", "#ff0000"]);
  const e = start.ebenen[0].id;

  it("merkt nur geänderte Pixel und spielt sie wieder ab", () => {
    const b = klonen(start);
    b.zellen[e][0][5] = 2;
    const s = unterschied(start, b)!;
    expect(s.voll).toBeUndefined();
    expect([...s.pixel![0].idx]).toEqual([5]);
    expect(unterschied(b, klonen(b))).toBeNull();
    expect([...anwenden(klonen(start), s).zellen[e][0]]).toEqual([...b.zellen[e][0]]);
  });
  it("neue Leinwandgröße: ganzer Stand", () => {
    const b = klonen(start);
    leinwandGroesse(b, 6, 6);
    const s = unterschied(start, b)!;
    expect(s.voll?.breite).toBe(6);
    expect(anwenden(klonen(start), s).breite).toBe(6);
  });
  it("Wiedergabe: Start, jeder Schritt und Endstand; höchstens max Bilder; als GIF exportierbar", () => {
    let p = klonen(start);
    const schritte = [];
    for (let i = 0; i < 10; i++) { const q = klonen(p); q.zellen[e][0][i] = 1; schritte.push(unterschied(p, q)!); p = q; }
    const alle = zeitrafferBilder(start, schritte);
    expect(alle.bilder.length).toBe(11);
    expect(alle.bilder[10].filter(Boolean).length).toBe(10);
    const kurz = zeitrafferBilder(start, schritte, 4);
    expect(kurz.bilder.length).toBeLessThanOrEqual(5);
    expect(kurz.bilder.at(-1)!.filter(Boolean).length).toBe(10);
    const g = gif(zeitrafferProjekt(alle, 80));
    expect(String.fromCharCode(...g.slice(0, 6))).toBe("GIF89a");
  });
});
