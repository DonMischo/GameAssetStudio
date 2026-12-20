/**
 * Pixel-Studio: Abtönen mit Farbtonverschiebung und farbiger Umriss (»Selout«). Dunkler heißt nicht »mit Schwarz
 * mischen«: der Farbton wandert Richtung Blau/Violett, heller Richtung Gelb — gewählt wird die nächste passende
 * Farbe der Palette, die wirklich dunkler bzw. heller ist.
 */
import { hexZuRgb } from "./dokument";
import { hslZuRgb, rgbZuHsl } from "./modifier";

type Rgb = [number, number, number];
const hell = ([r, g, b]: Rgb) => 0.299 * r + 0.587 * g + 0.114 * b;
const abstand = (a: Rgb, b: Rgb) => 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2;

/** Zielfarbe eine Stufe dunkler (−1) oder heller (+1), mit Farbtonverschiebung */
function ziel(c: Rgb, richtung: 1 | -1): Rgb {
  const [h, s, l] = rgbZuHsl(...c);
  const zu = richtung < 0 ? 250 : 55, d = ((zu - h + 540) % 360) - 180;
  return hslZuRgb(h + Math.sign(d) * Math.min(Math.abs(d), 15), Math.max(0, Math.min(1, s + (richtung < 0 ? 0.05 : -0.04))), Math.max(0, Math.min(1, l + richtung * 0.15)));
}

/** je Palettenwert (Index 1…n) der Wert eine Stufe dunkler/heller; ohne passende Farbe bleibt er (0 bleibt 0) */
export function abtoenTabelle(palette: string[], richtung: 1 | -1): Uint8Array {
  const pal = palette.map(hexZuRgb), t = new Uint8Array(palette.length + 1);
  for (let v = 1; v <= pal.length; v++) {
    const c = pal[v - 1], z = ziel(c, richtung), hc = hell(c);
    let best = v, bd = Infinity;
    pal.forEach((d, k) => {
      if (richtung < 0 ? hell(d) >= hc - 4 : hell(d) <= hc + 4) return;
      const a = abstand(d, z);
      if (a < bd) { bd = a; best = k + 1; }
    });
    t[v] = best;
  }
  return t;
}

/**
 * Farbiger Umriss außen: durchsichtige Pixel neben der Figur bekommen die Farbe ihres Nachbarn, `stufen` mal
 * abgedunkelt. `ecken` nimmt auch schräge Nachbarn dazu.
 */
export function farbUmriss(z: Uint8Array, w: number, h: number, palette: string[], stufen = 2, ecken = false): Uint8Array {
  const t = abtoenTabelle(palette, -1), aus = z.slice();
  const nb = ecken ? [[0, -1], [-1, 0], [1, 0], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] : [[0, -1], [-1, 0], [1, 0], [0, 1]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (z[y * w + x]) continue;
    // häufigste Nachbarfarbe
    const zahl = new Map<number, number>();
    for (const [dx, dy] of nb) {
      const nx = x + dx, ny = y + dy, v = nx >= 0 && ny >= 0 && nx < w && ny < h ? z[ny * w + nx] : 0;
      if (v) zahl.set(v, (zahl.get(v) ?? 0) + 1);
    }
    if (!zahl.size) continue;
    let v = [...zahl].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    for (let k = 0; k < stufen; k++) v = t[v];
    aus[y * w + x] = v;
  }
  return aus;
}

/** Rand innen abdunkeln: Pixel der Figur, die an Durchsichtiges grenzen, werden eine Stufe dunkler */
export function randAbdunkeln(z: Uint8Array, w: number, h: number, palette: string[]): Uint8Array {
  const t = abtoenTabelle(palette, -1), aus = z.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (z[i] && (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !z[i - 1] || !z[i + 1] || !z[i - w] || !z[i + w])) aus[i] = t[z[i]];
  }
  return aus;
}
