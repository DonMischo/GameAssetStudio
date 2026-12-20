/**
 * Pixel-Studio: Effekte für »🎬 Effekte erzeugen«, in drei Gruppen.
 * - Teleport: die Figur verschwindet (Abschnitt »weg«) und erscheint (»an«): verwischt, gescannt,
 *   in Streifen zerschnitten, wie ein alter Fernseher, in den Himmel und zurück oder in Rauch.
 * - Heilen: aufsteigende Pluszeichen, Heilzahl, Glanz, Bodenkreis, Lebensbalken, Lichtstrahl.
 * - Zauberkreis: Runenring, Wabengitter, Doppelring, Lichtsäule, Siegel, Funkenspirale. Erst »auf«
 *   (aufbauen), dann »kreisen«: ein Abschnitt, der sich nahtlos wiederholt.
 * Maße hängen an der Größe der Figur (Vorbild: Figur 96 px hoch, ein Lichtstrahl dort 120 px). Fehlende
 * Farben kommen in die Palette. Kein Weichzeichnen: nächster Nachbar und Dither, damit es Pixelgrafik bleibt.
 */
import { karteBilder } from "./karte";
import { hexZuRgb, MAX_BILDER, MAX_EBENEN, MAX_FARBEN, neueId, rgbZuHex, type Projekt } from "./dokument";
import { blitzLinie, flug, schleife, schwarm, zufall } from "./teilchen";
import { tr } from "@/i18n";

export type EffektGruppe = "teleport" | "heilen" | "zauberkreis" | "elemente";
export type Effekt = "smear" | "scan" | "glitch" | "crt" | "himmelsprung" | "rauchschritt"
  | "pluszeichen" | "heilzahl" | "minzglanz" | "bodenkreis" | "lebensbalken" | "lichtstrahl"
  | "runenring" | "wabengitter" | "doppelring" | "lichtsaeule" | "siegel" | "funkenspirale"
  | "feuer" | "wasser" | "eis" | "blitz";

export interface EffektDef {
  id: Effekt; gruppe: EffektGruppe; icon: string; label: string; text: string;
  /** Standardfarbe (hex) */
  farbe: string;
  /** Bilder je Abschnitt und Dauer je Bild (ms), wie im Vorbild */
  bilder: number; dauer: number;
  /** hat eine Richtung (nach rechts, umschaltbar nach links) */
  richtung?: boolean;
  /** läuft als nahtlose Schleife (Bild n wäre wieder Bild 1) */
  schleife?: boolean;
}

const MINZE = "#5ee6b0", GOLD = "#ffcc4d";
export const EFFEKTE: EffektDef[] = [
  { id: "smear", gruppe: "teleport", icon: "💨", label: tr("Wischsprung"), farbe: MINZE, bilder: 6, dauer: 50, richtung: true, text: tr("Weg: verwischt blitzschnell zur Seite. An: vier minzgrüne Nachbilder schnappen ein, die Figur rutscht noch ein Stück (Smear Dash).") },
  { id: "scan", gruppe: "teleport", icon: "📠", label: tr("Scanstrahl"), farbe: GOLD, bilder: 8, dauer: 50, text: tr("Eine goldene Linie löscht die Figur von oben nach unten und druckt sie beim Erscheinen Zeile für Zeile wieder hin (Scan Beam).") },
  { id: "glitch", gruppe: "teleport", icon: "⚡", label: tr("Glitch"), farbe: MINZE, bilder: 8, dauer: 50, text: tr("Die Figur zerfällt in sechs Streifen, die immer weiter auseinanderzittern; beim Erscheinen schnappen sie zurück (Glitch Slices).") },
  { id: "crt", gruppe: "teleport", icon: "📺", label: tr("Röhre aus"), farbe: "#cfefff", bilder: 8, dauer: 40, text: tr("Zieht sich wie ein alter Röhrenfernseher zur Linie und dann zum Punkt zusammen; beim Erscheinen umgekehrt (CRT Collapse).") },
  { id: "himmelsprung", gruppe: "teleport", icon: "🚀", label: tr("Himmelssprung"), farbe: "#bfe3ff", bilder: 7, dauer: 50, text: tr("Schießt oben aus dem Bild; beim Erscheinen fällt sie von oben herein und staucht sich bei der Landung (Sky Drop).") },
  { id: "rauchschritt", gruppe: "teleport", icon: "💭", label: tr("Rauchschritt"), farbe: "#d6dbe2", bilder: 8, dauer: 60, richtung: true, text: tr("Verschwindet in sieben Rauchwolken und tritt beim Erscheinen aus einer zweiten Wolke heraus (Smoke Step).") },
  { id: "pluszeichen", gruppe: "heilen", icon: "➕", label: tr("Pluszeichen"), farbe: MINZE, bilder: 12, dauer: 60, text: tr("Acht Pluszeichen steigen um die Figur auf und verblassen (Rising Pluses).") },
  { id: "heilzahl", gruppe: "heilen", icon: "🔢", label: tr("Heilzahl"), farbe: MINZE, bilder: 10, dauer: 70, text: tr("Eine Zahl wie »+30« springt neben der Figur auf, steigt und verblasst (Heal Number).") },
  { id: "minzglanz", gruppe: "heilen", icon: "🌿", label: tr("Glanz"), farbe: MINZE, bilder: 9, dauer: 60, text: tr("Die Figur blitzt kurz weiß auf, dann klingt ein grüner Schimmer ab (Mint Glow).") },
  { id: "bodenkreis", gruppe: "heilen", icon: "⭕", label: tr("Bodenkreis"), farbe: MINZE, bilder: 8, dauer: 60, text: tr("Zwei flache Ringe wachsen von den Füßen aus nach außen (Ground Circle).") },
  { id: "lebensbalken", gruppe: "heilen", icon: "❤️", label: tr("Lebensbalken"), farbe: MINZE, bilder: 10, dauer: 60, text: tr("Über dem Kopf füllt sich der Lebensbalken hinter einem blassen Zielbalken und blitzt dann auf (Bar Fill).") },
  { id: "lichtstrahl", gruppe: "heilen", icon: "🔆", label: tr("Lichtstrahl"), farbe: MINZE, bilder: 8, dauer: 60, text: tr("Ein Lichtstrahl fällt von oben auf die Figur und wird schmaler, bis er weg ist (Light Pillar).") },
  { id: "runenring", gruppe: "zauberkreis", icon: "🔯", label: tr("Runenring"), farbe: GOLD, bilder: 8, dauer: 40, text: tr("Ein Ring zeichnet sich selbst, acht Runen springen auf, wo die Linie vorbeikommt; beim Kreisen läuft ein Licht herum (Rune Ring).") },
  { id: "wabengitter", gruppe: "zauberkreis", icon: "⬢", label: tr("Wabengitter"), farbe: MINZE, bilder: 8, dauer: 50, text: tr("19 Sechsecke leuchten von der Mitte nach außen auf, Ring für Ring; beim Kreisen läuft eine Welle nach außen (Hex Grid).") },
  { id: "doppelring", gruppe: "zauberkreis", icon: "💫", label: tr("Doppelring"), farbe: GOLD, bilder: 8, dauer: 60, text: tr("Zwei Ringe erscheinen in der Luft und drehen sich gegeneinander, mit zwölf Zeichen-Punkten (Double Ring).") },
  { id: "lichtsaeule", gruppe: "zauberkreis", icon: "🌟", label: tr("Lichtsäule"), farbe: GOLD, bilder: 12, dauer: 60, text: tr("Der Kreis lädt sich auf, dann schießt eine Säule aus Licht hoch und wird schmaler (Pillar of Light).") },
  { id: "siegel", gruppe: "zauberkreis", icon: "🔮", label: tr("Siegel"), farbe: "#b07cff", bilder: 10, dauer: 50, text: tr("Ein Siegel aus 13 × 13 Pixeln fällt von oben und stempelt sich platt auf den Boden, 1,7-fach breit gequetscht (Sigil Stamp).") },
  { id: "funkenspirale", gruppe: "zauberkreis", icon: "✴️", label: tr("Funkenspirale"), farbe: GOLD, bilder: 12, dauer: 50, text: tr("36 Funken drehen sich in drei Spiralarmen zu einem Ring auf, der weiterkreist (Particle Spiral).") },
  { id: "feuer", gruppe: "elemente", icon: "🔥", label: tr("Feuer"), farbe: "#ff7a2e", bilder: 12, dauer: 70, schleife: true, text: tr("Flammenzungen steigen um die Figur auf, werden kleiner und dunkler; nahtlose Schleife (Fackel, Lagerfeuer, brennende Figur).") },
  { id: "wasser", gruppe: "elemente", icon: "💧", label: tr("Wasser"), farbe: "#4fa8ff", bilder: 12, dauer: 80, schleife: true, text: tr("Blasen schweben wackelnd nach oben, dazwischen springen Tropfen; nahtlose Schleife (unter Wasser, Regen, Brunnen).") },
  { id: "eis", gruppe: "elemente", icon: "❄️", label: tr("Eis"), farbe: "#8fe3ff", bilder: 10, dauer: 60, text: tr("Die Figur friert mit Reif an, Eissplitter platzen nach außen und fallen, am Boden bildet sich Frost (Frost Burst).") },
  { id: "blitz", gruppe: "elemente", icon: "⚡", label: tr("Blitz"), farbe: "#ffe85e", bilder: 10, dauer: 50, text: tr("Ein zackiger Blitz schlägt von oben in die Figur, sie blitzt weiß auf, Funken sprühen (Lightning Strike). Jedes Bild zuckt anders.") },
];

/** Abschnitte je Gruppe: `tag` hängt am Namen des Tags, `name` steht in der Auswahl */
export const PHASEN: Record<EffektGruppe, { id: string; tag: string; name: string }[]> = {
  teleport: [{ id: "weg", tag: "weg", name: tr("verschwinden") }, { id: "an", tag: "an", name: tr("erscheinen") }],
  heilen: [{ id: "heilen", tag: "", name: tr("heilen") }],
  zauberkreis: [{ id: "auf", tag: "auf", name: tr("aufbauen") }, { id: "kreisen", tag: "kreisen", name: tr("kreisen (Schleife)") }],
  elemente: [{ id: "spiel", tag: "", name: tr("abspielen") }],
};
const SCHLEIFE = [{ id: "kreisen", tag: "", name: tr("Schleife") }];
export type PhasenWahl = "beide" | "erste" | "zweite";

/** Einstellungen eines Effekts (Teil der Bewegungs-Optionen) */
export interface EffektWahl { farbe?: string; phasen?: PhasenWahl; zahl?: number; links?: boolean }

export const istEffekt = (art: string): art is Effekt => EFFEKTE.some(e => e.id === art);
export const effektDef = (art: Effekt) => EFFEKTE.find(e => e.id === art)!;
export function effektPhasen(art: Effekt, wahl: PhasenWahl = "beide") {
  const def = effektDef(art), alle = def.schleife ? SCHLEIFE : PHASEN[def.gruppe];
  return alle.length < 2 || wahl === "beide" ? alle : [alle[wahl === "erste" ? 0 : 1]];
}

// ───────────────────────── Farben ─────────────────────────

export type Rolle = "haupt" | "hell" | "dunkel" | "weiss" | "rauch" | "rauchDunkel";
export type EffektFarben = Record<Rolle, number>;
const ROLLEN: Record<Effekt, Rolle[]> = {
  smear: ["haupt", "hell", "weiss", "rauch", "rauchDunkel"], scan: ["haupt", "hell", "weiss"], glitch: ["haupt", "hell"],
  crt: ["haupt", "hell", "weiss"], himmelsprung: ["haupt", "hell", "weiss", "rauch", "rauchDunkel"], rauchschritt: ["haupt", "hell", "dunkel"],
  pluszeichen: ["haupt", "hell", "weiss"], heilzahl: ["haupt", "dunkel", "weiss"], minzglanz: ["haupt", "hell", "weiss"],
  bodenkreis: ["haupt", "hell"], lebensbalken: ["haupt", "hell", "dunkel", "weiss"], lichtstrahl: ["haupt", "hell", "weiss"],
  runenring: ["haupt", "hell", "weiss"], wabengitter: ["haupt", "hell", "weiss"], doppelring: ["haupt", "hell", "weiss"],
  lichtsaeule: ["haupt", "hell", "weiss"], siegel: ["haupt", "hell", "weiss", "rauch", "rauchDunkel"], funkenspirale: ["haupt", "hell", "weiss"],
  feuer: ["haupt", "hell", "dunkel", "weiss"], wasser: ["haupt", "hell", "dunkel", "weiss"], eis: ["haupt", "hell", "dunkel", "weiss"], blitz: ["haupt", "hell", "dunkel", "weiss"],
};
/** Ersatz, wenn ohne Projekt gemalt wird (Tests, Vorschau): Palettenplätze 1…6 */
export const STANDARD_FARBEN: EffektFarben = { haupt: 1, hell: 2, dunkel: 3, weiss: 4, rauch: 5, rauchDunkel: 6 };

function mische(a: string, b: string, k: number) {
  const A = hexZuRgb(a), B = hexZuRgb(b);
  return rgbZuHex(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k);
}
/** die Farben eines Effekts aus seiner Hauptfarbe: heller Ton, dunkler Ton (Richtung Blau), Weiß, Rauch */
export function rollenFarben(hex: string): Record<Rolle, string> {
  return { haupt: hex, hell: mische(hex, "#ffffff", 0.55), dunkel: mische(hex, "#1a1c2c", 0.5), weiss: "#ffffff", rauch: "#c9ced6", rauchDunkel: "#7d8794" };
}
/** Farbe in der Palette (fast gleiche gilt), sonst anhängen, solange Platz ist, sonst die nächste. Wert 1…n */
function farbeIn(palette: string[], hex: string): number {
  const [r, g, b] = hexZuRgb(hex);
  let best = 0, bd = Infinity;
  palette.forEach((c, i) => {
    const [pr, pg, pb] = hexZuRgb(c), d = 0.3 * (pr - r) ** 2 + 0.59 * (pg - g) ** 2 + 0.11 * (pb - b) ** 2;
    if (d < bd) { bd = d; best = i + 1; }
  });
  if (best && (bd <= 60 || palette.length >= MAX_FARBEN)) return best;
  palette.push(hex);
  return palette.length;
}
/** Palettenwerte für die Farben, die ein Effekt braucht; fehlende kommen an die Palette (sie wird verändert) */
export function effektFarben(palette: string[], art: Effekt, hex: string): EffektFarben {
  const soll = rollenFarben(hex), f: EffektFarben = { haupt: 0, hell: 0, dunkel: 0, weiss: 0, rauch: 0, rauchDunkel: 0 };
  for (const r of ROLLEN[art]) f[r] = farbeIn(palette, soll[r]);
  return f;
}

// ───────────────────────── Figur und Rahmen ─────────────────────────

export interface Held { x0: number; y0: number; x1: number; y1: number; b: number; h: number; cx: number; my: number; fuss: number; leer: boolean }

/** Umriss-Rechteck der Figur aus mehreren Zellen (alle sichtbaren Ebenen); leer → gedachte Figur in der Mitte */
export function heldIn(zellen: Uint8Array[], w: number, h: number): Held {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (const z of zellen) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (z[y * w + x]) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const leer = x1 < 0;
  if (leer) {
    const hb = Math.max(4, Math.round(h * 0.5)), bb = Math.max(3, Math.round(w * 0.3));
    x0 = Math.round((w - bb) / 2); x1 = x0 + bb - 1; y1 = Math.min(h - 1, Math.round(h * 0.85)); y0 = Math.max(0, y1 - hb + 1);
  }
  return { x0, y0, x1, y1, b: x1 - x0 + 1, h: y1 - y0 + 1, cx: (x0 + x1 + 1) / 2, my: (y0 + y1 + 1) / 2, fuss: y1 + 1, leer };
}

export interface EffektRahmen {
  w: number; h: number; held: Held;
  /** 1, wo irgendeine Ebene der Figur ein Pixel hat (Nachbilder, Schein) */
  maske: Uint8Array;
  f: EffektFarben;
  /** Maßstab: Figurhöhe / 96 */
  s: number;
  links: boolean; zahl: number;
}
export function effektRahmen(zellen: Uint8Array[], w: number, h: number, f: EffektFarben, o: EffektWahl = {}): EffektRahmen {
  const maske = new Uint8Array(w * h);
  for (const z of zellen) for (let i = 0; i < maske.length; i++) if (z[i]) maske[i] = 1;
  const held = heldIn(zellen, w, h);
  return { w, h, held, maske, f, s: held.h / 96, links: !!o.links, zahl: o.zahl ?? 30 };
}
const mass = (r: EffektRahmen, v: number, min = 1) => Math.max(min, Math.round(v * r.s));

// ───────────────────────── Werkzeug ─────────────────────────

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Dither: an dieser Stelle bei Anteil a (0…1) setzen? */
const durch = (x: number, y: number, a: number) => a >= 1 || BAYER[(y & 3) * 4 + (x & 3)] < a * 16;
const klemm = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const abschnitt = (t: number, a: number, b: number) => klemm((t - a) / (b - a));
const glatt = (u: number) => { u = klemm(u); return u * u * (3 - 2 * u); };
const raus = (u: number) => { u = klemm(u); return 1 - (1 - u) * (1 - u); };
const rein = (u: number) => { u = klemm(u); return u * u; };
/** von a nach b; bei u ≥ 1 genau b (keine Rundungsreste, damit Schleifen nahtlos passen) */
const mix = (a: number, b: number, u: number) => (u >= 1 ? b : a + (b - a) * u);
const RAD = Math.PI / 180;
/** Schlüsselwerte (Zeit, Wert) weich verbunden */
function kurve(keys: [number, number][], t: number) {
  for (let i = 1; i < keys.length; i++) {
    const [t0, v0] = keys[i - 1], [t1, v1] = keys[i];
    if (t <= t1) return mix(v0, v1, glatt((t - t0) / (t1 - t0 || 1)));
  }
  return keys[keys.length - 1][1];
}

type Farbwahl = Record<string, number> | ((zeichen: string, fx: number, fy: number) => number);

/** malt in eine Zelle; Farbe 0 malt nichts, Anteil < 1 dithert */
class Maler {
  constructor(readonly d: Uint8Array, readonly w: number, readonly h: number) {}
  p(x: number, y: number, c: number, a = 1) {
    x = Math.floor(x); y = Math.floor(y);
    if (!c || a <= 0 || x < 0 || y < 0 || x >= this.w || y >= this.h || !durch(x, y, a)) return;
    this.d[y * this.w + x] = c;
  }
  rechteck(x: number, y: number, b: number, h: number, c: number, a = 1) {
    for (let j = 0; j < h; j++) for (let i = 0; i < b; i++) this.p(x + i, y + j, c, a);
  }
  linie(x0: number, y0: number, x1: number, y1: number, c: number, a = 1) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) this.p(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c, a);
  }
  scheibe(cx: number, cy: number, rx: number, c: number, a = 1, ry = rx) {
    if (rx <= 0 || ry <= 0) return;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry;
      if (u * u + v * v <= 1) this.p(x, y, c, a);
    }
  }
  /** Ellipsenrand; Winkel in Grad, 0° rechts, 90° vorn (unten); teil: nur die hintere oder vordere Hälfte */
  ellipse(cx: number, cy: number, rx: number, ry: number, c: number, o: { a?: number; teil?: "hinten" | "vorn"; von?: number; bis?: number } = {}) {
    if (rx < 0.5) { this.p(cx, cy, c, o.a); return; }
    const von = o.von ?? 0, bis = o.bis ?? 360, n = Math.max(16, Math.ceil(2 * Math.PI * Math.max(rx, ry) * 1.5 * Math.abs(bis - von) / 360));
    for (let i = 0; i <= n; i++) {
      const g = (von + (bis - von) * i / n) * RAD, s = Math.sin(g);
      if (o.teil === "hinten" && s > 0) continue;
      if (o.teil === "vorn" && s <= 0) continue;
      this.p(cx + Math.cos(g) * rx, cy + s * ry, c, o.a);
    }
  }
  /** Zeichenbild (Zeilen aus Zeichen) mit Farbe je Zeichen, gestreckt um sx, sy (nächster Nachbar) */
  muster(zeilen: string[], x: number, y: number, farben: Farbwahl, sx = 1, sy = sx, a = 1) {
    const qh = zeilen.length, qb = zeilen[0].length, tb = Math.max(1, Math.round(qb * sx)), th = Math.max(1, Math.round(qh * sy));
    for (let j = 0; j < th; j++) for (let i = 0; i < tb; i++) {
      const ch = zeilen[Math.min(qh - 1, Math.floor(j * qh / th))][Math.min(qb - 1, Math.floor(i * qb / tb))];
      if (ch === ".") continue;
      const c = typeof farben === "function" ? farben(ch, (i + 0.5) / tb, (j + 0.5) / th) : farben[ch];
      if (c) this.p(x + i, y + j, c, a);
    }
  }
}

function skaliert(z: Uint8Array, w: number, h: number, sx: number, sy: number, ax: number, ay: number) {
  if (Math.abs(sx - 1) < 1e-9 && Math.abs(sy - 1) < 1e-9) return z.slice();
  const n = new Uint8Array(z.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const qx = Math.floor((x + 0.5 - ax) / sx + ax), qy = Math.floor((y + 0.5 - ay) / sy + ay);
    if (qx >= 0 && qy >= 0 && qx < w && qy < h) n[y * w + x] = z[qy * w + qx];
  }
  return n;
}
function verschoben(z: Uint8Array, w: number, h: number, dx: number, dy: number) {
  dx = Math.round(dx); dy = Math.round(dy);
  if (!dx && !dy) return z.slice();
  const n = new Uint8Array(z.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = z[y * w + x], X = x + dx, Y = y + dy;
    if (v && X >= 0 && Y >= 0 && X < w && Y < h) n[Y * w + X] = v;
  }
  return n;
}
/** Pixel der Figur im Dither-Muster (Anteil a) durch Farbe c ersetzen */
function umgefaerbt(z: Uint8Array, w: number, c: number, a: number) {
  const n = z.slice();
  if (!c || a <= 0) return n;
  for (let i = 0; i < n.length; i++) if (n[i] && durch(i % w, (i / w) | 0, a)) n[i] = c;
  return n;
}
/** Silhouette der Figur, verschoben, in einer Farbe (Nachbild) */
function geist(m: Maler, maske: Uint8Array, dx: number, c: number, a: number) {
  for (let i = 0; i < maske.length; i++) if (maske[i]) m.p(i % m.w + dx, (i / m.w) | 0, c, a);
}
/** ein Pixel breiter Schein um die Figur */
function schein(m: Maler, maske: Uint8Array, c: number, a: number) {
  const { w, h } = m;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (maske[i]) continue;
    if ((x > 0 && maske[i - 1]) || (x < w - 1 && maske[i + 1]) || (y > 0 && maske[i - w]) || (y < h - 1 && maske[i + w])) m.p(x, y, c, a);
  }
}
/** Rauchwolke: dunkler Rand unten rechts, Licht oben links */
function wolke(m: Maler, x: number, y: number, rad: number, c: number, dunkel: number, licht: number, a = 1) {
  if (a <= 0 || rad <= 0) return;
  if (rad < 1.2) { m.p(x, y, c, a); return; }
  m.scheibe(x + 0.5, y + 0.5, rad, dunkel, a);
  m.scheibe(x - 0.3, y - 0.3, rad * 0.82, c, a);
  if (rad >= 3) m.p(x - rad * 0.45, y - rad * 0.45, licht, a);
}
/** Lichtsäule: weißer Kern, heller und dann farbiger Rand im Dither, oben weich */
function saeule(m: Maler, cx: number, oben: number, unten: number, breite: number, f: EffektFarben) {
  if (breite < 0.5 || unten - oben < 1) return;
  const halb = breite / 2;
  for (let y = Math.floor(oben); y < Math.ceil(unten); y++) {
    const spitze = klemm((y + 1 - oben) / Math.max(1, (unten - oben) * 0.2));
    for (let x = Math.floor(cx - halb); x < Math.ceil(cx + halb); x++) {
      const d = Math.abs(x + 0.5 - cx) / halb;
      if (d > 1) continue;
      if (d < 0.34 || halb < 1.5) m.p(x, y, f.weiss, 0.9 * spitze);
      else if (d < 0.7) m.p(x, y, f.hell, 0.65 * spitze);
      else m.p(x, y, f.haupt, 0.4 * spitze);
    }
  }
}
/** Kreis am Boden um die Füße; passt er nicht unter die Füße, rückt er etwas hoch */
function bodenKreis(r: EffektRahmen, spec: number, flach = 0.36) {
  const { w, h, held: H } = r;
  const rx = Math.max(2, Math.min(mass(r, spec, 2), Math.min(H.cx, w - H.cx) - 0.5));
  const ry = Math.max(1, rx * flach);
  return { cx: H.cx, cy: Math.max(ry, Math.min(H.fuss - 0.5, h - 0.5 - ry)), rx, ry };
}
function plus(m: Maler, x: number, y: number, g: number, c: number, kern: number, a: number) {
  for (let i = -g; i <= g; i++) { m.p(x + i, y, c, a); m.p(x, y + i, c, a); }
  if (g >= 2) m.p(x, y, kern, a);
}
function punkt(m: Maler, x: number, y: number, gross: boolean, kern: number, rand: number) {
  if (gross) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) m.p(x + a, y + b, rand);
  m.p(x, y, kern);
}

const ZIFFERN: Record<string, string[]> = {
  "0": ["###", "#.#", "#.#", "#.#", "###"], "1": [".#.", "##.", ".#.", ".#.", "###"], "2": ["###", "..#", "###", "#..", "###"],
  "3": ["###", "..#", ".##", "..#", "###"], "4": ["#.#", "#.#", "###", "..#", "..#"], "5": ["###", "#..", "###", "..#", "###"],
  "6": ["###", "#..", "###", "#.#", "###"], "7": ["###", "..#", ".#.", ".#.", ".#."], "8": ["###", "#.#", "###", "#.#", "###"],
  "9": ["###", "#.#", "###", "..#", "###"], "+": ["...", ".#.", "###", ".#.", "..."],
};
function textMuster(text: string): string[] {
  const zeichen = [...text].map(c => ZIFFERN[c]).filter(Boolean);
  return Array.from({ length: 5 }, (_, j) => zeichen.map(z => z[j]).join("."));
}
const NACHBARN8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const RUNEN = [
  [".#.", "###", ".#."], ["#.#", ".#.", "#.#"], ["##.", "#.#", ".##"], ["#..", "###", "..#"],
  ["###", ".#.", ".#."], ["#.#", "###", "#.#"], [".#.", "#.#", ".#."], ["###", "#.#", "#.."],
];
const SIEGEL = [
  "....#####....", "..##..#..##..", ".#....#....#.", ".#...#+#...#.", "#...#.+.#...#", "#..#..+..#..#", "####+++++####",
  "#..#..+..#..#", "#...#.+.#...#", ".#...#+#...#.", ".#....#....#.", "..##..#..##..", "....#####....",
];

// ───────────────────────── die Effekte ─────────────────────────

/** Was ein Effekt in einem Bild tut: Figur (undefined = unverändert, null = weg) und Malerei hinter und vor ihr */
interface Teile { held?: Uint8Array | null; hinten?: (m: Maler) => void; vorn?: (m: Maler) => void }
type Bau = (z: Uint8Array, r: EffektRahmen, phase: string, t: number, k: number) => Teile;

const smear: Bau = (z, r, phase, t) => {
  const { w, h, held: H, f } = r, dir = r.links ? -1 : 1;
  if (phase === "weg") {
    if (t <= 0.15) return { held: skaliert(z, w, h, 1.12, 0.9, H.cx, H.fuss) };   // Anlauf: in die Knie
    if (t <= 0.6) {
      // in Laufrichtung lang ziehen, hinten minzgrün und ausgedünnt
      const u = abschnitt(t, 0.15, 0.6), lang = 1 + 3 * u, schub = Math.round(dir * u * H.b * 1.2), hinten = dir > 0 ? H.x0 : H.x1 + 1;
      const v = verschoben(skaliert(z, w, h, lang, 1 - 0.2 * u, hinten, H.fuss), w, h, schub, 0);
      const anfang = hinten + schub, spanne = H.b * lang;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!v[i]) continue;
        const q = (dir > 0 ? x + 0.5 - anfang : anfang - x - 0.5) / spanne;
        if (q >= 0.6) continue;
        if (!durch(x, y, 0.15 + q * 1.4)) v[i] = 0;
        else if (q < 0.35) v[i] = f.haupt;
      }
      return { held: v };
    }
    // nur noch Tempolinien, die nach vorn kleiner werden
    const u = abschnitt(t, 0.6, 1), vorne = (dir > 0 ? H.x1 + 1 : H.x0) + dir * H.b * 2.2;
    return {
      held: null,
      vorn: m => {
        if (u >= 1) return;
        [0.2, 0.42, 0.64, 0.86].forEach((q, i) => {
          const y = Math.floor(H.y0 + H.h * q), lang = H.b * 2.6 * (1 - u) * (0.55 + 0.45 * zufall(i, 7));
          m.linie(vorne - dir * lang, y, vorne, y, i % 2 ? f.hell : f.haupt, 1 - 0.6 * u);
        });
      },
    };
  }
  // an: vier Nachbilder schnappen zusammen, dann rutscht die Figur aus
  const rutsch = mass(r, 16, 2), luecke = Math.max(3, Math.round(H.b * 0.8));
  if (t <= 0.4) {
    // die hinteren Nachbilder verlöschen zuerst, die übrigen rücken nach
    const u = t / 0.4, zahl = Math.max(0, 4 - Math.floor(u * 4.5));
    return {
      held: u >= 0.3 ? verschoben(skaliert(z, w, h, 1.1, 0.92, H.cx, H.fuss), w, h, -dir * rutsch, 0) : null,
      hinten: m => { for (let g = zahl; g >= 1; g--) geist(m, r.maske, Math.round(-dir * (rutsch + g * luecke * (1 - 0.4 * u))), g === 1 ? f.hell : f.haupt, [1, 0.7, 0.45, 0.25][g - 1]); },
    };
  }
  const u = abschnitt(t, 0.4, 1), dx = Math.round(-dir * rutsch * (1 - glatt(u)));
  return {
    held: verschoben(u < 0.6 ? skaliert(z, w, h, 1.08, 0.94, H.cx, H.fuss) : z, w, h, dx, 0),
    hinten: m => { for (let i = 0; i < 2; i++) wolke(m, H.cx + dx - dir * (H.b * 0.5 + 1 + i * 2), H.fuss - 1 - i, 1 + u * 1.5, f.rauch, f.rauchDunkel, f.weiss, 1 - u); },
  };
};

const scan: Bau = (z, r, phase, t, k) => {
  const { w, h, held: H, f } = r, mx = H.cx, halbVoll = H.b / 2 + Math.max(1, Math.round(H.b * 0.15));
  const linie = (m: Maler, y: number, halb: number) => {
    if (halb < 0.5) return;
    m.linie(mx - halb, y, mx + halb - 1, y, f.haupt);
    m.linie(mx - halb, y - 1, mx + halb - 1, y - 1, f.hell, 0.5);
    for (let i = 0; i < 2; i++) m.p(mx - halb + zufall(k, i + 1) * 2 * halb, y - 1 - i, f.weiss);
  };
  if (phase === "weg") {
    // oberhalb der Linie ist die Figur gelöscht; am Ende schrumpft die Linie zur Mitte
    const yl = Math.round(H.y0 - 1 + (H.h + 1) * abschnitt(t, 0, 0.85)), held = z.slice(), zu = abschnitt(t, 0.85, 1);
    held.fill(0, 0, klemm(yl, 0, h) * w);
    return { held, vorn: m => { if (zu < 1) linie(m, yl, halbVoll * (1 - zu)); } };
  }
  if (t >= 1) return {};
  // an: oberhalb der Linie ist sie schon gedruckt, die frischen Zeilen glimmen
  const yl = Math.round(H.y0 - 1 + (H.h + 1) * abschnitt(t, 0.15, 1)), held = z.slice();
  held.fill(0, klemm(yl, 0, h) * w);
  for (let y = Math.max(0, yl - 2); y < Math.min(h, yl); y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (held[i] && durch(x, y, 0.5)) held[i] = f.hell;
  }
  return { held, vorn: m => linie(m, yl, halbVoll * (0.15 + 0.85 * glatt(abschnitt(t, 0, 0.15)))) };
};

const glitch: Bau = (z, r, phase, t, k) => {
  const { w, held: H, f } = r, q = phase === "weg" ? t : 1 - t;   // 0 heil … 1 zerfallen
  if (q <= 0) return {};
  const A = Math.min(mass(r, 60, 3), Math.floor(w / 2)) * glatt(Math.min(1, q * 1.3)), sicht = q < 0.7 ? 1 : 1 - (q - 0.7) / 0.3;
  const versatz = Array.from({ length: 6 }, (_, i) => Math.round(A * (zufall(k * 13 + i, phase === "weg" ? 1 : 2) * 2 - 1)));
  const streifen = (y: number) => klemm(Math.floor((y - H.y0) / H.h * 6), 0, 5);
  const held = new Uint8Array(z.length);
  for (let y = H.y0; y <= H.y1; y++) {
    const d = versatz[streifen(y)];
    for (let x = 0; x < w; x++) {
      const v = z[y * w + x], X = x + d;
      if (v && X >= 0 && X < w && durch(X, y, sicht)) held[y * w + X] = v;
    }
  }
  return {
    held,
    hinten: m => {
      // farbiger Versatz hinter jedem Streifen (wie verrutschte Farbkanäle) und ein Störstreifen
      for (let y = H.y0; y <= H.y1; y++) {
        const d = versatz[streifen(y)], sch = Math.sign(d) * Math.min(2, Math.round(Math.abs(d) / 3));
        if (sch) for (let x = 0; x < w; x++) if (r.maske[y * w + x]) m.p(x + d + sch, y, f.haupt, sicht * 0.8);
      }
      if (q > 0.15 && q < 0.9) {
        const y = H.y0 + Math.floor(zufall(k, 5) * H.h), l = H.b * (0.5 + zufall(k, 6)), x = H.cx - l / 2 + (zufall(k, 8) * 2 - 1) * A;
        m.linie(x, y, x + l, y, f.hell, sicht * 0.7);
      }
    },
  };
};

const crt: Bau = (z, r, phase, t) => {
  const { w, h, held: H, f } = r, q = phase === "weg" ? t : 1 - t, mx = H.cx, my = Math.floor(H.my);
  if (q <= 0) return {};
  if (q <= 0.45) {
    // zur Zeile zusammenquetschen, dabei hell werden
    const u = q / 0.45, s = skaliert(z, w, h, 1 + 0.3 * u, Math.max(1 / H.h, 1 - u), mx, my + 0.5);
    return { held: u > 0.5 ? umgefaerbt(s, w, f.weiss, (u - 0.5) / 0.5) : s };
  }
  if (q <= 0.8) {
    const v = (q - 0.45) / 0.35, halb = H.b * 0.65 * (1 - v) + 0.5;
    return {
      held: null,
      vorn: m => {
        m.linie(mx - halb, my, mx + halb - 1, my, f.weiss);
        if (v < 0.6) for (const d of [-1, 1]) m.linie(mx - halb, my + d, mx + halb - 1, my + d, f.haupt, 0.5);
      },
    };
  }
  const v = klemm((q - 0.8) / 0.2);
  return {
    held: null,
    vorn: m => {
      if (v >= 1) return;
      m.p(mx, my, f.weiss);
      const arm = Math.round(2 * (1 - v));
      for (let i = 1; i <= arm; i++) for (const [a, b] of [[-i, 0], [i, 0], [0, -i], [0, i]]) m.p(mx + a, my + b, f.hell);
    },
  };
};

const himmelsprung: Bau = (z, r, phase, t) => {
  const { w, h, held: H, f } = r;
  const linien = (m: Maler, y0: number, y1: number, a: number) => {
    for (const q of [-0.3, 0, 0.3]) { const x = H.cx + q * H.b; m.linie(x, y0, x, y1, q ? f.hell : f.haupt, a); }
  };
  const staub = (m: Maler, v: number, weit: number) => {
    for (const s of [-1, 1]) wolke(m, H.cx + s * (H.b * 0.5 + 1 + weit * v), H.fuss - 1, 1 + 2.5 * v, f.rauch, f.rauchDunkel, f.weiss, 1 - v);
  };
  if (phase === "weg") {
    if (t <= 0.2) return { held: skaliert(z, w, h, 1.2, 0.8, H.cx, H.fuss) };
    const v = abschnitt(t, 0.2, 1), dy = -Math.round(H.fuss * Math.pow(v, 1.6));
    return {
      held: verschoben(skaliert(z, w, h, 0.78, 1.35, H.cx, H.fuss), w, h, 0, dy),
      vorn: m => {
        if (v < 1) linien(m, H.fuss + dy, Math.min(h, H.fuss + dy + H.h * 0.9 * Math.min(1, v * 3)), 1 - 0.5 * v);
        if (v < 0.5) staub(m, 2 * v, 4);
      },
    };
  }
  if (t <= 0.5) {
    // fällt gestreckt von oben herein, immer schneller
    const u = t / 0.5, dy = -Math.round(H.fuss * (1 - u * u)), oben = H.fuss + dy - H.h * 1.3;
    return { held: verschoben(skaliert(z, w, h, 0.85, 1.3, H.cx, H.fuss), w, h, 0, dy), vorn: m => { if (u > 0) linien(m, Math.max(0, oben - H.h * 0.8), oben, 0.7); } };
  }
  // Landung: stauchen, kurz zu lang, dann ruhig; Staub nach beiden Seiten
  const v = abschnitt(t, 0.5, 1);
  const sx = kurve([[0, 1.35], [0.3, 1.35], [0.65, 0.93], [1, 1]], v), sy = kurve([[0, 0.65], [0.3, 0.65], [0.65, 1.07], [1, 1]], v);
  return { held: skaliert(z, w, h, sx, sy, H.cx, H.fuss), vorn: m => staub(m, v, H.b * 0.4) };
};

const PUFFS: [number, number][] = [[-0.3, 0.22], [0.3, 0.18], [0, 0.45], [-0.4, 0.68], [0.42, 0.66], [-0.12, 0.9], [0.22, 0.92]];
const rauchschritt: Bau = (z, r, phase, t) => {
  const { w, h, held: H, f } = r, dir = r.links ? -1 : 1, R = Math.max(1.5, Math.max(H.b, H.h * 0.6) * 0.32);
  const weg = phase === "weg", schritt = weg ? 0 : -dir * Math.round(H.b * 0.7);
  const puffs = (m: Maler) => PUFFS.forEach(([fx, fy], i) => {
    const st = i * (weg ? 0.04 : 0.025);
    if (t < st) return;
    const u = abschnitt(t, st, st + (weg ? 0.25 : 0.18)), v = abschnitt(t, weg ? 0.45 : 0.4, 1);
    const rad = R * (0.8 + 0.4 * zufall(i, 3)) * raus(u) * (1 - 0.3 * v);
    wolke(m, H.cx + schritt + fx * H.b * (1 + 0.4 * v), H.y0 + fy * H.h - v * H.h * 0.2, rad, f.haupt, f.dunkel, f.hell, 1 - v);
  });
  if (weg) return { held: t < 0.3 ? z : null, vorn: puffs };
  // an: aus der Wolke heraustreten
  const dx = Math.round(schritt * (1 - glatt(abschnitt(t, 0.25, 0.75))));
  return { held: t < 0.25 ? null : verschoben(z, w, h, dx, 0), vorn: puffs };
};

const PLUS_X = [-0.9, 0.7, -0.4, 0.95, -0.75, 0.35, 0.1, -0.15], PLUS_Y = [0.55, 0.35, 0.8, 0.6, 0.25, 0.75, 0.45, 0.9];
const pluszeichen: Bau = (z, r, _p, t) => {
  const { held: H, f } = r, g = H.h >= 40 ? 2 : 1, steig = mass(r, 96, 4);
  const malen = (m: Maler, hinten: boolean) => {
    for (let i = 0; i < 8; i++) {
      if ((i % 2 === 1) !== hinten) continue;
      const u = (t - i / 8 * 0.45) / 0.55;
      if (u < 0 || u >= 1) continue;
      const x = Math.round(H.cx + PLUS_X[i] * (H.b * 0.5 + g * 2)), y = Math.round(H.y0 + PLUS_Y[i] * H.h - steig * raus(u));
      plus(m, x, y, g, u < 0.12 ? f.weiss : f.haupt, f.hell, u < 0.55 ? 1 : 1 - (u - 0.55) / 0.45);
    }
  };
  return { hinten: m => malen(m, true), vorn: m => malen(m, false) };
};

const heilzahl: Bau = (z, r, _p, t) => {
  const { w, held: H, f } = r, a = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
  if (a <= 0) return {};
  const pop = t < 0.12, sk = (H.h >= 48 ? 2 : 1) + (pop ? 1 : 0), muster = textMuster("+" + Math.max(0, Math.round(r.zahl)));
  const tb = muster[0].length * sk;
  let x = H.x1 + 2;
  if (x + tb > w - 1) x = Math.max(1, H.x0 - 2 - tb);
  const y = Math.max(1, H.y0 + Math.round(H.h * 0.08)) - Math.round(mass(r, 40, 3) * raus(t)) - (pop ? sk : 0);
  return {
    vorn: m => {
      for (const [dx, dy] of NACHBARN8) m.muster(muster, x + dx, y + dy, { "#": f.dunkel }, sk, sk, a);
      m.muster(muster, x, y, { "#": pop ? f.weiss : f.haupt }, sk, sk, a);
    },
  };
};

const minzglanz: Bau = (z, r, _p, t, k) => {
  const { w, f } = r;
  if (k === 0) return { held: umgefaerbt(z, w, f.weiss, 1), hinten: m => schein(m, r.maske, f.hell, 0.9) };
  const a = 1 - t;
  if (a <= 0) return {};
  return { held: umgefaerbt(umgefaerbt(z, w, f.haupt, 0.8 * a), w, f.hell, 0.3 * a), hinten: m => schein(m, r.maske, f.haupt, 0.7 * a) };
};

const bodenkreis: Bau = (z, r, _p, t) => {
  const { f } = r, K = bodenKreis(r, 130, 0.3);
  return {
    hinten: m => {
      for (let j = 0; j < 2; j++) {
        const u = (t - j * 0.3) / 0.7;
        if (u < 0 || u >= 1) continue;
        const rx = Math.max(1, K.rx * raus(u)), ry = Math.max(0.5, rx * K.ry / K.rx), a = u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5;
        m.ellipse(K.cx, K.cy, rx, ry, f.haupt, { a });
        if (rx > 3) m.ellipse(K.cx, K.cy, rx - 1, Math.max(0.5, ry - 0.5), f.hell, { a: a * 0.5 });
      }
    },
  };
};

const lebensbalken: Bau = (z, r, _p, t) => {
  const { w, held: H, f } = r;
  const bw = Math.min(w - 2, Math.max(10, Math.round(H.b * 1.3))), bh = Math.max(4, Math.round(H.h / 8));
  const x = Math.round(H.cx - bw / 2), y = Math.max(0, H.y0 - bh - 2), iw = bw - 2, ih = bh - 2;
  const voll = mix(0.3, 1, glatt(abschnitt(t, 0.05, 0.65))), blitz = t >= 0.7 && t < 0.88;
  return {
    vorn: m => {
      m.rechteck(x, y, bw, bh, f.dunkel);
      m.rechteck(x + 1, y + 1, iw, ih, f.hell);                                        // blasser Zielbalken
      m.rechteck(x + 1, y + 1, Math.round(iw * voll), ih, blitz ? f.weiss : f.haupt);   // füllt sich davor
    },
  };
};

const lichtstrahl: Bau = (z, r, _p, t, k) => {
  const { held: H, f } = r, oben = Math.max(0, H.fuss - mass(r, 120, H.h + 2)), b0 = Math.max(3, H.b * 1.1);
  const unten = oben + (H.fuss - oben) * (0.3 + 0.7 * raus(abschnitt(t, 0, 0.2))), breite = b0 * (1 - glatt(abschnitt(t, 0.2, 1)));
  if (breite < 0.5) return {};
  return {
    hinten: m => m.ellipse(H.cx, H.fuss - 0.5, breite * 0.75, Math.max(0.5, breite * 0.22), f.haupt, { a: 0.8 }),
    vorn: m => {
      saeule(m, H.cx, oben, unten, breite, f);
      for (let i = 0; i < 3; i++) m.p(H.cx + (zufall(k, i) - 0.5) * breite, oben + (unten - oben) * zufall(k, i + 5), f.weiss);
    },
  };
};

const runenring: Bau = (z, r, phase, t) => {
  const { held: H, f } = r, K = bodenKreis(r, 110), sk = H.h >= 64 ? 2 : 1, START = 90;
  const lage = (i: number) => {
    const g = 22.5 + i * 45;
    return { g, x: K.cx + Math.cos(g * RAD) * K.rx, y: K.cy + Math.sin(g * RAD) * K.ry, vorn: Math.sin(g * RAD) > 0 };
  };
  const rune = (m: Maler, i: number, c: number, funke: boolean) => {
    const l = lage(i);
    m.muster(RUNEN[i], l.x - 1.5 * sk, l.y - 3 * sk - 1, { "#": c }, sk);
    if (funke) m.p(l.x, l.y - 3 * sk - 2, f.weiss);
  };
  if (phase === "auf") {
    // die Linie läuft von vorn einmal herum; wo sie vorbeikommt, springt eine Rune auf (erst weiß)
    const bogen = 360 * glatt(abschnitt(t, 0, 0.7));
    const runen = (m: Maler, vorn: boolean) => {
      for (let i = 0; i < 8; i++) {
        const l = lage(i), rel = (((l.g - START) % 360) + 360) % 360;
        if (l.vorn !== vorn || rel > bogen) continue;
        const neu = bogen < 360 && bogen - rel < 50;
        rune(m, i, neu ? f.weiss : f.haupt, neu);
      }
    };
    return {
      hinten: m => {
        if (bogen > 0) m.ellipse(K.cx, K.cy, K.rx, K.ry, f.haupt, { von: START, bis: START + bogen });
        if (t > 0.7) m.ellipse(K.cx, K.cy, K.rx * 0.78, K.ry * 0.78, f.hell, { a: 0.6 * abschnitt(t, 0.7, 1) });
        runen(m, false);
      },
      vorn: m => runen(m, true),
    };
  }
  // kreisen: ein heller Bogen läuft herum, die Rune darunter leuchtet
  const licht = START + 360 * t, nah = (i: number) => Math.abs(((((lage(i).g - licht) % 360) + 540) % 360) - 180) < 25;
  const runen = (m: Maler, vorn: boolean) => { for (let i = 0; i < 8; i++) if (lage(i).vorn === vorn) rune(m, i, nah(i) ? f.weiss : f.haupt, false); };
  return {
    hinten: m => {
      m.ellipse(K.cx, K.cy, K.rx, K.ry, f.haupt);
      m.ellipse(K.cx, K.cy, K.rx * 0.78, K.ry * 0.78, f.hell, { a: 0.6 });
      m.ellipse(K.cx, K.cy, K.rx, K.ry, f.weiss, { von: licht - 20, bis: licht + 20 });
      runen(m, false);
    },
    vorn: m => runen(m, true),
  };
};

/** 19 Waben (axiale Koordinaten q, s) und ihr Ring 0…2 */
const WABEN: [number, number, number][] = [];
for (let q = -2; q <= 2; q++) for (let s = -2; s <= 2; s++) {
  const ring = Math.max(Math.abs(q), Math.abs(s), Math.abs(q + s));
  if (ring <= 2) WABEN.push([q, s, ring]);
}
const wabengitter: Bau = (z, r, phase, t) => {
  const { f } = r, K = bodenKreis(r, 130, 0.55), g = K.rx / 4.4, flach = K.ry / K.rx;
  const wabe = (x: number, y: number, rand: number, fuell: number, a: number, m: Maler) => {
    if (a > 0) m.scheibe(x, y, g * 0.62, fuell, a, g * 0.62 * flach);
    const ecke = (i: number) => [x + Math.cos(i * Math.PI / 3) * g * 0.86, y + Math.sin(i * Math.PI / 3) * g * 0.86 * flach];
    for (let i = 0; i < 6; i++) { const [ax, ay] = ecke(i), [bx, by] = ecke(i + 1); m.linie(ax, ay, bx, by, rand); }
  };
  return {
    hinten: m => {
      for (const [q, s, ring] of WABEN) {
        let blitz: boolean;
        if (phase === "auf") {
          const u = (t - ring * 0.2) / 0.35;
          if (u < 0) continue;
          blitz = u < 0.45;
        } else blitz = ((((t - ring / 3) % 1) + 1) % 1) < 0.34;   // Welle läuft nach außen
        wabe(K.cx + g * 1.5 * q, K.cy + g * Math.sqrt(3) * (s + q / 2) * flach, blitz ? f.weiss : f.haupt, f.hell, blitz ? 0.5 : 0, m);
      }
    },
  };
};

const doppelring: Bau = (z, r, phase, t) => {
  const { w, held: H, f } = r, cy = H.my, flach = 0.32, gross = H.h >= 32;
  const R1 = Math.max(3, Math.min(mass(r, 80, 3), Math.min(H.cx, w - H.cx) - 1)), R2 = R1 * 0.68;
  // aufploppen: schnell etwas zu groß, dann zurück; gedreht wird um 60° je Durchgang (sechs gleiche Punkte je Ring)
  const skala = phase === "auf" ? (t < 0.45 ? 1.15 * raus(t / 0.45) : 1 + 0.15 * (1 - glatt(abschnitt(t, 0.45, 0.8)))) : 1, dreh = 60 * t;
  const malen = (m: Maler, teil: "hinten" | "vorn") => {
    for (const [R, sinn, c] of [[R1, 1, f.haupt], [R2, -1, f.hell]] as const) {
      const rx = R * skala, ry = Math.max(0.5, rx * flach);
      m.ellipse(H.cx, cy, rx, ry, c, { teil });
      for (let i = 0; i < 6; i++) {
        const g = (i * 60 + sinn * dreh + (sinn < 0 ? 30 : 0)) * RAD, s = Math.sin(g);
        if ((teil === "vorn") !== (s > 0)) continue;
        punkt(m, H.cx + Math.cos(g) * rx, cy + s * ry, gross, f.weiss, c);
      }
    }
  };
  return { hinten: m => malen(m, "hinten"), vorn: m => malen(m, "vorn") };
};

const lichtsaeule: Bau = (z, r, phase, t, k) => {
  const { f } = r, K = bodenKreis(r, 70);
  /** Rand, Füllung (Anteil), innerer Ring (Anteil und Größe) */
  const kreis = (m: Maler, rand: number, fuell: number, innen: number, gross: number) => {
    m.scheibe(K.cx, K.cy, K.rx - 1, f.hell, fuell, Math.max(0.5, K.ry - 0.7));
    m.ellipse(K.cx, K.cy, K.rx, K.ry, rand);
    if (innen > 0) m.ellipse(K.cx, K.cy, K.rx * gross, K.ry * gross, f.hell, { a: innen });
  };
  if (phase === "kreisen") {
    // pulsiert: innerer Ring atmet, Füllung wird heller und dunkler
    const puls = 0.5 + 0.5 * Math.cos(2 * Math.PI * t);
    return { hinten: m => kreis(m, f.haupt, mix(0.1, 0.4, puls), mix(0.3, 1, puls), mix(0.35, 0.65, puls)) };
  }
  // auf: der Kreis lädt sich flackernd auf, dann steigt die Säule und wird schmaler
  const laden = abschnitt(t, 0, 0.4), v = abschnitt(t, 0.4, 1);
  return {
    hinten: m => t < 0.4 ? kreis(m, laden > 0.5 && k % 2 ? f.weiss : f.haupt, 0.55 * laden, laden, 0.65 * laden) : kreis(m, f.haupt, mix(0.55, 0.4, v), 1, 0.65),
    vorn: m => {
      if (t <= 0.4) return;
      const breite = K.rx * 1.6 * (1 - glatt(v));
      saeule(m, K.cx, K.cy - mass(r, 72, Math.round(r.held.h * 1.15)), K.cy, breite, f);
      if (breite >= 1) m.ellipse(K.cx, K.cy, breite / 2, Math.max(0.5, breite * 0.18), f.weiss);
    },
  };
};

const siegel: Bau = (z, r, phase, t) => {
  const { held: H, f } = r, K = bodenKreis(r, 60), sg = Math.max(1, H.h * 0.54 / 13), gross = Math.round(13 * sg);
  const farben = { "#": f.haupt, "+": f.hell };
  const platt = (m: Maler, sx: number, sy: number, farbe: Farbwahl = farben) => m.muster(SIEGEL, K.cx - gross * sx / 2, K.cy - gross * sy / 2, farbe, sg * sx, sg * sy);
  if (phase === "kreisen") {
    // ein Glanz wandert einmal über das Siegel (am Anfang und Ende außerhalb: nahtlos)
    const band = t * 1.3 - 0.15;
    return { hinten: m => platt(m, 1.5, 0.5, (ch, fx) => Math.abs(fx - band) < 0.15 ? f.weiss : ch === "+" ? f.hell : f.haupt) };
  }
  if (t <= 0.45) {
    // fällt aufrecht von oben, immer schneller
    const u = rein(t / 0.45), y0 = Math.max(-gross, H.y0 - gross - 2), y = y0 + (K.cy - gross / 2 - y0) * u;
    return { vorn: m => m.muster(SIEGEL, K.cx - gross / 2, y, farben, sg) };
  }
  // aufschlagen: 1,7-fach breit und ganz flach, dann auf den Boden legen
  const v = abschnitt(t, 0.45, 1), u = glatt(abschnitt(v, 0.25, 1));
  return {
    hinten: m => {
      platt(m, mix(1.7, 1.5, u), mix(0.22, 0.5, u), v < 0.25 ? { "#": f.weiss, "+": f.hell } : farben);
      const welle = gross * (0.9 + 0.8 * raus(v));
      if (v < 1) m.ellipse(K.cx, K.cy, welle, welle * 0.3, f.hell, { a: 1 - v });
    },
    vorn: m => { if (v < 0.5) for (const s of [-1, 1]) wolke(m, K.cx + s * gross * (0.9 + 0.5 * v), K.cy, 1 + 2 * v, f.rauch, f.rauchDunkel, f.weiss, 1 - 2 * v); },
  };
};

const funkenspirale: Bau = (z, r, phase, t) => {
  const { f } = r, K = bodenKreis(r, 112, 0.38), dreh = 30 * t;   // 36 Funken im Abstand 10°: 30° je Durchgang passen nahtlos
  const malen = (m: Maler, vorn: boolean) => {
    for (let a = 0; a < 3; a++) for (let i = 0; i < 12; i++) {
      const roh = phase === "auf" ? t * 1.5 - (i / 12) * 0.5 : 1;   // innere Funken zuerst
      if (roh <= 0) continue;
      const weit = raus(roh), g = a * 120 + i * 10 + dreh - (1 - weit) * 220;
      if ((Math.sin(g * RAD) > 0) !== vorn) continue;
      const lage = (gr: number) => [K.cx + Math.cos(gr * RAD) * K.rx * weit, K.cy + Math.sin(gr * RAD) * K.ry * weit - 1];
      const [x, y] = lage(g), [sx, sy] = lage(g - 7);
      m.p(sx, sy, f.hell);
      m.p(x, y, i % 3 === 0 ? f.weiss : f.haupt);
    }
  };
  return { hinten: m => malen(m, false), vorn: m => malen(m, true) };
};

/** Farbe einer Flamme nach Alter u: weiß → hell → Hauptton → dunkel */
const flammenFarbe = (f: EffektFarben, u: number) => (u < 0.18 ? f.weiss : u < 0.42 ? f.hell : u < 0.78 ? f.haupt : f.dunkel);
const kleckse = (m: Maler, x: number, y: number, rad: number, c: number, a: number) => { if (rad < 1.2) m.p(x, y, c, a); else m.scheibe(x, y, rad, c, a); };

const feuer: Bau = (z, r, _p, t) => {
  const { f, held: H } = r, hoch = mass(r, 64, 5), gross = mass(r, 5, 1.5);
  const malen = (m: Maler, vorn: boolean) => schleife(t, 1, 24, 31, 0.7, (u, _i, w) => {
    if ((w(1) < 0.4) !== vorn) return;
    const x = H.x0 + w(2) * H.b + Math.sin((u * 1.5 + w(4)) * Math.PI * 2) * mass(r, 3, 1) * u;
    const y = H.y0 + H.h * (0.4 + 0.55 * w(3)) - hoch * (0.3 + 0.7 * w(5)) * raus(u);
    kleckse(m, x, y, gross * (1 - u) * (0.55 + 0.6 * w(6)), flammenFarbe(f, u), u > 0.85 ? (1 - u) / 0.15 : 1);
  });
  return { hinten: m => malen(m, false), vorn: m => malen(m, true) };
};

const wasser: Bau = (z, r, _p, t) => {
  const { f, held: H } = r, steig = Math.max(6, H.h * 1.05), g = mass(r, 800, 4);
  const blasen = (m: Maler, vorn: boolean) => schleife(t, 1, 10, 41, 0.8, (u, _i, w) => {
    if ((w(7) < 0.5) !== vorn) return;
    const rad = mass(r, 2 + 4 * w(4), 1), x = H.x0 + w(1) * H.b + Math.sin((u * 2 + w(2)) * Math.PI * 2) * mass(r, 3, 1);
    const y = H.y1 - H.h * 0.1 * w(3) - steig * (0.55 + 0.45 * w(5)) * raus(u);
    if (u > 0.9) {   // platzt: vier Tröpfchen
      const e = (u - 0.9) / 0.1;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.p(x + dx * (rad + e * 2), y + dy * (rad + e * 2), f.hell, 1 - e);
      return;
    }
    if (rad < 1.5) { m.p(x, y, f.hell); return; }
    m.ellipse(x, y, rad, rad, f.haupt);
    m.p(x - rad * 0.45, y - rad * 0.45, f.weiss);
  });
  const tropfen = (m: Maler) => schleife(t, 1, 8, 53, 0.35, (u, _i, w) => {
    const [x, y] = flug(H.cx + (w(1) - 0.5) * H.b, H.y0 + H.h * 0.1, (w(2) - 0.5) * mass(r, 50, 2), -mass(r, 120, 4) * (0.7 + 0.3 * w(3)), u * 0.3, g);
    m.p(x, y, f.hell); m.p(x, y + 1, f.haupt, 1 - u * 0.5);
  });
  return { hinten: m => blasen(m, false), vorn: m => { blasen(m, true); tropfen(m); } };
};

const eis: Bau = (z, r, _p, t) => {
  const { w, f, held: H } = r, K = bodenKreis(r, 44, 0.3), reif = 0.5 * glatt(abschnitt(t, 0, 0.25));
  const splitter = (m: Maler) => {
    if (t < 0.12) return;
    const u = abschnitt(t, 0.12, 1);
    schwarm(14, 5, (i, wu) => {
      const g = (i / 14) * 2 * Math.PI + wu(1) * 0.4, sp = mass(r, 80, 3) * (0.6 + 0.6 * wu(2));
      const [x, y] = flug(H.cx, H.my, Math.cos(g) * sp, Math.sin(g) * sp - mass(r, 30, 1), u * 0.9, mass(r, 280, 6), 2);
      punkt(m, x, y, i % 3 === 0 && H.h >= 24, f.weiss, f.hell);
      if (u < 0.75) m.p(x - Math.cos(g), y - Math.sin(g), f.haupt, 1 - u);
    });
  };
  return {
    held: reif > 0 ? umgefaerbt(z, w, f.hell, reif) : undefined,
    hinten: m => {
      const e = raus(abschnitt(t, 0.1, 0.5));
      m.scheibe(K.cx, K.cy, K.rx * e, f.hell, 0.45 * (1 - 0.6 * abschnitt(t, 0.6, 1)), K.ry * e);
      m.ellipse(K.cx, K.cy, K.rx * e, K.ry * e, f.haupt);
      schein(m, r.maske, f.haupt, reif * 1.6);
    },
    vorn: m => {
      splitter(m);
      for (const [px, py, tp] of [[0.2, 0.2, 0.3], [0.75, 0.45, 0.5], [0.4, 0.7, 0.7]]) {
        const d = Math.abs(t - tp);
        if (d < 0.09) plus(m, Math.round(H.x0 + px * H.b), Math.round(H.y0 + py * H.h), d < 0.04 ? 2 : 1, f.weiss, f.weiss, 1);
      }
    },
  };
};

const blitz: Bau = (z, r, _p, t, k) => {
  const { w, f, held: H } = r, ziel: [number, number] = [H.cx, H.y0 + H.h * 0.12];
  const bolzen = (m: Maler) => {
    if (t < 0.04 || t > 0.6) return;
    const start: [number, number] = [ziel[0] + (zufall(k, 1) - 0.5) * H.b * 0.8, 0];
    const strich = (pts: [number, number][], dick: boolean) => {
      for (let i = 1; i < pts.length; i++) {
        if (dick) for (const dx of [-1, 1]) m.linie(pts[i - 1][0] + dx, pts[i - 1][1], pts[i][0] + dx, pts[i][1], f.hell, 0.7);
        m.linie(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], dick ? f.haupt : f.weiss);
      }
    };
    const hauptBolzen = blitzLinie(start[0], start[1], ziel[0], ziel[1], k * 7 + 1, 0.16, 5);
    const mitte = hauptBolzen[Math.floor(hauptBolzen.length / 2)], seite = zufall(k, 2) < 0.5 ? -1 : 1;
    const ast = blitzLinie(mitte[0], mitte[1], mitte[0] + seite * H.b * 0.7, mitte[1] + H.h * 0.35, k * 7 + 2, 0.2, 4);
    for (const dick of [true, false]) { strich(hauptBolzen, dick && H.h >= 24); if (t < 0.45) strich(ast, dick && H.h >= 24); }
  };
  const funken = (m: Maler) => {
    if (t < 0.1) return;
    const u = abschnitt(t, 0.1, 0.9);
    schwarm(12, 9, (i, wu) => {
      const g = -Math.PI * (0.05 + 0.9 * wu(1)), sp = mass(r, 70, 3) * (0.5 + 0.7 * wu(2));
      const [x, y] = flug(ziel[0], ziel[1] + H.h * 0.1, Math.cos(g) * sp, Math.sin(g) * sp, u * 0.8, mass(r, 320, 6), 1.5);
      m.p(x, y, u < 0.4 ? f.weiss : f.haupt, u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1);
    });
  };
  const blitzt = t >= 0.08 && t < 0.2 ? 1 : t >= 0.2 && t < 0.4 ? 0.5 : 0;
  return {
    held: blitzt ? umgefaerbt(z, w, blitzt === 1 ? f.weiss : f.hell, blitzt) : undefined,
    hinten: m => { if (blitzt === 1) schein(m, r.maske, f.haupt, 1); if (t >= 0.04 && t < 0.12) m.scheibe(ziel[0], ziel[1], mass(r, 10, 2), f.hell, 0.35); },
    vorn: m => { bolzen(m); funken(m); },
  };
};

const BAUTEN: Record<Effekt, Bau> = {
  smear, scan, glitch, crt, himmelsprung, rauchschritt,
  pluszeichen, heilzahl, minzglanz, bodenkreis, lebensbalken, lichtstrahl,
  runenring, wabengitter, doppelring, lichtsaeule, siegel, funkenspirale,
  feuer, wasser, eis, blitz,
};

/**
 * Bild k von n eines Abschnitts. `z` ist die Zelle dieser Ebene im Ausgangsbild; `malen` sagt, ob Licht,
 * Ringe, Zeichen und Rauch auf diese Ebene kommen (nur auf eine). Schleifen-Abschnitte (»kreisen«) laufen
 * mit t = k/n, sodass Bild n wieder Bild 0 wäre; alle anderen enden mit t = 1 im letzten Bild.
 */
export function effektBild(art: Effekt, phase: string, z: Uint8Array, r: EffektRahmen, k: number, n: number, malen: boolean): Uint8Array {
  const t = phase === "kreisen" ? k / Math.max(1, n) : n > 1 ? k / (n - 1) : 1;
  // Teleport endet genau: »weg« leer, »an« mit der unveränderten Figur
  if (t >= 1 && phase === "weg") return new Uint8Array(z.length);
  if (t >= 1 && phase === "an") return z.slice();
  const teile = BAUTEN[art](z, r, phase, t, k);
  const d = new Uint8Array(z.length), m = new Maler(d, r.w, r.h);
  if (malen) teile.hinten?.(m);
  const held = teile.held === undefined ? z : teile.held;
  if (held) for (let i = 0; i < d.length; i++) if (held[i]) d[i] = held[i];
  if (malen) teile.vorn?.(m);
  return d;
}

/**
 * Effekt ins Projekt schreiben: Bild `bild` wird das erste Bild, dahinter kommen die übrigen. Jeder
 * Abschnitt bekommt einen Tag (»wischsprung weg«, »wischsprung an« …). Gewählte Ebenen verändern sich,
 * gemalt wird nur auf `malEbene`; fehlende Farben kommen in die Palette. Gibt die Zahl der Bilder zurück.
 */
export function effektEinfuegen(p: Projekt, bild: number, ebenen: string[], art: Effekt, o: EffektWahl & { bilder: number }, dauer: number, malEbene?: string): number {
  const def = effektDef(art), phasen = effektPhasen(art, o.phasen), frei = MAX_BILDER - p.bilder.length + 1;
  const n = Math.max(2, Math.min(o.bilder, Math.floor(frei / phasen.length)));
  if (n * phasen.length > frei) return 0;
  const quelle = Object.fromEntries(p.ebenen.map(e => [e.id, p.zellen[e.id][bild].slice()]));
  const sichtbar = p.ebenen.filter(e => e.sichtbar).map(e => quelle[e.id]);
  const f = effektFarben(p.palette, art, o.farbe ?? def.farbe);
  const r = effektRahmen(sichtbar.length ? sichtbar : ebenen.map(id => quelle[id]), p.breite, p.hoehe, f, o);
  const mal = malEbene && ebenen.includes(malEbene) ? malEbene : ebenen[0], N = n * phasen.length;
  p.bilder.splice(bild + 1, 0, ...Array.from({ length: N - 1 }, () => ({ dauer })));
  p.bilder[bild].dauer = dauer;
  for (const e of p.ebenen) {
    const neu: Uint8Array[] = [];
    for (const ph of phasen) for (let k = 0; k < n; k++) neu.push(ebenen.includes(e.id) ? effektBild(art, ph.id, quelle[e.id], r, k, n, e.id === mal) : quelle[e.id].slice());
    p.zellen[e.id].splice(bild, 1, ...neu);
  }
  for (const t of p.tags) { if (t.von > bild) t.von += N - 1; if (t.bis >= bild) t.bis += N - 1; }
  karteBilder(p, v => (v > bild ? v + N - 1 : v));
  phasen.forEach((ph, i) => p.tags.push({ name: def.label.toLowerCase() + (ph.tag ? " " + ph.tag : ""), von: bild + i * n, bis: bild + (i + 1) * n - 1 }));
  return N;
}

/**
 * Zwischenbilder: hinter jedem der Bilder von…bis−1 kommen `m` Kopien (alle Ebenen, gleiche Dauer). So hat ein
 * Effekt, der über die gewählten Bilder läuft, mehr Schritte; die Kopien lassen sich danach einzeln übermalen.
 * Tags, die beide Nachbarn enthalten, wachsen mit. Gibt die Zahl neuer Bilder zurück (weniger, wenn kein Platz ist).
 */
export function zwischenbilder(p: Projekt, von: number, bis: number, m: number): number {
  const luecken = bis - von;
  m = Math.max(0, Math.min(Math.floor(m), luecken > 0 ? Math.floor((MAX_BILDER - p.bilder.length) / luecken) : 0));
  if (!m) return 0;
  for (let j = bis - 1; j >= von; j--) {
    p.bilder.splice(j + 1, 0, ...Array.from({ length: m }, () => ({ dauer: p.bilder[j].dauer })));
    for (const e of p.ebenen) p.zellen[e.id].splice(j + 1, 0, ...Array.from({ length: m }, () => p.zellen[e.id][j].slice()));
    for (const t of p.tags) { if (t.von > j) t.von += m; if (t.bis > j) t.bis += m; }
    karteBilder(p, v => (v > j ? v + m : v));
  }
  return m * luecken;
}

/**
 * Effekt über vorhandene Bilder `von`…`bis` legen (statt neue zu erzeugen): jedes Bild behält seine gemalte
 * Figur, der Effekt läuft über die ganze Strecke (t verteilt sich auf die Bilder) und folgt der Figur Bild für
 * Bild. Teleport mit zwei Abschnitten teilt die Strecke in der Mitte. Gemalt wird auf eine neue Ebene »Effekt«
 * (oder auf `malEbene`, wenn keine mehr hineinpasst), die gemalte Figur bleibt darunter unberührt.
 * Gibt die Zahl der Bilder zurück, 0 wenn die Strecke für die Abschnitte zu kurz ist.
 */
export function effektAufBereich(p: Projekt, von: number, bis: number, ebenen: string[], art: Effekt, o: EffektWahl, malEbene?: string, neueEbene = true): number {
  const def = effektDef(art), phasen = effektPhasen(art, o.phasen), N = bis - von + 1;
  if (N < 2 * phasen.length || von < 0 || bis >= p.bilder.length) return 0;
  const f = effektFarben(p.palette, art, o.farbe ?? def.farbe);
  const eigene = neueEbene && p.ebenen.length < MAX_EBENEN;
  let mal: string;
  if (eigene) {
    mal = neueId();
    p.ebenen.push({ id: mal, name: tr("Effekt"), sichtbar: true, deckkraft: 1 });
    p.zellen[mal] = p.bilder.map(() => new Uint8Array(p.breite * p.hoehe));
  } else mal = malEbene && ebenen.includes(malEbene) ? malEbene : ebenen[0];
  const sprite = p.ebenen.filter(e => e.id !== (eigene ? mal : ""));
  const quelle = (id: string, b: number) => p.zellen[id][b].slice();
  let b0 = von;
  phasen.forEach((ph, i) => {
    const n = Math.floor(N / phasen.length) + (i < N % phasen.length ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const b = b0 + k;
      const sichtbar = sprite.filter(e => e.sichtbar).map(e => quelle(e.id, b));
      const r = effektRahmen(sichtbar.length ? sichtbar : ebenen.map(id => quelle(id, b)), p.breite, p.hoehe, f, o);
      // Teleport muss die gemalte Figur selbst verändern (weg/an); ohne eigene Ebene geht alles in die gewählten Ebenen
      if (!eigene || def.gruppe === "teleport") {
        for (const e of sprite) if (ebenen.includes(e.id)) p.zellen[e.id][b] = effektBild(art, ph.id, quelle(e.id, b), r, k, n, !eigene && e.id === mal);
      }
      if (eigene) {
        const leerZelle = new Uint8Array(p.breite * p.hoehe);
        if (def.gruppe === "teleport") p.zellen[mal][b] = effektBild(art, ph.id, leerZelle, r, k, n, true);
        else {
          // Die Figur (alle sichtbaren Ebenen) bleibt unberührt; was der Effekt an ihr ändert (Aufblitzen, Reif), liegt auf der Effekt-Ebene darüber
          const figur = leerZelle.slice();
          for (const z of sichtbar) for (let i = 0; i < figur.length; i++) if (z[i]) figur[i] = z[i];
          const res = effektBild(art, ph.id, figur, r, k, n, true);
          for (let i = 0; i < res.length; i++) if (res[i] === figur[i]) res[i] = 0;
          p.zellen[mal][b] = res;
        }
      }
    }
    p.tags.push({ name: def.label.toLowerCase() + (ph.tag ? " " + ph.tag : ""), von: b0, bis: b0 + n - 1 });
    b0 += n;
  });
  return N;
}
