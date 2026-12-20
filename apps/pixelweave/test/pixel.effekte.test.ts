import { describe, expect, it } from "vitest";
import { neuesProjekt } from "@/pixel/dokument";
import { bewegungEinfuegen, bewegungsBild, BEWEGUNGEN, STANDARD_BEWEGUNG } from "@/pixel/animation";
import { effektAufBereich, zwischenbilder, EFFEKTE, effektBild, effektFarben, effektPhasen, effektRahmen, heldIn, PHASEN, STANDARD_FARBEN, type Effekt } from "@/pixel/effekte";

// Leinwand 64×64, Figur 12×24 mit zwei Farben (7 und 8), Füße auf Zeile 52
const W = 64, H = 64;
function figur() {
  const z = new Uint8Array(W * H);
  for (let y = 29; y < 53; y++) for (let x = 26; x < 38; x++) z[y * W + x] = y < 37 ? 7 : 8;
  return z;
}
const rahmen = (z = figur(), o = {}) => effektRahmen([z], W, H, STANDARD_FARBEN, o);
const bild = (art: Effekt, phase: string, k: number, n: number, z = figur(), o = {}) => effektBild(art, phase, z, rahmen(z, o), k, n, true);
const gleich = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const leer = (a: Uint8Array) => a.every(v => v === 0);
const nach = (g: string) => EFFEKTE.filter(e => e.gruppe === g).map(e => e.id);

describe("Pixel-Studio: Effekte", () => {
  it("22 Effekte in vier Gruppen, alle in der Auswahl", () => {
    expect(EFFEKTE).toHaveLength(22);
    for (const g of ["teleport", "heilen", "zauberkreis"]) expect(nach(g)).toHaveLength(6);
    expect(nach("elemente")).toEqual(["feuer", "wasser", "eis", "blitz"]);
    for (const e of EFFEKTE) expect(BEWEGUNGEN.find(b => b.id === e.id)?.gruppe).toBe(e.gruppe);
  });

  it("Figur und Füße werden gefunden, leere Ebene bekommt eine gedachte Figur", () => {
    const h = heldIn([figur()], W, H);
    expect(h).toMatchObject({ x0: 26, x1: 37, y0: 29, y1: 52, b: 12, h: 24, fuss: 53, leer: false });
    expect(heldIn([new Uint8Array(W * H)], W, H).leer).toBe(true);
  });

  it("jeder Effekt malt jedes Bild jedes Abschnitts, nur mit seinen Farben und denen der Figur", () => {
    const erlaubt = new Set([0, 7, 8, ...Object.values(STANDARD_FARBEN)]);
    for (const e of EFFEKTE) for (const ph of PHASEN[e.gruppe]) for (let k = 0; k < 8; k++) {
      const b = bild(e.id, ph.id, k, 8);
      expect(b.length).toBe(W * H);
      expect([...b].every(v => erlaubt.has(v)), `${e.id} ${ph.id} ${k}`).toBe(true);
    }
  });

  it("Teleport: »weg« endet leer, »an« endet genau mit der Figur", () => {
    for (const id of nach("teleport")) for (const n of [2, 6, 9]) {
      expect(leer(bild(id, "weg", n - 1, n)), `${id} weg n=${n}`).toBe(true);
      expect(gleich(bild(id, "an", n - 1, n), figur()), `${id} an n=${n}`).toBe(true);
    }
  });

  it("Teleport mit Richtung: nach links spiegelt die Spur", () => {
    const rechts = bild("smear", "weg", 6, 8), links = bild("smear", "weg", 6, 8, figur(), { links: true });
    const schwer = (b: Uint8Array) => { let s = 0, n = 0; b.forEach((v, i) => { if (v) { s += i % W; n++; } }); return s / n; };
    expect(schwer(rechts)).toBeGreaterThan(38);
    expect(schwer(links)).toBeLessThan(26);
  });

  it("Heilen: Pluszeichen, Zahl, Glanz, Kreis und Lichtstrahl sind am Ende wieder weg, der Lebensbalken bleibt voll", () => {
    for (const id of ["pluszeichen", "heilzahl", "minzglanz", "bodenkreis", "lichtstrahl"] as Effekt[]) {
      expect(gleich(bild(id, "heilen", 9, 10), figur()), id).toBe(true);
      expect(gleich(bild(id, "heilen", 3, 10), figur()), `${id} zeigt in der Mitte etwas`).toBe(false);
    }
    const balken = bild("lebensbalken", "heilen", 9, 10), oben = [...balken.subarray(0, 29 * W)];
    expect(oben.filter(v => v === STANDARD_FARBEN.haupt).length).toBeGreaterThan(10);
    expect(oben.includes(STANDARD_FARBEN.hell)).toBe(false);   // Zielbalken ist ganz verdeckt
    // Glanz: erstes Bild weiß
    expect([...bild("minzglanz", "heilen", 0, 9)].filter(v => v === 7 || v === 8)).toHaveLength(0);
  });

  it("Heilzahl zeigt die eingestellte Zahl (breiter bei mehr Ziffern)", () => {
    const breite = (b: Uint8Array) => { const xs: number[] = []; b.forEach((v, i) => { if (v === STANDARD_FARBEN.haupt) xs.push(i % W); }); return Math.max(...xs) - Math.min(...xs); };
    expect(breite(bild("heilzahl", "heilen", 3, 10, figur(), { zahl: 5 }))).toBeLessThan(breite(bild("heilzahl", "heilen", 3, 10, figur(), { zahl: 1234 })));
  });

  it("Zauberkreis: »kreisen« ist eine nahtlose Schleife (Bild n wäre wieder Bild 0)", () => {
    for (const id of nach("zauberkreis")) for (const n of [6, 8, 12]) {
      expect(gleich(bild(id, "kreisen", n, n), bild(id, "kreisen", 0, n)), `${id} n=${n}`).toBe(true);
      expect(gleich(bild(id, "kreisen", 1, n), bild(id, "kreisen", 0, n)), `${id} bewegt sich`).toBe(false);
    }
  });

  it("Zauberkreis: Aufbau endet dort, wo das Kreisen anfängt", () => {
    for (const id of ["doppelring", "lichtsaeule", "siegel", "funkenspirale"] as Effekt[])
      expect(gleich(bild(id, "auf", 9, 10), bild(id, "kreisen", 0, 10)), id).toBe(true);
  });

  it("Kreise liegen am Boden hinter der Figur: die Figur bleibt ganz sichtbar", () => {
    const z = figur();
    for (const id of ["bodenkreis", "runenring", "wabengitter", "siegel"] as Effekt[]) {
      const ph = effektPhasen(id)[0].id, b = bild(id, ph, 7, 8);
      expect(z.every((v, i) => !v || b[i] === v), id).toBe(true);
    }
  });

  it("Elemente: Feuer und Wasser sind nahtlose Schleifen, Eis und Blitz laufen einmal ab", () => {
    for (const id of ["feuer", "wasser"] as Effekt[]) {
      expect(effektPhasen(id).map(x => x.id)).toEqual(["kreisen"]);
      for (const n of [6, 12]) {
        expect(gleich(bild(id, "kreisen", n, n), bild(id, "kreisen", 0, n)), `${id} n=${n}`).toBe(true);
        expect(gleich(bild(id, "kreisen", 2, n), bild(id, "kreisen", 0, n)), `${id} bewegt sich`).toBe(false);
      }
    }
    for (const id of ["eis", "blitz"] as Effekt[]) {
      expect(effektPhasen(id).map(x => x.id)).toEqual(["spiel"]);
      expect(gleich(bild(id, "spiel", 4, 10), figur()), `${id} zeigt in der Mitte etwas`).toBe(false);
    }
  });

  it("Elemente: Blitz kommt von oben in die Figur und zuckt in jedem Bild anders; gleiche Eingabe gibt gleiches Bild", () => {
    const b = bild("blitz", "spiel", 3, 10), oben = [...b.subarray(0, 4 * W)];
    expect(oben.some(v => v === STANDARD_FARBEN.weiss || v === STANDARD_FARBEN.haupt)).toBe(true);
    expect(gleich(bild("blitz", "spiel", 3, 10), b)).toBe(true);
    expect(gleich(bild("blitz", "spiel", 4, 10), b)).toBe(false);
  });

  it("Elemente: Eis friert die Figur an (Hellton) und lässt Splitter fliegen", () => {
    const b = bild("eis", "spiel", 5, 10);
    expect([...b].filter(v => v === STANDARD_FARBEN.hell).length).toBeGreaterThan(20);
    expect(b.some((v, i) => v && !figur()[i] && ((i % W < 25 || i % W > 38) && ((i / W) | 0) < 50)), "Splitter außerhalb der Figur").toBe(true);
  });

  it("Elemente: Schweif und Funken bleiben im Bild und der Effekt malt nur Farben der Rollen", () => {
    const erlaubt = new Set([0, 7, 8, ...Object.values(STANDARD_FARBEN)]);
    for (const id of nach("elemente") as Effekt[]) for (let k = 0; k < 12; k++) {
      const b = bild(id, effektPhasen(id)[0].id, k, 12);
      expect(b.length).toBe(W * H);
      expect([...b].every(v => erlaubt.has(v)), `${id} ${k}`).toBe(true);
    }
  });

  it("Zwischenbilder: Kopien hinter jedem Bild der Strecke, Tags und Dauer wachsen mit", () => {
    const p = neuesProjekt(W, H, ["#1a1c2c", "#f0c0a0"]);
    const id = p.ebenen[0].id;
    p.zellen[id] = [1, 2, 1, 2].map(v => new Uint8Array(W * H).fill(v));
    p.bilder = [{ dauer: 10 }, { dauer: 20 }, { dauer: 30 }, { dauer: 40 }];
    p.tags = [{ name: "a", von: 1, bis: 2 }, { name: "b", von: 3, bis: 3 }];
    expect(zwischenbilder(p, 1, 3, 2)).toBe(4);
    expect(p.bilder.map(b => b.dauer)).toEqual([10, 20, 20, 20, 30, 30, 30, 40]);
    expect(p.zellen[id].map(z => z[0])).toEqual([1, 2, 2, 2, 1, 1, 1, 2]);
    expect(p.tags).toEqual([{ name: "a", von: 1, bis: 4 }, { name: "b", von: 7, bis: 7 }]);
    expect(zwischenbilder(p, 0, 0, 3)).toBe(0);   // einzelnes Bild: keine Lücke
  });

  it("Zwischenbilder: höchstens bis MAX_BILDER", () => {
    const p = neuesProjekt(W, H, ["#1a1c2c"]);
    const id = p.ebenen[0].id;
    p.bilder = Array.from({ length: 50 }, () => ({ dauer: 50 }));
    p.zellen[id] = p.bilder.map(() => new Uint8Array(W * H));
    expect(zwischenbilder(p, 0, 9, 3)).toBe(9);    // 14 Plätze frei, 9 Lücken: nur eine Kopie je Lücke
    expect(p.bilder).toHaveLength(59);
    expect(zwischenbilder(p, 0, 9, 3)).toBe(0);
  });

  it("Effekt über gewählte Bilder: neue Ebene »Effekt«, gemalte Figur bleibt, Tag über die Strecke", () => {
    const p = neuesProjekt(W, H, ["#1a1c2c", "#f0c0a0"]);
    const fig = p.ebenen[0].id;
    p.zellen[fig] = [0, 1, 2, 3, 4].map(k => { const z = figur().map(v => (v ? 2 : 0)); z[k] = 2; return z; });
    p.bilder = Array.from({ length: 5 }, () => ({ dauer: 100 }));
    const vorher = p.zellen[fig].map(z => z.slice());
    expect(effektAufBereich(p, 1, 4, [fig], "blitz", { farbe: "#ffe85e" })).toBe(4);
    expect(p.ebenen.map(e => e.name)).toEqual([p.ebenen[0].name, "Effekt"]);
    const fx = p.ebenen[1].id;
    expect(p.zellen[fig].every((z, i) => gleich(z, vorher[i]))).toBe(true);
    expect(p.zellen[fx]).toHaveLength(5);
    expect(leer(p.zellen[fx][0])).toBe(true);
    expect(p.zellen[fx].slice(1).some(z => !leer(z))).toBe(true);
    expect(p.tags).toEqual([{ name: "blitz", von: 1, bis: 4 }]);
  });

  it("Effekt über Bilder: Teleport teilt die Strecke, zu kurze Strecken tun nichts", () => {
    const p = neuesProjekt(W, H, ["#1a1c2c", "#f0c0a0"]);
    const fig = p.ebenen[0].id;
    p.zellen[fig] = Array.from({ length: 6 }, () => figur().map(v => (v ? 2 : 0)));
    p.bilder = Array.from({ length: 6 }, () => ({ dauer: 100 }));
    expect(effektAufBereich(p, 1, 3, [fig], "glitch", {})).toBe(0);   // 3 Bilder < 2 Abschnitte × 2
    expect(p.ebenen).toHaveLength(1);
    expect(effektAufBereich(p, 0, 5, [fig], "glitch", {})).toBe(6);
    expect(p.tags).toEqual([{ name: "glitch weg", von: 0, bis: 2 }, { name: "glitch an", von: 3, bis: 5 }]);
    expect(leer(p.zellen[fig][2])).toBe(true);                         // »weg« endet leer
    expect(gleich(p.zellen[fig][5], figur().map(v => (v ? 2 : 0)))).toBe(true);   // »an« endet mit der Figur
  });

  it("Farben: vorhandene werden genutzt, fehlende angehängt", () => {
    const palette = ["#000000", "#5ee6b0", "#ffffff"];
    const f = effektFarben(palette, "pluszeichen", "#5ee6b0");
    expect(f.haupt).toBe(2);
    expect(f.weiss).toBe(3);
    expect(palette).toHaveLength(4);     // nur der helle Ton fehlte
    expect(f.hell).toBe(4);
    expect(f.rauch).toBe(0);             // braucht der Effekt nicht
  });

  it("ins Projekt: zwei Abschnitte mit eigenen Tags, Farben in der Palette, gemalt nur auf der aktiven Ebene", () => {
    const p = neuesProjekt(W, H, ["#1a1c2c", "#f0c0a0"]);
    const fig = p.ebenen[0].id;
    p.zellen[fig] = [figur().map(v => (v ? 2 : 0))];
    p.ebenen.push({ id: "fx", name: "Effekt", sichtbar: true, deckkraft: 1 });
    p.zellen.fx = [new Uint8Array(W * H)];
    // Zauberkreis auf der leeren Effekt-Ebene: richtet sich nach der Figur auf der anderen
    const n = bewegungEinfuegen(p, 0, ["fx"], { ...STANDARD_BEWEGUNG, art: "runenring", bilder: 5, phasen: "beide" }, 40, "x", "fx");
    expect(n).toBe(10);
    expect(p.bilder).toHaveLength(10);
    expect(p.tags).toEqual([{ name: "runenring auf", von: 0, bis: 4 }, { name: "runenring kreisen", von: 5, bis: 9 }]);
    expect(p.palette.length).toBeGreaterThan(2);
    expect(p.zellen[fig].every(z => z.every((v, i) => v === (figur()[i] ? 2 : 0)))).toBe(true);
    const ring = p.zellen.fx[9];
    let unten = 0;
    ring.forEach((v, i) => { if (v) unten = Math.max(unten, (i / W) | 0); });
    expect(unten).toBeGreaterThanOrEqual(52);   // um die Füße
    // nur ein Abschnitt
    const q = neuesProjekt(W, H, ["#1a1c2c"]);
    q.zellen[q.ebenen[0].id] = [figur().map(v => (v ? 1 : 0))];
    expect(bewegungEinfuegen(q, 0, [q.ebenen[0].id], { ...STANDARD_BEWEGUNG, art: "scan", bilder: 6, phasen: "zweite" }, 50, "x")).toBe(6);
    expect(q.tags).toEqual([{ name: "scanstrahl an", von: 0, bis: 5 }]);
    expect(q.bilder.every(b => b.dauer === 50)).toBe(true);
  });

  it("bewegungsBild kann Effekte auch ohne Projekt malen", () => {
    const o = { ...STANDARD_BEWEGUNG, art: "glitch" as const, bilder: 8 };
    expect(leer(bewegungsBild(figur(), W, H, o, 7))).toBe(true);
    expect(gleich(bewegungsBild(figur(), W, H, { ...o, phasen: "zweite" }, 7), figur())).toBe(true);
  });
});
