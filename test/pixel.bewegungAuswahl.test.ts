import { describe, expect, it } from "vitest";
import { neuesProjekt } from "@/pixel/dokument";
import { bewegungAufBereich, bewegungEinfuegen, bewegungsPlatz, STANDARD_BEWEGUNG } from "@/pixel/animation";

const W = 32, H = 32;
// zwei Quadrate: links (3×3 bei 2,2) bleibt außerhalb der Auswahl, rechts (3×3 bei 20,20) liegt darin
function projekt() {
  const p = neuesProjekt(W, H), id = p.ebenen[0].id, z = p.zellen[id][0];
  for (let y = 2; y < 5; y++) for (let x = 2; x < 5; x++) z[y * W + x] = 1;
  for (let y = 20; y < 23; y++) for (let x = 20; x < 23; x++) z[y * W + x] = 2;
  return { p, id };
}
const sel = { x: 16, y: 12, w: 14, h: 18 };

describe("Pixel-Studio: Bewegung nur in der Auswahl", () => {
  it("der Rest der Ebene bleibt in jedem Bild stehen, nur die Auswahl bewegt sich", () => {
    const { p, id } = projekt();
    const n = bewegungEinfuegen(p, 0, [id], { ...STANDARD_BEWEGUNG, art: "verschieben", dx: 4, dy: 0, umlauf: false, bilder: 3 }, 100, "t", id, sel);
    expect(n).toBe(3);
    for (let k = 0; k < n; k++) {
      const z = p.zellen[id][k];
      expect(z[2 * W + 2]).toBe(1); // links unverändert
      const versatz = Math.round(4 * k / 3);
      expect(z[20 * W + 20 + versatz]).toBe(2);
    }
    expect(p.zellen[id][2][20 * W + 20]).toBe(0);
  });

  it("ohne Auswahl wirkt sie wie bisher auf das ganze Bild", () => {
    const { p, id } = projekt();
    bewegungEinfuegen(p, 0, [id], { ...STANDARD_BEWEGUNG, art: "verschieben", dx: 4, dy: 0, umlauf: false, bilder: 3 }, 100, "t", id);
    expect(p.zellen[id][2][2 * W + 2]).toBe(0);
  });

  it("Umlauf läuft innerhalb der Auswahl", () => {
    const { p, id } = projekt();
    bewegungEinfuegen(p, 0, [id], { ...STANDARD_BEWEGUNG, art: "verschieben", dx: sel.w, dy: 0, umlauf: true, bilder: 2 }, 100, "t", id, sel);
    // nach einer halben Breite liegt das Quadrat 7 px weiter rechts, nichts ist aus der Auswahl herausgerutscht
    const z = p.zellen[id][1];
    let links = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < sel.x; x++) if (y >= sel.y && z[y * W + x]) links++;
    expect(links).toBe(0);
    expect(z[2 * W + 2]).toBe(1);
  });

  it("Platzbedarf: Hüpfen ragt nach oben hinaus, Umlauf nicht", () => {
    const teil = new Uint8Array(10 * 10);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) teil[y * 10 + x] = 1;
    const q = bewegungsPlatz(teil, 10, 10, { ...STANDARD_BEWEGUNG, art: "huepfen", weite: 4, bilder: 8 });
    expect(q.oben).toBe(4);
    expect(q.unten).toBe(0);
    expect(bewegungsPlatz(teil, 10, 10, { ...STANDARD_BEWEGUNG, art: "verschieben", dx: 8, umlauf: true })).toMatchObject({ links: 0, rechts: 0 });
  });

  it("auf mehrere Bilder: nur der gewählte Teil bewegt sich, in jedem Bild mit seinem eigenen Inhalt", () => {
    const { p, id } = projekt();
    // Bild 2 und 3: gleiche Quadrate, aber im rechten Teil ein anderer Farbwert und im linken ein Mal mehr
    for (let k = 1; k < 3; k++) {
      p.bilder.push({ dauer: 100 });
      p.zellen[id].push(p.zellen[id][0].slice());
      p.zellen[id][k][20 * W + 20] = 3 + k;
      p.zellen[id][k][2 * W + 2] = 6;
    }
    const n = bewegungAufBereich(p, 0, 2, [id], { ...STANDARD_BEWEGUNG, art: "verschieben", dx: 6, dy: 0, umlauf: false }, sel);
    expect(n).toBe(3);
    expect(p.bilder).toHaveLength(3); // keine neuen Bilder
    for (let k = 0; k < 3; k++) {
      const z = p.zellen[id][k], versatz = Math.round(6 * k / 3);
      expect(z[2 * W + 2]).toBe(k === 0 ? 1 : 6); // außerhalb der Auswahl: unverändert
      expect(z[20 * W + 20 + versatz]).toBe(k === 0 ? 2 : 3 + k); // innerhalb: eigener Inhalt, verschoben
    }
    expect(p.zellen[id][2][20 * W + 20]).toBe(0);
  });

  it("auf mehrere Bilder ohne Auswahl: das ganze Bild; ein Bild allein bewegt nichts", () => {
    const { p, id } = projekt();
    p.bilder.push({ dauer: 100 }); p.zellen[id].push(p.zellen[id][0].slice());
    expect(bewegungAufBereich(p, 0, 0, [id], { ...STANDARD_BEWEGUNG, art: "verschieben", dx: 6, umlauf: false })).toBe(0);
    bewegungAufBereich(p, 0, 1, [id], { ...STANDARD_BEWEGUNG, art: "verschieben", dx: 6, umlauf: false });
    expect(p.zellen[id][1][2 * W + 2]).toBe(0); // zweites Bild ist um 3 verschoben
    expect(p.zellen[id][1][2 * W + 5]).toBe(1);
  });
});
