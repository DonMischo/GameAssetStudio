/**
 * Pixel-Studio: Rundum-Ansichten (»Turnaround«). Aus einem Vorderbild und einem Seitenbild — auf Wunsch einer
 * Rückansicht — entstehen 4, 8 oder 16 Blickrichtungen als neue Bilder, jede mit eigenem Tag (vorn, rechts,
 * hinten, links …), so wie ein Spiel sie für eine Figur braucht, die in alle Richtungen läuft.
 *
 * Die Rechnung steckt in `verformen.ts` (`ansichtenTeile`); hier werden die Ebenen des Projekts zu Körperteilen,
 * das Seitenbild an das Vorderbild angeglichen und die Ergebnisse so in die Leinwand gesetzt, dass die Figur auf
 * der Stelle dreht (Drehpunkt: Mitte der Figur, bei geneigtem Blick ihre Füße).
 */
import { MAX_BILDER, type Projekt } from "./dokument";
import { karteBilder } from "./karte";
import { ansichtenTeile, zeilenAngleichen, type AnsichtTeil, type Teil } from "./verformen";
import { tr } from "@/i18n";

export interface RundumOptionen {
  /** Anzahl der Blickrichtungen rundum (0° = vorn, dann im Kreis) */
  richtungen: number;
  /** Bild mit der Seitenansicht */
  seitenBild: number;
  /** Bild mit der Rückansicht (−1 = aus Vorder- und Seitenbild ableiten) */
  rueckBild: number;
  /** das Seitenbild schaut nach links (sonst nach rechts) */
  seiteLinks: boolean;
  /** Querschnitt 0 (kantig) … 100 (rund) */
  rundung: number;
  /** Umriss abnehmen und neu ziehen */
  umriss: boolean;
  /** Blick von oben in Grad (0 = von der Seite; 20–30 für Spiele mit schräger Draufsicht) */
  neigung: number;
  /** jede sichtbare Ebene ist ein eigenes Körperteil (sonst nur die aktive Ebene) */
  jeEbene: boolean;
  /** Seitenbild in der Höhe an das Vorderbild angleichen */
  angleichen: boolean;
  /** je Richtung ein Tag (sonst ein Tag »rundum« über alle) */
  tagJeRichtung: boolean;
  dauer: number;
}

export const STANDARD_RUNDUM: RundumOptionen = {
  richtungen: 8, seitenBild: -1, rueckBild: -1, seiteLinks: false, rundung: 80, umriss: true, neigung: 0, jeEbene: false, angleichen: true, tagJeRichtung: true, dauer: 150,
};

/** Namen der Richtungen, im Kreis ab vorn (die Figur schaut bei 90° nach rechts) */
export function richtungsNamen(n: number): string[] {
  if (n === 4) return ["vorn", "rechts", "hinten", "links"];
  if (n === 8) return ["vorn", "vorn-rechts", "rechts", "hinten-rechts", "hinten", "hinten-links", "links", "vorn-links"];
  return Array.from({ length: n }, (_, k) => `${Math.round(k * 360 / n)}°`);
}

export interface RundumGrundlage {
  teile: AnsichtTeil[]; mitteX: number; mitteY: number;
  /** Seitenbild gegenüber dem Vorderbild: um so viele Pixel verschoben, andere Höhe? (vor dem Angleichen) */
  versatz: number; gestreckt: boolean;
  /** was fehlt (leer = alles da) */
  fehlt: string;
}

const vereint = (zs: Uint8Array[], n: number) => { const u = new Uint8Array(n); for (const z of zs) for (let i = 0; i < n; i++) if (z[i]) u[i] = z[i]; return u; };

/** Vorder-, Seiten- und Rückbild je Körperteil, Drehpunkt und der Befund zur Lage des Seitenbilds */
export function rundumGrundlage(p: Projekt, ebene: string, bild: number, o: RundumOptionen): RundumGrundlage {
  const w = p.breite, h = p.hoehe, leer: RundumGrundlage = { teile: [], mitteX: w >> 1, mitteY: h >> 1, versatz: 0, gestreckt: false, fehlt: "" };
  const ids = (o.jeEbene ? p.ebenen.filter(e => e.sichtbar).map(e => e.id) : [ebene]).filter(id => p.zellen[id]?.[bild]?.some(v => v));
  if (!ids.length) return { ...leer, fehlt: tr("Das aktuelle Bild ist leer — hier gehört die Ansicht von vorn hin.") };
  if (o.seitenBild < 0 || o.seitenBild >= p.bilder.length || o.seitenBild === bild) return { ...leer, fehlt: tr("Wähl das Bild mit der Seitenansicht.") };
  const t = (z: Uint8Array): Teil => ({ teil: z, w, h });
  const vorn = vereint(ids.map(id => p.zellen[id][bild]), w * h), seite = vereint(ids.map(id => p.zellen[id][o.seitenBild]), w * h);
  if (!seite.some(v => v)) return { ...leer, fehlt: tr("Bild {0} ist {1} leer — dort gehört die Seitenansicht hin.", o.seitenBild + 1, o.jeEbene ? tr("auf den sichtbaren Ebenen") : tr("auf dieser Ebene")) };
  // Höhe angleichen: eine Zeilenfolge für alle Teile, aus den vereinten Bildern
  const folge = zeilenAngleichen(t(vorn), t(seite));
  const ziehen = (z: Uint8Array) => {
    if (!folge || !o.angleichen) return z;
    const n = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) if (folge.zeilen[y] >= 0) n.set(z.subarray(folge.zeilen[y] * w, (folge.zeilen[y] + 1) * w), y * w);
    return n;
  };
  const rueck = o.rueckBild >= 0 && o.rueckBild < p.bilder.length && o.rueckBild !== bild && o.rueckBild !== o.seitenBild ? o.rueckBild : -1;
  const teile = ids.map(id => ({ front: t(p.zellen[id][bild]), seite: t(ziehen(p.zellen[id][o.seitenBild])), rueck: rueck >= 0 && p.zellen[id][rueck].some(v => v) ? t(p.zellen[id][rueck]) : null }));
  let x0 = w, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (vorn[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; y1 = y; }
  return { teile, mitteX: Math.round((x0 + x1 + 1) / 2), mitteY: o.neigung ? y1 + 1 : h >> 1, versatz: folge?.versatz ?? 0, gestreckt: folge?.gestreckt ?? false, fehlt: "" };
}

/** eine Blickrichtung als Zelle der Leinwand (alle Teile zusammen); `abgeschnitten`, wenn etwas über den Rand ragt */
export function rundumBild(p: Projekt, g: RundumGrundlage, o: RundumOptionen, winkel: number): { zelle: Uint8Array; abgeschnitten: boolean } {
  const w = p.breite, h = p.hoehe, zelle = new Uint8Array(w * h);
  const b = g.teile.length ? ansichtenTeile(g.teile, winkel, o.neigung, 0, { seiteLinks: o.seiteLinks, rundung: o.rundung / 100, umriss: o.umriss, mitteX: g.mitteX, mitteY: g.mitteY }) : null;
  if (!b) return { zelle, abgeschnitten: false };
  let abgeschnitten = false;
  for (let Y = 0; Y < b.h; Y++) for (let X = 0; X < b.w; X++) {
    const v = b.teil[Y * b.w + X];
    if (!v) continue;
    const x = g.mitteX + b.u0 + X, y = g.mitteY + b.v0 + Y;
    if (x < 0 || y < 0 || x >= w || y >= h) { abgeschnitten = true; continue; }
    zelle[y * w + x] = v;
  }
  return { zelle, abgeschnitten };
}

/**
 * Die Blickrichtungen hinter dem aktuellen Bild einfügen: Das Ergebnis kommt in die aktive Ebene; Ebenen, die als
 * Körperteile eingeflossen sind, bleiben in den neuen Bildern leer, alle anderen behalten ihren Inhalt.
 * Gibt die Zahl der neuen Bilder zurück (0 = nichts eingefügt).
 */
export function rundumEinfuegen(p: Projekt, ebene: string, bild: number, o: RundumOptionen): number {
  const g = rundumGrundlage(p, ebene, bild, o);
  const n = Math.max(2, Math.min(32, Math.round(o.richtungen)));
  if (g.fehlt || p.bilder.length + n > MAX_BILDER) return 0;
  const zellen = Array.from({ length: n }, (_, k) => rundumBild(p, g, o, k * 360 / n).zelle);
  const teil = new Set(o.jeEbene ? p.ebenen.filter(e => e.sichtbar).map(e => e.id) : [ebene]);
  const dauer = Math.max(20, o.dauer);
  for (const e of p.ebenen) {
    const alt = p.zellen[e.id][bild];
    p.zellen[e.id].splice(bild + 1, 0, ...zellen.map(z => (e.id === ebene ? z : teil.has(e.id) ? new Uint8Array(z.length) : alt.slice())));
  }
  p.bilder.splice(bild + 1, 0, ...zellen.map(() => ({ dauer })));
  for (const t of p.tags) { if (t.von > bild) t.von += n; if (t.bis > bild) t.bis += n; }
  karteBilder(p, v => (v > bild ? v + n : v));
  if (o.tagJeRichtung && n <= 8) richtungsNamen(n).forEach((name, k) => p.tags.push({ name, von: bild + 1 + k, bis: bild + 1 + k }));
  else p.tags.push({ name: "rundum", von: bild + 1, bis: bild + n });
  return n;
}
