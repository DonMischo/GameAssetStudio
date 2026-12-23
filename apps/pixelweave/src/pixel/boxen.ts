/**
 * Pixel-Studio: Hitboxen und Ankerpunkt je Bild, für Spiele. Körperboxen (»Hurtbox«) zeigen, wo die Figur
 * getroffen werden kann, Trefferboxen (»Hitbox«), wo ein Angriff Schaden macht; der Ankerpunkt ist der Punkt,
 * an dem das Spiel die Figur platziert (meist zwischen den Füßen). Benannte Anker (»head«, »hand«) sind weitere
 * Punkte, an die das Spiel etwas ansetzt: Kopf, Waffe, Flügel. Alles in Pixeln des Bildes.
 */
import type { Bild, Projekt } from "./dokument";
import { formenKopie } from "./formdaten";
import { tr } from "@/i18n";

export type BoxArt = "koerper" | "treffer";
export interface Box { art: BoxArt; x: number; y: number; w: number; h: number }
export const BOX_ARTEN: { id: BoxArt; label: string; farbe: string; text: string }[] = [
  { id: "koerper", label: tr("Körper"), farbe: "#22c55e", text: tr("wo die Figur getroffen werden kann (Hurtbox)") },
  { id: "treffer", label: tr("Treffer"), farbe: "#ef4444", text: tr("wo ein Angriff Schaden macht (Hitbox)") },
];
const MAX_BOXEN = 16;
/** benannter Anker eines Bildes; jeder Name kommt je Bild höchstens einmal vor */
export interface Ankerpunkt { name: string; x: number; y: number }
export const MAX_PUNKTE = 16, MAX_PUNKTNAME = 30;

/** gespeicherte Boxen tolerant einlesen: nur gültige, auf die Leinwand gekappt */
export function boxenLesen(roh: unknown, w: number, h: number): Box[] | undefined {
  if (!Array.isArray(roh)) return undefined;
  const aus: Box[] = [];
  for (const b of roh.slice(0, MAX_BOXEN)) {
    const o = b as Partial<Box>;
    if (o?.art !== "koerper" && o?.art !== "treffer") continue;
    const box = kappen({ art: o.art, x: o.x ?? 0, y: o.y ?? 0, w: o.w ?? 0, h: o.h ?? 0 }, w, h);
    if (box) aus.push(box);
  }
  return aus.length ? aus : undefined;
}

export function ankerLesen(roh: unknown, w: number, h: number): [number, number] | undefined {
  if (!Array.isArray(roh) || roh.length !== 2 || !roh.every(v => typeof v === "number" && Number.isFinite(v))) return undefined;
  return [Math.max(0, Math.min(w - 1, Math.round(roh[0]))), Math.max(0, Math.min(h - 1, Math.round(roh[1])))];
}

/** gespeicherte benannte Anker tolerant einlesen; bei doppelten Namen gilt der erste */
export function punkteLesen(roh: unknown, w: number, h: number): Ankerpunkt[] | undefined {
  if (!Array.isArray(roh)) return undefined;
  const aus: Ankerpunkt[] = [];
  for (const r of roh.slice(0, MAX_PUNKTE)) {
    const o = r as Partial<Ankerpunkt> | null, name = typeof o?.name === "string" ? o.name.trim().slice(0, MAX_PUNKTNAME) : "";
    const ort = ankerLesen([o?.x, o?.y], w, h);
    if (name && ort && !aus.some(p => p.name === name)) aus.push({ name, x: ort[0], y: ort[1] });
  }
  return aus.length ? aus : undefined;
}

/** benannten Anker eines Bildes setzen oder verschieben, mit `null` löschen */
export function punktSetzen(b: Bild, name: string, ort: [number, number] | null) {
  const alt = b.punkte?.find(p => p.name === name);
  if (!ort) { b.punkte = b.punkte?.filter(p => p !== alt); if (!b.punkte?.length) delete b.punkte; }
  else if (alt) [alt.x, alt.y] = ort;
  else (b.punkte ??= []).push({ name, x: ort[0], y: ort[1] });
}

/** alle Namen benannter Anker im Projekt */
export const punktNamen = (p: Pick<Projekt, "bilder">): string[] => [...new Set(p.bilder.flatMap(b => b.punkte?.map(x => x.name) ?? []))];

/** Box auf die Leinwand kappen; null, wenn nichts übrig bleibt */
export function kappen(b: Box, w: number, h: number): Box | null {
  const x0 = Math.max(0, Math.round(b.x)), y0 = Math.max(0, Math.round(b.y));
  const x1 = Math.min(w, Math.round(b.x + b.w)), y1 = Math.min(h, Math.round(b.y + b.h));
  return x1 > x0 && y1 > y0 ? { art: b.art, x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** oberste Box unter (x, y), sonst -1 */
export function boxBei(boxen: Box[] | undefined, x: number, y: number): number {
  for (let i = (boxen?.length ?? 0) - 1; i >= 0; i--) { const b = boxen![i]; if (x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h) return i; }
  return -1;
}

/** Box um die belegten Pixel einer Zelle (z. B. die Waffe in jedem Bild eines Schwungs) */
export function boxUm(z: Uint8Array, w: number, h: number, art: BoxArt): Box | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (z[y * w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return x1 < 0 ? null : { art, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Boxen und Anker aller Bilder umrechnen; was die Leinwand verlässt, fällt weg */
function alle(p: Projekt, box: (b: Box) => Box, anker: (a: [number, number]) => [number, number], w: number, h: number) {
  const innen = ([x, y]: [number, number]) => x >= 0 && y >= 0 && x < w && y < h;
  for (const b of p.bilder) {
    if (b.boxen) { b.boxen = b.boxen.map(x => kappen(box(x), w, h)).filter((x): x is Box => !!x); if (!b.boxen.length) delete b.boxen; }
    if (b.anker) { const a = anker(b.anker); if (innen(a)) b.anker = a; else delete b.anker; }
    for (const q of b.punkte?.slice() ?? []) { const a = anker([q.x, q.y]); punktSetzen(b, q.name, innen(a) ? a : null); }
  }
}
/** zu werkzeuge.leinwandGroesse: um (ox, oy) verschoben */
export const boxenVerschieben = (p: Projekt, ox: number, oy: number, w: number, h: number) =>
  alle(p, b => ({ ...b, x: b.x + ox, y: b.y + oy }), ([x, y]) => [x + ox, y + oy], w, h);
/** zu werkzeuge.skalieren */
export const boxenSkalieren = (p: Projekt, fx: number, fy: number, w: number, h: number) =>
  alle(p, b => ({ ...b, x: b.x * fx, y: b.y * fy, w: b.w * fx, h: b.h * fy }), ([x, y]) => [Math.floor((x + 0.5) * fx), Math.floor((y + 0.5) * fy)], w, h);
/** zu werkzeuge.drehenProjekt (90° im Uhrzeigersinn, alte Höhe `h0`) */
export const boxenDrehen = (p: Projekt, h0: number) =>
  alle(p, b => ({ ...b, x: h0 - (b.y + b.h), y: b.x, w: b.h, h: b.w }), ([x, y]) => [h0 - 1 - y, x], p.breite, p.hoehe);

/** Kopie der Boxen und Anker eines Bildes */
export const bildZusatz = (b: Bild): Partial<Bild> => ({
  ...(b.boxen ? { boxen: b.boxen.map(x => ({ ...x })) } : {}),
  ...(b.anker ? { anker: [b.anker[0], b.anker[1]] as [number, number] } : {}),
  ...(b.punkte ? { punkte: b.punkte.map(x => ({ ...x })) } : {}),
  ...(b.formen ? { formen: formenKopie(b.formen) } : {}),
});
