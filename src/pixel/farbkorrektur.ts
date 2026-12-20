/**
 * Pixel-Studio: Farbkorrektur wie in IrfanView (Bild → Farben anpassen). Weil das Bild aus Palettenfarben besteht,
 * wird jede Farbe der Palette umgerechnet — so ändern sich alle Pixel in allen Ebenen und Bildern auf einmal.
 * Reihenfolge: Farbbalance (R, G, B) → Helligkeit → Kontrast → Gamma → Sättigung/Farbton → Graustufen → Negativ.
 */
export interface Korrektur {
  /** −255…255, wird addiert */
  helligkeit: number;
  /** −100…100: −100 = alles Mittelgrau, 100 = doppelt so steil */
  kontrast: number;
  /** 0,1…5; 1 = unverändert, größer = heller in den Mitteltönen */
  gamma: number;
  /** −100…100 (Prozent): −100 = grau */
  saettigung: number;
  /** −180…180 Grad */
  farbton: number;
  rot: number; gruen: number; blau: number;
  graustufen: boolean; negativ: boolean;
}

export const NEUTRAL: Korrektur = { helligkeit: 0, kontrast: 0, gamma: 1, saettigung: 0, farbton: 0, rot: 0, gruen: 0, blau: 0, graustufen: false, negativ: false };

export const istNeutral = (k: Korrektur) => (Object.keys(NEUTRAL) as (keyof Korrektur)[]).every(n => k[n] === NEUTRAL[n]);

const klemm = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const hex2 = (v: number) => klemm(v).toString(16).padStart(2, "0");

function zuHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
function ausHsl(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

export function korrigiere(hex: string, k: Korrektur): string {
  let r = parseInt(hex.slice(1, 3), 16) + k.rot + k.helligkeit;
  let g = parseInt(hex.slice(3, 5), 16) + k.gruen + k.helligkeit;
  let b = parseInt(hex.slice(5, 7), 16) + k.blau + k.helligkeit;
  const f = Math.pow((100 + k.kontrast) / 100, 2);
  [r, g, b] = [r, g, b].map(v => klemm((v - 128) * f + 128));
  if (k.gamma !== 1) [r, g, b] = [r, g, b].map(v => 255 * Math.pow(v / 255, 1 / k.gamma));
  if (k.saettigung || k.farbton) {
    const [h, s, l] = zuHsl(r, g, b);
    [r, g, b] = ausHsl((h + k.farbton + 360) % 360, Math.max(0, Math.min(1, s * (1 + k.saettigung / 100))), l);
  }
  if (k.graustufen) r = g = b = 0.299 * r + 0.587 * g + 0.114 * b;
  if (k.negativ) [r, g, b] = [255 - r, 255 - g, 255 - b];
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
}

export const korrigierePalette = (palette: string[], k: Korrektur) => palette.map(c => korrigiere(c, k));
