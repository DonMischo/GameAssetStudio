import { describe, expect, it } from "vitest";
import { klonen, neuesProjekt, schnappschuss, speicher } from "@/pixel/dokument";
import { richtungsNamen, rundumBild, rundumEinfuegen, rundumGrundlage, STANDARD_RUNDUM } from "@/pixel/rundum";

/** 16×16, Bild 1 = vorn (6 breit, mit Gesicht), Bild 2 = Seite (4 tief, Nase rechts), Figur nicht mittig */
function figur() {
  const p = neuesProjekt(16, 16, ["#000000", "#f0c0a0", "#3050c0", "#ffffff"]), id = p.ebenen[0].id;
  const vorn = new Uint8Array(256), seite = new Uint8Array(256);
  for (let y = 3; y <= 13; y++) {
    for (let x = 3; x <= 8; x++) vorn[y * 16 + x] = y < 8 ? 2 : 3;
    for (let x = 6; x <= 9; x++) seite[y * 16 + x] = y < 8 ? 2 : 3;
  }
  vorn[5 * 16 + 4] = 4; vorn[5 * 16 + 7] = 4; seite[5 * 16 + 9] = 4;
  p.bilder = [{ dauer: 100 }, { dauer: 100 }];
  p.zellen[id] = [vorn, seite];
  p.tags = [{ name: "alt", von: 1, bis: 1 }];
  return { p, id, vorn, seite };
}
const o = { ...STANDARD_RUNDUM, seitenBild: 1, richtungen: 4 };

describe("Rundum-Ansichten", () => {
  it("Namen der Richtungen", () => {
    expect(richtungsNamen(4)).toEqual(["vorn", "rechts", "hinten", "links"]);
    expect(richtungsNamen(8)[1]).toBe("vorn-rechts");
    expect(richtungsNamen(16)[4]).toBe("90°");
  });
  it("0° ist das Vorderbild an seiner Stelle, 90° das Seitenbild um die Mitte der Figur", () => {
    const { p, id, vorn, seite } = figur(), g = rundumGrundlage(p, id, 0, o);
    expect(g.fehlt).toBe("");
    expect(g.mitteX).toBe(6);
    expect([...rundumBild(p, g, o, 0).zelle]).toEqual([...vorn]);
    // Seitenbild (Spalten 6–9) steht jetzt um die Mitte der Figur: Spalten 4–7
    const r = rundumBild(p, g, o, 90).zelle;
    expect([...r]).toEqual(Array.from({ length: 256 }, (_, i) => ((i % 16) + 2 < 16 ? seite[i + 2] : 0)));
  });
  it("fügt die Richtungen hinter dem Bild ein, mit Tag je Richtung; spätere Tags rücken nach", () => {
    const { p, id, vorn } = figur();
    expect(rundumEinfuegen(p, id, 0, o)).toBe(4);
    expect(p.bilder.length).toBe(6);
    expect([...p.zellen[id][1]]).toEqual([...vorn]);
    expect(p.tags.map(t => [t.name, t.von, t.bis])).toEqual([["alt", 5, 5], ["vorn", 1, 1], ["rechts", 2, 2], ["hinten", 3, 3], ["links", 4, 4]]);
    // links ist rechts gespiegelt (um die Mitte der Figur)
    const rechts = p.zellen[id][2], links = p.zellen[id][4];
    expect([...links]).toEqual(Array.from({ length: 256 }, (_, i) => { const x = i % 16, q = 11 - x; return q >= 0 && q < 16 ? rechts[i - x + q] : 0; }));
    // hinten: kein Gesicht
    expect(p.zellen[id][3].includes(4)).toBe(false);
  });
  it("ein Tag über alle, wenn es mehr als acht Richtungen sind", () => {
    const { p, id } = figur();
    expect(rundumEinfuegen(p, id, 0, { ...o, richtungen: 16 })).toBe(16);
    expect(p.tags[1]).toEqual({ name: "rundum", von: 1, bis: 16 });
  });
  it("meldet, was fehlt, und fügt dann nichts ein", () => {
    const { p, id } = figur();
    expect(rundumGrundlage(p, id, 0, { ...o, seitenBild: 0 }).fehlt).not.toBe("");
    p.zellen[id][1] = new Uint8Array(256);
    expect(rundumGrundlage(p, id, 0, o).fehlt).toContain("leer");
    expect(rundumEinfuegen(p, id, 0, o)).toBe(0);
    expect(p.bilder.length).toBe(2);
  });
  it("Seitenbild in anderer Höhe: Befund und angleichen", () => {
    const { p, id, vorn, seite } = figur(), tiefer = new Uint8Array(256);
    tiefer.set(seite.subarray(0, 256 - 32), 32);
    p.zellen[id][1] = tiefer;
    const g = rundumGrundlage(p, id, 0, o);
    expect(g.versatz).toBe(-2);
    expect([...rundumBild(p, g, o, 0).zelle]).toEqual([...vorn]);
    // ohne Angleichen passt das Seitenbild nicht zum Vorderbild: unten fehlt der Körper
    const ohne = rundumBild(p, rundumGrundlage(p, id, 0, { ...o, angleichen: false }), o, 90).zelle;
    const mit = rundumBild(p, g, o, 90).zelle;
    expect(mit.filter(Boolean).length).toBeGreaterThan(ohne.filter(Boolean).length);
  });
});

describe("Rückgängig: Stände teilen unveränderte Zellen", () => {
  it("nur die geänderte Zelle wird kopiert", () => {
    const p = neuesProjekt(8, 8, ["#000000"]), id = p.ebenen[0].id;
    p.bilder = [{ dauer: 100 }, { dauer: 100 }, { dauer: 100 }];
    p.zellen[id] = [new Uint8Array(64), new Uint8Array(64), new Uint8Array(64)];
    const a = schnappschuss(p);
    p.zellen[id][1][5] = 1;
    const b = schnappschuss(p, a);
    expect(b.zellen[id][0]).toBe(a.zellen[id][0]);
    expect(b.zellen[id][2]).toBe(a.zellen[id][2]);
    expect(b.zellen[id][1]).not.toBe(a.zellen[id][1]);
    expect(a.zellen[id][1][5]).toBe(0);
    expect(b.zellen[id][1][5]).toBe(1);
    // nichts hängt am laufenden Projekt
    expect(b.zellen[id][1]).not.toBe(p.zellen[id][1]);
    expect(speicher([a, b])).toBe(4 * 64);
    expect(speicher([klonen(p), klonen(p)])).toBe(6 * 64);
  });
});
