/**
 * Pixel-Studio: Bilder importieren — reine Rechnung, ohne Canvas.
 *
 * Ablauf (`importBauen`): Hintergrund freistellen (am Original, je Rasterfeld) → Felder bestimmen (Raster oder
 * automatisch: zusammenhängende Figuren, an den Füßen ausgerichtet) → jedes Feld auf die Zielgröße bringen →
 * Farben gemeinsam für alle Felder reduzieren (Median-Cut, dann k-Means) → erst danach auf eine feste Palette
 * abbilden (falls gewählt) → Pixel einsetzen, auf Wunsch mit Dithering (Floyd-Steinberg oder geordnet nach Bayer;
 * dann direkt gegen die feste Palette). Hat das Bild ohnehin höchstens so viele Farben, bleiben sie exakt.
 * Verkleinern »häufigste Farbe« dreht die Reihenfolge um: erst Farben reduzieren, dann je Zielpixel die Farbe
 * nehmen, die in seiner Fläche am häufigsten vorkommt — ohne Mischfarben, Umrisse bleiben scharf.
 * Ein Raster mit mehreren Zeilen bekommt je Zeile einen Tag (4×4-Sheet: stehen, laufen, angreifen, spezial).
 *
 * Freistellen »automatisch« (`hintergrundEntfernen`, hg = "auto"):
 *  1. Hintergrund-Modell je Feld: eine glatte Farbfläche (Polynom 2. Grades je Kanal), an die Randpixel angepasst
 *     — so passen auch Verläufe und Vignetten. Zwei abwechselnde Randfarben gelten als Schachbrett
 *     (aufgemalte »Transparenz«).
 *  2. Fluten vom Rand mit zwei Schwellen: klar Hintergrund (Abstand ≤ Toleranz/2) immer, fraglich (≤ Toleranz)
 *     nur über weiche Übergänge — an einer Kante hält das Fluten an, ein weißes Hemd vor Weiß bleibt stehen.
 *     Weiche Schatten (dunkler, gleicher Farbton, ohne Kante erreichbar) gehören zum Hintergrund.
 *  3. Kanten entmischen statt abtragen: Ein Kantenpixel ist Figur·α + Hintergrund·(1−α). α wird geschätzt, das
 *     Pixel bekommt die reine Figurfarbe und α als Deckkraft — kein heller Saum, dünne Linien bleiben.
 * Klicks (`saat`) sagen »auch hier entfernen« oder »hier behalten«.
 */
import { hexZuRgb, MAX_BILDER, MAX_SEITE, neuesProjekt, rgbZuHex, type Projekt } from "./dokument";

export interface Rgba { d: Uint8ClampedArray; w: number; h: number }
type Rgb = [number, number, number];

export type HintergrundArt = "aus" | "auto" | "rand" | "hell" | "farbe";
/** Klick ins Original: Fläche entfernen oder schützen (Koordinaten im Original) */
export interface Saat { x: number; y: number; art: "weg" | "halten" }
export interface ImportOptionen {
  spalten: number; zeilen: number;
  /** raster = gleich große Felder · auto = zusammenhängende Figuren suchen, zeilenweise ordnen, an den Füßen ausrichten */
  felderArt: "raster" | "auto";
  /** Größe eines Bildes im Projekt */
  zielW: number; zielH: number;
  /**
   * Verkleinern: Mittelwert der Fläche (glatt, für Fotos) · nächster Pixel (hart, für echte Pixelgrafik) ·
   * häufigste Farbe der Fläche nach dem Reduzieren (scharf, für KI-Pixelart)
   */
  skalierung: "mittel" | "naechster" | "haeufig";
  /**
   * aus · auto = Hintergrund-Modell, kantenbewusst fluten, Kanten entmischen · rand = vom Rand her die Randfarbe
   * fluten · hell = vom Rand her helles Grau/Weiß fluten · farbe = eine Farbe überall
   */
  hg: HintergrundArt;
  /** feste Hintergrundfarbe (sonst häufigste Randfarbe bzw. das Modell) */
  hgFarbe?: Rgb | null;
  /** Farbabstand für auto/rand/farbe (0…255) */
  toleranz: number;
  /** Mindesthelligkeit für »hell« (180…252) */
  hell: number;
  /** so viele Pixel breit wird die Kante entmischt (auto) bzw. der helle Saum abgetragen (0…3) */
  saum: number;
  /** auto: weiche Schatten bis zu dieser Stärke in Prozent gehören zum Hintergrund (0 = aus) */
  schatten: number;
  /** Klicks: auch hier entfernen / hier behalten */
  saat: Saat[];
  /** Fluten je Rasterfeld (sonst nur vom Bildrand) */
  jeFeld: boolean;
  /** eingeschlossene Flächen in Hintergrundfarbe ab dieser Größe in Pixeln entfernen (0 = aus) */
  lochGroesse: number;
  /** eingeschlossene Flächen entfernen, die im Nachbarbild derselben Zeile offener Hintergrund sind */
  lochFolge: boolean;
  /** Deckkraft darunter gilt als durchsichtig */
  alphaSchwelle: number;
  /** Anzahl Farben nach dem Reduzieren (2…255) */
  farben: number;
  /** feste Palette, auf die nach dem Reduzieren abgebildet wird (null = eigene Farben) */
  palette: string[] | null;
  /** floyd = Fehler verteilen (Verläufe in Einzelbildern) · bayer = festes 4×4-Muster (flimmert in Animationen nicht) */
  dither: "aus" | "floyd" | "bayer";
  /** Tag-Namen je Zeile */
  tags: string[];
  leereWeg: boolean;
  dauer: number;
}

export const SHEET_TAGS = ["stehen", "laufen", "angreifen", "spezial"];

/** Toleranz, mit der eine Art startet: das Modell von »auto« trifft den Hintergrund genauer, braucht also weniger */
export const TOLERANZ_START: Record<HintergrundArt, number> = { aus: 40, auto: 16, rand: 40, hell: 40, farbe: 40 };

export const STANDARD_IMPORT: ImportOptionen = {
  spalten: 1, zeilen: 1, felderArt: "raster", zielW: 32, zielH: 32, skalierung: "mittel",
  hg: "aus", hgFarbe: null, toleranz: 40, hell: 224, saum: 1, schatten: 40, saat: [], jeFeld: true, lochGroesse: 0, lochFolge: true, alphaSchwelle: 128,
  farben: 32, palette: null, dither: "aus", tags: SHEET_TAGS, leereWeg: true, dauer: 120,
};

/** ab dieser Größe gilt ein Bild als Sprite-Sheet (Figuren sind selten größer, auch wenn die Leinwand mehr kann) */
const SHEET_AB = 256;

/** Startwerte zu einem Bild: große quadratische Bilder gelten als 4×4-Sheet, sonst Felder bis 256 px */
export function importVorschlag(w: number, h: number): ImportOptionen {
  let spalten = 1, zeilen = 1;
  if (w === h && w > SHEET_AB) spalten = zeilen = 4;
  else { spalten = Math.ceil(w / SHEET_AB); zeilen = Math.ceil(h / SHEET_AB); }
  const fw = Math.floor(w / spalten), fh = Math.floor(h / zeilen);
  const f = Math.min(1, MAX_SEITE / Math.max(fw, fh));
  const hg: HintergrundArt = spalten * zeilen > 1 ? "auto" : "aus";
  return {
    ...STANDARD_IMPORT, spalten, zeilen,
    zielW: Math.max(1, Math.round(fw * f)), zielH: Math.max(1, Math.round(fh * f)),
    hg, toleranz: TOLERANZ_START[hg],
  };
}

// ---- Farbabstand (grob wahrnehmungsgewichtet)
const abstand = (r: number, g: number, b: number, c: ArrayLike<number>) => 2 * (r - c[0]) ** 2 + 4 * (g - c[1]) ** 2 + 3 * (b - c[2]) ** 2;
/** Toleranz 0…255 als Grenze für `abstand` */
const grenze = (t: number) => 9 * t * t;
/** Abstand zweier Pixel desselben Bildes (Versatz p, q in den RGBA-Daten) */
const schritt = (d: Uint8ClampedArray, p: number, q: number) => 2 * (d[p] - d[q]) ** 2 + 4 * (d[p + 1] - d[q + 1]) ** 2 + 3 * (d[p + 2] - d[q + 2]) ** 2;

// ---- Hintergrund

/** häufigste Farbe auf dem Rand eines Rechtecks (auf 4 Bit je Kanal gerundet, Mittelwert der Gruppe) */
export function randFarbe(b: Rgba, x0 = 0, y0 = 0, w = b.w, h = b.h): Rgb {
  const zahl = new Map<number, [number, number, number, number]>();
  const nimm = (x: number, y: number) => {
    const o = (y * b.w + x) * 4;
    if (b.d[o + 3] < 20) return;
    const k = ((b.d[o] >> 4) << 8) | ((b.d[o + 1] >> 4) << 4) | (b.d[o + 2] >> 4);
    const s = zahl.get(k) ?? [0, 0, 0, 0];
    s[0] += b.d[o]; s[1] += b.d[o + 1]; s[2] += b.d[o + 2]; s[3]++;
    zahl.set(k, s);
  };
  for (let x = x0; x < x0 + w; x++) { nimm(x, y0); nimm(x, y0 + h - 1); }
  for (let y = y0; y < y0 + h; y++) { nimm(x0, y); nimm(x0 + w - 1, y); }
  let best: [number, number, number, number] = [255, 255, 255, 0];
  for (const s of zahl.values()) if (s[3] > best[3]) best = s;
  if (!best[3]) return [255, 255, 255];
  return [best[0] / best[3], best[1] / best[3], best[2] / best[3]];
}

export interface Feld { x: number; y: number; w: number; h: number; zeile: number }

/** Felder des Rasters als Rechtecke (Rest am Rand fällt weg) */
export function felder(w: number, h: number, spalten: number, zeilen: number): Feld[] {
  const fw = Math.floor(w / spalten), fh = Math.floor(h / zeilen), aus: Feld[] = [];
  for (let r = 0; r < zeilen; r++) for (let c = 0; c < spalten; c++) aus.push({ x: c * fw, y: r * fh, w: fw, h: fh, zeile: r });
  return aus;
}

/**
 * Hintergrund-Modell eines Feldes: sagt für jede Stelle, welche Farbe der Hintergrund dort hätte.
 * `bei` schreibt sie nach `aus` (das Pixel selbst entscheidet beim Schachbrett, welche der zwei Farben gilt).
 */
export interface Grund {
  art: "fest" | "flaeche" | "zwei";
  bei(x: number, y: number, r: number, g: number, b: number, aus: number[]): void;
  /** Anteil der Randpixel, die zum Modell passen (0…1) */
  anteil: number;
}

/** so nah am Modell gilt ein Randpixel als Hintergrund (beim Anpassen) */
const PASST = grenze(14);

/** lineares Gleichungssystem (n×n, m rechte Seiten) nach Gauß mit Zeilentausch; null, wenn es nicht lösbar ist */
function loesen(A: number[][], R: number[][]): number[][] | null {
  const n = A.length;
  for (let s = 0; s < n; s++) {
    let p = s;
    for (let z = s + 1; z < n; z++) if (Math.abs(A[z][s]) > Math.abs(A[p][s])) p = z;
    if (Math.abs(A[p][s]) < 1e-9) return null;
    [A[s], A[p]] = [A[p], A[s]]; [R[s], R[p]] = [R[p], R[s]];
    for (let z = s + 1; z < n; z++) {
      const f = A[z][s] / A[s][s];
      if (!f) continue;
      for (let k = s; k < n; k++) A[z][k] -= f * A[s][k];
      for (let k = 0; k < R[z].length; k++) R[z][k] -= f * R[s][k];
    }
  }
  for (let s = n - 1; s >= 0; s--) {
    for (let k = 0; k < R[s].length; k++) {
      let v = R[s][k];
      for (let j = s + 1; j < n; j++) v -= A[s][j] * R[j][k];
      R[s][k] = v / A[s][s];
    }
  }
  return R;
}

/**
 * Hintergrund-Modell aus den Randpixeln eines Feldes. Start ist die häufigste Randfarbe; von dort wächst die Menge
 * der passenden Randpixel mit jeder Anpassung der Fläche (so stört eine Figur, die den Rand berührt, nicht).
 */
export function grundModell(b: Rgba, f: { x: number; y: number; w: number; h: number }, schwelle = 128, fest?: Rgb | null): Grund {
  const konstant = (c: Rgb, anteil: number): Grund => ({ art: "fest", anteil, bei: (_x, _y, _r, _g, _b, aus) => { aus[0] = c[0]; aus[1] = c[1]; aus[2] = c[2]; } });
  if (fest) return konstant(fest, 1);
  const start = randFarbe(b, f.x, f.y, f.w, f.h), d = b.d;
  // Randpixel (ein Pixel breit), ohne Durchsichtiges
  const px: number[] = [];
  const nimm = (x: number, y: number) => { if (d[(y * b.w + x) * 4 + 3] >= schwelle) px.push(x, y); };
  for (let x = f.x; x < f.x + f.w; x++) { nimm(x, f.y); if (f.h > 1) nimm(x, f.y + f.h - 1); }
  for (let y = f.y + 1; y < f.y + f.h - 1; y++) { nimm(f.x, y); if (f.w > 1) nimm(f.x + f.w - 1, y); }
  const n = px.length / 2;
  const nahe = (k: number, c: ArrayLike<number>, g: number) => { const o = (px[k * 2 + 1] * b.w + px[k * 2]) * 4; return abstand(d[o], d[o + 1], d[o + 2], c) <= g; };
  const zaehle = (c: Rgb) => { let z = 0; for (let k = 0; k < n; k++) if (nahe(k, c, PASST)) z++; return z; };
  if (n < 24 || f.w < 8 || f.h < 8) return konstant(start, n ? zaehle(start) / n : 1);

  // Polynom 2. Grades in u, v ∈ [−1, 1]: 1, u, v, u², uv, v²
  const u = (x: number) => (x - f.x) / (f.w - 1) * 2 - 1, v = (y: number) => (y - f.y) / (f.h - 1) * 2 - 1;
  let koeff: number[][] | null = null;
  const tmp = [0, 0, 0];
  const wert = (k: number[][], x: number, y: number, aus: number[]) => {
    const a = u(x), c = v(y);
    for (let j = 0; j < 3; j++) aus[j] = Math.max(0, Math.min(255, k[0][j] + k[1][j] * a + k[2][j] * c + k[3][j] * a * a + k[4][j] * a * c + k[5][j] * c * c));
  };
  let drin: number[] = [];
  for (let k = 0; k < n; k++) if (nahe(k, start, grenze(48))) drin.push(k);
  for (let runde = 0; runde < 4 && drin.length >= 24; runde++) {
    const A = Array.from({ length: 6 }, () => Array<number>(6).fill(0)), R = Array.from({ length: 6 }, () => [0, 0, 0]);
    for (const k of drin) {
      const x = px[k * 2], y = px[k * 2 + 1], a = u(x), c = v(y), basis = [1, a, c, a * a, a * c, c * c], o = (y * b.w + x) * 4;
      for (let i = 0; i < 6; i++) {
        for (let j = 0; j < 6; j++) A[i][j] += basis[i] * basis[j];
        R[i][0] += basis[i] * d[o]; R[i][1] += basis[i] * d[o + 1]; R[i][2] += basis[i] * d[o + 2];
      }
    }
    // leichte Dämpfung, damit schlecht bestimmte Terme (Rand nur an einer Seite frei) nicht ausschlagen
    for (let i = 1; i < 6; i++) A[i][i] += (i < 3 ? 1e-6 : 1e-3) * drin.length;
    const neu = loesen(A, R);
    if (!neu) break;
    koeff = neu;
    const k2 = koeff;
    drin = [];
    for (let k = 0; k < n; k++) { wert(k2, px[k * 2], px[k * 2 + 1], tmp); if (nahe(k, tmp, PASST)) drin.push(k); }
  }
  const anteil = (koeff ? drin.length : zaehle(start)) / n;

  if (anteil < 0.7) {
    // Schachbrett? zwei Häufungen der Randfarben (2-Means), die zusammen fast den ganzen Rand erklären
    const a: Rgb = [...start] as Rgb;
    let fern = 0, weit = -1;
    for (let k = 0; k < n; k++) { const o = (px[k * 2 + 1] * b.w + px[k * 2]) * 4, w = abstand(d[o], d[o + 1], d[o + 2], a); if (w > weit) { weit = w; fern = o; } }
    const c: Rgb = [d[fern], d[fern + 1], d[fern + 2]];
    let za = 0, zc = 0;
    for (let runde = 0; runde < 8; runde++) {
      const sa = [0, 0, 0, 0], sc = [0, 0, 0, 0];
      for (let k = 0; k < n; k++) {
        const o = (px[k * 2 + 1] * b.w + px[k * 2]) * 4;
        const s = abstand(d[o], d[o + 1], d[o + 2], a) <= abstand(d[o], d[o + 1], d[o + 2], c) ? sa : sc;
        s[0] += d[o]; s[1] += d[o + 1]; s[2] += d[o + 2]; s[3]++;
      }
      if (sa[3]) { a[0] = sa[0] / sa[3]; a[1] = sa[1] / sa[3]; a[2] = sa[2] / sa[3]; }
      if (sc[3]) { c[0] = sc[0] / sc[3]; c[1] = sc[1] / sc[3]; c[2] = sc[2] / sc[3]; }
    }
    for (let k = 0; k < n; k++) { if (nahe(k, a, PASST)) za++; else if (nahe(k, c, PASST)) zc++; }
    if ((za + zc) / n >= 0.85 && za >= 0.2 * n && zc >= 0.2 * n) {
      return { art: "zwei", anteil: (za + zc) / n, bei: (_x, _y, r, g, bl, aus) => { const z = abstand(r, g, bl, a) <= abstand(r, g, bl, c) ? a : c; aus[0] = z[0]; aus[1] = z[1]; aus[2] = z[2]; } };
    }
  }
  if (!koeff) return konstant(start, anteil);
  const k2 = koeff;
  return { art: "flaeche", anteil, bei: (x, y, _r, _g, _b, aus) => wert(k2, x, y, aus) };
}

/**
 * Welche Art Freistellen passt zu diesem Bild? Hat der Rand schon Durchsichtiges, ist nichts zu tun; erklärt das
 * Hintergrund-Modell fast den ganzen Rand, lohnt »automatisch«; sonst (Foto, Szene) bleibt das Bild, wie es ist.
 */
export function hintergrundVorschlag(q: Rgba): HintergrundArt {
  let rand = 0, leer = 0;
  const pruefe = (x: number, y: number) => { rand++; if (q.d[(y * q.w + x) * 4 + 3] < 128) leer++; };
  for (let x = 0; x < q.w; x++) { pruefe(x, 0); pruefe(x, q.h - 1); }
  for (let y = 0; y < q.h; y++) { pruefe(0, y); pruefe(q.w - 1, y); }
  if (leer > rand * 0.1) return "aus";
  return grundModell(q, { x: 0, y: 0, w: q.w, h: q.h }).anteil >= 0.85 ? "auto" : "aus";
}

type FreiOptionen = Pick<ImportOptionen, "hg" | "hgFarbe" | "toleranz" | "hell" | "saum" | "jeFeld" | "spalten" | "zeilen" | "alphaSchwelle">
  & Partial<Pick<ImportOptionen, "lochGroesse" | "lochFolge" | "schatten" | "saat">>;

/**
 * Hintergrund durchsichtig machen (gibt ein neues Bild zurück).
 *
 * auto/rand/hell fluten vom (Feld-)Rand her. Eingeschlossene Flächen in Hintergrundfarbe — zwischen Beinen, unter
 * Flügeln — erreicht das Fluten nicht. Sie fallen in einem zweiten Schritt weg, wenn sie mindestens `lochGroesse`
 * Pixel groß sind, oder mit `lochFolge`, wenn im Nachbarbild derselben Zeile (davor/danach) mindestens die Hälfte
 * dieser Stelle offener Hintergrund ist: Ein Flügel schließt die Lücke nur in einem Bild, Augen und Lichter
 * liegen dagegen in jedem Bild in der Figur. Ein Klick »auch hier entfernen« (`saat`) nimmt eine solche Fläche
 * gezielt, »hier behalten« schützt eine Fläche vor dem Fluten.
 *
 * »auto« gibt an den Kanten Teil-Deckkraft zurück (entmischt); erst das Verkleinern bzw. die Deckkraft-Schwelle
 * macht daraus harte Pixel.
 */
export function hintergrundEntfernen(q: Rgba, o: FreiOptionen): Rgba {
  const b: Rgba = { d: new Uint8ClampedArray(q.d), w: q.w, h: q.h };
  if (o.hg === "aus") return b;
  const d = b.d, W = b.w, g = grenze(o.toleranz), auto = o.hg === "auto";
  const bereiche: Feld[] = o.jeFeld && o.spalten * o.zeilen > 1 ? felder(W, b.h, o.spalten, o.zeilen) : [{ x: 0, y: 0, w: W, h: b.h, zeile: 0 }];
  const saat = o.saat ?? [];
  // auto: klar Hintergrund bis Toleranz/2, fraglich bis Toleranz nur über weiche Schritte; Schatten nur ganz weich
  const stark = g / 4, kante = grenze(Math.max(4, Math.min(8, o.toleranz * 0.3))), weich = grenze(7);
  const schattenMax = auto ? Math.max(0, Math.min(0.9, (o.schatten ?? 0) / 100)) : 0, schattenRest = grenze(Math.max(8, o.toleranz / 2));
  const farbe = [0, 0, 0];

  const stand = bereiche.map(f => {
    const n = f.w * f.h;
    const grund = auto ? grundModell(b, f, o.alphaSchwelle, o.hgFarbe) : null;
    const fest = o.hgFarbe ?? (auto ? null : randFarbe(b, f.x, f.y, f.w, f.h));
    const lok = (x: number, y: number) => (y - f.y) * f.w + (x - f.x);
    const global = (l: number) => (f.y + ((l / f.w) | 0)) * W + f.x + (l % f.w);
    /** Abstand zum Hintergrund an dieser Stelle (wie `abstand`); Durchsichtiges zählt als Hintergrund */
    const fern = (i: number) => {
      const p = i * 4;
      if (d[p + 3] < o.alphaSchwelle) return 0;
      if (grund) { grund.bei(i % W, (i / W) | 0, d[p], d[p + 1], d[p + 2], farbe); return abstand(d[p], d[p + 1], d[p + 2], farbe); }
      return abstand(d[p], d[p + 1], d[p + 2], fest!);
    };
    const istHg = (i: number) => {
      const p = i * 4;
      if (d[p + 3] < o.alphaSchwelle) return true;
      if (o.hg === "hell") {
        const mn = Math.min(d[p], d[p + 1], d[p + 2]), mx = Math.max(d[p], d[p + 1], d[p + 2]);
        return mn >= o.hell && mx - mn <= 32;
      }
      return fern(i) <= g;
    };
    const imSaum = (i: number) => {
      const p = i * 4;
      if (o.hg === "hell") {
        const mn = Math.min(d[p], d[p + 1], d[p + 2]), mx = Math.max(d[p], d[p + 1], d[p + 2]);
        return mn > o.hell - 36 && mx - mn < 38;
      }
      return fern(i) <= g * 4;
    };
    /** auto: dunkler als der Hintergrund bei gleichem Farbton (Pixel ≈ k · Hintergrund, k knapp unter 1) */
    const schattig = (i: number) => {
      if (!grund || !schattenMax) return false;
      const p = i * 4;
      grund.bei(i % W, (i / W) | 0, d[p], d[p + 1], d[p + 2], farbe);
      const bb = 2 * farbe[0] ** 2 + 4 * farbe[1] ** 2 + 3 * farbe[2] ** 2;
      if (bb < grenze(60)) return false;
      const k = (2 * d[p] * farbe[0] + 4 * d[p + 1] * farbe[1] + 3 * d[p + 2] * farbe[2]) / bb;
      if (k < 1 - schattenMax || k > 1.02) return false;
      return 2 * (d[p] - farbe[0] * k) ** 2 + 4 * (d[p + 1] - farbe[1] * k) ** 2 + 3 * (d[p + 2] - farbe[2] * k) ** 2 <= schattenRest;
    };

    const frei = new Uint8Array(n); // 1 = Hintergrund (lokale Koordinaten)
    const schutz = new Uint8Array(n);
    const schlange = new Int32Array(n);
    const hier = saat.filter(s => s.x >= f.x && s.y >= f.y && s.x < f.x + f.w && s.y < f.y + f.h);
    /** zusammenhängende Fläche ähnlicher Farbe ab einem Klick (hält an Kanten an) */
    const aehnlich = (s: Saat, ziel: Uint8Array) => {
      const p0 = (s.y * W + s.x) * 4, c0 = [d[p0], d[p0 + 1], d[p0 + 2]], weit = grenze(Math.max(36, o.toleranz * 2.2)), stufe = kante * 4;
      let kopf = 0, ende = 0;
      const gesehen = new Uint8Array(n), l0 = lok(s.x, s.y);
      gesehen[l0] = 1; ziel[l0] = 1; schlange[ende++] = l0;
      while (kopf < ende) {
        const l = schlange[kopf++], lx = l % f.w, ly = (l / f.w) | 0, i = global(l);
        for (let r = 0; r < 4; r++) {
          const nx = lx + (r === 0 ? -1 : r === 1 ? 1 : 0), ny = ly + (r === 2 ? -1 : r === 3 ? 1 : 0);
          if (nx < 0 || ny < 0 || nx >= f.w || ny >= f.h) continue;
          const m = ny * f.w + nx, j = global(m), pj = j * 4;
          if (gesehen[m] || d[pj + 3] < o.alphaSchwelle) continue;
          if (abstand(d[pj], d[pj + 1], d[pj + 2], c0) > weit || schritt(d, i * 4, pj) > stufe) continue;
          gesehen[m] = 1; ziel[m] = 1; schlange[ende++] = m;
        }
      }
    };
    for (const s of hier) if (s.art === "halten") aehnlich(s, schutz);

    if (o.hg === "farbe") {
      for (let l = 0; l < n; l++) if (!schutz[l] && istHg(global(l))) frei[l] = 1;
    } else {
      let kopf = 0, ende = 0;
      /** liegt das Pixel auf einer Kante? Farbsprung zwischen linkem und rechtem bzw. oberem und unterem Nachbarn */
      const aufKante = (l: number, i: number) => {
        const x = l % f.w, y = (l / f.w) | 0, p = i * 4;
        return schritt(d, x > 0 ? p - 4 : p, x < f.w - 1 ? p + 4 : p) > kante || schritt(d, y > 0 ? p - W * 4 : p, y < f.h - 1 ? p + W * 4 : p) > kante;
      };
      /** Pixel l betreten, von Pixel `von` aus (−1 = Start am Rand oder Klick) */
      const rein = (l: number, von: number) => {
        if (frei[l] || schutz[l]) return;
        const i = global(l);
        let ok: boolean;
        if (!auto) ok = istHg(i);
        else {
          const a = fern(i);
          ok = a <= stark || (a <= g && !aufKante(l, i));
          if (!ok && schattenMax && schattig(i)) ok = von < 0 || schritt(d, von * 4, i * 4) <= weich;
        }
        if (ok) { frei[l] = 1; schlange[ende++] = l; }
      };
      for (let x = 0; x < f.w; x++) { rein(x, -1); rein((f.h - 1) * f.w + x, -1); }
      for (let y = 0; y < f.h; y++) { rein(y * f.w, -1); rein(y * f.w + f.w - 1, -1); }
      for (const s of hier) if (s.art === "weg" && istHg(s.y * W + s.x)) rein(lok(s.x, s.y), -1);
      while (kopf < ende) {
        const l = schlange[kopf++], x = l % f.w, y = (l / f.w) | 0, i = global(l);
        if (x > 0) rein(l - 1, i);
        if (x < f.w - 1) rein(l + 1, i);
        if (y > 0) rein(l - f.w, i);
        if (y < f.h - 1) rein(l + f.w, i);
      }
    }
    // Klick »auch hier entfernen« auf etwas, das nicht wie Hintergrund aussieht: die ähnliche Fläche fällt weg
    for (const s of hier) if (s.art === "weg" && !frei[lok(s.x, s.y)] && !schutz[lok(s.x, s.y)]) aehnlich(s, frei);
    return { f, frei, istHg, imSaum, fern, schattig, grund, schutz, global, offen: frei.slice() };
  });

  // eingeschlossene Flächen in Hintergrundfarbe (nur beim Fluten; »farbe« nimmt ohnehin alles)
  const groesse = o.lochGroesse ?? 0, folge = !!o.lochFolge && bereiche.length > 1;
  if (o.hg !== "farbe" && (groesse > 0 || folge)) stand.forEach(({ f, frei, istHg, offen, schutz }, k) => {
    const nachbarn = folge ? [stand[k - 1], stand[k + 1]].filter(n => n && n.f.zeile === f.zeile && n.f.w === f.w && n.f.h === f.h) : [];
    const gesehen = new Uint8Array(f.w * f.h);
    for (let start = 0; start < f.w * f.h; start++) {
      if (offen[start] || gesehen[start] || schutz[start] || !istHg((f.y + ((start / f.w) | 0)) * W + f.x + (start % f.w))) continue;
      // eine eingeschlossene Fläche einsammeln (4er-Nachbarn)
      const flaeche = [start], stapel = [start];
      gesehen[start] = 1;
      while (stapel.length) {
        const l = stapel.pop()!, lx = l % f.w, ly = (l / f.w) | 0;
        for (const [nx, ny] of [[lx - 1, ly], [lx + 1, ly], [lx, ly - 1], [lx, ly + 1]]) {
          if (nx < 0 || ny < 0 || nx >= f.w || ny >= f.h) continue;
          const m = ny * f.w + nx;
          if (!gesehen[m] && !offen[m] && !schutz[m] && istHg((f.y + ny) * W + f.x + nx)) { gesehen[m] = 1; flaeche.push(m); stapel.push(m); }
        }
      }
      const offenNebenan = nachbarn.some(n => flaeche.filter(l => n.offen[l]).length * 2 >= flaeche.length);
      if ((groesse > 0 && flaeche.length >= groesse) || offenNebenan) for (const l of flaeche) frei[l] = 1;
    }
  });

  for (const s of stand) {
    const { f, frei, imSaum } = s;
    if (auto) { staubWeg(s, g); entmischen(b, s, o.saum); }
    // Saum: helle/ähnliche Kantenpixel neben dem Hintergrund (Anti-Aliasing-Reste) nach und nach weg
    else for (let r = 0; r < o.saum; r++) {
      const weg: number[] = [];
      for (let ly = 0; ly < f.h; ly++) for (let lx = 0; lx < f.w; lx++) {
        const l = ly * f.w + lx;
        if (frei[l] || s.schutz[l]) continue;
        const nb = (lx > 0 && frei[l - 1]) || (lx < f.w - 1 && frei[l + 1]) || (ly > 0 && frei[l - f.w]) || (ly < f.h - 1 && frei[l + f.w]);
        if (nb && imSaum((f.y + ly) * W + f.x + lx)) weg.push(l);
      }
      for (const l of weg) frei[l] = 1;
    }
    for (let ly = 0; ly < f.h; ly++) for (let lx = 0; lx < f.w; lx++) if (frei[ly * f.w + lx]) d[((f.y + ly) * W + f.x + lx) * 4 + 3] = 0;
  }
  return b;
}

interface Stand {
  f: Feld; frei: Uint8Array; schutz: Uint8Array; grund: Grund | null;
  fern: (i: number) => number; schattig: (i: number) => boolean; global: (l: number) => number;
}

/**
 * Staub: kleine Reste in Hintergrund- oder Schattenfarbe, die frei im Hintergrund liegen (Rauschen, das das
 * kantenbewusste Fluten übersprungen hat). Reste, die an der Figur hängen, bleiben — die entmischt der nächste Schritt.
 */
function staubWeg({ f, frei, schutz, fern, schattig, global }: Stand, g: number) {
  const n = f.w * f.h, max = Math.max(3, Math.round(n * 0.0004)), gesehen = new Uint8Array(n);
  const blass = (l: number) => { const i = global(l); return fern(i) <= g * 4 || schattig(i); };
  for (let start = 0; start < n; start++) {
    if (frei[start] || gesehen[start] || schutz[start] || !blass(start)) continue;
    const stueck = [start], stapel = [start];
    let haengt = false;
    gesehen[start] = 1;
    while (stapel.length) {
      const l = stapel.pop()!, lx = l % f.w, ly = (l / f.w) | 0;
      for (let r = 0; r < 4; r++) {
        const nx = lx + (r === 0 ? -1 : r === 1 ? 1 : 0), ny = ly + (r === 2 ? -1 : r === 3 ? 1 : 0);
        if (nx < 0 || ny < 0 || nx >= f.w || ny >= f.h) continue;
        const m = ny * f.w + nx;
        if (frei[m] || gesehen[m]) continue;
        if (schutz[m] || !blass(m)) { haengt = true; continue; }
        gesehen[m] = 1; stueck.push(m); stapel.push(m);
      }
    }
    if (!haengt && stueck.length <= max) for (const l of stueck) frei[l] = 1;
  }
}

/**
 * Kanten entmischen: Pixel in den äußeren `band` Reihen der Figur, die zwischen Hintergrund B und einem weiter
 * innen liegenden Nachbarn F liegen (C ≈ α·F + (1−α)·B), bekommen die Farbe F und α als Deckkraft.
 * Unberührt bleiben Pixel, die einem inneren Nachbarn gleichen (echte Fläche), und solche ohne inneren Nachbarn
 * (dünne Linien).
 */
function entmischen(b: Rgba, { f, frei, schutz, grund, global }: Stand, band: number) {
  if (!grund || band < 1) return;
  const d = b.d, n = f.w * f.h, tiefe = new Uint8Array(n);
  let reihe: number[] = [];
  for (let l = 0; l < n; l++) {
    if (frei[l]) continue;
    const lx = l % f.w, ly = (l / f.w) | 0;
    if ((lx > 0 && frei[l - 1]) || (lx < f.w - 1 && frei[l + 1]) || (ly > 0 && frei[l - f.w]) || (ly < f.h - 1 && frei[l + f.w])) { tiefe[l] = 1; reihe.push(l); }
  }
  const alle = [...reihe];
  for (let t = 2; t <= band; t++) {
    const naechste: number[] = [];
    for (const l of reihe) {
      const lx = l % f.w, ly = (l / f.w) | 0;
      for (let r = 0; r < 4; r++) {
        const nx = lx + (r === 0 ? -1 : r === 1 ? 1 : 0), ny = ly + (r === 2 ? -1 : r === 3 ? 1 : 0);
        if (nx < 0 || ny < 0 || nx >= f.w || ny >= f.h) continue;
        const m = ny * f.w + nx;
        if (!frei[m] && !tiefe[m]) { tiefe[m] = t; naechste.push(m); }
      }
    }
    alle.push(...naechste);
    reihe = naechste;
  }
  const B = [0, 0, 0], gleich = grenze(8), rest = grenze(14), kontrast = grenze(30);
  const neu: number[] = []; // je Treffer: Versatz, r, g, b, α
  for (const l of alle) {
    if (schutz[l]) continue;
    const p = global(l) * 4, lx = l % f.w, ly = (l / f.w) | 0, t = tiefe[l];
    grund.bei(f.x + lx, f.y + ly, d[p], d[p + 1], d[p + 2], B);
    const c0 = d[p] - B[0], c1 = d[p + 1] - B[1], c2 = d[p + 2] - B[2];
    let best = -1, bestVV = 0, bestA = 1, flaeche = false;
    for (let dy = -1; dy <= 1 && !flaeche; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = lx + dx, ny = ly + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= f.w || ny >= f.h) continue;
      const m = ny * f.w + nx;
      if (frei[m] || (tiefe[m] && tiefe[m] <= t)) continue;
      const pm = global(m) * 4;
      if (schritt(d, p, pm) <= gleich) { flaeche = true; break; }
      const v0 = d[pm] - B[0], v1 = d[pm + 1] - B[1], v2 = d[pm + 2] - B[2], vv = 2 * v0 * v0 + 4 * v1 * v1 + 3 * v2 * v2;
      if (vv < kontrast) continue;
      const a = Math.max(0, (2 * c0 * v0 + 4 * c1 * v1 + 3 * c2 * v2) / vv);
      const r0 = c0 - a * v0, r1 = c1 - a * v1, r2 = c2 - a * v2;
      if (2 * r0 * r0 + 4 * r1 * r1 + 3 * r2 * r2 > rest) continue;
      if (vv > bestVV) { bestVV = vv; best = pm; bestA = a; }
    }
    if (flaeche || best < 0 || bestA >= 0.96) continue;
    neu.push(p, d[best], d[best + 1], d[best + 2], Math.round(255 * bestA));
  }
  for (let k = 0; k < neu.length; k += 5) { const p = neu[k]; d[p] = neu[k + 1]; d[p + 1] = neu[k + 2]; d[p + 2] = neu[k + 3]; d[p + 3] = Math.min(d[p + 3], neu[k + 4]); }
}

// ---- Felder automatisch finden

/**
 * Figuren in einem freigestellten Bild: zusammenhängende deckende Flächen (8er-Nachbarn), nahe Teile (Hut, Funke)
 * werden zusammengelegt, sehr kleine fallen weg. Geordnet zeilenweise von oben links; `zeile` zählt die Zeilen.
 * Leer (kein Fund) oder null (zu viele Stücke — das Bild ist kein Sprite-Sheet).
 */
export function felderFinden(b: Rgba, schwelle = 128): Feld[] | null {
  const { d, w, h } = b, n = w * h, marke = new Int32Array(n);
  const boxen: { x0: number; y0: number; x1: number; y1: number; n: number }[] = [];
  const stapel: number[] = [];
  for (let start = 0; start < n; start++) {
    if (marke[start] || d[start * 4 + 3] < schwelle) continue;
    const box = { x0: w, y0: h, x1: -1, y1: -1, n: 0 }, nr = boxen.length + 1;
    marke[start] = nr; stapel.push(start);
    while (stapel.length) {
      const i = stapel.pop()!, x = i % w, y = (i / w) | 0;
      box.n++;
      if (x < box.x0) box.x0 = x; if (x > box.x1) box.x1 = x; if (y < box.y0) box.y0 = y; if (y > box.y1) box.y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const m = ny * w + nx;
        if (!marke[m] && d[m * 4 + 3] >= schwelle) { marke[m] = nr; stapel.push(m); }
      }
    }
    boxen.push(box);
    if (boxen.length > 4000) return null;
  }
  // nahe Stücke zusammenlegen (Abstand der Rahmen höchstens ~1,2 % der längeren Seite)
  const nah = Math.max(2, Math.round(Math.max(w, h) * 0.012));
  let liste = boxen;
  for (let geaendert = true; geaendert;) {
    geaendert = false;
    const neu: typeof boxen = [];
    for (const a of liste) {
      const z = neu.find(c => a.x0 <= c.x1 + nah && a.x1 >= c.x0 - nah && a.y0 <= c.y1 + nah && a.y1 >= c.y0 - nah);
      if (z) { z.x0 = Math.min(z.x0, a.x0); z.y0 = Math.min(z.y0, a.y0); z.x1 = Math.max(z.x1, a.x1); z.y1 = Math.max(z.y1, a.y1); z.n += a.n; geaendert = true; }
      else neu.push({ ...a });
    }
    liste = neu;
  }
  // Krümel weg: deutlich kleiner als die größte Figur
  const gross = Math.max(0, ...liste.map(c => c.n));
  liste = liste.filter(c => c.n >= Math.max(4, gross * 0.02));
  if (!liste.length) return [];
  // Zeilen: von oben; ein Stück gehört zur Zeile, wenn seine Mitte in deren Höhe liegt
  liste.sort((a, c) => a.y0 - c.y0);
  const zeilen: (typeof boxen)[] = [];
  for (const c of liste) {
    const mitte = (c.y0 + c.y1) / 2;
    const z = zeilen.find(r => { const y0 = Math.min(...r.map(e => e.y0)), y1 = Math.max(...r.map(e => e.y1)); return mitte >= y0 && mitte <= y1; });
    if (z) z.push(c); else zeilen.push([c]);
  }
  return zeilen.flatMap((r, k) => r.sort((a, c) => a.x0 - c.x0).map(c => ({ x: c.x0, y: c.y0, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1, zeile: k })));
}

// ---- Zerschneiden und Skalieren

export function ausschneidenRgba(b: Rgba, x: number, y: number, w: number, h: number): Rgba {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) d.set(b.d.subarray(((y + j) * b.w + x) * 4, ((y + j) * b.w + x + w) * 4), j * w * 4);
  return { d, w, h };
}

/** auf nw × nh bringen: »mittel« mittelt die Fläche (deckkraftgewichtet), »naechster« nimmt die Mitte */
export function skalierenRgba(b: Rgba, nw: number, nh: number, art: "mittel" | "naechster"): Rgba {
  if (nw === b.w && nh === b.h) return { d: new Uint8ClampedArray(b.d), w: nw, h: nh };
  const d = new Uint8ClampedArray(nw * nh * 4);
  const fx = b.w / nw, fy = b.h / nh;
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const o = (y * nw + x) * 4;
    if (art === "naechster" || (fx <= 1 && fy <= 1)) {
      const p = (Math.min(b.h - 1, Math.floor((y + 0.5) * fy)) * b.w + Math.min(b.w - 1, Math.floor((x + 0.5) * fx))) * 4;
      d[o] = b.d[p]; d[o + 1] = b.d[p + 1]; d[o + 2] = b.d[p + 2]; d[o + 3] = b.d[p + 3];
      continue;
    }
    const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx)), y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    let r = 0, g = 0, bl = 0, a = 0, n = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const p = (j * b.w + i) * 4, al = b.d[p + 3];
      r += b.d[p] * al; g += b.d[p + 1] * al; bl += b.d[p + 2] * al; a += al; n++;
    }
    if (a) { d[o] = r / a; d[o + 1] = g / a; d[o + 2] = bl / a; }
    d[o + 3] = a / n;
  }
  return { d, w: nw, h: nh };
}

/**
 * Palettenwerte auf nw × nh verkleinern: je Zielpixel der häufigste Wert seiner Fläche. Durchsichtig wird es,
 * wenn weniger als die Hälfte der Fläche belegt ist. Beim Vergrößern: nächster Pixel.
 */
export function skalierenHaeufig(z: Uint8Array, w: number, h: number, nw: number, nh: number): Uint8Array {
  if (nw === w && nh === h) return z.slice();
  const aus = new Uint8Array(nw * nh), fx = w / nw, fy = h / nh, zahl = new Uint32Array(256);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    if (fx <= 1 && fy <= 1) { aus[y * nw + x] = z[Math.min(h - 1, Math.floor((y + 0.5) * fy)) * w + Math.min(w - 1, Math.floor((x + 0.5) * fx))]; continue; }
    const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx)), y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    let best = 0, belegt = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const v = z[j * w + i];
      if (!v) continue;
      belegt++;
      if (++zahl[v] > zahl[best] || !best) best = v;
    }
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) zahl[z[j * w + i]] = 0;
    if (belegt * 2 >= (x1 - x0) * (y1 - y0)) aus[y * nw + x] = best;
  }
  return aus;
}

// ---- Farben reduzieren

/** deckende Pixel aller Bilder als RGB-Folge (bei sehr vielen Pixeln nur eine gleichmäßige Stichprobe) */
function stichprobe(bilder: Rgba[], schwelle: number, max: number): Uint8Array {
  let n = 0;
  for (const b of bilder) for (let i = 3; i < b.d.length; i += 4) if (b.d[i] >= schwelle) n++;
  const takt = Math.max(1, Math.ceil(n / max)), aus = new Uint8Array(Math.ceil(n / takt) * 3);
  let k = 0, z = 0;
  for (const b of bilder) for (let i = 0; i < b.d.length; i += 4) {
    if (b.d[i + 3] < schwelle) continue;
    if (z++ % takt) continue;
    aus[k++] = b.d[i]; aus[k++] = b.d[i + 1]; aus[k++] = b.d[i + 2];
  }
  return aus.subarray(0, k);
}

/** Median-Cut: die Box mit der größten Spanne × Anzahl wird am Median ihres breitesten Kanals geteilt */
export function medianCut(px: Uint8Array, max: number): Rgb[] {
  const n = px.length / 3;
  if (!n) return [];
  const alle = new Int32Array(n);
  for (let i = 0; i < n; i++) alle[i] = i;
  const kasten = (idx: Int32Array) => {
    const mn = [255, 255, 255], mx = [0, 0, 0];
    for (const i of idx) for (let c = 0; c < 3; c++) { const v = px[i * 3 + c]; if (v < mn[c]) mn[c] = v; if (v > mx[c]) mx[c] = v; }
    const sp = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], kanal = sp.indexOf(Math.max(...sp));
    return { idx, kanal, wert: sp[kanal] * idx.length };
  };
  const kaesten = [kasten(alle)];
  while (kaesten.length < max) {
    let best = -1;
    for (let k = 0; k < kaesten.length; k++) if (kaesten[k].idx.length > 1 && kaesten[k].wert > 0 && (best < 0 || kaesten[k].wert > kaesten[best].wert)) best = k;
    if (best < 0) break;
    const { idx, kanal } = kaesten[best];
    const sortiert = Int32Array.from(idx).sort((a, b) => px[a * 3 + kanal] - px[b * 3 + kanal]);
    const m = sortiert.length >> 1;
    kaesten.splice(best, 1, kasten(sortiert.subarray(0, m)), kasten(sortiert.subarray(m)));
  }
  return kaesten.map(({ idx }) => {
    let r = 0, g = 0, b = 0;
    for (const i of idx) { r += px[i * 3]; g += px[i * 3 + 1]; b += px[i * 3 + 2]; }
    return [r / idx.length, g / idx.length, b / idx.length] as Rgb;
  });
}

function naechste(pal: Rgb[], r: number, g: number, b: number): number {
  let best = 0, bd = Infinity;
  for (let k = 0; k < pal.length; k++) { const d = abstand(r, g, b, pal[k]); if (d < bd) { bd = d; best = k; } }
  return best;
}

/** k-Means (Lloyd) ab Startfarben; leere Gruppen behalten ihre Farbe */
export function kMeans(px: Uint8Array, start: Rgb[], runden = 6): Rgb[] {
  const pal = start.map(c => [...c] as Rgb), n = px.length / 3;
  for (let r = 0; r < runden; r++) {
    const summe = new Float64Array(pal.length * 4);
    for (let i = 0; i < n; i++) {
      const k = naechste(pal, px[i * 3], px[i * 3 + 1], px[i * 3 + 2]);
      summe[k * 4] += px[i * 3]; summe[k * 4 + 1] += px[i * 3 + 1]; summe[k * 4 + 2] += px[i * 3 + 2]; summe[k * 4 + 3]++;
    }
    for (let k = 0; k < pal.length; k++) if (summe[k * 4 + 3]) pal[k] = [summe[k * 4] / summe[k * 4 + 3], summe[k * 4 + 1] / summe[k * 4 + 3], summe[k * 4 + 2] / summe[k * 4 + 3]];
  }
  return pal.map(c => c.map(Math.round) as Rgb);
}

/** gemeinsame Palette (höchstens `max` Farben) für alle Bilder; wenige Farben bleiben exakt */
export function farbenReduzieren(bilder: Rgba[], max: number, schwelle = 128): Rgb[] {
  const genau = new Map<number, Rgb>();
  for (const b of bilder) {
    for (let i = 0; i < b.d.length && genau.size <= max; i += 4) {
      if (b.d[i + 3] < schwelle) continue;
      const k = (b.d[i] << 16) | (b.d[i + 1] << 8) | b.d[i + 2];
      if (!genau.has(k)) genau.set(k, [b.d[i], b.d[i + 1], b.d[i + 2]]);
    }
    if (genau.size > max) break;
  }
  if (genau.size <= max) return [...genau.values()];
  const px = stichprobe(bilder, schwelle, max > 64 ? 24000 : 40000);
  return kMeans(px, medianCut(px, max));
}

/** 4×4-Bayer-Schwellen (0…15) */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/**
 * Pixel auf die Palette setzen (Wert 1…n, 0 = durchsichtig). Floyd-Steinberg verteilt den Fehler nur auf deckende
 * Nachbarn; Bayer verschiebt jedes Pixel nach einem festen 4×4-Muster — dasselbe in jedem Bild einer Animation.
 */
export function aufPaletteSetzen(b: Rgba, pal: Rgb[], dither: "aus" | "floyd" | "bayer", schwelle = 128): Uint8Array {
  const n = b.w * b.h, z = new Uint8Array(n);
  // Merkliste: 6 Bit je Kanal → Palettenwert
  const merk = new Int16Array(1 << 18).fill(-1);
  const finde = (r: number, g: number, bl: number) => {
    const k = ((r >> 2) << 12) | ((g >> 2) << 6) | (bl >> 2);
    if (merk[k] < 0) merk[k] = naechste(pal, r, g, bl);
    return merk[k];
  };
  if (dither === "aus" || !pal.length) {
    for (let i = 0; i < n; i++) if (b.d[i * 4 + 3] >= schwelle && pal.length) z[i] = finde(b.d[i * 4], b.d[i * 4 + 1], b.d[i * 4 + 2]) + 1;
    return z;
  }
  if (dither === "bayer") {
    // Ausschlag: ungefähr der Abstand benachbarter Palettenfarben (je mehr Farben, desto feiner)
    const weite = Math.max(12, Math.min(96, 190 / Math.cbrt(pal.length)));
    const klemm = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
      const i = y * b.w + x;
      if (b.d[i * 4 + 3] < schwelle) continue;
      const t = ((BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5) * weite;
      z[i] = finde(klemm(b.d[i * 4] + t), klemm(b.d[i * 4 + 1] + t), klemm(b.d[i * 4 + 2] + t)) + 1;
    }
    return z;
  }
  const f = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { f[i * 3] = b.d[i * 4]; f[i * 3 + 1] = b.d[i * 4 + 1]; f[i * 3 + 2] = b.d[i * 4 + 2]; }
  const deckt = (i: number) => b.d[i * 4 + 3] >= schwelle;
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const i = y * b.w + x;
    if (!deckt(i)) continue;
    const r = Math.max(0, Math.min(255, f[i * 3])), g = Math.max(0, Math.min(255, f[i * 3 + 1])), bl = Math.max(0, Math.min(255, f[i * 3 + 2]));
    const k = finde(r, g, bl);
    z[i] = k + 1;
    const er = r - pal[k][0], eg = g - pal[k][1], eb = bl - pal[k][2];
    const gib = (dx: number, dy: number, a: number) => {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || xx >= b.w || yy >= b.h) return;
      const j = yy * b.w + xx;
      if (!deckt(j)) return;
      f[j * 3] += er * a; f[j * 3 + 1] += eg * a; f[j * 3 + 2] += eb * a;
    };
    gib(1, 0, 7 / 16); gib(-1, 1, 3 / 16); gib(0, 1, 5 / 16); gib(1, 1, 1 / 16);
  }
  return z;
}

const helligkeit = ([r, g, b]: Rgb) => 0.3 * r + 0.59 * g + 0.11 * b;

// ---- alles zusammen

export interface ImportErgebnis {
  projekt: Projekt; felder: number; leer: number;
  /** die benutzten Felder im Original (für die Vorschau; bei »auto« die gefundenen Figuren) */
  rahmen: Feld[];
  /** Größe des größten Feldes im Original */
  feld: [number, number];
}

export function importBauen(q: Rgba, o: ImportOptionen): ImportErgebnis {
  const auto = o.felderArt === "auto";
  // Figuren suchen: das ganze Bild in einem Stück freistellen (es gibt ja noch kein Raster)
  const frei = hintergrundEntfernen(q, auto ? { ...o, jeFeld: false, spalten: 1, zeilen: 1 } : o);
  const zw = Math.max(1, Math.min(MAX_SEITE, o.zielW)), zh = Math.max(1, Math.min(MAX_SEITE, o.zielH));
  const gefunden = auto ? felderFinden(frei, o.alphaSchwelle) : null;
  const rahmen = gefunden?.length ? gefunden : felder(q.w, q.h, auto ? 1 : Math.max(1, o.spalten), auto ? 1 : Math.max(1, o.zeilen));
  const frei2 = gefunden?.length ? rahmen : null; // frei platzierte Figuren: gemeinsamer Maßstab, Füße auf einer Linie
  const boxW = Math.max(1, ...rahmen.map(f => f.w)), boxH = Math.max(1, ...rahmen.map(f => f.h));
  const mass = frei2 ? Math.min(1, zw / boxW, zh / boxH) : 1, boden = Math.round((zh + boxH * mass) / 2);
  /** wohin ein Feld in der Zelle kommt: [x, y, Breite, Höhe] */
  const lage = (f: Feld): [number, number, number, number] => {
    if (!frei2) return [0, 0, zw, zh];
    const w = Math.max(1, Math.min(zw, Math.round(f.w * mass))), h = Math.max(1, Math.min(zh, Math.round(f.h * mass)));
    return [Math.round((zw - w) / 2), Math.max(0, Math.min(zh - h, boden - h)), w, h];
  };
  const roh = rahmen.map(f => ({ f, bild: ausschneidenRgba(frei, f.x, f.y, f.w, f.h) }));
  const anzahl = Math.max(2, Math.min(255, o.farben));
  const fest = o.palette?.length ? o.palette.map(hexZuRgb) : null;
  const haeufig = o.skalierung === "haeufig";
  // mit Dithering direkt gegen die feste Palette (sonst gäbe es nichts zu mischen)
  const dither = haeufig ? "aus" : o.dither, direkt = !!fest && dither !== "aus";

  let reduziert: Rgb[], zellen: { zeile: number; z: Uint8Array }[];
  if (haeufig) {
    // erst Farben reduzieren (am Original), dann je Zielpixel die häufigste Farbe
    reduziert = farbenReduzieren(roh.map(r => r.bild), anzahl, o.alphaSchwelle);
    zellen = roh.map(({ f, bild }) => {
      const [x, y, w, h] = lage(f), klein = skalierenHaeufig(aufPaletteSetzen(bild, reduziert, "aus", o.alphaSchwelle), bild.w, bild.h, w, h);
      if (!frei2) return { zeile: f.zeile, z: klein };
      const z = new Uint8Array(zw * zh);
      for (let j = 0; j < h; j++) z.set(klein.subarray(j * w, (j + 1) * w), (y + j) * zw + x);
      return { zeile: f.zeile, z };
    });
  } else {
    const art = o.skalierung === "naechster" ? "naechster" : "mittel";
    const bilder = roh.map(({ f, bild }) => {
      const [x, y, w, h] = lage(f), klein = skalierenRgba(bild, w, h, art);
      if (!frei2) return { zeile: f.zeile, bild: klein };
      const d = new Uint8ClampedArray(zw * zh * 4);
      for (let j = 0; j < h; j++) d.set(klein.d.subarray(j * w * 4, (j + 1) * w * 4), ((y + j) * zw + x) * 4);
      return { zeile: f.zeile, bild: { d, w: zw, h: zh } as Rgba };
    });
    reduziert = direkt ? fest! : farbenReduzieren(bilder.map(b => b.bild), anzahl, o.alphaSchwelle);
    zellen = bilder.map(b => ({ zeile: b.zeile, z: aufPaletteSetzen(b.bild, reduziert, dither, o.alphaSchwelle) }));
  }
  const genommen = (o.leereWeg ? zellen.filter(c => c.z.some(v => v)) : zellen).slice(0, MAX_BILDER);
  const bilder = genommen.length ? genommen : zellen.slice(0, 1);

  // erst reduzieren, dann (falls gewählt) die reduzierten Farben auf die feste Palette abbilden
  let palette: string[], abb: number[] | null = null;
  if (fest) {
    palette = [...o.palette!];
    if (!direkt) abb = reduziert.map(c => naechste(fest, c[0], c[1], c[2]) + 1);
  } else {
    // nach Helligkeit ordnen; die Pixelwerte ziehen mit
    const folge = reduziert.map((c, k) => ({ c, k })).sort((a, b) => helligkeit(a.c) - helligkeit(b.c));
    abb = Array<number>(reduziert.length);
    folge.forEach(({ k }, neu) => { abb![k] = neu + 1; });
    palette = folge.map(({ c }) => rgbZuHex(c[0], c[1], c[2]));
    if (!palette.length) palette = ["#000000"];
  }

  const p = neuesProjekt(zw, zh, palette), id = p.ebenen[0].id;
  p.zellen[id] = bilder.map(({ z }) => {
    if (abb) for (let i = 0; i < z.length; i++) if (z[i]) z[i] = abb[z[i] - 1];
    return z;
  });
  p.bilder = bilder.map(() => ({ dauer: Math.max(20, o.dauer) }));
  const zeilen = Math.max(0, ...bilder.map(c => c.zeile)) + 1;
  if (zeilen > 1) {
    for (let r = 0; r < zeilen; r++) {
      const ks = bilder.map((f, k) => (f.zeile === r ? k : -1)).filter(k => k >= 0);
      if (ks.length) p.tags.push({ name: (o.tags[r]?.trim() || `zeile ${r + 1}`).slice(0, 30), von: ks[0], bis: ks[ks.length - 1] });
    }
  }
  return { projekt: p, felder: zellen.length, leer: zellen.length - genommen.length, rahmen, feld: [boxW, boxH] };
}
