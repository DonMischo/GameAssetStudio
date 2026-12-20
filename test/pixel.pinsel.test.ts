import { describe, expect, it } from "vitest";
import { MUSTER, musterAusRaster, musterWert, musterZuRaster, pinselPunkte } from "@/pixel/muster";

const als = (pts: [number, number][]) => pts.map(p => p.join(",")).sort();

describe("Pinselformen", () => {
  it("Größe 1 ist ein Pixel (außer Spray)", () => {
    expect(pinselPunkte(3, 4, 1, "rund")).toEqual([[3, 4]]);
  });
  it("rund 3 ist ein Plus, Quadrat 3 voll", () => {
    expect(pinselPunkte(5, 5, 3, "rund").length).toBe(5);
    expect(als(pinselPunkte(5, 5, 3, "rund"))).toEqual(als([[5, 4], [4, 5], [5, 5], [6, 5], [5, 6]]));
    expect(pinselPunkte(5, 5, 3, "quadrat").length).toBe(9);
  });
  it("rund 4 lässt die Ecken weg, Raute ist schmaler als rund", () => {
    expect(pinselPunkte(0, 0, 4, "rund").length).toBe(12);
    expect(pinselPunkte(0, 0, 7, "raute").length).toBeLessThan(pinselPunkte(0, 0, 7, "rund").length);
  });
  it("Spray nimmt nur einen Teil", () => {
    let k = 0;
    const zufall = () => (k++ % 4) / 4; // 0, .25, .5, .75 …
    const n = pinselPunkte(0, 0, 8, "spray", zufall).length, voll = pinselPunkte(0, 0, 8, "rund").length;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(voll);
  });
});

describe("Muster", () => {
  it("kachelt am Leinwandraster, auch negativ", () => {
    const m = MUSTER.find(x => x.id === "karo")!;
    expect(musterWert(m, 0, 0)).toBe(1);
    expect(musterWert(m, 2, 0)).toBe(2);
    expect(musterWert(m, 4, 4)).toBe(musterWert(m, 0, 0));
    expect(musterWert(m, -4, -4)).toBe(musterWert(m, 0, 0));
    expect(musterWert(MUSTER.find(x => x.id === "punkte")!, 1, 0)).toBe(0);
  });
  it("alle Muster sind rechteckig", () => {
    for (const m of MUSTER) expect(new Set(m.zeilen.map(z => z.length)).size).toBe(1);
  });
});

describe("Spray-Dichte", () => {
  // ein Strich: der Tupfer wandert pixelweise über eine Zeile, gezählt wird die Deckung der mittleren Fläche
  const deckung = (dichte: number) => {
    let seed = 7;
    const zufall = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const getroffen = new Set<string>();
    for (let x = 0; x < 60; x++) for (const p of pinselPunkte(x, 0, 8, "spray", zufall, dichte)) getroffen.add(p.join(","));
    let n = 0, voll = 0;
    for (let x = 20; x < 40; x++) for (let y = -2; y <= 2; y++) { voll++; if (getroffen.has(`${x},${y}`)) n++; }
    return n / voll;
  };
  it("ein Strich deckt etwa so dicht wie eingestellt", () => {
    expect(deckung(0.1)).toBeLessThan(0.3);
    expect(deckung(0.5)).toBeGreaterThan(deckung(0.1));
    expect(deckung(1)).toBe(1);
  });
});

describe("eigene Muster", () => {
  it("Raster → Muster → Raster bleibt gleich", () => {
    const werte = [1, 0, 2, 0, 1, 1];
    const m = musterAusRaster("eigen-x", " Streifen ", werte, 3, 2);
    expect(m.zeilen).toEqual(["a.b", ".aa"]);
    expect(m.name).toBe("Streifen");
    expect(musterZuRaster(m)).toEqual({ werte, w: 3, h: 2 });
    expect(musterWert(m, 5, 3)).toBe(1);
  });
});
