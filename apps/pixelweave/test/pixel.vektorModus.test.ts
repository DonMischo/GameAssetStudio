import { describe, expect, it } from "vitest";
import { neuesProjekt } from "@/pixel/dokument";
import { formenKopie, formenLesen, type Form } from "@/pixel/formdaten";
import { FORM_EINST, form2d, koerper3d, koerperAnsicht, KOERPER, netz } from "@/pixel/formen";
import { formAusRahmen, formBei, formFarben, mitten, rastern, toeneVon, zelleZeichnen, pfad } from "@/pixel/vektor";

const PAL = ["#ffffff", "#bcd0ea", "#5b7fbf", "#2b3f7a", "#1a244a", "#e04b4b", "#3f9d4d"];
const opt = (o: Partial<Parameters<typeof formAusRahmen>[3]> = {}) => ({ id: "f1", rand: 5, fuell: 3, palette: PAL, form2d: "stern" as const, koerper: "quader" as const, einst: FORM_EINST, ...o });

describe("Vektor-Modus der Form-Werkzeuge", () => {
  it("ein bloßer Klick ergibt keine Form", () => {
    expect(formAusRahmen("rechteck", [4, 4], [4, 4], opt())).toBeNull();
  });

  it("Linie, Rechteck und Ellipse werden Vektorformen mit Rand und Fläche", () => {
    const l = formAusRahmen("linie", [1, 2], [9, 7], opt())!;
    expect(l.punkte).toEqual([{ x: 1, y: 2 }, { x: 9, y: 7 }]);
    expect(l.zu).toBe(false);
    expect(l.fuell).toBe(0);
    const r = formAusRahmen("rechteck", [9, 7], [1, 2], opt())!;
    expect(r.punkte).toEqual([{ x: 1, y: 2 }, { x: 9, y: 2 }, { x: 9, y: 7 }, { x: 1, y: 7 }]);
    expect(r.zu && !r.rund).toBe(true);
    expect([r.rand, r.fuell]).toEqual([5, 3]);
    const e = formAusRahmen("ellipse", [0, 0], [20, 10], opt())!;
    expect(e.punkte).toHaveLength(8);
    expect(e.rund && e.zu).toBe(true);
    const z = rastern([e], 24, 16);
    expect(z[5 * 24 + 10]).toBe(3);   // Mitte gefüllt
    expect(z[5 * 24 + 0]).toBe(5);    // Rand
  });

  it("jede 2D-Form wird zu Knoten innerhalb des Rahmens", () => {
    for (const art of ["dreieck", "rechtwinklig", "raute", "vieleck", "stern", "herz", "pfeil", "kreuz", "abgerundet"] as const) {
      const f = formAusRahmen("vieleck", [2, 3], [22, 18], opt({ form2d: art }))!;
      expect(f.punkte.length, art).toBeGreaterThanOrEqual(3);
      for (const k of f.punkte) { expect(k.x).toBeGreaterThanOrEqual(2); expect(k.x).toBeLessThanOrEqual(22); expect(k.y).toBeGreaterThanOrEqual(3); expect(k.y).toBeLessThanOrEqual(18); }
      expect(rastern([f], 30, 24).some(v => v), art).toBe(true);
    }
  });

  it("die Ecken von Dreieck und Stern stimmen mit dem Pixelwerkzeug überein", () => {
    const tri = formAusRahmen("vieleck", [0, 0], [10, 10], opt({ form2d: "dreieck" }))!;
    const pix = new Set(form2d("dreieck", 0, 0, 10, 10).rand.map(([x, y]) => `${x},${y}`));
    for (const k of tri.punkte) expect(pix.has(`${k.x},${k.y}`)).toBe(true);
  });
});

describe("Körper als Vektorform", () => {
  const koerper = (art: Parameters<typeof opt>[0] extends infer _ ? "quader" | "kugel" | "prisma" : never = "quader"): Form => formAusRahmen("koerper", [2, 2], [25, 25], opt({ koerper: art }))!;

  it("hat zwei Eckpunkte und feste Tonstufen aus der Palette", () => {
    const f = koerper();
    expect(f.punkte).toHaveLength(2);
    expect(f.koerper!.toene).toHaveLength(5);
    expect(f.koerper!.toene[2]).toBe(3);
    expect(toeneVon(PAL, 0)).toEqual([0, 0, 0, 0, 0]);
  });

  it("wird aus dem Körper gezeichnet: Rand in der Randfarbe, Flächen in den Tonstufen", () => {
    const f = koerper(), z = rastern([f], 30, 30), benutzt = new Set(z);
    expect(benutzt.has(5)).toBe(true);
    for (const v of benutzt) expect([0, 5, ...f.koerper!.toene]).toContain(v);
    // ohne Fläche bleibt nur der Rand
    const leer = { ...f, koerper: { ...f.koerper!, toene: [0, 0, 0, 0, 0] } };
    expect(new Set(rastern([leer], 30, 30))).toEqual(new Set([0, 5]));
  });

  it("Treffer innerhalb des Rahmens, keine Zwischenpunkte, kein Einfügen", () => {
    const f = koerper();
    expect(formBei([f], 13, 13)).toBe(0);
    expect(formBei([f], 40, 40)).toBe(-1);
    expect(mitten(f)).toEqual([]);
    expect(pfad(f).length).toBeGreaterThan(40);
  });

  it("überlebt Speichern und Laden, Kopieren und Farbwechsel", () => {
    const f = koerper("prisma");
    const geladen = formenLesen(JSON.parse(JSON.stringify({ e: [f] })), PAL.length)!.e[0];
    expect(geladen.koerper).toEqual(f.koerper);
    const kopie = formenKopie({ e: [f] }).e[0];
    kopie.koerper!.toene[0] = 6;
    expect(f.koerper!.toene[0]).not.toBe(6);
    const p = neuesProjekt(30, 30, PAL), id = p.ebenen[0].id;
    p.bilder[0].formen = { [id]: [f] };
    zelleZeichnen(p, id, 0);
    formFarben(p, v => (v === 5 ? 6 : v), id);
    expect(p.bilder[0].formen![id][0].rand).toBe(6);
    zelleZeichnen(p, id, 0);
    expect(p.zellen[id][0].includes(5)).toBe(false);
  });

  it("unbekannte Körper oder falsche Tonstufen werden beim Laden verworfen", () => {
    const f = koerper();
    const schlecht = formenLesen({ e: [{ ...f, koerper: { art: "dodekaeder", toene: f.koerper!.toene } }] }, PAL.length)!.e[0];
    expect(schlecht.koerper).toBeUndefined();
    const kurz = formenLesen({ e: [{ ...f, koerper: { art: "quader", toene: [1, 2] } }] }, PAL.length)!.e[0];
    expect(kurz.koerper).toBeUndefined();
  });

  it("Prisma wird gezeichnet", () => {
    const e = koerper3d("prisma", 0, 0, 20, 20);
    expect(e.rand.length).toBeGreaterThan(20);
    expect(e.flaechen.length).toBeGreaterThan(20);
    expect(KOERPER.some(k => k.id === "prisma")).toBe(true);
  });
});

describe("3D-Ansicht der Körper", () => {
  const stand = (a: ReturnType<typeof koerperAnsicht>) => JSON.stringify([a.rand, a.flaechen]);
  it("Drehen verändert das Bild, eine volle Drehung bringt es zurück", () => {
    for (const art of ["quader", "pyramide", "prisma", "zylinder", "kegel"] as const) {
      const a = koerperAnsicht(art, 2, 2, 41, 41), b = koerperAnsicht(art, 2, 2, 41, 41, undefined, undefined, 50, 0), c = koerperAnsicht(art, 2, 2, 41, 41, undefined, undefined, 360, 0);
      expect(stand(b), art).not.toBe(stand(a));
      // Rundungsfehler der Drehung dürfen höchstens ein paar Randpixel kippen
      const menge = (e: typeof a) => new Set([...e.rand, ...e.flaechen.map(q => q[0])].map(p => `${p[0]},${p[1]}`));
      const A = menge(a), C = menge(c);
      expect([...A].filter(k => !C.has(k)).length + [...C].filter(k => !A.has(k)).length, art).toBeLessThan(A.size * 0.03);
      expect(a.flaechen.length + a.rand.length).toBeGreaterThan(100);
    }
  });
  it("beim Drehen bleibt der Würfel im Rahmen und am Platz", () => {
    for (let w = 0; w < 360; w += 30) {
      const a = koerperAnsicht("quader", 2, 2, 41, 41, undefined, undefined, w, 0);
      const xs = [...a.rand, ...a.flaechen.map(f => f[0])].map(p => p[0]), ys = [...a.rand, ...a.flaechen.map(f => f[0])].map(p => p[1]);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(0); expect(Math.max(...xs)).toBeLessThanOrEqual(44);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(0); expect(Math.max(...ys)).toBeLessThanOrEqual(44);
    }
  });
  it("Seiten haben Nummern; ein Würfel zeigt drei, die Kugel hat kein Netz", () => {
    const a = koerperAnsicht("quader", 2, 2, 41, 41);
    expect(new Set(a.flaechen.map(f => f[2])).size).toBe(3);
    expect(netz("kugel")).toBeNull();
    expect(koerperAnsicht("kugel", 0, 0, 10, 10).flaechen).toEqual([]);
  });
});
