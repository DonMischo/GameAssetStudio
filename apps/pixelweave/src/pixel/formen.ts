/**
 * Pixel-Studio: weitere Formen im aufgezogenen Rahmen — 2D (Dreieck, Vieleck, Stern, Herz …) und 3D-Körper
 * (Quader, Pyramide, Kugel, Zylinder, Kegel) in Pixelgrafik-Art: Licht von oben links, Flächen in Tonstufen.
 *
 * Ergebnis: `rand` (Umriss und Körperkanten, bekommt die linke Farbe) und `flaechen` mit Tonstufe je Pixel
 * (0 = Grundfarbe, negativ = heller, positiv = dunkler; der Editor tönt die rechte Farbe entlang der Palette ab).
 * Gerechnet wird mit Pixelmitten; Ecken und Kanten werden zusätzlich als Linien gesetzt, damit spitze Zacken bleiben.
 */
import { linie } from "./werkzeuge";
import { tr } from "@/i18n";

type Punkt = [number, number];
export type Form2D = "dreieck" | "rechtwinklig" | "raute" | "vieleck" | "stern" | "herz" | "pfeil" | "kreuz" | "abgerundet";
export type Koerper = "quader" | "pyramide" | "kugel" | "zylinder" | "kegel" | "prisma";

export const FORMEN_2D: { id: Form2D; icon: string; label: string }[] = [
  { id: "dreieck", icon: "△", label: tr("Dreieck") },
  { id: "rechtwinklig", icon: "◺", label: tr("Rechtwinkliges Dreieck") },
  { id: "raute", icon: "◇", label: tr("Raute") },
  { id: "vieleck", icon: "⬠", label: tr("Vieleck") },
  { id: "stern", icon: "☆", label: tr("Stern") },
  { id: "herz", icon: "♡", label: tr("Herz") },
  { id: "pfeil", icon: "➪", label: tr("Pfeil") },
  { id: "kreuz", icon: "✚", label: tr("Kreuz") },
  { id: "abgerundet", icon: "▢", label: tr("Abgerundetes Rechteck") },
];
export const KOERPER: { id: Koerper; icon: string; label: string }[] = [
  { id: "quader", icon: "🧊", label: tr("Würfel / Quader") },
  { id: "pyramide", icon: "🔺", label: tr("Pyramide") },
  { id: "kugel", icon: "🔵", label: tr("Kugel") },
  { id: "zylinder", icon: "🥫", label: tr("Zylinder") },
  { id: "kegel", icon: "🍦", label: tr("Kegel") },
  { id: "prisma", icon: "📐", label: tr("Prisma (Dreiecksprisma)") },
];

export interface FormEinst { ecken: number; innen: number; drehung: number }
export const FORM_EINST: FormEinst = { ecken: 5, innen: 45, drehung: 0 };
export interface FormErgebnis { rand: Punkt[]; flaechen: [Punkt, number][] }

const LEER = -99;
/** Licht von oben links vorn */
const LICHT = (() => { const v = [-0.45, -0.55, 0.7], l = Math.hypot(...v); return v.map(x => x / l); })();
const ton = (i: number) => (i > 0.88 ? -2 : i > 0.62 ? -1 : i > 0.32 ? 0 : i > 0.08 ? 1 : 2);

class Raster {
  readonly w: number; readonly h: number; readonly ton: Int8Array; readonly kante: Uint8Array;
  constructor(readonly ax: number, readonly ay: number, bx: number, by: number) {
    this.w = bx - ax + 1; this.h = by - ay + 1;
    this.ton = new Int8Array(this.w * this.h).fill(LEER); this.kante = new Uint8Array(this.w * this.h);
  }
  private i(x: number, y: number) { const lx = x - this.ax, ly = y - this.ay; return lx < 0 || ly < 0 || lx >= this.w || ly >= this.h ? -1 : ly * this.w + lx; }
  /** jedes Pixel, dessen Mitte `drin` erfüllt, bekommt den Ton */
  fuelle(drin: (x: number, y: number) => boolean, t: number | ((x: number, y: number) => number)) {
    for (let y = this.ay; y < this.ay + this.h; y++) for (let x = this.ax; x < this.ax + this.w; x++)
      if (drin(x + 0.5, y + 0.5)) this.ton[this.i(x, y)] = typeof t === "number" ? t : t(x + 0.5, y + 0.5);
  }
  vieleck(pts: Punkt[], t: number) { this.fuelle((x, y) => imVieleck(pts, x, y), t); }
  /** Kanten als Pixellinien (Ecken auf Pixel gerundet und in den Rahmen gekappt) */
  kanten(pts: Punkt[], geschlossen = true) {
    const px = (p: Punkt): Punkt => [Math.max(this.ax, Math.min(this.ax + this.w - 1, Math.floor(p[0]))), Math.max(this.ay, Math.min(this.ay + this.h - 1, Math.floor(p[1])))];
    for (let k = 0; k < pts.length - (geschlossen ? 0 : 1); k++) {
      const [a, b] = [px(pts[k]), px(pts[(k + 1) % pts.length])];
      for (const [x, y] of linie(a[0], a[1], b[0], b[1])) { const i = this.i(x, y); if (i >= 0) { this.kante[i] = 1; if (this.ton[i] === LEER) this.ton[i] = 0; } }
    }
  }
  /** Rand eines Teilbereichs (z. B. Deckel eines Zylinders) als Kante markieren */
  kanteUm(drin: (x: number, y: number) => boolean) {
    for (let y = this.ay; y < this.ay + this.h; y++) for (let x = this.ax; x < this.ax + this.w; x++)
      if (drin(x + 0.5, y + 0.5) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !drin(x + dx + 0.5, y + dy + 0.5))) this.kante[this.i(x, y)] = 1;
  }
  ergebnis(): FormErgebnis {
    const rand: Punkt[] = [], flaechen: [Punkt, number][] = [];
    const leer = (x: number, y: number) => { const i = this.i(x, y); return i < 0 || this.ton[i] === LEER; };
    for (let ly = 0; ly < this.h; ly++) for (let lx = 0; lx < this.w; lx++) {
      const i = ly * this.w + lx, x = lx + this.ax, y = ly + this.ay;
      if (this.ton[i] === LEER) continue;
      if (this.kante[i] || leer(x + 1, y) || leer(x - 1, y) || leer(x, y + 1) || leer(x, y - 1)) rand.push([x, y]);
      else flaechen.push([[x, y], this.ton[i]]);
    }
    return { rand, flaechen };
  }
}

export function imVieleck(pts: Punkt[], x: number, y: number): boolean {
  let drin = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) drin = !drin;
  }
  return drin;
}

/** Rahmen in Pixel- und Kontinuums-Koordinaten (Pixel x reicht von x bis x + 1) */
function rahmen(x0: number, y0: number, x1: number, y1: number) {
  const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
  const X0 = ax, X1 = bx + 1, Y0 = ay, Y1 = by + 1;
  return { ax, ay, bx, by, X0, X1, Y0, Y1, cx: (X0 + X1) / 2, cy: (Y0 + Y1) / 2, rx: (X1 - X0) / 2, ry: (Y1 - Y0) / 2 };
}

function drehe(pts: Punkt[], cx: number, cy: number, grad: number): Punkt[] {
  if (!grad) return pts;
  const w = (grad * Math.PI) / 180, c = Math.cos(w), s = Math.sin(w);
  return pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
}

/** Eckpunkte der Formen mit geraden Kanten (Kontinuum-Koordinaten), schon gedreht; Herz und abgerundetes Rechteck haben keine */
function umrissEcken(art: Form2D, x0: number, y0: number, x1: number, y1: number, e: FormEinst): Punkt[] | null {
  const { X0, X1, Y0, Y1, cx, cy, rx, ry } = rahmen(x0, y0, x1, y1), w = X1 - X0, h = Y1 - Y0;
  const n = Math.max(3, Math.min(32, Math.round(e.ecken))), start = -Math.PI / 2 + (e.drehung * Math.PI) / 180;
  let pts: Punkt[] | null = null;
  switch (art) {
    case "dreieck": pts = [[cx, Y0], [X1, Y1], [X0, Y1]]; break;
    case "rechtwinklig": pts = [[X0, Y0], [X1, Y1], [X0, Y1]]; break;
    case "raute": pts = [[cx, Y0], [X1, cy], [cx, Y1], [X0, cy]]; break;
    case "vieleck": pts = Array.from({ length: n }, (_, k) => [cx + rx * Math.cos(start + (2 * Math.PI * k) / n), cy + ry * Math.sin(start + (2 * Math.PI * k) / n)]); break;
    case "stern": {
      const f = Math.max(0.1, Math.min(0.95, e.innen / 100));
      pts = Array.from({ length: 2 * n }, (_, k) => { const a = start + (Math.PI * k) / n, q = k % 2 ? f : 1; return [cx + rx * q * Math.cos(a), cy + ry * q * Math.sin(a)]; });
      break;
    }
    case "pfeil": { const hx = X0 + w * 0.55, s = h * 0.2; pts = [[X0, cy - s], [hx, cy - s], [hx, Y0], [X1, cy], [hx, Y1], [hx, cy + s], [X0, cy + s]]; break; }
    case "kreuz": {
      const a = X0 + w / 3, b = X0 + (2 * w) / 3, c = Y0 + h / 3, d = Y0 + (2 * h) / 3;
      pts = [[a, Y0], [b, Y0], [b, c], [X1, c], [X1, d], [b, d], [b, Y1], [a, Y1], [a, d], [X0, d], [X0, c], [a, c]];
      break;
    }
  }
  // Dreieck, Pfeil und Kreuz lassen sich auch drehen (Vieleck und Stern drehen über den Startwinkel)
  if (pts && art !== "vieleck" && art !== "stern") pts = drehe(pts, cx, cy, e.drehung);
  return pts;
}

export function form2d(art: Form2D, x0: number, y0: number, x1: number, y1: number, e: FormEinst = FORM_EINST): FormErgebnis {
  const { ax, ay, bx, by, X0, X1, Y0, Y1, cx, rx } = rahmen(x0, y0, x1, y1);
  const r = new Raster(ax, ay, bx, by), w = X1 - X0, h = Y1 - Y0;
  const pts = umrissEcken(art, x0, y0, x1, y1, e);
  switch (art) {
    case "herz":
      r.fuelle((x, y) => { const u = ((x - cx) / rx) * 1.14, v = 1.25 - ((y - Y0) / h) * 2.3; return (u * u + v * v - 1) ** 3 - u * u * v ** 3 <= 0; }, 0);
      break;
    case "abgerundet": {
      const rr = Math.min(w, h) * 0.28;
      r.fuelle((x, y) => { const dx = Math.max(X0 + rr - x, 0, x - (X1 - rr)), dy = Math.max(Y0 + rr - y, 0, y - (Y1 - rr)); return dx * dx + dy * dy <= rr * rr; }, 0);
      break;
    }
  }
  if (pts) {
    r.vieleck(pts, 0);
    r.kanten(pts);
  }
  return r.ergebnis();
}

/**
 * Dieselbe Form als Vektor: Knoten (Pixel) und ob die Kurve rund durch sie läuft. Herz und abgerundetes Rechteck werden
 * aus Stützpunkten gebildet, ihr Umriss weicht deshalb leicht von dem des Pixelwerkzeugs ab.
 */
export function form2dKnoten(art: Form2D, x0: number, y0: number, x1: number, y1: number, e: FormEinst = FORM_EINST): { punkte: Punkt[]; rund: boolean } {
  const { ax, ay, bx, by, X0, X1, Y0, Y1 } = rahmen(x0, y0, x1, y1);
  const px = (p: Punkt): Punkt => [Math.max(ax, Math.min(bx, Math.floor(p[0]))), Math.max(ay, Math.min(by, Math.floor(p[1])))];
  const ecken = umrissEcken(art, x0, y0, x1, y1, e);
  if (ecken) return { punkte: ecken.map(px), rund: false };
  if (art === "herz") {
    // klassische Herzkurve, auf den Rahmen gestreckt
    const t = Array.from({ length: 16 }, (_, k) => (2 * Math.PI * k) / 16);
    const roh = t.map(a => [16 * Math.sin(a) ** 3, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))] as Punkt);
    const xs = roh.map(p => p[0]), ys = roh.map(p => p[1]), mx = Math.min(...xs), Mx = Math.max(...xs), my = Math.min(...ys), My = Math.max(...ys);
    return { punkte: roh.map(p => px([X0 + ((p[0] - mx) / (Mx - mx)) * (X1 - X0), Y0 + ((p[1] - my) / (My - my)) * (Y1 - Y0)])), rund: true };
  }
  const rr = Math.min(X1 - X0, Y1 - Y0) * 0.28;
  return { punkte: ([[X0 + rr, Y0], [X1 - rr, Y0], [X1, Y0 + rr], [X1, Y1 - rr], [X1 - rr, Y1], [X0 + rr, Y1], [X0, Y1 - rr], [X0, Y0 + rr]] as Punkt[]).map(px), rund: true };
}

export function koerper3d(art: Koerper, x0: number, y0: number, x1: number, y1: number): FormErgebnis {
  const { ax, ay, bx, by, X0, X1, Y0, Y1, cx, cy, rx, ry } = rahmen(x0, y0, x1, y1);
  const r = new Raster(ax, ay, bx, by), w = X1 - X0, h = Y1 - Y0;
  // Rauten im Pixelgrafik-Isometrie-Maß 2:1 (halbe Höhe = Breite / 4), bei flachen Rahmen gestaucht
  const q = Math.min(w / 4, h * 0.4);
  const eh = Math.min(w / 4, h / 3);
  const seite = (nx: number, nyNeigung = 0) => { const nz = Math.sqrt(Math.max(0, 1 - nx * nx)); return ton(nx * LICHT[0] + nyNeigung * LICHT[1] + nz * LICHT[2]); };
  switch (art) {
    case "quader": {
      const T: Punkt = [cx, Y0], L: Punkt = [X0, Y0 + q], R: Punkt = [X1, Y0 + q], F: Punkt = [cx, Y0 + 2 * q];
      const L2: Punkt = [X0, Y1 - q], R2: Punkt = [X1, Y1 - q], F2: Punkt = [cx, Y1];
      r.vieleck([T, R, F, L], -1); r.vieleck([L, F, F2, L2], 0); r.vieleck([F, R, R2, F2], 1);
      r.kanten([T, R, R2, F2, L2, L]); r.kanten([L, F, R], false); r.kanten([F, F2], false);
      break;
    }
    case "pyramide": {
      const A: Punkt = [cx, Y0], L: Punkt = [X0, Y1 - q], F: Punkt = [cx, Y1], R: Punkt = [X1, Y1 - q];
      r.vieleck([A, L, F], -1); r.vieleck([A, F, R], 1);
      r.kanten([A, R, F, L]); r.kanten([A, F], false);
      break;
    }
    case "kugel": {
      const drin = (x: number, y: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
      r.fuelle(drin, (x, y) => { const nx = (x - cx) / rx, ny = (y - cy) / ry, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)); return ton(nx * LICHT[0] + ny * LICHT[1] + nz * LICHT[2]); });
      break;
    }
    case "zylinder": {
      const oben = Y0 + eh, unten = Y1 - eh;
      const deckel = (x: number, y: number) => ((x - cx) / rx) ** 2 + ((y - oben) / eh) ** 2 <= 1;
      const mantel = (x: number, y: number) => Math.abs(x - cx) <= rx && ((y >= oben && y <= unten) || ((x - cx) / rx) ** 2 + ((y - unten) / eh) ** 2 <= 1);
      r.fuelle((x, y) => mantel(x, y) && !deckel(x, y), (x) => seite((x - cx) / rx));
      r.fuelle(deckel, -1);
      r.kanteUm(deckel);
      break;
    }
    case "prisma": return ohneNr(koerperAnsicht("prisma", x0, y0, x1, y1, ...GRUNDANSICHT.prisma));
    case "kegel": {
      const basis = Y1 - eh;
      const breite = (y: number) => (y <= basis ? rx * ((y - Y0) / (basis - Y0)) : rx);
      const drin = (x: number, y: number) => (y >= Y0 && y <= basis && Math.abs(x - cx) <= breite(y)) || (y > basis && ((x - cx) / rx) ** 2 + ((y - basis) / eh) ** 2 <= 1);
      r.fuelle(drin, (x, y) => seite(Math.max(-1, Math.min(1, (x - cx) / Math.max(0.5, breite(Math.min(y, basis))))), -0.35));
      r.kanten([[cx, Y0], [X0, basis]], false); r.kanten([[cx, Y0], [X1, basis]], false);
      break;
    }
  }
  return r.ergebnis();
}

// ---------- 3D-Netze: echte Drehung für Würfel, Pyramide, Prisma, Zylinder und Kegel ----------

export type V3 = [number, number, number];
/** Ecken (x nach rechts, y nach unten, z auf den Betrachter zu) und Flächen als Eckenlisten */
export interface Netz { v: V3[]; f: number[][] }
const SEITEN = 14;
const ring = (y: number, n = SEITEN): V3[] => Array.from({ length: n }, (_, k) => [Math.cos((2 * Math.PI * k) / n), y, Math.sin((2 * Math.PI * k) / n)]);

/** das Netz eines Körpers; die Kugel hat keins */
export function netz(art: Koerper): Netz | null {
  switch (art) {
    case "quader": {
      const v: V3[] = [];
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) v.push([x, y, z]);
      // Index = (x? 4:0) + (y? 2:0) + (z? 1:0)
      return { v, f: [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]] };
    }
    case "pyramide": return { v: [[0, -1, 0], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], f: [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1], [1, 2, 3, 4]] };
    case "prisma": {
      // Dreieck in der x-y-Ebene (Spitze oben), nach hinten und vorn gezogen
      const t: [number, number][] = [[0, -1], [-1.1, 0.8], [1.1, 0.8]];
      const v: V3[] = [...t.map(([x, y]) => [x, y, 0.85] as V3), ...t.map(([x, y]) => [x, y, -0.85] as V3)];
      return { v, f: [[0, 1, 2], [3, 5, 4], [0, 3, 4, 1], [0, 2, 5, 3], [1, 4, 5, 2]] };
    }
    case "zylinder": {
      const o = ring(-1), u = ring(1), n = SEITEN;
      return { v: [...o, ...u], f: [...o.map((_, k) => [k, (k + 1) % n, n + ((k + 1) % n), n + k]), o.map((_, k) => k), u.map((_, k) => n + k)] };
    }
    case "kegel": {
      const u = ring(1), n = SEITEN;
      return { v: [[0, -1, 0], ...u], f: [...u.map((_, k) => [0, 1 + k, 1 + ((k + 1) % n)]), u.map((_, k) => 1 + k)] };
    }
    default: return null;
  }
}

/** Blickrichtung zum Zeichnen aus dem Stand »aufgestellt«: erst um die senkrechte Achse (Grad), dann nach vorn gekippt */
export const GRUNDANSICHT: Record<Koerper, [number, number]> = {
  quader: [45, 30], pyramide: [45, 28], prisma: [14, 12], zylinder: [0, 24], kegel: [0, 24], kugel: [0, 0],
};

export interface AnsichtErgebnis { rand: Punkt[]; flaechen: [Punkt, number, number][] }
const ohneNr = (e: AnsichtErgebnis): FormErgebnis => ({ rand: e.rand, flaechen: e.flaechen.map(([p, t]) => [p, t]) });

/** Helligkeitsstufe einer Fläche mit Normale (nx, ny, nz) im Bild (Licht von oben links vorn) */
export function lichtTon(nx: number, ny: number, nz: number): number {
  return ton(nx * LICHT[0] + ny * LICHT[1] + nz * LICHT[2]);
}

/**
 * Körper `art` im Rahmen (x0,y0)–(x1,y1), um `drehY` Grad gedreht (zusätzlich zur Grundansicht) und `kippX` Grad weiter
 * nach vorn gekippt. Größe und Mitte folgen der Grundansicht, so bleibt der Körper beim Drehen am Platz.
 * Flächen malt der Maler von hinten nach vorn; jede Fläche trägt ihre Nummer (für Seiten in eigenen Farben).
 */
export function koerperAnsicht(art: Koerper, x0: number, y0: number, x1: number, y1: number, grundY?: number, grundX?: number, drehY = 0, kippX = 0): AnsichtErgebnis {
  const nz = netz(art), [gy, gx] = [grundY ?? GRUNDANSICHT[art][0], grundX ?? GRUNDANSICHT[art][1]];
  const { ax, ay, bx, by, X0, X1, Y0, Y1, cx, cy } = rahmen(x0, y0, x1, y1);
  if (!nz) return { rand: [], flaechen: [] };
  const dreh = (p: V3, wy: number, wx: number): V3 => {
    const a = (wy * Math.PI) / 180, b = (-wx * Math.PI) / 180;
    const x1_ = p[0] * Math.cos(a) + p[2] * Math.sin(a), z1 = -p[0] * Math.sin(a) + p[2] * Math.cos(a);
    return [x1_, p[1] * Math.cos(b) - z1 * Math.sin(b), p[1] * Math.sin(b) + z1 * Math.cos(b)];
  };
  // Maßstab und Mitte aus der Grundansicht, damit sie sich beim Drehen nicht ändern
  const g = nz.v.map(p => dreh(p, gy, gx));
  const gx0 = Math.min(...g.map(p => p[0])), gx1 = Math.max(...g.map(p => p[0])), gy0 = Math.min(...g.map(p => p[1])), gy1 = Math.max(...g.map(p => p[1]));
  const s = Math.min((X1 - X0 - 1) / (gx1 - gx0), (Y1 - Y0 - 1) / (gy1 - gy0)), mx = (gx0 + gx1) / 2, my = (gy0 + gy1) / 2;
  const v = nz.v.map(p => dreh(dreh(p, gy + drehY, gx), 0, kippX));
  const bild = v.map(p => [cx + (p[0] - mx) * s, cy + (p[1] - my) * s] as Punkt);
  const mitte: V3 = [0, 0, 0];
  const flaechen = nz.f.map((ids, nr) => {
    const pts = ids.map(i => v[i]);
    // Normale aus den ersten drei Ecken, nach außen gerichtet (vom Körpermittelpunkt weg)
    const [a, b, c] = pts, u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...n) || 1; n = [n[0] / l, n[1] / l, n[2] / l];
    const m = pts.reduce((q, p) => [q[0] + p[0] / pts.length, q[1] + p[1] / pts.length, q[2] + p[2] / pts.length] as V3, mitte);
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) n = [-n[0], -n[1], -n[2]];
    return { nr, ids, n, tiefe: m[2] };
  }).filter(f => f.n[2] > 0.02).sort((p, q) => p.tiefe - q.tiefe);
  const W = bx - ax + 1 + 40, H = by - ay + 1 + 40, ox = ax - 20, oy = ay - 20;
  const puffer = new Int16Array(W * H).fill(-1), ton_ = new Int8Array(W * H), kante = new Uint8Array(W * H);
  const i = (x: number, y: number) => (x < ox || y < oy || x >= ox + W || y >= oy + H ? -1 : (y - oy) * W + (x - ox));
  for (const f of flaechen) {
    const pts = f.ids.map(k => bild[k]);
    const px0 = Math.max(ox, Math.floor(Math.min(...pts.map(p => p[0])))), px1 = Math.min(ox + W - 1, Math.ceil(Math.max(...pts.map(p => p[0]))));
    const py0 = Math.max(oy, Math.floor(Math.min(...pts.map(p => p[1])))), py1 = Math.min(oy + H - 1, Math.ceil(Math.max(...pts.map(p => p[1]))));
    const t = lichtTon(f.n[0], f.n[1], f.n[2]);
    for (let y = py0; y <= py1; y++) for (let x = px0; x <= px1; x++) if (imVieleck(pts, x + 0.5, y + 0.5)) { const k = i(x, y); puffer[k] = f.nr; ton_[k] = t; kante[k] = 0; }
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k], b = pts[(k + 1) % pts.length];
      for (const [x, y] of linie(Math.floor(a[0]), Math.floor(a[1]), Math.floor(b[0]), Math.floor(b[1]))) { const j = i(x, y); if (j >= 0) { puffer[j] = f.nr; ton_[j] = t; kante[j] = 1; } }
    }
  }
  const leer = (x: number, y: number) => { const k = i(x, y); return k < 0 || puffer[k] < 0; };
  const rand: Punkt[] = [], aus: [Punkt, number, number][] = [];
  for (let y = oy; y < oy + H; y++) for (let x = ox; x < ox + W; x++) {
    const k = i(x, y);
    if (puffer[k] < 0) continue;
    if (kante[k] || leer(x + 1, y) || leer(x - 1, y) || leer(x, y + 1) || leer(x, y - 1)) rand.push([x, y]); else aus.push([[x, y], ton_[k], puffer[k]]);
  }
  return { rand, flaechen: aus };
}
