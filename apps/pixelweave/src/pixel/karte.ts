/**
 * Pixel-Studio: Kachelkarte. Jedes Bild des Projekts ist eine Kachel (so groß wie die Leinwand); die Karte ist ein
 * Raster, in dem jedes Feld ein Bild zeigt. Gelände sind Tags mit genau 16 Bildern: Bild Nummer »Maske« zeigt die
 * Kachel, deren Nachbarn oben (1), rechts (2), unten (4) und links (8) dasselbe Gelände haben — beim Malen sucht
 * sich jedes Feld die passende Randkachel selbst aus (Auto-Tiling).
 */
import type { Projekt, Tag } from "./dokument";

export interface Karte {
  w: number;
  h: number;
  /** je Feld die Bildnummer (0…), -1 = leer; gilt, wenn kein Gelände gesetzt ist */
  felder: number[];
  /** je Feld der Name eines Gelände-Tags oder null; »~Name« = animierte Kachel (das Feld spielt den Tag ab) */
  gelaende: (string | null)[];
  /** je Feld die Lage der Kachel: 0–3 Vierteldrehungen, +4 = davor links/rechts gespiegelt */
  dreh?: number[];
}
export const MAX_KARTE = 64;
export const AUTO_BILDER = 16;

export const neueKarte = (w: number, h: number): Karte => ({ w, h, felder: Array(w * h).fill(-1), gelaende: Array(w * h).fill(null) });

/** Tags, die als Gelände taugen (genau 16 Bilder) */
export const gelaendeTags = (p: { tags: Tag[]; bilder: unknown[] }) => p.tags.filter(t => t.bis - t.von + 1 === AUTO_BILDER && t.bis < p.bilder.length);

/** gespeicherte Karte tolerant einlesen */
export function karteLesen(roh: unknown, bilder: number): Karte | undefined {
  const o = roh as Partial<Karte> | undefined;
  if (!o || typeof o.w !== "number" || typeof o.h !== "number") return undefined;
  const w = Math.max(1, Math.min(MAX_KARTE, o.w | 0)), h = Math.max(1, Math.min(MAX_KARTE, o.h | 0)), n = w * h;
  const felder = Array.from({ length: n }, (_, i) => { const v = o.felder?.[i]; return typeof v === "number" && v >= 0 && v < bilder ? v | 0 : -1; });
  const gelaende = Array.from({ length: n }, (_, i) => { const v = o.gelaende?.[i]; return typeof v === "string" ? v.slice(0, 31) : null; });
  // »~« vor dem Namen: ein Zeichen länger als ein Tag-Name
  const dreh = Array.from({ length: n }, (_, i) => { const v = o.dreh?.[i]; return typeof v === "number" ? v & 7 : 0; });
  return { w, h, felder, gelaende, ...(dreh.some(v => v) ? { dreh } : {}) };
}

/** Lage um 90° im Uhrzeigersinn weiter; nicht quadratische Kacheln nur um 180° */
export const lageDrehen = (d: number, quadratisch = true) => (d & 4) | ((d + (quadratisch ? 1 : 2)) & 3);
/** Lage links/rechts spiegeln (so, wie die Kachel gerade aussieht) */
export const lageSpiegeln = (d: number) => ((d & 4) ^ 4) | ((4 - (d & 3)) & 3);

export const karteKlonen = (k: Karte): Karte => ({ w: k.w, h: k.h, felder: [...k.felder], gelaende: [...k.gelaende], ...(k.dreh ? { dreh: [...k.dreh] } : {}) });

/** welches Bild eines Tags nach `ms` Millisekunden dran ist (nach den Dauern der Bilder, endlos) */
export function tagBild(t: Tag, bilder: { dauer: number }[], ms: number): number {
  const teil = bilder.slice(t.von, t.bis + 1), summe = teil.reduce((s, b) => s + b.dauer, 0);
  let rest = summe ? ms % summe : 0;
  for (let k = 0; k < teil.length; k++) { rest -= teil[k].dauer; if (rest < 0) return t.von + k; }
  return t.von;
}

/** Bild, das Feld i zeigt (Gelände und Animation aufgelöst), -1 = leer */
export function feldBild(k: Karte, tags: Tag[], i: number, bilder: { dauer: number }[] = [], ms = 0): number {
  const g = k.gelaende[i];
  if (g === null) return k.felder[i];
  if (g.startsWith("~")) {
    const a = tags.find(x => x.name === g.slice(1));
    return a ? tagBild(a, bilder, ms) : -1;
  }
  const t = tags.find(x => x.name === g && x.bis - x.von + 1 === AUTO_BILDER);
  if (!t) return -1;
  const x = i % k.w, y = (i - x) / k.w;
  const gleich = (nx: number, ny: number) => nx >= 0 && ny >= 0 && nx < k.w && ny < k.h && k.gelaende[ny * k.w + nx] === g;
  return t.von + (gleich(x, y - 1) ? 1 : 0) + (gleich(x + 1, y) ? 2 : 0) + (gleich(x, y + 1) ? 4 : 0) + (gleich(x - 1, y) ? 8 : 0);
}

export type Pinsel = { bild: number; dreh?: number } | { anim: string; dreh?: number } | { gelaende: string } | { leer: true };

export function setzeFeld(k: Karte, i: number, p: Pinsel) {
  if ("gelaende" in p) { k.gelaende[i] = p.gelaende; k.felder[i] = -1; }
  else if ("anim" in p) { k.gelaende[i] = `~${p.anim}`; k.felder[i] = -1; }
  else { k.gelaende[i] = null; k.felder[i] = "bild" in p ? p.bild : -1; }
  const d = "dreh" in p ? p.dreh ?? 0 : 0;
  if (d || k.dreh) (k.dreh ??= Array<number>(k.w * k.h).fill(0))[i] = d;
}

/** zusammenhängende Felder mit demselben Inhalt (Bild bzw. Gelände) füllen */
export function fuelleKarte(k: Karte, start: number, p: Pinsel) {
  const g0 = k.gelaende[start], f0 = k.felder[start], d0 = k.dreh?.[start] ?? 0;
  const gleich = (i: number) => k.gelaende[i] === g0 && (g0 !== null || k.felder[i] === f0) && (k.dreh?.[i] ?? 0) === d0;
  const besucht = new Uint8Array(k.w * k.h), stapel = [start];
  besucht[start] = 1;
  while (stapel.length) {
    const i = stapel.pop()!, x = i % k.w, y = (i - x) / k.w;
    setzeFeld(k, i, p);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const j = ny * k.w + nx;
      if (nx >= 0 && ny >= 0 && nx < k.w && ny < k.h && !besucht[j] && gleich(j)) { besucht[j] = 1; stapel.push(j); }
    }
  }
}

/** neue Größe, Inhalt bleibt oben links */
export function karteGroesse(k: Karte, w: number, h: number): Karte {
  const n = neueKarte(w, h);
  for (let y = 0; y < Math.min(h, k.h); y++) for (let x = 0; x < Math.min(w, k.w); x++) { n.felder[y * w + x] = k.felder[y * k.w + x]; n.gelaende[y * w + x] = k.gelaende[y * k.w + x]; if (k.dreh?.[y * k.w + x]) (n.dreh ??= Array<number>(w * h).fill(0))[y * w + x] = k.dreh[y * k.w + x]; }
  return n;
}

/** Bildnummern der Karte nachführen: `abb(alt)` → neue Nummer (-1 = Bild weg) */
export function karteBilder(p: Projekt, abb: (alt: number) => number) {
  if (p.karte) p.karte.felder = p.karte.felder.map(v => (v < 0 ? -1 : abb(v)));
}

/**
 * 16 Randkacheln aus einer Grundkachel: Kachel »Maske« bekommt an jeder Seite ohne gleichen Nachbarn (Bit nicht
 * gesetzt) einen 1 Pixel breiten Rand in der Farbe `rand` — dort, wo die Grundkachel belegt ist.
 */
export function randKacheln(z: Uint8Array, w: number, h: number, rand: number): Uint8Array[] {
  return Array.from({ length: AUTO_BILDER }, (_, m) => {
    const n = z.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!n[i]) continue;
      if ((!(m & 1) && y === 0) || (!(m & 2) && x === w - 1) || (!(m & 4) && y === h - 1) || (!(m & 8) && x === 0)) n[i] = rand;
    }
    return n;
  });
}
