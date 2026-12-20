/**
 * Pixel-Studio: Pixel-Prüfung. Sucht im zusammengesetzten Bild (Palettenwerte, 0 = durchsichtig) nach typischen
 * Anfängerfehlern und meldet sie als Hinweise mit den betroffenen Pixeln. Es sind Faustregeln: ein Glanzlicht ist ein
 * gewolltes Einzelpixel, ein Gürtel ein gewolltes Band — die Prüfung zeigt nur, wo man hinschauen sollte.
 */
import { hexZuRgb } from "./dokument";
import { tr } from "@/i18n";

export type BefundArt = "waisen" | "treppen" | "banding" | "kissen" | "aehnlich";
export interface Befund { art: BefundArt; titel: string; text: string; pixel: number[] }

const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const;

export function pruefen(z: Uint8Array, w: number, h: number, palette: string[]): Befund[] {
  const aus: Befund[] = [];
  const dazu = (art: BefundArt, titel: string, text: string, pixel: Iterable<number>) => {
    const px = [...new Set(pixel)];
    if (px.length) aus.push({ art, titel, text, pixel: px });
  };
  dazu("waisen", tr("Einzelne Pixel"), tr("Pixel ohne Nachbarn in derselben Farbe wirken wie Rauschen. Gewollte Glanzlichter dürfen bleiben, sonst entfernen oder an eine Fläche anschließen."), waisen(z, w, h));
  dazu("treppen", tr("Unruhige Treppen (Jaggies)"), tr("Die Stufen einer Linie wechseln ihre Länge sprunghaft (z. B. 1-2-1-3). Gerade Linien haben gleich lange Stufen (2-2-2 oder 2-1-2-1), Kurven werden gleichmäßig länger oder kürzer (3-2-1)."), treppen(z, w, h));
  dazu("banding", tr("Farbbänder (Banding)"), tr("Eine Farbe liegt als 1 Pixel breites Band genau zwischen zwei anderen und folgt deren Kante. Das betont die Pixelstufen; die Übergänge versetzen oder das Band unterbrechen."), banding(z, w, h));
  dazu("kissen", tr("Kissen-Schattierung"), tr("Die Schattierung folgt dem Umriss: hell in der Mitte, zu allen Rändern dunkler. So wirkt die Figur aufgeblasen. Besser eine Lichtquelle wählen (z. B. oben links) und nur die abgewandte Seite abdunkeln."), kissen(z, w, h, palette));
  const ae = aehnlich(z, palette);
  if (ae.paare.length) dazu("aehnlich", tr("Sehr ähnliche Farben"), tr("Kaum zu unterscheiden: {0}. Eine davon reicht meist — weniger Farben wirken klarer.", ae.paare.map(([a, b]) => `${palette[a - 1]} und ${palette[b - 1]}`).join(", ")), ae.pixel);
  return aus;
}

/** Pixel ohne gleichfarbigen 8er-Nachbarn (Schachbrett-Dither hat schräge Nachbarn und zählt nicht) */
function waisen(z: Uint8Array, w: number, h: number): number[] {
  const aus: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = z[y * w + x];
    if (!v) continue;
    if (!N8.some(([dx, dy]) => { const nx = x + dx, ny = y + dy; return nx >= 0 && ny >= 0 && nx < w && ny < h && z[ny * w + nx] === v; })) aus.push(y * w + x);
  }
  return aus;
}

/**
 * Treppen: Randpixel je Farbe zu waagrechten Stufen zusammenfassen, Stufen, die sich nur an einer Ecke berühren, zu
 * Ketten verbinden und in den Stufenlängen ein Hin und Her suchen (Spitze oder Senke mit mindestens 2 Unterschied).
 * Senkrechte Stufen prüft derselbe Weg auf dem gekippten Bild.
 */
function treppen(z: Uint8Array, w: number, h: number): number[] {
  const t = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[x * h + y] = z[y * w + x];
  return [...treppenWaagrecht(z, w, h), ...treppenWaagrecht(t, h, w).map(i => { const x = Math.floor(i / h), y = i % h; return y * w + x; })];
}

function treppenWaagrecht(z: Uint8Array, w: number, h: number): number[] {
  const rand = (x: number, y: number) => {
    const v = z[y * w + x];
    return v !== 0 && (x === 0 || y === 0 || x === w - 1 || y === h - 1 || z[y * w + x - 1] !== v || z[y * w + x + 1] !== v || z[(y - 1) * w + x] !== v || z[(y + 1) * w + x] !== v);
  };
  type Stufe = { y: number; x0: number; x1: number; v: number; dran?: boolean };
  const zeilen: Stufe[][] = [];
  for (let y = 0; y < h; y++) {
    const r: Stufe[] = [];
    for (let x = 0; x < w;) {
      if (!rand(x, y)) { x++; continue; }
      const v = z[y * w + x];
      let e = x;
      while (e + 1 < w && z[y * w + e + 1] === v && rand(e + 1, y)) e++;
      r.push({ y, x0: x, x1: e, v });
      x = e + 1;
    }
    zeilen.push(r);
  }
  const aus: number[] = [];
  for (let y = 0; y < h; y++) for (const s of zeilen[y]) {
    if (s.dran) continue;
    // Kette nach unten verfolgen, in beide Richtungen (rechts-unten und links-unten)
    for (const richtung of [1, -1]) {
      const kette: Stufe[] = [s];
      let a = s;
      for (let yy = y + 1; yy < h; yy++) {
        const b = zeilen[yy].find(n => n.v === a.v && (richtung > 0 ? n.x0 === a.x1 + 1 : n.x1 === a.x0 - 1));
        if (!b) break;
        kette.push(b); a = b;
      }
      if (kette.length < 3) continue;
      kette.forEach(k => { k.dran = true; });
      const l = kette.map(k => k.x1 - k.x0 + 1);
      for (let i = 1; i + 1 < l.length; i++) {
        const spitze = (l[i] > l[i - 1] && l[i] > l[i + 1]) || (l[i] < l[i - 1] && l[i] < l[i + 1]);
        if (spitze && Math.max(l[i - 1], l[i], l[i + 1]) - Math.min(l[i - 1], l[i], l[i + 1]) >= 2)
          for (const k of kette.slice(i - 1, i + 2)) for (let x = k.x0; x <= k.x1; x++) aus.push(k.y * w + x);
      }
    }
  }
  return aus;
}

/** Banding: eine Farbe als 1 Pixel breites Band zwischen zwei anderen (waagrecht oder senkrecht), wenn das für die meisten ihrer Pixel gilt */
function banding(z: Uint8Array, w: number, h: number): number[] {
  const band = new Map<number, number[]>(), anzahl = new Map<number, number>();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, v = z[i];
    if (!v) continue;
    anzahl.set(v, (anzahl.get(v) ?? 0) + 1);
    const zwischen = (a: number, c: number) => a !== 0 && c !== 0 && a !== v && c !== v && a !== c;
    if ((x > 0 && x < w - 1 && zwischen(z[i - 1], z[i + 1])) || (y > 0 && y < h - 1 && zwischen(z[i - w], z[i + w]))) {
      if (!band.has(v)) band.set(v, []);
      band.get(v)!.push(i);
    }
  }
  const aus: number[] = [];
  for (const [v, px] of band) if (px.length >= 6 && px.length >= 0.6 * anzahl.get(v)!) aus.push(...px);
  return aus;
}

const hell = ([r, g, b]: [number, number, number]) => 0.299 * r + 0.587 * g + 0.114 * b;

/**
 * Kissen: Abstand jedes Pixels zum Rand der Figur gegen seine Helligkeit. Wird es auf allen vier Seiten (links,
 * rechts, oben, unten vom Schwerpunkt) zur Mitte hin heller, folgt die Schattierung dem Umriss statt einem Licht.
 */
function kissen(z: Uint8Array, w: number, h: number, palette: string[]): number[] {
  const pal = palette.map(hexZuRgb), d = new Int32Array(w * h).fill(-1);
  let rand: number[] = [], n = 0, sx = 0, sy = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!z[i]) continue;
    n++; sx += x; sy += y;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !z[i - 1] || !z[i + 1] || !z[i - w] || !z[i + w]) { d[i] = 1; rand.push(i); }
  }
  if (n < 64) return [];
  for (let k = 2; rand.length; k++) {
    const neu: number[] = [];
    for (const i of rand) for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < w * h && z[j] && d[j] < 0 && Math.abs((j % w) - (i % w)) <= 1) { d[j] = k; neu.push(j); }
    rand = neu;
  }
  const cx = sx / n, cy = sy / n;
  const seiten: [number[], number[]][] = [[[], []], [[], []], [[], []], [[], []]];
  const innen = new Set<number>(), farben = new Set<number>();
  for (let i = 0; i < w * h; i++) {
    if (d[i] < 2) continue;
    const x = i % w, y = (i - x) / w, l = hell(pal[z[i] - 1] ?? [0, 0, 0]);
    innen.add(z[i]);
    for (const s of [x < cx ? 0 : 1, y < cy ? 2 : 3]) { seiten[s][0].push(d[i]); seiten[s][1].push(l); }
  }
  innen.forEach(v => farben.add(v));
  if (farben.size < 3 || seiten.some(([a]) => a.length < 8) || !seiten.every(([a, b]) => korrelation(a, b) > 0.5)) return [];
  const aus: number[] = [];
  for (let i = 0; i < w * h; i++) if (d[i] === 2) aus.push(i);
  return aus;
}

function korrelation(a: number[], b: number[]): number {
  const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
}

/** benutzte Farben, die kaum zu unterscheiden sind (gewichteter RGB-Abstand); markiert wird die seltenere */
function aehnlich(z: Uint8Array, palette: string[]): { paare: [number, number][]; pixel: number[] } {
  const zahl = new Map<number, number>();
  for (const v of z) if (v) zahl.set(v, (zahl.get(v) ?? 0) + 1);
  const benutzt = [...zahl.keys()].sort((a, b) => a - b), pal = palette.map(hexZuRgb), paare: [number, number][] = [], selten = new Set<number>();
  for (let i = 0; i < benutzt.length; i++) for (let j = i + 1; j < benutzt.length; j++) {
    const [r1, g1, b1] = pal[benutzt[i] - 1] ?? [0, 0, 0], [r2, g2, b2] = pal[benutzt[j] - 1] ?? [0, 0, 0];
    if (Math.sqrt(2 * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + 3 * (b1 - b2) ** 2) < 40) {
      paare.push([benutzt[i], benutzt[j]]);
      selten.add(zahl.get(benutzt[i])! <= zahl.get(benutzt[j])! ? benutzt[i] : benutzt[j]);
    }
  }
  const pixel: number[] = [];
  z.forEach((v, i) => { if (selten.has(v)) pixel.push(i); });
  return { paare, pixel };
}
