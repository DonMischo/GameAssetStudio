import { describe, expect, it } from "vitest";
import { ausschnittAuswahl, drin, einrasten, kanten, kantenPixel, kantenWeg, kombinieren, lasso, leeren, zauberstab } from "@/pixel/auswahl";

describe("Auswahl: Lasso", () => {
  it("Dreieck nimmt Pixel innen und den Rand", () => {
    const a = lasso([[0, 0], [6, 0], [0, 6]], 8, 8)!;
    expect([a.x, a.y]).toEqual([0, 0]);
    expect(drin(a, 1, 1)).toBe(true);
    expect(drin(a, 5, 5)).toBe(false);
    expect(drin(a, 6, 0)).toBe(true);
  });
  it("Rechteck-Pfad ohne Lücken ergibt eine volle Auswahl", () => {
    const a = lasso([[1, 1], [4, 1], [4, 3], [1, 3]], 8, 8)!;
    expect([a.x, a.y, a.w, a.h, a.maske]).toEqual([1, 1, 4, 3, null]);
  });
});

describe("Auswahl: Zauberstab", () => {
  // 4×3: zwei getrennte Felder mit Wert 1
  const z = new Uint8Array([1, 1, 0, 1, 1, 0, 0, 1, 0, 0, 2, 2]);
  it("zusammenhängend", () => {
    const a = zauberstab(z, 4, 3, 0, 0)!;
    expect([a.x, a.y, a.w, a.h]).toEqual([0, 0, 2, 2]);
    expect(drin(a, 3, 0)).toBe(false);
  });
  it("schräge Linie hängt über Ecken zusammen (abschaltbar)", () => {
    const d = new Uint8Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(zauberstab(d, 3, 3, 0, 0)!.w).toBe(3);
    expect(zauberstab(d, 3, 3, 0, 0, false, false)!.w).toBe(1);
  });
  it("überall", () => {
    const a = zauberstab(z, 4, 3, 0, 0, true)!;
    expect(drin(a, 3, 0)).toBe(true);
    expect(drin(a, 3, 1)).toBe(true);
    expect(drin(a, 2, 0)).toBe(false);
  });
});

describe("Auswahl: kombinieren, ausschneiden, leeren", () => {
  it("dazu und weg", () => {
    const a = { x: 0, y: 0, w: 2, h: 2 }, b = { x: 2, y: 0, w: 2, h: 2 };
    const u = kombinieren(a, b, "dazu", 4, 4)!;
    expect([u.x, u.w, u.h, u.maske]).toEqual([0, 4, 2, null]);
    const d = kombinieren(u, { x: 1, y: 0, w: 2, h: 1 }, "weg", 4, 4)!;
    expect(drin(d, 1, 0)).toBe(false);
    expect(drin(d, 1, 1)).toBe(true);
    expect(kombinieren(a, a, "weg", 4, 4)).toBeNull();
  });
  it("Ausschnitt und Leeren folgen der Maske", () => {
    const z = new Uint8Array([1, 2, 3, 4]);
    const a = { x: 0, y: 0, w: 2, h: 2, maske: new Uint8Array([1, 0, 0, 1]) };
    expect([...ausschnittAuswahl(z, 2, a)]).toEqual([1, 0, 0, 4]);
    leeren(z, 2, a);
    expect([...z]).toEqual([0, 2, 3, 0]);
  });
  it("Kanten eines einzelnen Pixels: vier", () => {
    expect(kanten({ x: 1, y: 1, w: 1, h: 1, maske: new Uint8Array([1]) }).length).toBe(4);
  });
});

describe("Auswahl: magnetisches Lasso", () => {
  // 7×7 mit einem gefüllten 3×3-Quadrat bei (2,2)…(4,4)
  const W = 7, z = new Uint8Array(W * W);
  for (let y = 2; y <= 4; y++) for (let x = 2; x <= 4; x++) z[y * W + x] = 1;
  const k = kantenPixel(z, W, W);

  it("Kantenpixel sind nur der Umriss", () => {
    expect(k.reduce((a, b) => a + b, 0)).toBe(8);
    expect(k[3 * W + 3]).toBe(0);
  });

  it("rastet im Umkreis ein, außerhalb nicht", () => {
    expect(einrasten(k, W, W, 0, 3, 3)).toEqual([2, 3]);
    expect(einrasten(k, W, W, 6, 0, 1)).toEqual([6, 0]);
  });

  it("folgt der Kante um die Ecke statt quer durch", () => {
    const weg = kantenWeg(k, W, W, [2, 3], [3, 2], 6)!;
    expect(weg[0]).toEqual([2, 3]);
    expect(weg[weg.length - 1]).toEqual([3, 2]);
    expect(weg.every(([x, y]) => k[y * W + x] === 1)).toBe(true);
    expect(kantenWeg(k, W, W, [2, 3], [0, 0], 6)).toBeNull();
  });
});
