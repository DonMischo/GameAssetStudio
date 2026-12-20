import { describe, expect, it } from "vitest";
import { ausDaten, neuesProjekt, zuDaten } from "@/pixel/dokument";
import { bildEinfuegen, bildLoeschen, bildVerschieben } from "@/pixel/werkzeuge";
import { feldBild, fuelleKarte, gelaendeTags, karteGroesse, neueKarte, randKacheln, setzeFeld } from "@/pixel/karte";

const projekt = (bilder: number) => {
  const p = neuesProjekt(2, 2, ["#000000", "#ffffff"]);
  for (let i = 1; i < bilder; i++) bildEinfuegen(p, i - 1, false);
  return p;
};

describe("Kachelkarte", () => {
  it("Gelände wählt je Feld die Randkachel nach den Nachbarn (oben 1, rechts 2, unten 4, links 8)", () => {
    const p = projekt(20);
    p.tags.push({ name: "gras", von: 2, bis: 17 });
    expect(gelaendeTags(p).map(t => t.name)).toEqual(["gras"]);
    const k = neueKarte(3, 3);
    for (const i of [1, 3, 4, 5]) setzeFeld(k, i, { gelaende: "gras" });
    expect(feldBild(k, p.tags, 4)).toBe(2 + 1 + 2 + 8);
    expect(feldBild(k, p.tags, 1)).toBe(2 + 4);
    expect(feldBild(k, p.tags, 0)).toBe(-1);
    setzeFeld(k, 0, { bild: 7 });
    expect(feldBild(k, p.tags, 0)).toBe(7);
  });
  it("Füllen nimmt nur zusammenhängende gleiche Felder", () => {
    const k = neueKarte(3, 1);
    setzeFeld(k, 1, { bild: 0 });
    fuelleKarte(k, 0, { bild: 5 });
    expect(k.felder).toEqual([5, 0, -1]);
  });
  it("Größe ändern behält oben links", () => {
    const k = neueKarte(2, 2); setzeFeld(k, 3, { bild: 1 });
    const g = karteGroesse(k, 3, 3);
    expect(g.felder[4]).toBe(1);
    expect(karteGroesse(k, 1, 1).felder).toEqual([-1]);
  });
  it("Bildnummern folgen dem Einfügen, Löschen und Verschieben von Bildern", () => {
    const p = projekt(4);
    p.karte = neueKarte(4, 1);
    p.karte.felder = [0, 1, 2, 3];
    bildEinfuegen(p, 0, false);
    expect(p.karte.felder).toEqual([0, 2, 3, 4]);
    bildLoeschen(p, 2);
    expect(p.karte.felder).toEqual([0, -1, 2, 3]);
    bildVerschieben(p, 3, 0);
    expect(p.karte.felder).toEqual([1, -1, 3, 0]);
  });
  it("übersteht Speichern und Laden; ungültige Bildnummern werden leer", () => {
    const p = projekt(2);
    p.karte = neueKarte(2, 1);
    p.karte.felder = [1, 9];
    p.karte.gelaende = [null, "gras"];
    const q = ausDaten(zuDaten(p));
    expect(q.karte).toEqual({ w: 2, h: 1, felder: [1, -1], gelaende: [null, "gras"] });
  });
  it("16 Randkacheln: Rand nur an Seiten ohne Nachbarn, Kachel 15 bleibt wie die Grundkachel", () => {
    const z = new Uint8Array(9).fill(1);
    const s = randKacheln(z, 3, 3, 2);
    expect(s).toHaveLength(16);
    expect([...s[15]]).toEqual([...z]);
    expect([...s[0]]).toEqual([2, 2, 2, 2, 1, 2, 2, 2, 2]);
    // Maske 1 (Nachbar oben): oberste Zeile ohne Rand
    expect([...s[1].slice(0, 3)]).toEqual([2, 1, 2]);
  });
});
