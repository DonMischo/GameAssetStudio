
import { tr } from "@/i18n";/**
 * Pixel-Studio: übliche Leinwandformate und Seitenverhältnisse. Pixelart ist meist klein (Figuren 16–64,
 * Szenen 160–480 breit); bis 512 je Seite geht es, darüber wird es eher gemaltes Bild als Pixelart.
 */
export interface Format { name: string; w: number; h: number; text?: string }

export const FORMAT_GRUPPEN: { titel: string; formate: Format[] }[] = [
  { titel: tr("Quadrat"), formate: [8, 16, 24, 32, 48, 64, 128, 256, 512].map(g => ({ name: `${g}×${g}`, w: g, h: g, text: g <= 64 ? tr("Figur, Icon, Kachel") : g <= 256 ? tr("großes Motiv, Karte") : tr("Hintergrund, groß") })) },
  {
    titel: tr("Bildschirm / Szene"), formate: [
      { name: "320×180", w: 320, h: 180, text: tr("16:9 · ×6 = Full HD") },
      { name: "384×216", w: 384, h: 216, text: tr("16:9 · ×5 = Full HD") },
      { name: "480×270", w: 480, h: 270, text: tr("16:9 · ×4 = Full HD") },
      { name: "320×240", w: 320, h: 240, text: tr("4:3 · klassische PC-Spiele") },
      { name: "180×320", w: 180, h: 320, text: tr("9:16 · Handy hochkant") },
    ],
  },
  {
    titel: tr("Konsolen"), formate: [
      { name: tr("Game Boy"), w: 160, h: 144, text: "160×144 · 10:9" },
      { name: "GBA", w: 240, h: 160, text: "240×160 · 3:2" },
      { name: "NES", w: 256, h: 240, text: "256×240" },
      { name: "SNES", w: 256, h: 224, text: "256×224 · 8:7" },
      { name: "DS", w: 256, h: 192, text: "256×192 · 4:3" },
      { name: "PICO-8", w: 128, h: 128, text: "128×128" },
    ],
  },
  {
    titel: tr("Kacheln und Figuren"), formate: [
      { name: tr("Figur 16×24"), w: 16, h: 24, text: tr("2:3 · kleine Spielfigur") },
      { name: tr("Figur 16×32"), w: 16, h: 32, text: tr("1:2 · schlanke Figur") },
      { name: tr("Figur 32×48"), w: 32, h: 48, text: tr("2:3 · große Figur") },
      { name: tr("Iso-Kachel 32×16"), w: 32, h: 16, text: tr("2:1 · isometrischer Boden") },
      { name: tr("Iso-Kachel 64×32"), w: 64, h: 32, text: tr("2:1 · isometrischer Boden") },
      { name: tr("Banner 128×32"), w: 128, h: 32, text: tr("4:1 · Schriftzug, Leiste") },
    ],
  },
];

/** Seitenverhältnisse zum Festhalten (r = Breite / Höhe) */
export const VERHAELTNISSE: { id: string; r: number | null }[] = [
  { id: "frei", r: null }, { id: "1:1", r: 1 }, { id: "4:3", r: 4 / 3 }, { id: "3:2", r: 3 / 2 }, { id: "16:9", r: 16 / 9 },
  { id: "2:1", r: 2 }, { id: "3:4", r: 3 / 4 }, { id: "2:3", r: 2 / 3 }, { id: "1:2", r: 1 / 2 }, { id: "9:16", r: 9 / 16 },
];

const ggt = (a: number, b: number): number => (b ? ggt(b, a % b) : a);
/** gekürztes Verhältnis, z. B. 320×180 → »16:9« */
export const verhaeltnis = (w: number, h: number) => { const g = ggt(w, h) || 1; return `${w / g}:${h / g}`; };

/** Breite oder Höhe ändern und, wenn ein Verhältnis festgehalten wird, die andere Seite mitziehen */
export function mitVerhaeltnis(w: number, h: number, geaendert: "w" | "h", r: number | null, max: number): [number, number] {
  const k = (v: number) => Math.max(1, Math.min(max, Math.round(v) || 1));
  if (!r) return [k(w), k(h)];
  if (geaendert === "w") { const nw = k(w), nh = k(nw / r); return [k(nh * r), nh]; }
  const nh = k(h), nw = k(nh * r);
  return [nw, k(nw / r)];
}
