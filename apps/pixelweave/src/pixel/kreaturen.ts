/**
 * Fabelwesen-Bögen: je Wesen public/pixel/kreaturen/<id>.png mit 8 Spalten × 5 Zeilen à 64 × 64.
 * Jede Zeile ist ein Ablauf aus genau acht Bildern, der nah am Ruhebild beginnt und endet,
 * damit sich die Abläufe ohne Sprung aneinanderreihen lassen:
 *
 *   0 ruhig     Schleife auf der Stelle
 *   1 bewegen   Schleife (gehen, fliegen, schwimmen)
 *   2 aktion    einmal
 *   3 ausruhen  einmal hinein, die letzten beiden Bilder wechseln beim Verweilen, rückwärts heraus
 *               (nur mit Kreatur.ruht, sonst leer)
 *   4 bewegen2  Schleife: zweite Bewegung, fliegen oder rennen (nur mit Kreatur.zweit, sonst leer)
 *
 * Gebaut von scripts/ruhesafari/kreaturen_ablauf.py (aus KI-Tilesheets), kreaturen_zeichnen.py
 * (eigene Fabelwesen) und tiere.py (Tiere der klassischen Szenen, dazu je eine Vektor-Fassung). Die Liste ist klein und gebündelt, die Bilder
 * lädt erst, wer sie braucht (Pixel-Studio, Ruhe-Safari, Bestiarium).
 */
import DATEN from "./kreaturen.json";
import { tr } from "@/i18n";
import { neuesProjekt, type Projekt } from "./dokument";
import { neuesGerippe } from "./gerippe";
import type { Seltenheit } from "@/shared/seltenheit";

export interface Kreatur {
  id: string;
  name: string;
  /** Ruhe-Safari-Szene; null = nur Bibliothek */
  gruppe: string | null;
  seltenheit: Seltenheit;
  info: string;
  /** Zeile der Fußlinie im 64er-Bild */
  fuss: number;
  /** schwebt am Himmel der Szene (sonst steht es am Boden, auch mit Flügeln) */
  fliegt?: boolean;
  /** lebt im Wasser der Szene, wenn sie welches hat */
  wasser?: boolean;
  /** hat einen Ablauf »ausruhen« (Zeile 3) */
  ruht?: boolean;
  /** zweite Bewegung in Zeile 4 */
  zweit?: "fliegen" | "rennen";
  /** die Bewegung in Zeile 1 ist ein Flug, obwohl das Wesen am Boden steht (Vogel Roch, Drache) */
  flug?: boolean;
  /** hat eine Vektor-Fassung (public/pixel/kreaturen/vektor/<id>.json, aus scripts/ruhesafari/tiere.py) */
  vektor?: boolean;
  /** Figur schaut im Bogen nach links (sonst nach rechts oder nach vorn) */
  links?: boolean;
  /** Figurgröße in Bogenpixeln (Höhe, bei langen Wesen 0,7 × Breite) */
  mass: number;
  /** Größe auf der Ruhe-Safari-Bühne als Anteil der Bühnenhöhe (Irrlicht 0,05 … Drache 0,36) */
  groesse: number;
  /**
   * eigener Bühnenbogen (kreaturBuehne), Figur um diesen Faktor kleiner (< 1) oder größer (> 1, bis 2)
   * als im Bogen – in genau der Größe gezeichnet, die sie auf der Pixelbühne hat
   */
  buehne?: number;
  /** Fußzeile im Bühnenbogen */
  buehneFuss?: number;
  /** Seitenlänge eines Bilds im Bühnenbogen, wenn nicht 64 (große Tiere: 128) */
  buehneSeite?: number;
}

export const KREATUR_SEITE = 64;
/** Vierbeiner unter den Wesen (nach Namen): Vorlage für 🦴 Gelenke im Pixel-Studio (gerippe.ts, VIER_VORLAGEN) */
const VIERBEINER: Record<string, string> = { [tr("Einhorn")]: "pony" };
/** Bilder je Ablauf */
export const KREATUR_SPALTEN = DATEN.spalten as number;
export const KREATUREN = (DATEN.kreaturen as Kreatur[]).map(k => ({ ...k, name: tr(k.name), info: tr(k.info) }));
export const KREATUR_GRUPPEN = Object.fromEntries(Object.entries(DATEN.gruppen as Record<string, string>).map(([id, n]) => [id, tr(n)])) as Record<string, string>;
/** Namen der fünf Zeilen eines Bogens */
export const KREATUR_ZEILEN = DATEN.zeilen as string[];
/** Dauer je Bild in ms je Zeile: ruhig langsam, bewegen flott, ausruhen gemächlich, zweite Bewegung eilig */
export const ZEILEN_MS = [200, 100, 120, 200, 85];

export const kreaturBild = (id: string) => `/pixel/kreaturen/${id}.png`;
/** Bühnenbogen: gleiches Raster, Figur kleiner gezeichnet (nur wenn Kreatur.buehne gesetzt ist) */
export const kreaturBuehne = (id: string) => `/pixel/kreaturen/buehne/${id}.png`;
export const kreaturMit = (id: string) => KREATUREN.find(k => k.id === id);

/** Bild k (Zeile × 8 + Spalte) im Bogen */
export const bildOrt = (k: number) => ({ x: (k % KREATUR_SPALTEN) * KREATUR_SEITE, y: Math.floor(k / KREATUR_SPALTEN) * KREATUR_SEITE });

/** Die acht Bilder einer Zeile als Ausschnitte */
export const zeilenBilder = (zeile: number) =>
  Array.from({ length: KREATUR_SPALTEN }, (_, i) => ({ ...bildOrt(zeile * KREATUR_SPALTEN + i), w: KREATUR_SEITE, h: KREATUR_SEITE }));

/** CSS, das nur das erste Bild (oben links) eines Bogens zeigt */
export const ERSTES_BILD_GROESSE = `${KREATUR_SPALTEN * 100}% ${KREATUR_ZEILEN.length * 100}%`;

/** Zeilen, die der Bogen dieses Wesens füllt */
export const zeilenVon = (k: Pick<Kreatur, "ruht" | "zweit">) => [0, 1, 2, ...(k.ruht ? [3] : []), ...(k.zweit ? [4] : [])];

/**
 * Bogen (512 × 320 RGBA) → Pixel-Studio-Projekt: acht Bilder je Zeile, je Zeile ein Tag mit eigener
 * Dauer. Leere Zeilen (ohne `zeilen` alle fünf) fallen weg. Die Palette sind genau die Farben des Bogens.
 */
export function kreaturProjekt(name: string, rgba: Uint8ClampedArray, breite = KREATUR_SEITE * KREATUR_SPALTEN,
  zeilen: number[] = KREATUR_ZEILEN.map((_, r) => r), zweit?: string): Projekt {
  const S = KREATUR_SEITE;
  const farben: string[] = [];
  const nr = new Map<number, number>();
  const hex = (r: number, g: number, b: number) => "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("");
  const p = neuesProjekt(S, S, []);
  const id = p.ebenen[0].id;
  p.ebenen[0].name = name;
  p.bilder = [];
  p.zellen[id] = [];
  p.tags = [];
  for (const zeile of zeilen) {
    const von = p.bilder.length;
    for (let c = 0; c < KREATUR_SPALTEN; c++) {
      const { x: ox, y: oy } = bildOrt(zeile * KREATUR_SPALTEN + c);
      const z = new Uint8Array(S * S);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const i = ((oy + y) * breite + ox + x) * 4;
        if (rgba[i + 3] < 128) continue;
        const schluessel = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
        let w = nr.get(schluessel);
        if (w === undefined) {
          farben.push(hex(rgba[i], rgba[i + 1], rgba[i + 2]));
          w = farben.length;
          nr.set(schluessel, w);
        }
        z[y * S + x] = w;
      }
      p.bilder.push({ dauer: ZEILEN_MS[zeile] });
      p.zellen[id].push(z);
    }
    p.tags.push({ name: zeile === 4 && zweit ? zweit : KREATUR_ZEILEN[zeile], von, bis: von + KREATUR_SPALTEN - 1 });
  }
  p.palette = farben;
  // Vierbeiner: Gelenke für Gehen, Trab, Galopp … am ersten Ruhebild vorbereiten
  const vorlage = name && VIERBEINER[name];
  if (vorlage && p.zellen[id].length) p.gerippe = neuesGerippe(p.zellen[id][0], S, S, "vierbein", vorlage);
  return p;
}

/** Im Browser: Bogen laden und als Projekt bauen. */
export async function ladeKreaturProjekt(k: Kreatur): Promise<Projekt> {
  const bild = new Image();
  bild.src = kreaturBild(k.id);
  await bild.decode();
  const c = document.createElement("canvas");
  c.width = bild.naturalWidth;
  c.height = bild.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bild, 0, 0);
  return kreaturProjekt(k.name, ctx.getImageData(0, 0, c.width, c.height).data, c.width, zeilenVon(k), k.zweit);
}
