import { describe, expect, it } from "vitest";
import { pruefen } from "@/pixel/pruefen";

const GRAU = ["#000000", "#404040", "#808080", "#c0c0c0", "#ff0000"];
const bild = (w: number, h: number, f: (x: number, y: number) => number) => {
  const z = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) z[y * w + x] = f(x, y);
  return z;
};
const arten = (z: Uint8Array, w: number, h: number, pal = GRAU) => pruefen(z, w, h, pal).map(b => b.art);

/** Treppe aus waagrechten Stufen der angegebenen Längen, jede beginnt rechts unter dem Ende der vorigen */
function treppe(laengen: number[]) {
  const w = laengen.reduce((a, b) => a + b, 0) + 2, h = laengen.length + 2, z = new Uint8Array(w * h);
  let x = 1;
  laengen.forEach((l, y) => { for (let k = 0; k < l; k++) z[(y + 1) * w + x + k] = 1; x += l; });
  return { z, w, h };
}

describe("Pixel-Prüfung", () => {
  it("findet ein einzelnes Pixel, aber nicht das Schachbrett-Dither", () => {
    const fleck = bild(8, 8, (x, y) => (x === 4 && y === 4 ? 5 : 1));
    const b = pruefen(fleck, 8, 8, GRAU).find(x => x.art === "waisen");
    expect(b?.pixel).toEqual([4 * 8 + 4]);
    expect(arten(bild(8, 8, (x, y) => ((x + y) % 2 ? 1 : 2)), 8, 8)).not.toContain("waisen");
  });
  it("Treppen 1-2-1-3 sind unruhig, 2-2-2-2 und 3-2-1-1 nicht", () => {
    const j = treppe([1, 2, 1, 3]);
    expect(arten(j.z, j.w, j.h)).toContain("treppen");
    for (const l of [[2, 2, 2, 2], [3, 2, 1, 1], [2, 1, 2, 1]]) {
      const t = treppe(l);
      expect(arten(t.z, t.w, t.h)).not.toContain("treppen");
    }
  });
  it("ein 1 Pixel breites Band zwischen zwei Farben ist Banding", () => {
    const z = bild(10, 10, x => (x < 3 ? 1 : x === 3 ? 2 : 3));
    const b = pruefen(z, 10, 10, GRAU).find(x => x.art === "banding");
    expect(b?.pixel.length).toBe(10);
  });
  it("Ringe zur Mitte heller sind Kissen-Schattierung, Licht von links nicht", () => {
    const ring = (x: number, y: number) => Math.min(x, y, 15 - x, 15 - y);
    const kissen = bild(16, 16, (x, y) => 1 + Math.min(3, ring(x, y)));
    expect(arten(kissen, 16, 16)).toContain("kissen");
    const licht = bild(16, 16, (x, y) => (ring(x, y) === 0 ? 1 : x < 6 ? 4 : x < 11 ? 3 : 2));
    expect(arten(licht, 16, 16)).not.toContain("kissen");
  });
  it("fast gleiche Farben werden genannt, die seltenere markiert", () => {
    const z = bild(4, 4, (x, y) => (x === 0 && y === 0 ? 2 : 1));
    const b = pruefen(z, 4, 4, ["#000000", "#030303", "#ff0000"]).find(x => x.art === "aehnlich");
    expect(b?.pixel).toEqual([0]);
  });
  it("leeres Bild: nichts zu melden", () => {
    expect(pruefen(new Uint8Array(64), 8, 8, GRAU)).toEqual([]);
  });
});
