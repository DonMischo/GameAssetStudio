/**
 * Pixel-Studio: Effekte für 3D-Körper als Vektorformen (Würfel, Pyramide, Prisma, Zylinder, Kegel, Kugel).
 * Der Körper wird für jedes Bild neu aus seinem Netz gerechnet — er dreht sich also wirklich, statt dass Pixel
 * verschoben werden: Drehen, Kippen und Seiten (jede Seite in eigener Farbe), dazu die Linse der Kugel (vergrößert,
 * was dahinter liegt) und das Prisma (weißer Strahl wird zum Farbfächer).
 * Das Ergebnis sind gewöhnliche Pixelbilder; das erste Bild bleibt die Vektorform.
 */
import { koerper3d, koerperAnsicht, type AnsichtErgebnis, type Koerper } from "./formen";
import { toeneVon, rastern } from "./vektor";
import { linie } from "./werkzeuge";
import { karteBilder } from "./karte";
import type { Form } from "./formdaten";
import { hexZuRgb, type Projekt } from "./dokument";
import { tr } from "@/i18n";

export type KoerperEffekt = "drehen" | "kippen" | "seiten" | "linse" | "prisma";

export interface KoerperEffektDef { id: KoerperEffekt; icon: string; label: string; text: string; fuer: Koerper[]; bilder: number; dauer: number }
export const KOERPER_EFFEKTE: KoerperEffektDef[] = [
  { id: "drehen", icon: "🔄", label: tr("Drehen"), text: tr("Der Körper dreht sich einmal um die senkrechte Achse, wirklich in 3D: Kanten und Flächen wandern, das Licht bleibt oben links."), fuer: ["quader", "pyramide", "prisma", "zylinder", "kegel"], bilder: 16, dauer: 90 },
  { id: "kippen", icon: "🤸", label: tr("Kippen"), text: tr("Der Körper schlägt einmal nach vorn über – Boden und Deckel kommen nacheinander ins Bild."), fuer: ["quader", "pyramide", "prisma", "zylinder", "kegel"], bilder: 16, dauer: 90 },
  { id: "seiten", icon: "🎲", label: tr("Seiten"), text: tr("Der Körper dreht sich in Viertelschritten und zeigt jede Seite in einer eigenen Palettenfarbe (ab »Farbe Nr.«)."), fuer: ["quader", "pyramide", "prisma"], bilder: 16, dauer: 90 },
  { id: "linse", icon: "🔍", label: tr("Linse"), text: tr("Die Kugel wird zur Glaslinse: Sie vergrößert, was auf den anderen Ebenen dahinter liegt, atmet und lässt einen Lichtfleck um den Rand wandern."), fuer: ["kugel"], bilder: 16, dauer: 80 },
  { id: "prisma", icon: "🌈", label: tr("Prisma"), text: tr("Ein weißer Strahl fällt von links auf das Prisma und fächert sich rechts in die Spektralfarben auf; die Strahlen flimmern."), fuer: ["prisma"], bilder: 16, dauer: 90 },
];
export const koerperEffekteFuer = (art: Koerper) => KOERPER_EFFEKTE.filter(e => e.fuer.includes(art));

export interface KoerperOptionen { bilder: number; /** erste Palettenfarbe für die Seiten (1 = erste) */ farbVon: number; /** Vergrößerung der Linse, 0 bis 1 */ staerke: number }
export const STANDARD_KOERPER: KoerperOptionen = { bilder: 16, farbVon: 1, staerke: 0.6 };

type Zelle = Uint8Array;

/** das Ergebnis einer Ansicht in die Zelle malen: Rand in `rand`, Flächen in den Tonstufen `toene` (oder je Seite eigene) */
function malen(z: Zelle, w: number, h: number, e: AnsichtErgebnis, rand: number, toene: number[] | ((seite: number) => number[])) {
  const set = (x: number, y: number, v: number) => { if (v && x >= 0 && y >= 0 && x < w && y < h) z[y * w + x] = v; };
  const tab = (s: number) => (typeof toene === "function" ? toene(s) : toene);
  for (const [[x, y], t, s] of e.flaechen) set(x, y, tab(s)[Math.max(0, Math.min(4, t + 2))]);
  // der Rand gehört zu keiner Seite mehr: er bleibt in `rand`
  for (const [x, y] of e.rand) set(x, y, rand);
}

const glatt = (t: number) => t * t * (3 - 2 * t);
const naechste = (palette: string[], hex: string): number => {
  const [r, g, b] = hexZuRgb(hex);
  let best = 1, bd = Infinity;
  palette.forEach((c, i) => { const [x, y, z] = hexZuRgb(c), d = (x - r) ** 2 + (y - g) ** 2 + (z - b) ** 2; if (d < bd) { bd = d; best = i + 1; } });
  return best;
};

/** Hintergrund hinter der Form: oberste sichtbare Farbe aller anderen Ebenen */
function hintergrund(p: Projekt, ebene: string, bild: number): Zelle {
  const g = new Uint8Array(p.breite * p.hoehe);
  for (const e of p.ebenen) if (e.sichtbar && e.id !== ebene) { const z = p.zellen[e.id][bild]; for (let i = 0; i < g.length; i++) if (z[i]) g[i] = z[i]; }
  return g;
}

function linseBild(p: Projekt, form: Form, hg: Zelle, basis: Zelle, k: number, n: number, st: number): Zelle {
  const z = basis.slice(), { breite: W, hoehe: H } = p, [a, b] = form.punkte;
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  const cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2, rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2;
  const e = koerper3d("kugel", x0, y0, x1, y1), t = form.koerper!.toene;
  // Stärke atmet zwischen 55 % und 100 %; der Lichtfleck wandert einmal um den Rand
  const s = st * (0.775 + 0.225 * Math.sin((2 * Math.PI * k) / n)), ang = (2 * Math.PI * k) / n - 2.4;
  const setze = (x: number, y: number, ton: number, rand: boolean) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, r = Math.hypot(dx, dy);
    let v = rand ? form.rand : t[Math.max(0, Math.min(4, ton + 2))];
    if (!rand && r < 0.92) {
      // Linse: dort schauen, wo es näher zur Mitte liegt (Vergrößerung wächst zur Mitte hin)
      const f = 1 - s * (1 - r * r), sx = Math.round(cx + dx * f * rx - 0.5), sy = Math.round(cy + dy * f * ry - 0.5);
      const q = sx >= 0 && sy >= 0 && sx < W && sy < H ? hg[sy * W + sx] : 0;
      if (q) v = q;
      // Lichtfleck: Halbmond nahe dem Rand, der um die Kugel läuft
      const wink = Math.atan2(dy, dx), dw = Math.abs(Math.atan2(Math.sin(wink - ang), Math.cos(wink - ang)));
      if (r > 0.6 && r < 0.88 && dw < 0.35) v = t[0] || v;
    }
    if (v) z[y * W + x] = v;
  };
  for (const [[x, y], ton] of e.flaechen) setze(x, y, ton, false);
  for (const [x, y] of e.rand) setze(x, y, 0, true);
  return z;
}

function prismaBild(p: Projekt, form: Form, basis: Zelle, k: number, n: number): Zelle {
  const z = basis.slice(), { breite: W, hoehe: H } = p, [a, b] = form.punkte;
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, cx = x0 + w / 2;
  const weiss = naechste(p.palette, "#ffffff");
  const farben = ["#e53935", "#fb8c00", "#fdd835", "#43a047", "#1e88e5", "#8e24aa"].map(c => naechste(p.palette, c));
  const set = (x: number, y: number, v: number) => { if (x >= 0 && y >= 0 && x < W && y < H) z[y * W + x] = v; };
  const t = k / Math.max(1, n - 1);
  // Strahl von links bis zur Eintrittsstelle, dann der Fächer; im letzten Drittel flimmern die Strahlen
  const ey = Math.round(y0 + h * 0.62), ex = Math.round(cx - w * 0.28), ax = Math.round(cx + w * 0.3), ay = Math.round(y0 + h * 0.68);
  const einlauf = Math.min(1, t / 0.35), auslauf = Math.max(0, Math.min(1, (t - 0.3) / 0.35));
  const von = Math.round(ex - einlauf * ex);
  for (const [x, y] of linie(von, ey, ex, ey)) { set(x, y, weiss); set(x, y + 1, weiss); }
  farben.forEach((f, i) => {
    const wink = (2 + i * 4.6) * (Math.PI / 180), laenge = (W - 1 - ax) / Math.cos(wink) * auslauf;
    const ex2 = Math.round(ax + Math.cos(wink) * laenge), ey2 = Math.round(ay + Math.sin(wink) * laenge);
    let m = 0;
    for (const [x, y] of linie(ax, ay, ex2, ey2)) { if (t < 0.65 || (m + k) % 5 !== 0) set(x, y, f); m++; }
  });
  return z;
}

/**
 * Die Bilder des Effekts für die Ebene der Form. `basis` = die Ebene ohne die Form (ihre übrigen Formen); je Bild eine
 * Zelle. Das Bild 0 ist die Form selbst und wird nicht neu gerechnet.
 */
export function koerperEffektBilder(p: Projekt, ebene: string, bild: number, form: Form, art: KoerperEffekt, o: KoerperOptionen): Zelle[] {
  const k3 = form.koerper;
  if (!k3 || form.punkte.length < 2) return [];
  const { breite: w, hoehe: h } = p, n = Math.max(2, o.bilder);
  const andere = (p.bilder[bild].formen?.[ebene] ?? []).filter(f => f.id !== form.id);
  const basis = rastern(andere, w, h), [a, b] = form.punkte;
  const ansicht = (dy: number, dx: number) => koerperAnsicht(k3.art, a.x, a.y, b.x, b.y, undefined, undefined, dy, dx);
  const aus: Zelle[] = [];
  const hg = art === "linse" ? hintergrund(p, ebene, bild) : null;
  for (let k = 1; k < n; k++) {
    const z = basis.slice(), f = k / n;
    switch (art) {
      case "drehen": malen(z, w, h, ansicht(360 * f, 0), form.rand, k3.toene); break;
      case "kippen": malen(z, w, h, ansicht(0, 360 * f), form.rand, k3.toene); break;
      case "seiten": {
        // vier Viertelschritte, je erst halten, dann weich weiterdrehen
        const q = f * 4, viertel = Math.floor(q), rest = q - viertel, dreh = 90 * (viertel + glatt(Math.max(0, (rest - 0.4) / 0.6)));
        const farbe = (s: number) => toeneVon(p.palette, ((o.farbVon - 1 + s) % p.palette.length) + 1);
        malen(z, w, h, ansicht(dreh, 0), form.rand, farbe);
        break;
      }
      case "linse": aus.push(linseBild(p, form, hg!, basis, k, n, o.staerke)); continue;
      case "prisma": {
        const body = prismaBild(p, form, basis, k, n);
        malen(body, w, h, ansicht(0, 0), form.rand, k3.toene);
        aus.push(body); continue;
      }
    }
    aus.push(z);
  }
  return aus;
}

/**
 * Den Effekt ins Projekt schreiben: hinter Bild `bild` kommen n − 1 neue Bilder; die übrigen Ebenen werden kopiert,
 * die Ebene der Form zeigt die gerechneten Bilder. Ein Tag mit dem Namen des Effekts markiert die Bilder.
 * Gibt die Zahl der Bilder des Effekts zurück (0, wenn nichts entstand).
 */
export function koerperEffektEinfuegen(p: Projekt, bild: number, ebene: string, form: Form, art: KoerperEffekt, o: KoerperOptionen, dauer: number): number {
  const frei = 64 - p.bilder.length;
  const bilder = koerperEffektBilder(p, ebene, bild, form, art, { ...o, bilder: Math.min(o.bilder, frei + 1) });
  if (!bilder.length) return 0;
  const m = bilder.length;
  p.bilder.splice(bild + 1, 0, ...bilder.map(() => ({ dauer })));
  p.bilder[bild].dauer = dauer;
  for (const e of p.ebenen) p.zellen[e.id].splice(bild + 1, 0, ...bilder.map(z => (e.id === ebene ? z : p.zellen[e.id][bild].slice())));
  for (const t of p.tags) { if (t.von > bild) t.von += m; if (t.bis >= bild) t.bis += m; }
  karteBilder(p, v => (v > bild ? v + m : v));
  p.tags.push({ name: KOERPER_EFFEKTE.find(e => e.id === art)!.label.toLowerCase(), von: bild, bis: bild + m });
  return m + 1;
}
