import { describe, expect, it } from "vitest";
import { ausDaten, klonen, neuesProjekt, zuDaten } from "@/pixel/dokument";
import { bildEinfuegen, drehenProjekt, leinwandGroesse, skalieren } from "@/pixel/werkzeuge";
import { boxBei, boxUm, punktNamen, punktSetzen, type Ankerpunkt } from "@/pixel/boxen";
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

const mitPunkten = () => {
  const p = mitBox();
  p.bilder[0].punkte = [{ name: "head", x: 4, y: 1 }, { name: "tail", x: 0, y: 2 }];
  return p;
};

describe("benannte Anker", () => {
  it("überstehen Speichern und Laden, auch als JSON", () => {
    const d = JSON.parse(JSON.stringify(zuDaten(mitPunkten())));
    expect(ausDaten(d).bilder[0].punkte).toEqual([{ name: "head", x: 4, y: 1 }, { name: "tail", x: 0, y: 2 }]);
  });
  it("ein Projekt ohne benannte Anker bleibt, wie es war", () => {
    expect(Object.keys(ausDaten(zuDaten(mitBox())).bilder[0]).sort()).toEqual(["anker", "boxen", "dauer"]);
  });
  it("Ungültiges fällt beim Laden weg, Überstehendes wird auf die Leinwand geholt, ein Name gilt nur einmal", () => {
    const lade = (punkte: unknown) => ausDaten({ ...zuDaten(mitBox()), bilder: [{ dauer: 100, punkte }] } as never).bilder[0].punkte;
    expect(lade([{ name: " head ", x: 99, y: -3 }, { name: "head", x: 1, y: 1 }, { name: "", x: 1, y: 1 }, { name: 5, x: 1, y: 1 }, { name: "a", x: "1", y: 1 }, null]))
      .toEqual([{ name: "head", x: 7, y: 0 }]);
    for (const kaputt of [undefined, "head", {}, [], [null]]) expect(lade(kaputt)).toBeUndefined();
  });
  it("klonen und Bild verdoppeln kopieren tief", () => {
    const p = mitPunkten(), k = klonen(p);
    k.bilder[0].punkte![0].x = 7;
    bildEinfuegen(p, 0, true);
    p.bilder[1].punkte![0].x = 6;
    expect(p.bilder[0].punkte![0].x).toBe(4);
  });
  it("wandern mit Leinwandgröße, Skalieren und Drehen wie der Anker", () => {
    // jeder Punkt liegt auf dem Anker: er muss dort bleiben, was immer mit der Leinwand geschieht
    const aufAnker = () => { const p = mitBox(); p.bilder[0].punkte = [{ name: "head", x: 2, y: 3 }]; return p; };
    for (const tun of [(p: ReturnType<typeof mitBox>) => leinwandGroesse(p, 10, 6), (p: ReturnType<typeof mitBox>) => skalieren(p, 16, 8), drehenProjekt]) {
      const p = aufAnker(), vorher = [2, 3]; tun(p);
      const [x, y] = p.bilder[0].anker!;
      expect([x, y]).not.toEqual(vorher);
      expect(p.bilder[0].punkte).toEqual([{ name: "head", x, y }]);
    }
    const weg = aufAnker(); leinwandGroesse(weg, 2, 2);
    expect(weg.bilder[0].punkte).toBeUndefined();
  });
  it("setzen: neu, verschieben, löschen", () => {
    const b: { dauer: number; punkte?: Ankerpunkt[] } = { dauer: 100 };
    punktSetzen(b, "head", [1, 2]); punktSetzen(b, "tail", [3, 3]); punktSetzen(b, "head", [5, 0]);
    expect(b.punkte).toEqual([{ name: "head", x: 5, y: 0 }, { name: "tail", x: 3, y: 3 }]);
    punktSetzen(b, "head", null); punktSetzen(b, "tail", null);
    expect(b).toEqual({ dauer: 100 });
  });
  it("Namen aller Bilder, jeder einmal, in der Reihenfolge des ersten Auftretens", () => {
    const p = mitPunkten(); bildEinfuegen(p, 0, false);
    p.bilder[1].punkte = [{ name: "wings", x: 1, y: 1 }, { name: "head", x: 1, y: 1 }];
    expect(punktNamen(p)).toEqual(["head", "tail", "wings"]);
  });
  it("stehen im Sprite-Sheet-JSON", () => {
    expect(spriteSheet(mitPunkten()).bilder[0].punkte).toEqual([{ name: "head", x: 4, y: 1 }, { name: "tail", x: 0, y: 2 }]);
  });
});
