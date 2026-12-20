/**
 * Pixel-Studio: Vektorformen zeichnen und bearbeiten. Linien und Kurven (Catmull-Rom) werden pixelgenau
 * gerastert. Regel: Hat eine Zelle Formen, sind ihre Pixel genau deren Bild; wer die Pixel anders ändert,
 * macht aus den Formen Pixel (`formenPruefen`).
 */
import { lasso } from "./auswahl";
import { linie, type Punkt } from "./werkzeuge";
import { formKopie, type Form, type Knoten } from "./formdaten";
import { abtoenTabelle } from "./abtoenen";
import { form2dKnoten, koerper3d, type Form2D, type FormEinst, type Koerper } from "./formen";
import type { Projekt } from "./dokument";

/** die vier Ecken des Rahmens eines Körpers (Rahmen = die zwei gespeicherten Punkte) */
const rahmenEcken = (f: Form): Knoten[] => {
  const [a, b] = f.punkte, x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
};

/** Palettenwerte der fünf Tonstufen (−2 hell … +2 dunkel) einer Grundfarbe; ohne Grundfarbe bleibt nur der Rand */
export function toeneVon(palette: string[], grund: number): number[] {
  if (!grund) return [0, 0, 0, 0, 0];
  const heller = abtoenTabelle(palette, 1), dunkler = abtoenTabelle(palette, -1);
  const stufe = (t: number) => { let v = grund; for (let k = 0; k < Math.abs(t); k++) v = (t > 0 ? dunkler : heller)[v]; return v; };
  return [-2, -1, 0, 1, 2].map(stufe);
}

/** die Form als lückenlose Pixelfolge, ohne »L«-Ecken in den Kurven */
export function pfad(f: Form): Punkt[] {
  // Körper: der Rahmen (zum Anklicken); gezeichnet wird er in `rastern`
  const k = f.koerper && f.punkte.length >= 2 ? [...rahmenEcken(f), rahmenEcken(f)[0]] : f.punkte, n = k.length;
  if (!n) return [];
  const zu = f.zu && n > 2, aus: Punkt[] = [[k[0].x, k[0].y]];
  const fest = new Set(k.map(p => `${p.x},${p.y}`));
  const nah = (a: Punkt, b: Punkt) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
  const setze = (p: Punkt) => {
    const l = aus[aus.length - 1];
    if (l[0] === p[0] && l[1] === p[1]) return;
    const v = aus[aus.length - 2];
    if (v && nah(v, l) && nah(l, p) && Math.abs(v[0] - p[0]) === 1 && Math.abs(v[1] - p[1]) === 1 && !fest.has(`${l[0]},${l[1]}`)) aus.pop();
    aus.push(p);
  };
  const bis = (p: Punkt) => { const l = aus[aus.length - 1]; for (const q of linie(l[0], l[1], p[0], p[1]).slice(1)) setze(q); };
  const bei = (i: number) => k[zu ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < (zu ? n : n - 1); i++) {
    const a = bei(i - 1), b = bei(i), c = bei(i + 1), d = bei(i + 2);
    if (!f.rund || n < 3) { bis([c.x, c.y]); continue; }
    // an Ecken (und offenen Enden) zeigt die Tangente entlang der Sehne: dort bleibt ein Knick
    const t = (vor: Knoten, nach: Knoten, eck: boolean | undefined, x: "x" | "y") => (eck ? c[x] - b[x] : (nach[x] - vor[x]) / 2);
    const m1x = t(a, c, b.ecke, "x"), m1y = t(a, c, b.ecke, "y"), m2x = t(b, d, c.ecke, "x"), m2y = t(b, d, c.ecke, "y");
    const schritte = Math.ceil(Math.hypot(c.x - b.x, c.y - b.y) * 2) + 4;
    for (let s = 1; s <= schritte; s++) {
      const u = s / schritte, u2 = u * u, u3 = u2 * u;
      const h1 = 2 * u3 - 3 * u2 + 1, h2 = u3 - 2 * u2 + u, h3 = -2 * u3 + 3 * u2, h4 = u3 - u2;
      bis([Math.round(h1 * b.x + h2 * m1x + h3 * c.x + h4 * m2x), Math.round(h1 * b.y + h2 * m1y + h3 * c.y + h4 * m2y)]);
    }
  }
  return aus;
}

/** alle Formen einer Zelle zeichnen: erst die Fläche, darüber der Rand */
export function rastern(formen: Form[], w: number, h: number): Uint8Array {
  const z = new Uint8Array(w * h);
  for (const f of formen) {
    if (f.koerper && f.punkte.length >= 2) {
      const [a, b] = f.punkte, e = koerper3d(f.koerper.art, a.x, a.y, b.x, b.y), t = f.koerper.toene;
      const setze = (x: number, y: number, v: number) => { if (v && x >= 0 && y >= 0 && x < w && y < h) z[y * w + x] = v; };
      for (const [[x, y], s] of e.flaechen) setze(x, y, t[Math.max(0, Math.min(4, s + 2))]);
      for (const [x, y] of e.rand) setze(x, y, f.rand);
      continue;
    }
    const weg = pfad(f);
    if (f.zu && f.fuell && f.punkte.length > 2) {
      const a = lasso(weg, w, h);
      if (a) for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) if (!a.maske || a.maske[y * a.w + x]) z[(a.y + y) * w + a.x + x] = f.fuell;
    }
    if (f.rand) for (const [x, y] of weg) if (x >= 0 && y >= 0 && x < w && y < h) z[y * w + x] = f.rand;
  }
  return z;
}

export const formenVon = (p: Projekt, ebene: string, bild: number): Form[] | undefined => p.bilder[bild]?.formen?.[ebene];

/** die Pixel einer Zelle aus ihren Formen neu zeichnen; ohne Formen wird sie leer und wieder eine Pixelzelle */
export function zelleZeichnen(p: Projekt, ebene: string, bild: number) {
  const b = p.bilder[bild], l = b.formen?.[ebene] ?? [];
  p.zellen[ebene][bild] = rastern(l, p.breite, p.hoehe);
  if (!l.length && b.formen) { delete b.formen[ebene]; if (!Object.keys(b.formen).length) delete b.formen; }
}

/**
 * Nach einer Änderung an Pixeln: Formen, deren Zelle nicht mehr zu ihnen passt, fallen weg (die Pixel bleiben).
 * Gibt zurück, in wie vielen Zellen das passiert ist. Formen gelöschter Ebenen verschwinden still.
 */
export function formenPruefen(p: Projekt): number {
  let weg = 0;
  p.bilder.forEach((b, k) => {
    for (const [ebene, liste] of Object.entries(b.formen ?? {})) {
      const z = p.zellen[ebene]?.[k];
      if (z) {
        const soll = rastern(liste, p.breite, p.hoehe);
        if (soll.length === z.length && soll.every((v, i) => v === z[i])) continue;
        weg++;
      }
      delete b.formen![ebene];
    }
    if (b.formen && !Object.keys(b.formen).length) delete b.formen;
  });
  return weg;
}

/** Palettenwerte der Formen umsetzen (Farbe entfernt, getauscht, neue Palette) */
export function formFarben(p: Projekt, abb: (v: number) => number, ebene?: string) {
  for (const b of p.bilder) for (const [e, liste] of Object.entries(b.formen ?? {}))
    if (!ebene || e === ebene) for (const f of liste) { f.rand = abb(f.rand); f.fuell = abb(f.fuell); if (f.koerper) f.koerper.toene = f.koerper.toene.map(abb); }
}

/** Punkte aller Formen umrechnen und neu zeichnen (Leinwandgröße, Drehen, Skalieren) */
export function formenUmrechnen(p: Projekt, f: (k: Knoten) => { x: number; y: number }) {
  p.bilder.forEach((b, i) => {
    for (const [ebene, liste] of Object.entries(b.formen ?? {})) {
      for (const form of liste) form.punkte = form.punkte.map(k => { const n = f(k); return { ...k, x: Math.round(n.x), y: Math.round(n.y) }; });
      if (p.zellen[ebene]) zelleZeichnen(p, ebene, i);
    }
  });
}

/** Zwischenstand t (0…1) zweier Bilder: gleiche Form (Id und Punktzahl) wandert, alles andere bleibt wie in `a` */
export function formenZwischen(a: Form[], b: Form[], t: number): Form[] {
  return a.map(f => {
    const g = b.find(x => x.id === f.id), n = formKopie(f);
    if (g && g.punkte.length === f.punkte.length) n.punkte = n.punkte.map((k, i) => ({ ...k, x: Math.round(k.x + (g.punkte[i].x - k.x) * t), y: Math.round(k.y + (g.punkte[i].y - k.y) * t) }));
    return n;
  });
}

/** oberste Form unter (x, y): erst Ränder (auch knapp daneben), dann Flächen; sonst -1 */
export function formBei(formen: Form[], x: number, y: number, nah = 1): number {
  for (let i = formen.length - 1; i >= 0; i--) if (pfad(formen[i]).some(([a, b]) => Math.abs(a - x) <= nah && Math.abs(b - y) <= nah)) return i;
  for (let i = formen.length - 1; i >= 0; i--) {
    const f = formen[i];
    if (!f.zu || (f.punkte.length < 3 && !f.koerper)) continue;
    // Versatz, damit auch Formen außerhalb der Leinwand getroffen werden
    const xs = f.punkte.map(k => k.x), ys = f.punkte.map(k => k.y), x0 = Math.min(...xs) - 4, y0 = Math.min(...ys) - 4;
    const w = Math.max(...xs) - x0 + 5, h = Math.max(...ys) - y0 + 5;
    const a = lasso(pfad(f).map(([u, v]) => [u - x0, v - y0] as Punkt), w, h);
    const u = x - x0 - (a?.x ?? 0), v = y - y0 - (a?.y ?? 0);
    if (a && u >= 0 && v >= 0 && u < a.w && v < a.h && (!a.maske || a.maske[v * a.w + u])) return i;
  }
  return -1;
}

/** Mitten der Strecken: dort lässt sich ein neuer Punkt herausziehen (`nach` = Index davor) */
export function mitten(f: Form): { nach: number; x: number; y: number }[] {
  if (f.koerper) return [];
  const n = f.punkte.length;
  return f.punkte.slice(0, f.zu && n > 2 ? n : n - 1).map((a, i) => {
    const b = f.punkte[(i + 1) % n];
    return { nach: i, x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) };
  });
}

export type FormWerkzeug = "linie" | "rechteck" | "ellipse" | "vieleck" | "koerper";
export const FORM_WERKZEUGE: FormWerkzeug[] = ["linie", "rechteck", "ellipse", "vieleck", "koerper"];

/**
 * Die Form, die ein aufgezogener Rahmen (a nach b) im Vektormodus ergibt: Linie, Rechteck, Ellipse (acht Stützpunkte, rund),
 * 2D-Form oder 3D-Körper. `rand` und `fuell` sind Palettenwerte (fuell 0 = ohne Fläche). Ein bloßer Klick ergibt keine Form (null).
 */
export function formAusRahmen(werkzeug: FormWerkzeug, a: Punkt, b: Punkt, o: {
  id: string; rand: number; fuell: number; palette: string[]; form2d: Form2D; koerper: Koerper; einst: FormEinst;
}): Form | null {
  if (a[0] === b[0] && a[1] === b[1]) return null;
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  const kn = (l: Punkt[]): Knoten[] => l.map(([x, y]) => ({ x, y }));
  const mit = (punkte: Knoten[], zu: boolean, rund: boolean): Form => ({ id: o.id, punkte, zu, rund, rand: o.rand, fuell: zu ? o.fuell : 0 });
  switch (werkzeug) {
    case "linie": return mit(kn([a, b]), false, false);
    case "rechteck": return mit(kn([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), true, false);
    case "ellipse": {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
      return mit(kn(Array.from({ length: 8 }, (_, k) => [Math.round(cx + rx * Math.cos((k * Math.PI) / 4)), Math.round(cy + ry * Math.sin((k * Math.PI) / 4))] as Punkt)), true, true);
    }
    case "vieleck": { const k = form2dKnoten(o.form2d, x0, y0, x1, y1, o.einst); return mit(kn(k.punkte), true, k.rund); }
    case "koerper":
      return { ...mit(kn([[x0, y0], [x1, y1]]), true, false), koerper: { art: o.koerper, toene: toeneVon(o.palette, o.fuell) } };
  }
}
