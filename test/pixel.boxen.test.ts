import { describe, expect, it } from "vitest";
import { ausDaten, klonen, neuesProjekt, zuDaten } from "@/pixel/dokument";
import { bildEinfuegen, drehenProjekt, leinwandGroesse, skalieren } from "@/pixel/werkzeuge";
import { boxBei, boxUm } from "@/pixel/boxen";
import { spriteSheet } from "@/pixel/export";

const mitBox = () => {
  const p = neuesProjekt(8, 4, ["#000000"]);
  p.bilder[0].boxen = [{ art: "koerper", x: 1, y: 1, w: 2, h: 3 }];
  p.bilder[0].anker = [2, 3];
  return p;
};

describe("Hitboxen und Anker", () => {
  it("überstehen Speichern und Laden; Ungültiges fällt weg, Überstehendes wird gekappt", () => {
    const d = zuDaten(mitBox());
    expect(ausDaten(d).bilder[0]).toEqual({ dauer: d.bilder[0].dauer, boxen: [{ art: "koerper", x: 1, y: 1, w: 2, h: 3 }], anker: [2, 3] });
    const kaputt = { ...d, bilder: [{ dauer: 100, boxen: [{ art: "x", x: 0, y: 0, w: 1, h: 1 }, { art: "treffer", x: 6, y: 2, w: 9, h: 9 }], anker: ["a", 1] }] };
    expect(ausDaten(kaputt as never).bilder[0]).toEqual({ dauer: 100, boxen: [{ art: "treffer", x: 6, y: 2, w: 2, h: 2 }] });
  });
  it("klonen und Bild verdoppeln kopieren tief", () => {
    const p = mitBox(), k = klonen(p);
    k.bilder[0].boxen![0].x = 5;
    expect(p.bilder[0].boxen![0].x).toBe(1);
    bildEinfuegen(p, 0, true);
    p.bilder[1].boxen![0].w = 1;
    expect(p.bilder[0].boxen![0].w).toBe(2);
    bildEinfuegen(p, 0, false);
    expect(p.bilder[1].boxen).toBeUndefined();
  });
  it("wandern mit Leinwandgröße, Skalieren und Drehen", () => {
    const a = mitBox(); leinwandGroesse(a, 10, 6);
    expect(a.bilder[0].boxen![0]).toMatchObject({ x: 2, y: 2 });
    expect(a.bilder[0].anker).toEqual([3, 4]);
    const b = mitBox(); skalieren(b, 16, 8);
    expect(b.bilder[0].boxen![0]).toMatchObject({ x: 2, y: 2, w: 4, h: 6 });
    const c = mitBox(); drehenProjekt(c);
    // 8×4 → 4×8: (x, y) → (h0 - 1 - y, x)
    expect(c.bilder[0].boxen![0]).toEqual({ art: "koerper", x: 0, y: 1, w: 3, h: 2 });
    expect(c.bilder[0].anker).toEqual([0, 2]);
    const d = mitBox(); leinwandGroesse(d, 2, 2);
    expect(d.bilder[0].anker).toBeUndefined();
  });
  it("Box finden, Box um belegte Pixel, im Sprite-Sheet-JSON", () => {
    const p = mitBox();
    expect(boxBei(p.bilder[0].boxen, 2, 2)).toBe(0);
    expect(boxBei(p.bilder[0].boxen, 0, 0)).toBe(-1);
    const z = new Uint8Array(32); z[9] = 1; z[20] = 1;
    expect(boxUm(z, 8, 4, "treffer")).toEqual({ art: "treffer", x: 1, y: 1, w: 4, h: 2 });
    expect(spriteSheet(p).bilder[0]).toMatchObject({ boxen: [{ art: "koerper" }], anker: [2, 3] });
  });
});
