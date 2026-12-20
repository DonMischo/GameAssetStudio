import { describe, expect, it } from "vitest";
import { ausDaten, klonen, neuesProjekt, zuDaten } from "@/pixel/dokument";
import type { Form } from "@/pixel/formdaten";
import { formBei, formenPruefen, formenZwischen, pfad, rastern, zelleZeichnen } from "@/pixel/vektor";
import { feldBild, lageDrehen, lageSpiegeln, neueKarte, setzeFeld, tagBild, karteLesen } from "@/pixel/karte";
import { bildEinfuegen, bildLoeschen, farbeEntfernen, leinwandGroesse, skalieren, drehenProjekt } from "@/pixel/werkzeuge";

const form = (punkte: [number, number][], o: Partial<Form> = {}): Form => ({ id: "f", punkte: punkte.map(([x, y]) => ({ x, y })), zu: false, rund: false, rand: 1, fuell: 0, ...o });
const belegt = (z: Uint8Array, w: number) => [...z].flatMap((v, i) => (v ? [`${i % w},${Math.floor(i / w)}`] : []));

/** ein Projekt 12×12 mit einem gefüllten Quadrat als Form */
function mitQuadrat() {
  const p = neuesProjekt(12, 12, ["#000000", "#ff0000", "#00ff00"]);
  const e = p.ebenen[0].id;
  p.bilder[0].formen = { [e]: [form([[2, 2], [8, 2], [8, 8], [2, 8]], { zu: true, fuell: 2 })] };
  zelleZeichnen(p, e, 0);
  return { p, e };
}

describe("Vektor: rastern", () => {
  it("füllt eine geschlossene Form und setzt den Rand darüber", () => {
    const { p, e } = mitQuadrat(), z = p.zellen[e][0];
    expect(z[2 * 12 + 2]).toBe(1);
    expect(z[5 * 12 + 5]).toBe(2);
    expect(z[1 * 12 + 5]).toBe(0);
    expect(z.filter(v => v).length).toBe(49);
  });
  it("Kurven sind lückenlos, gehen durch die Punkte und haben keine L-Ecken", () => {
    const weg = pfad(form([[0, 10], [8, 0], [16, 10]], { rund: true }));
    for (let i = 1; i < weg.length; i++) expect(Math.max(Math.abs(weg[i][0] - weg[i - 1][0]), Math.abs(weg[i][1] - weg[i - 1][1]))).toBe(1);
    expect(weg).toContainEqual([8, 0]);
    for (let i = 2; i < weg.length; i++) {
      const diagonal = Math.abs(weg[i][0] - weg[i - 2][0]) === 1 && Math.abs(weg[i][1] - weg[i - 2][1]) === 1;
      if (diagonal && !(weg[i - 1][0] === 8 && weg[i - 1][1] === 0)) {
        const gerade = (a: [number, number], b: [number, number]) => a[0] === b[0] || a[1] === b[1];
        expect(gerade(weg[i - 2], weg[i - 1]) && gerade(weg[i - 1], weg[i])).toBe(false);
      }
    }
  });
  it("lauter Ecken in einer runden Form ergibt das Vieleck", () => {
    const punkte: [number, number][] = [[1, 1], [9, 3], [3, 9]];
    const eckig = form(punkte, { zu: true });
    const rund = { ...form(punkte, { zu: true, rund: true }), punkte: punkte.map(([x, y]) => ({ x, y, ecke: true })) };
    expect(belegt(rastern([rund], 12, 12), 12)).toEqual(belegt(rastern([eckig], 12, 12), 12));
  });
});

describe("Vektor: im Projekt", () => {
  it("überlebt Speichern und Laden", () => {
    const { p, e } = mitQuadrat(), q = ausDaten(zuDaten(p));
    expect(q.bilder[0].formen?.[e]).toEqual(p.bilder[0].formen![e]);
    expect(formenPruefen(q)).toBe(0);
  });
  it("Kopien für Rückgängig teilen keine Punkte", () => {
    const { p, e } = mitQuadrat(), k = klonen(p);
    p.bilder[0].formen![e][0].punkte[0].x = 5;
    expect(k.bilder[0].formen![e][0].punkte[0].x).toBe(2);
  });
  it("wandert mit kopierten und gelöschten Bildern", () => {
    const { p, e } = mitQuadrat();
    bildEinfuegen(p, 0, true);
    bildLoeschen(p, 0);
    expect(p.bilder[0].formen?.[e]).toHaveLength(1);
    expect(formenPruefen(p)).toBe(0);
  });
  it("bleibt Form bei Farbe entfernen, Leinwandgröße, Skalieren und Drehen", () => {
    const { p, e } = mitQuadrat();
    farbeEntfernen(p, 3);
    leinwandGroesse(p, 20, 16);
    skalieren(p, 40, 32);
    drehenProjekt(p);
    expect(p.bilder[0].formen?.[e]).toHaveLength(1);
    expect(formenPruefen(p)).toBe(0);
    farbeEntfernen(p, 1);
    expect(p.bilder[0].formen![e][0]).toMatchObject({ rand: 0, fuell: 1 });
    expect(formenPruefen(p)).toBe(0);
  });
  it("wird zu Pixeln, wenn die Pixel anders geändert wurden", () => {
    const { p, e } = mitQuadrat();
    p.zellen[e][0][0] = 1;
    expect(formenPruefen(p)).toBe(1);
    expect(p.bilder[0].formen).toBeUndefined();
    expect(p.zellen[e][0][0]).toBe(1);
  });
});

describe("Vektor: treffen und überblenden", () => {
  it("trifft Rand und Fläche, sonst nichts", () => {
    const l = [form([[2, 2], [8, 2], [8, 8], [2, 8]], { zu: true })];
    expect(formBei(l, 2, 5)).toBe(0);
    expect(formBei(l, 5, 5)).toBe(0);
    expect(formBei(l, 11, 11)).toBe(-1);
  });
  it("schiebt gleiche Formen anteilig", () => {
    const z = formenZwischen([form([[0, 0], [4, 0]])], [form([[0, 4], [8, 0]])], 0.5);
    expect(z[0].punkte).toEqual([{ x: 0, y: 2 }, { x: 6, y: 0 }]);
  });
});

describe("Kachelkarte: Lage und Animation", () => {
  it("viermal drehen und zweimal spiegeln sind jeweils nichts", () => {
    for (let d = 0; d < 8; d++) {
      expect(lageDrehen(lageDrehen(lageDrehen(lageDrehen(d))))).toBe(d);
      expect(lageSpiegeln(lageSpiegeln(d))).toBe(d);
    }
  });
  it("merkt Lage und Animation je Feld, auch nach dem Laden", () => {
    const k = neueKarte(2, 1);
    setzeFeld(k, 0, { bild: 0, dreh: 5 });
    setzeFeld(k, 1, { anim: "wasser" });
    expect(karteLesen(k, 3)).toMatchObject({ dreh: [5, 0], gelaende: [null, "~wasser"] });
  });
  it("spielt den Tag nach den Dauern der Bilder ab", () => {
    const bilder = [{ dauer: 50 }, { dauer: 100 }, { dauer: 200 }], tag = { name: "a", von: 1, bis: 2 };
    expect([0, 99, 100, 299, 300].map(ms => tagBild(tag, bilder, ms))).toEqual([1, 1, 2, 2, 1]);
    const k = neueKarte(1, 1);
    setzeFeld(k, 0, { anim: "a" });
    expect(feldBild(k, [tag], 0, bilder, 150)).toBe(2);
  });
});
