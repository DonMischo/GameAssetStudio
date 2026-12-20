/**
 * Pixel-Studio: Pinselformen und Muster (Texturen).
 *
 * Ein Muster ist eine kleine Kachel aus Zeichen: ».« lässt den Pixel stehen, »a« malt die gewählte Farbe,
 * »b« die andere (rechte bzw. linke). Das Muster liegt fest am Leinwandraster (x mod Breite), so kacheln
 * Flächen nahtlos, egal wo der Pinsel ansetzt.
 */
import type { Punkt } from "./werkzeuge";
import { tr } from "@/i18n";

export type PinselForm = "quadrat" | "rund" | "raute" | "spray" | "muster" | "stempel";
export const PINSEL_FORMEN: { id: PinselForm; icon: string; label: string }[] = [
  { id: "quadrat", icon: "◼", label: tr("Quadrat") },
  { id: "rund", icon: "●", label: tr("Rund") },
  { id: "raute", icon: "◆", label: tr("Raute") },
  { id: "spray", icon: "░", label: tr("Spray") },
  { id: "muster", icon: "▦", label: tr("Muster") },
  { id: "stempel", icon: "📌", label: tr("Stempel (Ablage)") },
];
export const MAX_PINSEL = 32;

/**
 * Pixel des Pinsels der Größe n um (x, y). Spray streut zufällig in der runden Fläche: `dichte` (0…1) ist die
 * Deckung nach einem Strich. Beim Ziehen überlappen sich etwa n/2 Tupfer, deshalb trifft ein einzelner Tupfer
 * nur mit 1 − (1 − dichte)^(2/n) — sonst wird der Strich fast voll.
 */
export function pinselPunkte(x: number, y: number, n: number, form: PinselForm = "quadrat", zufall: () => number = Math.random, dichte = 0.25): Punkt[] {
  const p = form === "spray" ? 1 - Math.pow(1 - Math.max(0.01, Math.min(1, dichte)), 1 / Math.max(1, n / 2)) : 1;
  if (n <= 1) return form === "spray" && zufall() > p ? [] : [[x, y]];
  const aus: Punkt[] = [], a = -Math.floor((n - 1) / 2), m = (n - 1) / 2, r = n / 2 - 0.25;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = i - m, dy = j - m;
    if (form === "raute" && Math.abs(dx) + Math.abs(dy) > r) continue;
    if ((form === "rund" || form === "spray" || form === "muster") && dx * dx + dy * dy > r * r) continue;
    if (form === "spray" && zufall() > p) continue;
    aus.push([x + a + i, y + a + j]);
  }
  return aus;
}

export interface Muster { id: string; name: string; zeilen: string[] }
export const MUSTER: Muster[] = [
  { id: "ziegel", name: tr("Ziegel"), zeilen: ["bbbbbbbb", "aaabaaaa", "aaabaaaa", "aaabaaaa", "bbbbbbbb", "aaaaaaab", "aaaaaaab", "aaaaaaab"] },
  { id: "gras", name: tr("Gras"), zeilen: ["....a...", "a...a..a", "a..aa..a", "aa.ab.aa", "ab.ab.ab", "ab.bb.ab", "bb.bb.bb", "bbbbbbbb"] },
  { id: "punkte", name: tr("Punkte"), zeilen: ["a...", "....", "..a.", "...."] },
  { id: "karo", name: tr("Karo"), zeilen: ["aabb", "aabb", "bbaa", "bbaa"] },
  { id: "schraffur", name: tr("Schraffur"), zeilen: ["a...", ".a..", "..a.", "...a"] },
  { id: "kreuz", name: tr("Kreuzschraffur"), zeilen: ["a..a", ".aa.", ".aa.", "a..a"] },
  { id: "wellen", name: tr("Wellen"), zeilen: ["..aa....", ".a..a...", "a....a..", "......aa", "bbbbbbbb", "........", "........", "........"] },
  { id: "schuppen", name: tr("Schuppen"), zeilen: ["aaaabaaa", "aaab.baa", "aab...ba", "bb.....b", "aaaabaaa", "baaaaaab", ".baaaab.", "..bbbb.."] },
  { id: "holz", name: tr("Holz"), zeilen: ["aaaaaaaa", "bbbaaaaa", "aaaaaaaa", "aaaaabbb", "aaaaaaaa", "aabbbbaa", "aaaaaaaa", "bbaaaaaa"] },
  { id: "steine", name: tr("Pflaster"), zeilen: ["aaab.aaa", "aaab.aaa", "bbbb.bbb", "........", "a.aaaab.", "a.aaaab.", "b.bbbbb.", "........"] },
  { id: "rauschen", name: tr("Rauschen"), zeilen: ["a..b.a..", "..a...b.", ".b..a...", "a...b..a", "..a....b", ".b..a.a.", "b.....b.", "..ab...a"] },
];

/** eigenes Muster aus einem Raster (0 = nichts, 1 = a, 2 = b), Zeile für Zeile */
export function musterAusRaster(id: string, name: string, werte: ArrayLike<number>, w: number, h: number): Muster {
  const zeilen = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => ".ab"[werte[y * w + x]] ?? ".").join(""));
  return { id, name: name.trim() || tr("Eigenes Muster"), zeilen };
}

/** Muster → Raster (0/1/2) zum Bearbeiten */
export function musterZuRaster(m: Muster): { werte: number[]; w: number; h: number } {
  const h = m.zeilen.length, w = Math.max(...m.zeilen.map(z => z.length));
  return { werte: Array.from({ length: w * h }, (_, i) => musterWert(m, i % w, Math.floor(i / w))), w, h };
}

/** 0 = nichts, 1 = gewählte Farbe, 2 = andere Farbe */
export function musterWert(m: Muster, x: number, y: number): 0 | 1 | 2 {
  const z = m.zeilen[((y % m.zeilen.length) + m.zeilen.length) % m.zeilen.length];
  const c = z[((x % z.length) + z.length) % z.length];
  return c === "a" ? 1 : c === "b" ? 2 : 0;
}
