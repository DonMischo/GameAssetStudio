/**
 * Pixel-Studio: Zeitraffer. Der Editor merkt sich jede Änderung als Unterschied zum Stand davor (nur geänderte
 * Pixel, bei neuer Größe, Ebene oder Bilderzahl der ganze Stand). Abgespielt wird vom Stand beim Öffnen aus;
 * jeder Schritt zeigt das Bild, an dem gerade gearbeitet wurde.
 */
import { hexZuRgb, klonen, naechsteFarbe, zusammensetzen, type Projekt } from "./dokument";
import { tr } from "@/i18n";

export interface Schritt {
  /** Bild, an dem dieser Schritt gearbeitet hat */
  bild: number;
  pixel?: { ebene: string; bild: number; idx: Uint32Array; wert: Uint8Array }[];
  palette?: string[];
  /** ganzer Stand, wenn sich der Aufbau geändert hat */
  voll?: Projekt;
}

/** gleicher Aufbau: Größe, Ebenen (Reihenfolge, Sichtbarkeit, Deckkraft) und Bilderzahl */
const gleich = (a: Projekt, b: Projekt) => a.breite === b.breite && a.hoehe === b.hoehe && a.bilder.length === b.bilder.length
  && a.ebenen.length === b.ebenen.length && a.ebenen.every((e, i) => { const f = b.ebenen[i]; return e.id === f.id && e.sichtbar === f.sichtbar && e.deckkraft === f.deckkraft; });

/** Unterschied von `a` (vorher) nach `b` (nachher); null, wenn sich nichts geändert hat */
export function unterschied(a: Projekt, b: Projekt): Schritt | null {
  if (!gleich(a, b)) return { bild: 0, voll: klonen(b) };
  const pixel: NonNullable<Schritt["pixel"]> = [];
  for (const e of b.ebenen) for (let k = 0; k < b.bilder.length; k++) {
    const x = a.zellen[e.id][k], y = b.zellen[e.id][k], idx: number[] = [];
    for (let i = 0; i < y.length; i++) if (x[i] !== y[i]) idx.push(i);
    if (idx.length) pixel.push({ ebene: e.id, bild: k, idx: Uint32Array.from(idx), wert: Uint8Array.from(idx, i => y[i]) });
  }
  const palette = a.palette.length === b.palette.length && a.palette.every((c, i) => c === b.palette[i]) ? undefined : [...b.palette];
  if (!pixel.length && !palette) return null;
  return { bild: pixel[0]?.bild ?? 0, pixel: pixel.length ? pixel : undefined, palette };
}

/** Schritt auf `p` anwenden; gibt den neuen Stand zurück (bei `voll` eine Kopie, sonst `p` selbst) */
export function anwenden(p: Projekt, s: Schritt): Projekt {
  if (s.voll) return klonen(s.voll);
  for (const t of s.pixel ?? []) { const z = p.zellen[t.ebene][t.bild]; t.idx.forEach((i, k) => { z[i] = t.wert[k]; }); }
  if (s.palette) p.palette = [...s.palette];
  return p;
}

/**
 * Bilder für die Wiedergabe: höchstens `max` Schritte (gleichmäßig ausgewählt, der letzte immer dabei), jedes als
 * Palettenwerte zur Palette des Endstands, plus dessen Maße.
 */
export function zeitrafferBilder(start: Projekt, schritte: Schritt[], max = 300): { w: number; h: number; palette: string[]; bilder: Uint8Array[] } {
  let p = klonen(start), bild = 0;
  const auswahl = new Set<number>(), n = schritte.length, takt = Math.max(1, Math.ceil(n / max));
  for (let k = takt - 1; k < n; k += takt) auswahl.add(k);
  if (n) auswahl.add(n - 1);
  const roh: { p: Projekt; rgba: Uint8ClampedArray }[] = [{ p, rgba: zusammensetzen(p, 0) }];
  schritte.forEach((s, k) => {
    p = anwenden(p, s);
    if (s.pixel) bild = s.bild;
    if (auswahl.has(k)) roh.push({ p, rgba: zusammensetzen(p, Math.min(bild, p.bilder.length - 1)) });
  });
  // Maße und Palette des Endstands; ältere Stände mit anderer Größe werden oben links eingesetzt
  const w = p.breite, h = p.hoehe, pal = p.palette.map(hexZuRgb);
  const bilder = roh.map(({ p: q, rgba }) => {
    const z = new Uint8Array(w * h);
    for (let y = 0; y < Math.min(h, q.hoehe); y++) for (let x = 0; x < Math.min(w, q.breite); x++) {
      const o = (y * q.breite + x) * 4;
      if (rgba[o + 3] >= 128) z[y * w + x] = naechsteFarbe(pal, rgba[o], rgba[o + 1], rgba[o + 2]);
    }
    return z;
  });
  return { w, h, palette: [...p.palette], bilder };
}

/** Zeitraffer als Projekt mit einer Ebene (für den GIF-Export) */
export function zeitrafferProjekt(z: { w: number; h: number; palette: string[]; bilder: Uint8Array[] }, dauer: number): Projekt {
  const id = "zeitraffer";
  return {
    v: 1, breite: z.w, hoehe: z.h, palette: z.palette, tags: [], kachel: 0,
    ebenen: [{ id, name: tr("Zeitraffer"), sichtbar: true, deckkraft: 1 }],
    bilder: z.bilder.map((_, k) => ({ dauer: k === z.bilder.length - 1 ? 2000 : dauer })),
    zellen: { [id]: z.bilder },
  };
}
