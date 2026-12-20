import { describe, expect, it } from "vitest";
import {
  aufPaletteSetzen, farbenReduzieren, felderFinden, grundModell, hintergrundEntfernen, hintergrundVorschlag, importBauen, importVorschlag, medianCut,
  skalierenHaeufig, skalierenRgba, SHEET_TAGS, STANDARD_IMPORT,
  type Rgba,
} from "@/pixel/importieren";

type Rgb = [number, number, number];
/** Bild aus einer Farbfunktion (null = durchsichtig) */
function bild(w: number, h: number, f: (x: number, y: number) => Rgb | null): Rgba {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = f(x, y), o = (y * w + x) * 4;
    if (c) { d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; }
  }
  return { d, w, h };
}
const alpha = (b: Rgba, x: number, y: number) => b.d[(y * b.w + x) * 4 + 3];
const WEISS: Rgb = [255, 255, 255], ROT: Rgb = [200, 20, 20], GRUEN: Rgb = [20, 200, 20];

describe("Import: Vorschlag", () => {
  it("1024×1024 gilt als 4×4-Sheet mit 256er Bildern", () => {
    const o = importVorschlag(1024, 1024);
    expect([o.spalten, o.zeilen, o.zielW, o.zielH, o.hg, o.toleranz]).toEqual([4, 4, 256, 256, "auto", 16]);
  });
  it("kleines Bild bleibt ein Bild in Originalgröße", () => {
    const o = importVorschlag(32, 24);
    expect([o.spalten, o.zeilen, o.zielW, o.zielH, o.hg]).toEqual([1, 1, 32, 24, "aus"]);
  });
});

describe("Import: Hintergrund", () => {
  // weißer Grund, roter Ring, weißes Loch in der Mitte
  const ring = bild(6, 6, (x, y) => (x >= 1 && x <= 4 && y >= 1 && y <= 4 && (x === 1 || x === 4 || y === 1 || y === 4) ? ROT : WEISS));
  const o = { ...STANDARD_IMPORT, hg: "rand" as const, saum: 0 };

  it("Fluten vom Rand lässt eingeschlossenes Weiß stehen", () => {
    const b = hintergrundEntfernen(ring, o);
    expect(alpha(b, 0, 0)).toBe(0);
    expect(alpha(b, 1, 1)).toBe(255);
    expect(alpha(b, 2, 2)).toBe(255);
  });
  it("»eine Farbe überall« nimmt auch das Loch", () => {
    const b = hintergrundEntfernen(ring, { ...o, hg: "farbe" });
    expect(alpha(b, 2, 2)).toBe(0);
    expect(alpha(b, 1, 1)).toBe(255);
  });
  it("»hell« entfernt nur helles, ungesättigtes", () => {
    const b = hintergrundEntfernen(ring, { ...o, hg: "hell" });
    expect(alpha(b, 0, 0)).toBe(0);
    expect(alpha(b, 1, 1)).toBe(255);
  });
  it("je Feld eigene Randfarbe", () => {
    const zwei = bild(8, 4, (x, y) => (x === 1 && y === 1) || (x === 5 && y === 1) ? ROT : x < 4 ? WEISS : GRUEN);
    const b = hintergrundEntfernen(zwei, { ...o, spalten: 2, zeilen: 1 });
    expect(alpha(b, 0, 0)).toBe(0);
    expect(alpha(b, 7, 3)).toBe(0);
    expect(alpha(b, 5, 1)).toBe(255);
  });
  it("Saum nimmt hellrosa Kantenpixel mit", () => {
    const k = bild(5, 5, (x, y) => (x === 2 && y === 2 ? ROT : x >= 1 && x <= 3 && y >= 1 && y <= 3 ? [240, 170, 170] : WEISS));
    expect(alpha(hintergrundEntfernen(k, { ...o, saum: 0 }), 1, 1)).toBe(255);
    const b = hintergrundEntfernen(k, { ...o, saum: 1 });
    expect(alpha(b, 1, 1)).toBe(0);
    expect(alpha(b, 2, 2)).toBe(255);
  });
});

describe("Import: Farben", () => {
  it("wenige Farben bleiben exakt", () => {
    const b = bild(3, 1, x => [ROT, GRUEN, WEISS][x]);
    expect(farbenReduzieren([b], 8).sort()).toEqual([ROT, GRUEN, WEISS].sort());
  });
  it("Verlauf wird auf höchstens n Farben reduziert", () => {
    const b = bild(64, 4, x => [x * 4, 255 - x * 4, 128]);
    const pal = farbenReduzieren([b], 4);
    expect(pal.length).toBe(4);
  });
  it("Median-Cut trennt zwei Häufungen", () => {
    const px = new Uint8Array([0, 0, 0, 2, 2, 2, 250, 250, 250, 252, 252, 252]);
    const pal = medianCut(px, 2).map(c => Math.round(c[0])).sort((a, b) => a - b);
    expect(pal).toEqual([1, 251]);
  });
  it("Mittelwert beim Verkleinern", () => {
    const b = bild(2, 2, x => (x ? [200, 0, 0] : [0, 0, 100]));
    const s = skalierenRgba(b, 1, 1, "mittel");
    expect([...s.d]).toEqual([100, 0, 50, 255]);
  });
});

describe("Import: zusammen", () => {
  // 4×4-Sheet mit 2×2-Feldern auf weißem Grund, jedes Feld mit einem roten Punkt
  const sheet = (leerBei = -1) => bild(16, 16, (x, y) => {
    const feld = Math.floor(y / 4) * 4 + Math.floor(x / 4);
    return feld !== leerBei && x % 4 === 1 && y % 4 === 1 ? ROT : WEISS;
  });
  const o = { ...STANDARD_IMPORT, spalten: 4, zeilen: 4, zielW: 4, zielH: 4, hg: "rand" as const, saum: 0 };

  it("4×4 → 16 Bilder mit Tags je Zeile", () => {
    const { projekt: p } = importBauen(sheet(), o);
    expect(p.bilder.length).toBe(16);
    expect(p.tags.map(t => [t.name, t.von, t.bis])).toEqual(SHEET_TAGS.map((n, r) => [n, r * 4, r * 4 + 3]));
    expect(p.palette).toEqual(["#c81414"]);
    expect(p.zellen[p.ebenen[0].id][0][1 * 4 + 1]).toBe(1);
    expect(p.zellen[p.ebenen[0].id][0][0]).toBe(0);
  });
  it("leere Felder fallen weg, Tags rücken nach", () => {
    const { projekt: p, leer } = importBauen(sheet(5), o);
    expect(leer).toBe(1);
    expect(p.bilder.length).toBe(15);
    expect(p.tags[1]).toMatchObject({ von: 4, bis: 6 });
    expect(p.tags[3]).toMatchObject({ von: 11, bis: 14 });
  });
  it("erst reduzieren, dann auf die feste Palette abbilden", () => {
    const b = bild(2, 1, x => (x ? [200, 200, 200] : [40, 40, 40]));
    const { projekt: p } = importBauen(b, { ...STANDARD_IMPORT, zielW: 2, zielH: 1, palette: ["#000000", "#ffffff"] });
    expect(p.palette).toEqual(["#000000", "#ffffff"]);
    expect([...p.zellen[p.ebenen[0].id][0]]).toEqual([1, 2]);
  });
  it("Floyd-Steinberg mischt Grau aus Schwarz und Weiß", () => {
    const b = bild(8, 8, () => [128, 128, 128]);
    const { projekt: p } = importBauen(b, { ...STANDARD_IMPORT, zielW: 8, zielH: 8, palette: ["#000000", "#ffffff"], farben: 255, dither: "floyd" });
    const z = [...p.zellen[p.ebenen[0].id][0]];
    expect(z.filter(v => v === 1).length).toBeGreaterThan(20);
    expect(z.filter(v => v === 2).length).toBeGreaterThan(20);
  });
});

describe("Import in den Editor", () => {
  it("ersetzt ab dem aktuellen Bild, hängt Bilder an, übernimmt Farben und Tags", async () => {
    const { neuesProjekt } = await import("@/pixel/dokument");
    const { bilderEinfuegen } = await import("@/pixel/befehle");
    const p = neuesProjekt(4, 4, ["#000000"]), id = p.ebenen[0].id;
    const q = neuesProjekt(2, 2, ["#000000", "#ff0000"]), qid = q.ebenen[0].id;
    q.bilder = [{ dauer: 80 }, { dauer: 90 }];
    q.zellen[qid] = [new Uint8Array([1, 2, 0, 0]), new Uint8Array([2, 2, 2, 2])];
    q.tags = [{ name: "laufen", von: 0, bis: 1 }];
    expect(bilderEinfuegen(p, id, 0, q)).toBe(2);
    expect(p.palette).toEqual(["#000000", "#ff0000"]);
    expect(p.bilder.length).toBe(2);
    expect([...p.zellen[id][0].slice(0, 2)]).toEqual([1, 2]);
    expect(p.zellen[id][1][4 + 1]).toBe(2);
    expect(p.bilder[1].dauer).toBe(90);
    expect(p.tags).toEqual([{ name: "laufen", von: 0, bis: 1 }]);
  });
});

describe("Import: eingeschlossene Flächen", () => {
  const o = { ...STANDARD_IMPORT, hg: "rand" as const, saum: 0, spalten: 3, zeilen: 1, jeFeld: true };
  // drei 10×10-Felder: im mittleren schließen »Flügel« (rot) ein 4×4-Weiß ein, davor und danach ist es offen;
  // ein 1-Pixel-»Auge« (weiß in rotem Kopf, oben links) liegt in jedem Bild an derselben Stelle
  const sheet = bild(30, 10, (X, y) => {
    const k = Math.floor(X / 10), x = X % 10;
    if (x >= 1 && x <= 3 && y >= 1 && y <= 3) return x === 2 && y === 2 ? WEISS : ROT;
    const fluegel = x >= 4 && x <= 9 && y >= 4 && y <= 9 && (x === 4 || x === 9 || y === 4 || y === 9);
    if (k === 1 && fluegel) return ROT;
    if (k !== 1 && fluegel && y !== 9) return ROT; // unten offen
    return WEISS;
  });
  const loch = (b: Rgba) => alpha(b, 16, 6), auge = (b: Rgba, k: number) => alpha(b, k * 10 + 2, 2);

  it("ohne Regel bleibt das eingeschlossene Weiß", () => {
    expect(loch(hintergrundEntfernen(sheet, { ...o, lochFolge: false }))).toBe(255);
  });
  it("über die Folge: das Loch fällt weg, das Auge bleibt", () => {
    const b = hintergrundEntfernen(sheet, o);
    expect(loch(b)).toBe(0);
    expect(alpha(b, 14, 4)).toBe(255);
    for (const k of [0, 1, 2]) expect(auge(b, k)).toBe(255);
  });
  it("ab Größe: großes Loch weg, kleines Auge bleibt", () => {
    const b = hintergrundEntfernen(sheet, { ...o, lochFolge: false, lochGroesse: 4 });
    expect(loch(b)).toBe(0);
    for (const k of [0, 1, 2]) expect(auge(b, k)).toBe(255);
  });
});

describe("Import: automatisch freistellen", () => {
  const N = 64;
  // heller Verlauf als Hintergrund, Kreisfigur: oben rot, unten weißes Hemd (fast Hintergrundfarbe), weicher Schatten darunter
  const grund = (y: number): Rgb => [236 - y * 0.4, 238 - y * 0.35, 244 - y * 0.1];
  const inFigur = (x: number, y: number) => Math.hypot(x - 31.5, y - 27.5) <= 16;
  const szene = bild(N, N, (x, y) => {
    const b = grund(y), a = Math.max(0, Math.min(1, 16.5 - Math.hypot(x - 31.5, y - 27.5)));
    const f: Rgb = y > 28 ? [246, 246, 246] : [200, 40, 40];
    const s = Math.max(0, 1 - Math.hypot((x - 31.5) / 20, (y - 50) / 4)) * 0.3;
    return [0, 1, 2].map(c => b[c] * (1 - s) * (1 - a) + f[c] * a) as Rgb;
  });
  const o = { ...STANDARD_IMPORT, hg: "auto" as const, toleranz: 16 };
  const zaehle = (b: Rgba) => {
    let verloren = 0, uebrig = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const da = alpha(b, x, y) >= 128;
      if (inFigur(x, y) && !da && Math.hypot(x - 31.5, y - 27.5) < 15) verloren++;
      if (!inFigur(x, y) && da && Math.hypot(x - 31.5, y - 27.5) > 18) uebrig++;
    }
    return { verloren, uebrig };
  };

  it("Verlauf weg, weißes Hemd bleibt, Schatten weg", () => {
    expect(grundModell(szene, { x: 0, y: 0, w: N, h: N }).art).toBe("flaeche");
    expect(zaehle(hintergrundEntfernen(szene, o))).toEqual({ verloren: 0, uebrig: 0 });
  });
  it("die alte Art »Randfarbe« schafft das nicht (frisst das Hemd oder lässt den Schatten)", () => {
    const { verloren, uebrig } = zaehle(hintergrundEntfernen(szene, { ...o, hg: "rand", toleranz: 40 }));
    expect(verloren + uebrig).toBeGreaterThan(100);
  });
  it("ohne Schatten-Regel bleibt der Schatten stehen", () => {
    expect(zaehle(hintergrundEntfernen(szene, { ...o, schatten: 0 })).uebrig).toBeGreaterThan(50);
  });
  it("Kanten werden entmischt: Teil-Deckkraft in reiner Figurfarbe statt hellem Saum", () => {
    const b = hintergrundEntfernen(szene, o);
    let halb = 0, rosa = 0;
    for (let y = 0; y < 28; y++) for (let x = 0; x < N; x++) {
      const p = (y * N + x) * 4, a = b.d[p + 3];
      if (a > 0 && a < 255) halb++;
      // helles Rosa (Rot mit Hintergrund gemischt) darf nicht deckend stehen bleiben
      if (a >= 128 && b.d[p] > 205 && b.d[p + 1] > 90) rosa++;
    }
    expect(halb).toBeGreaterThan(10);
    expect(rosa).toBe(0);
  });
  it("aufgemaltes Schachbrett gilt als Hintergrund", () => {
    const s = bild(48, 48, (x, y) => (Math.hypot(x - 24, y - 24) < 10 ? [40, 120, 200] : ((x >> 3) + (y >> 3)) & 1 ? [204, 204, 204] : WEISS));
    expect(grundModell(s, { x: 0, y: 0, w: 48, h: 48 }).art).toBe("zwei");
    const b = hintergrundEntfernen(s, o);
    expect([alpha(b, 2, 2), alpha(b, 10, 2), alpha(b, 24, 24)]).toEqual([0, 0, 255]);
  });
  it("Klick »auch entfernen« nimmt ein eingeschlossenes Loch, »behalten« schützt eine Fläche", () => {
    // roter Ring um ein weißes Loch; daneben ein hellgrauer Block, den das Fluten sonst als Schatten nähme
    const s = bild(40, 24, (x, y) => {
      const r = Math.hypot(x - 12, y - 12);
      if (r <= 9) return r <= 5 ? WEISS : ROT;
      return WEISS;
    });
    const ohne = hintergrundEntfernen(s, o);
    expect(alpha(ohne, 12, 12)).toBe(255);
    expect(alpha(hintergrundEntfernen(s, { ...o, saat: [{ x: 12, y: 12, art: "weg" }] }), 12, 12)).toBe(0);
    // »behalten« auf dem Hintergrund oben rechts: diese Ecke bleibt stehen
    const mit = hintergrundEntfernen(s, { ...o, saat: [{ x: 30, y: 4, art: "halten" }] });
    expect(alpha(mit, 30, 4)).toBe(255);
    expect(alpha(ohne, 30, 4)).toBe(0);
  });
  it("Vorschlag: einfarbiger Rand → automatisch, Foto oder schon durchsichtig → aus", () => {
    expect(hintergrundVorschlag(szene)).toBe("auto");
    expect(hintergrundVorschlag(bild(32, 32, (x, y) => [(x * 37 + y * 91) % 256, (x * 113) % 256, (y * 71) % 256]))).toBe("aus");
    expect(hintergrundVorschlag(bild(32, 32, (x, y) => (x > 8 && x < 24 && y > 8 && y < 24 ? ROT : null)))).toBe("aus");
  });
});

describe("Import: Figuren finden", () => {
  // zwei Zeilen, nicht im Raster: oben drei Figuren verschieden hoch, unten zwei; ein Funke gehört zur ersten
  const figuren: [number, number, number, number][] = [[3, 4, 8, 12], [20, 2, 8, 14], [41, 7, 6, 9], [6, 30, 10, 10], [34, 28, 8, 12]];
  const sheet = bild(56, 48, (x, y) => {
    if (x === 5 && y === 2) return GRUEN; // Funke knapp über Figur 1
    return figuren.some(([fx, fy, w, h]) => x >= fx && x < fx + w && y >= fy && y < fy + h) ? ROT : null;
  });
  it("findet die Figuren zeilenweise und legt nahe Teile zusammen", () => {
    const f = felderFinden(sheet)!;
    expect(f.map(r => r.zeile)).toEqual([0, 0, 0, 1, 1]);
    expect(f.map(r => r.x)).toEqual([3, 20, 41, 6, 34]);
    expect(f[0]).toMatchObject({ y: 2, h: 14 }); // mit Funke
  });
  it("Import: alle Figuren stehen mit den Füßen auf derselben Linie, mittig", () => {
    const { projekt: p, rahmen, feld } = importBauen(sheet, { ...STANDARD_IMPORT, felderArt: "auto", zielW: 12, zielH: 16 });
    expect(rahmen.length).toBe(5);
    expect(feld).toEqual([10, 14]);
    expect(p.bilder.length).toBe(5);
    expect(p.tags.map(t => [t.von, t.bis])).toEqual([[0, 2], [3, 4]]);
    const unten = (z: Uint8Array) => { for (let y = 15; y >= 0; y--) for (let x = 0; x < 12; x++) if (z[y * 12 + x]) return y; return -1; };
    const zs = p.zellen[p.ebenen[0].id];
    expect(new Set(zs.map(unten)).size).toBe(1);
    // dritte Figur (6 breit) sitzt mittig: Spalten 3–8
    expect([zs[2][unten(zs[2]) * 12 + 2], zs[2][unten(zs[2]) * 12 + 3], zs[2][unten(zs[2]) * 12 + 8], zs[2][unten(zs[2]) * 12 + 9]].map(Boolean)).toEqual([false, true, true, false]);
  });
});

describe("Import: häufigste Farbe und geordnetes Dithering", () => {
  it("häufigste Farbe: keine Mischfarbe, wo der Mittelwert eine erfindet", () => {
    // 4×4-Blöcke: 3/4 rot, 1/4 grün → verkleinert auf 1/4: überall Rot, nie Braun
    const b = bild(16, 16, (x, y) => (x % 4 === 3 ? GRUEN : ROT));
    const o2 = { ...STANDARD_IMPORT, zielW: 4, zielH: 4, farben: 8 };
    const mittel = importBauen(b, { ...o2, skalierung: "mittel" }).projekt, haeufig = importBauen(b, { ...o2, skalierung: "haeufig" }).projekt;
    expect(mittel.palette).not.toContain("#c81414");
    expect([...haeufig.palette].sort()).toEqual(["#14c814", "#c81414"]);
    const rot = haeufig.palette.indexOf("#c81414") + 1;
    expect([...haeufig.zellen[haeufig.ebenen[0].id][0]].every(v => v === rot)).toBe(true);
  });
  it("häufigste Farbe: halb leere Felder bleiben, fast leere werden durchsichtig", () => {
    const z = skalierenHaeufig(new Uint8Array([1, 1, 0, 0, 2, 0, 0, 0, 1, 1, 0, 0, 2, 0, 0, 0]), 4, 4, 2, 2);
    expect([...z]).toEqual([1, 0, 1, 0]);
  });
  it("Bayer mischt Grau aus Schwarz und Weiß — in jedem Bild mit demselben Muster", () => {
    const grau = bild(8, 8, () => [128, 128, 128]), pal: Rgb[] = [[0, 0, 0], [255, 255, 255]];
    const a = aufPaletteSetzen(grau, pal, "bayer"), b = aufPaletteSetzen(grau, pal, "bayer");
    expect([...a]).toEqual([...b]);
    expect(a.filter(v => v === 1).length).toBe(32);
    // ein einzelnes anderes Pixel ändert nur dieses Pixel (Floyd-Steinberg verteilt den Fehler weiter)
    const c = new Uint8ClampedArray(grau.d); c[0] = c[1] = c[2] = 255;
    const d = aufPaletteSetzen({ d: c, w: 8, h: 8 }, pal, "bayer");
    expect([...d].filter((v, i) => v !== a[i]).length).toBeLessThanOrEqual(1);
  });
});
