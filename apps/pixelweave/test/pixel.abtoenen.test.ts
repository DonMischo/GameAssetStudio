import { describe, expect, it } from "vitest";
import { abtoenTabelle, farbUmriss, randAbdunkeln } from "@/pixel/abtoenen";

// eine Rot-Rampe (dunkel → hell), ein Grün und ein Blau
const PAL = ["#3b1020", "#7a2030", "#c03a3a", "#ef7d57", "#ffcd75", "#38b764", "#29366f"];

describe("Abtönen", () => {
  it("dunkler bleibt in der Rampe statt zu einer fremden Farbe zu springen", () => {
    const d = abtoenTabelle(PAL, -1), l = abtoenTabelle(PAL, 1);
    expect(d[3]).toBe(2);
    expect(d[2]).toBe(1);
    expect(l[3]).toBe(4);
    expect(l[4]).toBe(5);
  });
  it("ohne dunklere Farbe bleibt der Wert, 0 bleibt 0", () => {
    const d = abtoenTabelle(["#000000", "#ffffff"], -1);
    expect([...d]).toEqual([0, 1, 1]);
  });
});

describe("Farbiger Umriss", () => {
  const w = 5, h = 5, z = new Uint8Array(w * h);
  z[12] = 3;
  it("außen zwei Stufen dunkler als der Nachbar, ohne Ecken nur 4 Pixel", () => {
    const u = farbUmriss(z, w, h, PAL);
    expect([u[7], u[11], u[13], u[17]]).toEqual([1, 1, 1, 1]);
    expect(u[6]).toBe(0);
    expect(u[12]).toBe(3);
    expect(farbUmriss(z, w, h, PAL, 1, true)[6]).toBe(2);
  });
  it("Rand innen abdunkeln färbt nur Randpixel", () => {
    const q = new Uint8Array(9).fill(3);
    const r = randAbdunkeln(q, 3, 3, PAL);
    expect(r[4]).toBe(3);
    expect(r[0]).toBe(2);
  });
});
