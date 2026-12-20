/**
 * Pixel-Studio: Bewegung aus einem Bild erzeugen. Aus dem aktuellen Bild entstehen N Bilder, in denen
 * die gewählten Ebenen verschoben, gedreht, gestaucht, ausgeblendet … werden; die übrigen Ebenen
 * bleiben stehen (Hintergrund). Alles mit nächstem Nachbarn, damit keine neuen Farben entstehen.
 */
import { karteBilder } from "./karte";
import type { Projekt } from "./dokument";
import { ausschnittAuswahl, leeren, type Auswahl } from "./auswahl";
import { einsetzen } from "./werkzeuge";
import { ansichtenDrehen, drehen3d, scale2x, type Koerper, type Teil } from "./verformen";
import { EFFEKTE, effektBild, effektEinfuegen, effektPhasen, effektRahmen, istEffekt, STANDARD_FARBEN, type Effekt, type EffektWahl } from "./effekte";
import { tr } from "@/i18n";

export type Bewegung = "verschieben" | "huepfen" | "wackeln" | "drehen" | "pulsieren" | "atmen" | "blinken" | "ausblenden" | "einblenden" | "farbzyklus"
  | "portal" | "kreiseln" | "wiegen"
  | "hieb" | "stich" | "piek" | "ueberkopf" | "wirbeln"
  | Effekt;

/** Waffen-Bewegungen: wirken auf die ganze Ebene — die Waffe gehört deshalb auf eine eigene Ebene */
export const WAFFEN: Bewegung[] = ["hieb", "stich", "piek", "ueberkopf", "wirbeln"];
/** sinnvolle Startwerte, wenn man eine Waffen-Bewegung wählt */
export const WAFFEN_START: Partial<Record<Bewegung, Partial<BewegungsOptionen>>> = {
  hieb: { winkel: 140 }, ueberkopf: { winkel: 150 }, wirbeln: { winkel: 360 }, stich: { weite: 6 }, piek: { weite: 3 },
};

/** Gruppen der Auswahl: Bewegungen, Waffen und die Effekte aus effekte.ts */
export const BEWEGUNGS_GRUPPEN: { id: string; label: string }[] = [
  { id: "bewegung", label: tr("Bewegung") }, { id: "waffen", label: tr("Waffen") },
  { id: "teleport", label: tr("Teleport") }, { id: "heilen", label: tr("Heilen") }, { id: "zauberkreis", label: tr("Zauberkreis") },
];

export const BEWEGUNGEN: { id: Bewegung; icon: string; label: string; text: string; gruppe?: string }[] = [
  { id: "verschieben", icon: "➡️", label: tr("Verschieben"), text: tr("Gleitet um dx/dy; mit »Umlauf« kommt es auf der anderen Seite wieder herein (Wasser, Wolken, Förderband).") },
  { id: "huepfen", icon: "🦘", label: tr("Hüpfen"), text: tr("Springt hoch und landet wieder, unten kurz gestaucht.") },
  { id: "wackeln", icon: "〰️", label: tr("Wackeln"), text: tr("Zittert hin und her (Treffer, Kälte, Ärger).") },
  { id: "drehen", icon: "🔄", label: tr("Drehen"), text: tr("Dreht sich um die Mitte (Münze, Rad, Stern).") },
  { id: "pulsieren", icon: "💓", label: tr("Pulsieren"), text: tr("Wird größer und kleiner (Herz, Leuchten, Auswahl).") },
  { id: "atmen", icon: "😮‍💨", label: tr("Atmen"), text: tr("Hebt und senkt sich leicht von unten (Figur im Stand).") },
  { id: "blinken", icon: "✨", label: tr("Blinken"), text: tr("Wechselt zwischen sichtbar und unsichtbar.") },
  { id: "ausblenden", icon: "🌫️", label: tr("Ausblenden"), text: tr("Verschwindet Pixel für Pixel im Dither-Muster.") },
  { id: "einblenden", icon: "🌅", label: tr("Einblenden"), text: tr("Taucht Pixel für Pixel im Dither-Muster auf.") },
  { id: "farbzyklus", icon: "🌈", label: tr("Farbzyklus"), text: tr("Die Palettenfarben von … bis rotieren (Wasserfall, Lava, Neon).") },
  { id: "portal", icon: "🌀", label: tr("Portal"), text: tr("Wellen laufen quer durch Zeilen und Spalten, der Raum wabert (Portal, Hitze, Unterwasser, Zauber).") },
  { id: "kreiseln", icon: "🪙", label: tr("3D-Drehen"), text: tr("Dreht sich in 3D mit Perspektive um die senkrechte Achse (Münze, Schild, Portal-Tor); über 90° sieht man die Rückseite.") },
  { id: "wiegen", icon: "🌾", label: tr("Wiegen"), text: tr("Biegt sich hin und her, unten bleibt fest (Gras, Baum, Fahne, Flamme).") },
  { id: "hieb", icon: "🗡️", label: tr("Hieb"), text: tr("Waffe: ausholen, schnell durchziehen, zurück — um den Griff gedreht (Schwert, Dolch, Keule)."), gruppe: "waffen" },
  { id: "stich", icon: "🔱", label: tr("Stich"), text: tr("Waffe: zurückziehen und weit nach vorn stoßen, entlang der Klinge (Speer, Degen, Lanze)."), gruppe: "waffen" },
  { id: "piek", icon: "👉", label: tr("Piek"), text: tr("Waffe: zwei kurze, schnelle Stöße nach vorn (Dolch, Stock, Finger)."), gruppe: "waffen" },
  { id: "ueberkopf", icon: "🪓", label: tr("Überkopf"), text: tr("Waffe: weit hinter den Kopf ausholen und mit Wucht nach vorn unten schlagen (Axt, Hammer, Stab)."), gruppe: "waffen" },
  { id: "wirbeln", icon: "🌀", label: tr("Wirbeln"), text: tr("Waffe: dreht sich um ihre Mitte (Stab, geworfene Axt, Bumerang)."), gruppe: "waffen" },
  ...EFFEKTE.map(e => ({ id: e.id, icon: e.icon, label: e.label, text: e.text, gruppe: e.gruppe })),
];

/** Effekte (Teleport, Heilen, Zauberkreis) nutzen dazu farbe, phasen, zahl und links aus EffektWahl */
export interface BewegungsOptionen extends EffektWahl {
  art: Bewegung;
  bilder: number;
  dx: number;
  dy: number;
  umlauf: boolean;
  /** Pixel (Hüpfhöhe, Wackelweite) */
  weite: number;
  /** Grad für »drehen« */
  winkel: number;
  /** 0…1 für pulsieren/atmen */
  staerke: number;
  farbVon: number;
  farbBis: number;
  /** Zahl der Wellen über die Bildbreite für »portal« */
  wellen: number;
  /** »kreiseln«: angenommener Körper (Kreis → Kugel, Quadrat → Würfel, Vorder- + Seitenbild) */
  koerper: Koerper;
  /** »kreiseln« mit Körper »ansichten«: Index des Bilds mit der Seitenansicht */
  seitenBild: number;
  /** »kreiseln« mit Körper »ansichten«: das Seitenbild schaut nach links (sonst nach rechts) */
  seiteLinks?: boolean;
  /** Waffen: der Griff ist sonst das untere (bei waagrechter Waffe das linke) Ende */
  griffTauschen: boolean;
  /** Waffen: Wischspur (gerasterte Zwischenlagen) bei schnellen Bewegungen */
  spur: boolean;
}

export const STANDARD_BEWEGUNG: BewegungsOptionen = { art: "huepfen", bilder: 8, dx: 8, dy: 0, umlauf: true, weite: 4, winkel: 360, staerke: 0.2, farbVon: 1, farbBis: 4, wellen: 1.5, koerper: "flach", seitenBild: -1, griffTauschen: false, spur: true };

/** 4×4-Bayer-Schwellen (0…15) fürs Dither-Blenden */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Zelle um ganze Pixel versetzen; mit Umlauf kommt Hinausgeschobenes gegenüber wieder herein */
export function versetzt(z: Uint8Array, w: number, h: number, dx: number, dy: number, umlauf: boolean) {
  const n = new Uint8Array(z.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = x + dx, b = y + dy;
    if (umlauf) { a = ((a % w) + w) % w; b = ((b % h) + h) % h; }
    else if (a < 0 || b < 0 || a >= w || b >= h) continue;
    n[b * w + a] = z[y * w + x];
  }
  return n;
}

/** Skalieren um einen Ankerpunkt (ax, ay in Pixeln), nächster Nachbar */
export function skaliertUm(z: Uint8Array, w: number, h: number, sx: number, sy: number, ax: number, ay: number) {
  const n = new Uint8Array(z.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const qx = Math.floor((x + 0.5 - ax) / sx + ax), qy = Math.floor((y + 0.5 - ay) / sy + ay);
    if (qx >= 0 && qy >= 0 && qx < w && qy < h) n[y * w + x] = z[qy * w + qx];
  }
  return n;
}

/** Drehen um die Bildmitte (Grad, im Uhrzeigersinn), nächster Nachbar */
export function gedreht(z: Uint8Array, w: number, h: number, grad: number) {
  const n = new Uint8Array(z.length), r = grad * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), mx = w / 2, my = h / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + 0.5 - mx, py = y + 0.5 - my;
    const qx = Math.floor(c * px + s * py + mx), qy = Math.floor(-s * px + c * py + my);
    if (qx >= 0 && qy >= 0 && qx < w && qy < h) n[y * w + x] = z[qy * w + qx];
  }
  return n;
}

/** unterste belegte Zeile + 1 (für Anker »unten«); leer → h */
function boden(z: Uint8Array, w: number, h: number) {
  for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++) if (z[y * w + x]) return y + 1;
  return h;
}

/** oberste belegte Zeile (leer → 0) */
function decke(z: Uint8Array, w: number, h: number) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (z[y * w + x]) return y;
  return 0;
}

/** in jedem Zielpixel (x, y) das Quellpixel (qx, qy) nehmen; außerhalb bleibt es leer */
function abgetastet(z: Uint8Array, w: number, h: number, quelle: (x: number, y: number) => [number, number]) {
  const n = new Uint8Array(z.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [qx, qy] = quelle(x, y);
    if (qx >= 0 && qy >= 0 && qx < w && qy < h) n[y * w + x] = z[qy * w + qx];
  }
  return n;
}

/** 3D-Drehung um die senkrechte Achse durch die Mitte des Inhalts, auf die Zellgröße zugeschnitten */
function kreiselt(z: Uint8Array, w: number, h: number, grad: number, koerper: Koerper, seite?: Uint8Array, seiteLinks = false) {
  let x0 = w, x1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (z[y * w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  if (x1 < 0) return z.slice();
  const bw = x1 - x0 + 1, teil = new Uint8Array(bw * h);
  for (let y = 0; y < h; y++) teil.set(z.subarray(y * w + x0, y * w + x1 + 1), y * bw);
  const d = koerper === "ansichten" && seite ? ansichtenDrehen({ teil, w: bw, h }, { teil: seite, w, h }, grad, 0, 0, { seiteLinks }) : drehen3d({ teil, w: bw, h }, grad, 0, 0, koerper), n = new Uint8Array(z.length);
  const ox = Math.round(x0 + bw / 2 - d.w / 2), oy = Math.round(h / 2 - d.h / 2);
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) {
    const v = d.teil[y * d.w + x], X = ox + x, Y = oy + y;
    if (v && X >= 0 && Y >= 0 && X < w && Y < h) n[Y * w + X] = v;
  }
  return n;
}

/**
 * Längsachse der Waffe (Hauptachse der belegten Pixel): Griff, Richtung Griff → Spitze, Mitte.
 * Der Griff ist das untere Ende (bei waagrechter Waffe das linke), mit `tauschen` das andere.
 */
export function waffenAchse(z: Uint8Array, w: number, h: number, tauschen = false) {
  let n = 0, mx = 0, my = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (z[y * w + x]) { n++; mx += x + 0.5; my += y + 0.5; }
  if (!n) return null;
  mx /= n; my /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (z[y * w + x]) { const a = x + 0.5 - mx, b = y + 0.5 - my; sxx += a * a; syy += b * b; sxy += a * b; }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), dx = Math.cos(th), dy = Math.sin(th);
  let lo = Infinity, hi = -Infinity;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (z[y * w + x]) { const p = (x + 0.5 - mx) * dx + (y + 0.5 - my) * dy; lo = Math.min(lo, p); hi = Math.max(hi, p); }
  const A = [mx + dx * lo, my + dy * lo], B = [mx + dx * hi, my + dy * hi];
  // unten = größeres y; fast waagrecht: links
  let griffA = Math.abs(A[1] - B[1]) > 0.5 ? A[1] > B[1] : A[0] < B[0];
  if (tauschen) griffA = !griffA;
  const [g, s] = griffA ? [A, B] : [B, A], laenge = Math.hypot(s[0] - g[0], s[1] - g[1]) || 1;
  return { gx: g[0], gy: g[1], rx: (s[0] - g[0]) / laenge, ry: (s[1] - g[1]) / laenge, mx, my, laenge };
}

/** Schlüsselbilder (Zeit 0…1, Wert) weich verbunden (smoothstep) */
function kurve(keys: [number, number][], t: number) {
  for (let i = 1; i < keys.length; i++) {
    const [t0, v0] = keys[i - 1], [t1, v1] = keys[i];
    if (t <= t1) { const u = (t - t0) / (t1 - t0 || 1); return v0 + (v1 - v0) * u * u * (3 - 2 * u); }
  }
  return keys[keys.length - 1][1];
}
const KURVEN: Partial<Record<Bewegung, [number, number][]>> = {
  hieb: [[0, 0], [0.25, -0.35], [0.5, 0.65], [0.75, 0.65], [1, 0]],
  ueberkopf: [[0, 0], [0.35, -0.6], [0.55, 0.45], [0.7, 0.4], [1, 0]],
  stich: [[0, 0], [0.3, -0.3], [0.5, 1], [0.7, 1], [1, 0]],
  piek: [[0, 0], [0.2, 1], [0.4, 0], [0.6, 1], [0.8, 0], [1, 0]],
};

/** 8-fach mit Scale2x vergrößerte Zelle (RotSprite), je Quelle einmal berechnet */
const GROSS = new WeakMap<Uint8Array, Teil>();
function gedrehtUm(z: Uint8Array, w: number, h: number, grad: number, px: number, py: number) {
  if (grad % 360 === 0) return z.slice();
  let g = GROSS.get(z);
  if (!g) { g = { teil: z, w, h }; for (let i = 0; i < 3; i++) g = scale2x(g); GROSS.set(z, g); }
  const G = g, f = G.w / w, r = grad * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  const n = new Uint8Array(z.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x + 0.5 - px, v = y + 0.5 - py;
    const qx = Math.floor((c * u + s * v + px) * f), qy = Math.floor((-s * u + c * v + py) * f);
    if (qx >= 0 && qy >= 0 && qx < G.w && qy < G.h) n[y * w + x] = G.teil[qy * G.w + qx];
  }
  // dünne Klingen (1 Pixel) reißen beim Rückwärts-Abtasten auf: jedes Quellpixel zusätzlich vorwärts setzen, wo noch Lücke ist
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = z[y * w + x];
    if (!v) continue;
    const u = x + 0.5 - px, q = y + 0.5 - py, X = Math.floor(c * u - s * q + px), Y = Math.floor(s * u + c * q + py);
    if (X >= 0 && Y >= 0 && X < w && Y < h && !n[Y * w + X]) n[Y * w + X] = v;
  }
  return n;
}

/** Waffen-Bewegung: drehen um den Griff (Hieb, Überkopf), um die Mitte (Wirbeln) oder schieben entlang der Klinge */
function waffenBild(z: Uint8Array, w: number, h: number, o: BewegungsOptionen, k: number, n: number) {
  const a = waffenAchse(z, w, h, o.griffTauschen);
  if (!a) return z.slice();
  const drehen = o.art === "hieb" || o.art === "ueberkopf" || o.art === "wirbeln";
  const wert = (t: number) => o.art === "wirbeln" ? o.winkel * t : (drehen ? o.winkel : o.weite) * kurve(KURVEN[o.art]!, t);
  const lage = (v: number) => o.art === "wirbeln" ? gedrehtUm(z, w, h, v, a.mx, a.my)
    : drehen ? gedrehtUm(z, w, h, v, a.gx, a.gy) : versetzt(z, w, h, Math.round(a.rx * v), Math.round(a.ry * v), false);
  const v1 = wert(k / n), bild = lage(v1);
  if (!o.spur || k === 0) return bild;
  // Wischspur: Zwischenlagen seit dem letzten Bild, im Schachbrett und nur dort, wo noch nichts ist
  const v0 = wert((k - 1) / n), m = Math.min(4, Math.floor(Math.abs(v1 - v0) / (drehen ? 15 : 2)));
  for (let i = m; i >= 1; i--) {
    const g = lage(v0 + (v1 - v0) * i / (m + 1));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const j = y * w + x;
      if (!bild[j] && g[j] && (x + y + i) % 2 === 0) bild[j] = g[j];
    }
  }
  return bild;
}

/** Bild k von n der Bewegung aus der Zelle z (`seite`: Zelle der Seitenansicht für »kreiseln« mit Vorder- + Seitenbild) */
export function bewegungsBild(z: Uint8Array, w: number, h: number, o: BewegungsOptionen, k: number, seite?: Uint8Array): Uint8Array {
  const n = Math.max(1, o.bilder), t = k / n, tEnde = n > 1 ? k / (n - 1) : 1;
  switch (o.art) {
    case "verschieben": return versetzt(z, w, h, Math.round(o.dx * t), Math.round(o.dy * t), o.umlauf);
    case "huepfen": {
      const hoch = Math.round(o.weite * Math.sin(Math.PI * t));
      const unten = boden(z, w, h);
      // am Boden (erstes Bild) kurz gestaucht
      const basis = k === 0 && n > 2 ? skaliertUm(z, w, h, 1.15, 0.85, w / 2, unten) : z;
      return versetzt(basis, w, h, 0, -hoch, false);
    }
    case "wackeln": return versetzt(z, w, h, k % 2 === 0 ? 0 : (k % 4 === 1 ? o.weite : -o.weite), 0, false);
    case "drehen": return gedreht(z, w, h, o.winkel * t);
    case "pulsieren": { const f = 1 + o.staerke * Math.sin(2 * Math.PI * t); return skaliertUm(z, w, h, f, f, w / 2, h / 2); }
    case "atmen": { const f = 1 + o.staerke * 0.5 * Math.sin(2 * Math.PI * t); return skaliertUm(z, w, h, 1, f, w / 2, boden(z, w, h)); }
    case "blinken": return t < 0.5 ? z.slice() : new Uint8Array(z.length);
    case "ausblenden": case "einblenden": {
      const sicht = o.art === "ausblenden" ? 1 - tEnde : tEnde, nz = new Uint8Array(z.length);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (z[i] && BAYER[(y & 3) * 4 + (x & 3)] < Math.round(sicht * 16)) nz[i] = z[i];
      }
      return nz;
    }
    case "portal": {
      // Zeilen wandern mit einer Welle über y, Spalten mit einer über x; die Phase läuft einmal herum (Schleife)
      const ph = 2 * Math.PI * t, f = 2 * Math.PI * Math.max(0.5, o.wellen), A = o.weite;
      return abgetastet(z, w, h, (x, y) => [
        Math.floor(x + 0.5 - A * Math.sin(f * (y + 0.5) / h - ph)),
        Math.floor(y + 0.5 - A * Math.sin(f * (x + 0.5) / w - ph)),
      ]);
    }
    case "kreiseln": return kreiselt(z, w, h, o.winkel * t, o.koerper, seite, o.seiteLinks);
    case "hieb": case "stich": case "piek": case "ueberkopf": case "wirbeln": return waffenBild(z, w, h, o, k, n);
    case "wiegen": {
      // oben schwingt am weitesten, die unterste Zeile des Inhalts steht fest
      const unten = boden(z, w, h), oben = decke(z, w, h), hoehe = Math.max(1, unten - oben), aus = o.weite * Math.sin(2 * Math.PI * t);
      return abgetastet(z, w, h, (x, y) => {
        const r = Math.max(0, Math.min(1, (unten - y - 0.5) / hoehe));
        return [x - Math.round(aus * r * r), y];
      });
    }
    case "farbzyklus": {
      const a = Math.min(o.farbVon, o.farbBis), b = Math.max(o.farbVon, o.farbBis), m = b - a + 1;
      const schritt = Math.round(t * m);
      return z.map(v => v >= a && v <= b ? a + (((v - a + schritt) % m) + m) % m : v);
    }
    default: {
      // Effekte ohne Projekt (Farben = Palettenplätze 1…6); im Editor laufen sie über bewegungEinfuegen
      const ph = effektPhasen(o.art, o.phasen)[0];
      return effektBild(o.art, ph.id, z, effektRahmen([z], w, h, STANDARD_FARBEN, o), k, n, true);
    }
  }
}

/**
 * Wie weit die Bewegung über die Auswahl (w × h, Inhalt `z`) hinausragt: je Seite Pixel. Gerechnet auf einer
 * Leinwand mit Rand rundum (die Mitte bleibt gleich), über alle Bilder. Mit Umlauf bleibt alles in der Auswahl.
 * `mehr`: die Bewegung reicht bis an den Rand der Probe, der wahre Bedarf ist größer.
 */
export function bewegungsPlatz(z: Uint8Array, w: number, h: number, o: BewegungsOptionen, seite?: Uint8Array) {
  const leer = { links: 0, rechts: 0, oben: 0, unten: 0, mehr: false };
  if (istEffekt(o.art) || (o.art === "verschieben" && o.umlauf)) return leer;
  const rand = Math.max(16, Math.min(48, Math.max(w, h))), W = w + 2 * rand, H = h + 2 * rand;
  const gross = (q: Uint8Array) => { const n = new Uint8Array(W * H); for (let y = 0; y < h; y++) n.set(q.subarray(y * w, (y + 1) * w), (y + rand) * W + rand); return n; };
  const G = gross(z), S = seite && gross(seite);
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let k = 0; k < Math.max(1, o.bilder); k++) {
    const b = bewegungsBild(G, W, H, o, k, S);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (b[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return leer;
  const links = Math.max(0, rand - x0), rechts = Math.max(0, x1 + 1 - (rand + w)), oben = Math.max(0, rand - y0), unten = Math.max(0, y1 + 1 - (rand + h));
  return { links, rechts, oben, unten, mehr: x0 === 0 || y0 === 0 || x1 === W - 1 || y1 === H - 1 };
}

/**
 * Die Bewegung auf bestehende Bilder legen: Bild `von`…`bis` bekommt der Reihe nach Bild 1…n der Bewegung (n = Anzahl der
 * Bilder), jedes aus seinem eigenen Inhalt. Es entstehen keine neuen Bilder. Mit `auswahl` (aus dem ersten Bild gewählt)
 * bewegt sich nur dieser Teil in jedem Bild, der Rest bleibt stehen. Gibt die Zahl der bewegten Bilder zurück.
 */
export function bewegungAufBereich(p: Projekt, von: number, bis: number, ebenen: string[], o: BewegungsOptionen, auswahl?: Auswahl | null) {
  const n = bis - von + 1;
  if (n < 2 || istEffekt(o.art)) return 0;
  const op = { ...o, bilder: n };
  for (const id of ebenen) {
    const quelle = p.zellen[id].slice(von, bis + 1).map(z => z.slice());
    quelle.forEach((z, k) => {
      if (!auswahl) { p.zellen[id][von + k] = bewegungsBild(z, p.breite, p.hoehe, op, k); return; }
      const erg = bewegungsBild(ausschnittAuswahl(z, p.breite, auswahl), auswahl.w, auswahl.h, op, k), neu = z.slice();
      leeren(neu, p.breite, auswahl);
      einsetzen(neu, p.breite, p.hoehe, erg, auswahl.w, auswahl.h, auswahl.x, auswahl.y);
      p.zellen[id][von + k] = neu;
    });
  }
  return n;
}

/**
 * Die Bewegung ins Projekt schreiben: Bild `bild` wird Bild 1 der Bewegung, dahinter kommen n − 1 neue
 * Bilder. Gewählte Ebenen bewegen sich, die übrigen werden kopiert. Ein Tag mit dem Namen der Bewegung
 * markiert die Bilder. Effekte (Teleport, Heilen, Zauberkreis) haben eigene Abschnitte und Tags und malen
 * nur auf `malEbene` (die aktive Ebene). Mit `auswahl` bewegt sich nur deren Inhalt (im Rechteck, Rest bleibt stehen).
 */
export function bewegungEinfuegen(p: Projekt, bild: number, ebenen: string[], o: BewegungsOptionen, dauer: number, tag: string, malEbene?: string, auswahl?: Auswahl | null) {
  if (istEffekt(o.art)) return effektEinfuegen(p, bild, ebenen, o.art, o, dauer, malEbene);
  const n = Math.max(2, Math.min(o.bilder, 64 - p.bilder.length + 1));
  const quelle = Object.fromEntries(p.ebenen.map(e => [e.id, p.zellen[e.id][bild].slice()]));
  // Seitenansicht vor dem Einfügen der neuen Bilder merken (danach verschieben sich die Nummern)
  const mitSeite = o.art === "kreiseln" && o.koerper === "ansichten" && o.seitenBild >= 0 && o.seitenBild < p.bilder.length;
  const seite = Object.fromEntries(p.ebenen.map(e => [e.id, mitSeite ? p.zellen[e.id][o.seitenBild].slice() : undefined]));
  p.bilder.splice(bild + 1, 0, ...Array.from({ length: n - 1 }, () => ({ dauer })));
  p.bilder[bild].dauer = dauer;
  // in der Auswahl: ihr Inhalt wird bewegt (einmal herausgeschnitten, damit Rechnungen je Quelle gemerkt bleiben)
  const teil = auswahl ? Object.fromEntries(p.ebenen.map(e => [e.id, ausschnittAuswahl(quelle[e.id], p.breite, auswahl)])) : null;
  const seitenTeil = auswahl ? Object.fromEntries(p.ebenen.map(e => [e.id, seite[e.id] && ausschnittAuswahl(seite[e.id]!, p.breite, auswahl)])) : null;
  const bewege = (id: string, k: number) => {
    const op = { ...o, bilder: n };
    if (!auswahl || !teil || !seitenTeil) return bewegungsBild(quelle[id], p.breite, p.hoehe, op, k, seite[id]);
    const erg = bewegungsBild(teil[id], auswahl.w, auswahl.h, op, k, seitenTeil[id]), z = quelle[id].slice();
    leeren(z, p.breite, auswahl);
    einsetzen(z, p.breite, p.hoehe, erg, auswahl.w, auswahl.h, auswahl.x, auswahl.y);
    return z;
  };
  for (const e of p.ebenen) {
    const neu = Array.from({ length: n }, (_, k) => ebenen.includes(e.id) ? bewege(e.id, k) : quelle[e.id].slice());
    p.zellen[e.id].splice(bild, 1, ...neu);
  }
  for (const t of p.tags) { if (t.von > bild) t.von += n - 1; if (t.bis >= bild) t.bis += n - 1; }
  karteBilder(p, v => (v > bild ? v + n - 1 : v));
  p.tags.push({ name: tag, von: bild, bis: bild + n - 1 });
  return n;
}

