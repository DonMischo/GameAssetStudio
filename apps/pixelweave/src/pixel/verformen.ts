
import { tr } from "@/i18n";/**
 * Pixel-Studio: Auswahl drehen und verformen — auf Palettenwerten (0 = durchsichtig), ohne Mischfarben.
 *
 * Drehen »glatt« folgt RotSprite: erst dreimal Scale2x (8-fach, Kanten bleiben pixelig-rund), dann
 * mit nächstem Nachbarn drehen und in der Mitte jedes Zielpixels abtasten. Vielfache von 90° sind exakt.
 * Verformen: »kippen« dreht die Fläche in 3D um die senkrechte (y), die waagrechte (x) und die Blick-Achse
 * (z), alles in einem Schritt und mit Perspektive — die nahe Seite wird größer, die ferne kleiner. »bogen« und »welle« biegen die Achse:
 * Spalten (Achse x) bzw. Zeilen (Achse y) werden gegeneinander verschoben.
 */

export interface Teil { teil: Uint8Array; w: number; h: number }

/** Scale2x (EPX) auf Palettenwerten */
export function scale2x({ teil: z, w, h }: Teil): Teil {
  const n = new Uint8Array(w * h * 4), W = w * 2;
  const at = (x: number, y: number) => z[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = at(x, y), a = at(x, y - 1), b = at(x + 1, y), c = at(x - 1, y), d = at(x, y + 1);
    let e0 = p, e1 = p, e2 = p, e3 = p;
    if (c === a && c !== d && a !== b) e0 = a;
    if (a === b && a !== c && b !== d) e1 = b;
    if (d === c && d !== b && c !== a) e2 = c;
    if (b === d && b !== a && d !== c) e3 = d;
    n[(2 * y) * W + 2 * x] = e0; n[(2 * y) * W + 2 * x + 1] = e1; n[(2 * y + 1) * W + 2 * x] = e2; n[(2 * y + 1) * W + 2 * x + 1] = e3;
  }
  return { teil: n, w: W, h: h * 2 };
}

/** um `grad` im Uhrzeigersinn drehen; das Ergebnis ist so groß wie das gedrehte Rechteck */
export function drehenTeil(t: Teil, grad: number, glatt = true): Teil {
  const g = ((grad % 360) + 360) % 360, rad = g * Math.PI / 180;
  // Rundungsfehler bei 90°-Vielfachen vermeiden
  const c = g % 90 === 0 ? Math.round(Math.cos(rad)) : Math.cos(rad), s = g % 90 === 0 ? Math.round(Math.sin(rad)) : Math.sin(rad);
  const W = Math.max(1, Math.round(Math.abs(t.w * c) + Math.abs(t.h * s))), H = Math.max(1, Math.round(Math.abs(t.w * s) + Math.abs(t.h * c)));
  let q = t, f = 1;
  if (glatt && g % 90 !== 0) while (f < 8 && q.w * q.h * 4 <= 4_200_000) { q = scale2x(q); f *= 2; }
  const n = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x + 0.5 - W / 2, v = y + 0.5 - H / 2;
    // rückwärts drehen (gegen den Uhrzeigersinn)
    const sx = (u * c + v * s + t.w / 2) * f, sy = (-u * s + v * c + t.h / 2) * f;
    const ix = Math.floor(sx), iy = Math.floor(sy);
    if (ix >= 0 && iy >= 0 && ix < q.w && iy < q.h) n[y * W + x] = q.teil[iy * q.w + ix];
  }
  return { teil: n, w: W, h: H };
}

export type VerformArt = "kippen" | "bogen" | "welle";
/**
 * 3D annehmen: flach (Blatt), gewölbt (Kreis → Kugel), Block (Quadrat → Würfel), auto wählt nach der Form;
 * »ansichten« baut den Körper aus einem Vorder- und einem Seitenbild (braucht das Seitenbild, sonst flach)
 */
export type Koerper = "flach" | "gewoelbt" | "block" | "auto" | "ansichten";
type Huelle = Exclude<Koerper, "flach" | "ansichten">;
export const KOERPER: { id: Koerper; label: string; text: string }[] = [
  { id: "flach", label: tr("flach"), text: tr("wie ein Blatt Papier") },
  { id: "auto", label: tr("automatisch"), text: tr("fast rechteckig → Block, sonst gewölbt") },
  { id: "gewoelbt", label: tr("gewölbt"), text: tr("nach innen dicker: ein Kreis wird eine Kugel") },
  { id: "block", label: tr("Block"), text: tr("um die kürzere Seite herausgezogen: ein Quadrat wird ein Würfel") },
  { id: "ansichten", label: tr("Vorder- + Seitenbild"), text: tr("das aktuelle Bild ist vorn, ein zweites Bild die Seite (Blick nach rechts); dazwischen entstehen die Übergänge, hinten eine Rückseite ohne Gesicht") },
];
export interface VerformOptionen {
  art: VerformArt;
  /** bogen/welle: die Achse, die gebogen wird (kippen nimmt alle drei Winkel) */
  achse: "x" | "y";
  /** kippen: Winkel um die senkrechte Achse y in Grad (wie eine Tür); bogen/welle: Ausschlag in Pixeln */
  wert: number;
  /** kippen: Winkel um die waagrechte Achse x (wie eine Klappe) */
  kippX: number;
  /** kippen: Winkel in der Bildebene (z) */
  kippZ: number;
  /** kippen: welcher Körper hinter dem Bild angenommen wird */
  koerper: Koerper;
  /** welle: Zahl der Wellen über die Breite */
  wellen: number;
  /** Körper »ansichten«: das Seitenbild schaut nach links (sonst nach rechts) */
  seiteLinks?: boolean;
}
export const STANDARD_VERFORMEN: VerformOptionen = { art: "kippen", achse: "y", wert: 0, kippX: 0, kippZ: 0, koerper: "flach", wellen: 1 };

/** ändert die Verformung etwas? */
export const verformAktiv = (o: VerformOptionen) => o.wert !== 0 || (o.art === "kippen" && (o.kippX !== 0 || o.kippZ !== 0));
/** dieselbe Art ohne Ausschlag */
export const verformNull = (o: VerformOptionen): VerformOptionen => ({ ...o, wert: 0, kippX: 0, kippZ: 0 });

/** auf ein Teil anwenden (gibt ein neues, ggf. größeres Teil zurück) */
export function verformen(t: Teil, o: VerformOptionen, seite?: Teil | null): Teil {
  if (!verformAktiv(o)) return { teil: t.teil.slice(), w: t.w, h: t.h };
  if (o.art === "kippen") return o.koerper === "ansichten" && seite ? ansichtenDrehen(t, seite, o.wert, o.kippX, o.kippZ, { seiteLinks: o.seiteLinks }) : drehen3d(t, o.wert, o.kippX, o.kippZ, o.koerper);
  // für Achse x die Rolle von Breite und Höhe tauschen: transponieren, wie Achse y rechnen, zurück
  if (o.achse === "x") return transponiert(verformen(transponiert(t), { ...o, achse: "y" }));
  return biegenY(t, o);
}

function transponiert({ teil, w, h }: Teil): Teil {
  const n = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) n[x * h + y] = teil[y * w + x];
  return { teil: n, w: h, h: w };
}

type M3 = number[][];
const mal = (a: M3, b: M3): M3 => a.map(z => [0, 1, 2].map(j => z[0] * b[0][j] + z[1] * b[1][j] + z[2] * b[2][j]));

/**
 * 3D-Drehung der Fläche mit Perspektive (Kamera im Abstand 2,5 × Größe): erst `umZ` in der Bildebene, dann
 * `umY` um die senkrechte, dann `umX` um die waagrechte Achse. Positive Winkel holen die rechte bzw. untere
 * Seite nach hinten. Über 90° sieht man die Rückseite (gespiegelt).
 */
/** Bilder der Objektachsen x, y, z nach der Drehung (erst z, dann y, dann x) */
function achsen(umY: number, umX: number, umZ: number) {
  const r = (g: number) => [Math.cos(g * Math.PI / 180), Math.sin(g * Math.PI / 180)];
  const [cy, sy] = r(umY), [cx, sx] = r(umX), [cz, sz] = r(umZ);
  const R = mal(mal([[1, 0, 0], [0, cx, -sx], [0, sx, cx]], [[cy, 0, -sy], [0, 1, 0], [sy, 0, cy]]), [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]);
  return { ex: [R[0][0], R[1][0], R[2][0]], ey: [R[0][1], R[1][1], R[2][1]], nv: [R[0][2], R[1][2], R[2][2]] };
}

export function drehen3d(t: Teil, umY: number, umX = 0, umZ = 0, koerper: Koerper = "flach"): Teil {
  const { ex, ey, nv } = achsen(umY, umX, umZ);
  if (koerper !== "flach" && koerper !== "ansichten") return koerperDrehen(t, ex, ey, nv, koerper);
  const D = 2.5 * Math.max(t.w, t.h), hw = t.w / 2, hh = t.h / 2;
  // Ausdehnung der projizierten Ecken (symmetrisch, damit die Mitte bleibt)
  let um = 0, vm = 0;
  for (const xs of [-hw, hw]) for (const ys of [-hh, hh]) {
    const k = D / (D + xs * ex[2] + ys * ey[2]);
    um = Math.max(um, Math.abs((xs * ex[0] + ys * ey[0]) * k)); vm = Math.max(vm, Math.abs((xs * ex[1] + ys * ey[1]) * k));
  }
  const W = Math.max(1, Math.ceil(um - 1e-9) * 2), H = Math.max(1, Math.ceil(vm - 1e-9) * 2), n = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // Sehstrahl von der Kamera (0, 0, −D) durch (u, v, 0) mit der gedrehten Ebene schneiden
    const u = x + 0.5 - W / 2, v = y + 0.5 - H / 2, nd = nv[0] * u + nv[1] * v + nv[2] * D;
    if (Math.abs(nd) < 1e-9) continue;
    const s = nv[2] * D / nd;
    if (s <= 0) continue;
    const P = [s * u, s * v, s * D - D];
    const ix = Math.floor(P[0] * ex[0] + P[1] * ex[1] + P[2] * ex[2] + hw), iy = Math.floor(P[0] * ey[0] + P[1] * ey[1] + P[2] * ey[2] + hh);
    if (ix >= 0 && iy >= 0 && ix < t.w && iy < t.h) n[y * W + x] = t.teil[iy * t.w + ix];
  }
  return { teil: n, w: W, h: H };
}

/**
 * Halbe Dicke je Pixel für den angenommenen Körper. »gewölbt«: aus dem Abstand zum Rand (Chamfer 1/√2);
 * mit R = größter Abstand wird die Dicke √(d·(2R − d)) — beim Kreis genau eine Kugel. »block«: überall
 * die halbe kürzere Seite des Inhalts — beim Quadrat ein Würfel.
 */
export function dicken(t: Teil, koerper: Huelle): Float32Array {
  const { teil: z, w, h } = t, n = w * h, d = new Float32Array(n);
  let x0 = w, x1 = -1, y0 = h, y1 = -1, belegt = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (z[y * w + x]) { belegt++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (!belegt) return d;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const art = koerper === "auto" ? (belegt / (bw * bh) >= 0.9 ? "block" : "gewoelbt") : koerper;
  if (art === "block") { for (let i = 0; i < n; i++) if (z[i]) d[i] = Math.min(bw, bh) / 2; return d; }
  const INF = 1e9, S = Math.SQRT2;
  for (let i = 0; i < n; i++) d[i] = z[i] ? INF : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x])
    d[y * w + x] = Math.min(d[y * w + x], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + S, at(x + 1, y - 1) + S);
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) if (d[y * w + x])
    d[y * w + x] = Math.min(d[y * w + x], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + S, at(x - 1, y + 1) + S);
  // Abstand von der Pixelmitte zum Rand: am Rand ½
  let R = 0;
  for (let i = 0; i < n; i++) if (z[i]) { d[i] -= 0.5; R = Math.max(R, d[i]); }
  for (let i = 0; i < n; i++) if (z[i]) d[i] = Math.max(0.5, Math.sqrt(d[i] * (2 * R - d[i])));
  return d;
}

/**
 * Körper drehen: jedes Pixel ist eine Säule von −Dicke bis +Dicke in der Farbe des Pixels (das Bild geht
 * wie ein Dia durch den Körper). Gezeichnet wird nur die Hülle — Deckel und Seitenwände —, je Pixel in
 * halben Schritten, mit Tiefenpuffer und Perspektive.
 */
function koerperDrehen(t: Teil, ex: number[], ey: number[], nv: number[], koerper: Huelle): Teil {
  const { teil: z, w, h } = t, d = dicken(t, koerper);
  let dm = 0.5;
  for (let i = 0; i < d.length; i++) dm = Math.max(dm, d[i]);
  // Kamera weiter weg als beim Blatt: sonst wirkt die Vorderseite eines Blocks deutlich größer als das Bild
  const D = 6 * Math.max(w, h, 2 * dm), hw = w / 2, hh = h / 2;
  const proj = (x: number, y: number, q: number) => {
    const P0 = x * ex[0] + y * ey[0] + q * nv[0], P1 = x * ex[1] + y * ey[1] + q * nv[1], P2 = x * ex[2] + y * ey[2] + q * nv[2], k = D / (D + P2);
    return [P0 * k, P1 * k, P2];
  };
  let um = 0, vm = 0;
  for (const x of [-hw, hw]) for (const y of [-hh, hh]) for (const q of [-dm, dm]) { const [u, v] = proj(x, y, q); um = Math.max(um, Math.abs(u)); vm = Math.max(vm, Math.abs(v)); }
  const W = Math.max(1, Math.ceil(um - 1e-9) * 2), H = Math.max(1, Math.ceil(vm - 1e-9) * 2);
  const n = new Uint8Array(W * H), tiefe = new Float32Array(W * H).fill(Infinity);
  const dd = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = z[y * w + x];
    if (!c) continue;
    const di = d[y * w + x], nb = Math.min(dd(x - 1, y), dd(x + 1, y), dd(x, y - 1), dd(x, y + 1));
    // nur die Hülle: Deckel vorn/hinten oder eine Wand, wo die Nachbarsäule dünner ist (|q| ≥ m); das Innere wird übersprungen
    const m = Math.min(di - 0.75, nb), q0 = -di + 0.25;
    for (let q = q0; q < di; q += 0.5) {
      if (Math.abs(q) < m) { q = q0 + Math.ceil((m - q0) / 0.5) * 0.5 - 0.5; continue; }
      for (const oy of [0.25, 0.75]) for (const ox of [0.25, 0.75]) {
        const [u, v, tz] = proj(x + ox - hw, y + oy - hh, q);
        const X = Math.floor(u + W / 2), Y = Math.floor(v + H / 2);
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const i = Y * W + X;
        if (tz < tiefe[i]) { tiefe[i] = tz; n[i] = c; }
      }
    }
  }
  return { teil: n, w: W, h: H };
}

// ---- Körper aus Vorder- und Seitenbild

/**
 * Einstellungen für den Körper aus zwei (oder drei) Ansichten.
 * Das Seitenbild zeigt die Figur von der Seite, den Blick nach rechts (oder nach links mit `seiteLinks`).
 */
export interface AnsichtOptionen {
  /** Rückansicht, so gezeichnet, wie man die Figur von hinten sieht; ohne: aus dem Vorderbild abgeleitet */
  rueck?: Teil | null;
  /** das Seitenbild schaut nach links (sonst nach rechts) */
  seiteLinks?: boolean;
  /** Querschnitt je Zeile: 0 = kantig (Quader), 1 = rund (Ellipse); Standard 0,8 */
  rundung?: number;
  /** Umriss vor dem Drehen abnehmen und am Ergebnis neu ziehen (Standard an) */
  umriss?: boolean;
  /** Drehpunkt in Pixeln des Vorderbilds (Standard: Bildmitte) */
  mitteX?: number;
  mitteY?: number;
  /** Spalten des Seitenbilds, die die Tiefe aufspannen (Standard: sein belegter Bereich) — für mehrere Teile mit gemeinsamer Tiefe */
  tiefe?: [number, number];
}
export const STANDARD_RUNDUNG = 0.8;

/** Ergebnis mit Tiefenpuffer und Lage: Spalte 0 liegt `u0` Pixel neben dem Drehpunkt, Zeile 0 `v0` darüber/darunter */
export interface AnsichtBild extends Teil { tiefe: Float32Array; u0: number; v0: number }

const spiegelnTeil = ({ teil, w, h }: Teil): Teil => {
  const n = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) n[y * w + w - 1 - x] = teil[y * w + x];
  return { teil: n, w, h };
};

/** belegter Bereich in x (null = leer) */
function spanneX({ teil, w, h }: Teil, bisZeile = h): [number, number] | null {
  let a = w, b = -1;
  for (let y = 0; y < Math.min(h, bisZeile); y++) for (let x = 0; x < w; x++) if (teil[y * w + x]) { if (x < a) a = x; if (x > b) b = x; }
  return b < 0 ? null : [a, b];
}

const amRand = ({ teil, w, h }: Teil, x: number, y: number) =>
  x === 0 || y === 0 || x === w - 1 || y === h - 1 || !teil[y * w + x - 1] || !teil[y * w + x + 1] || !teil[(y - 1) * w + x] || !teil[(y + 1) * w + x];

/**
 * Umrissfarbe einer Figur: die Farbe, die mindestens 60 % ihrer Randpixel haben und im Inneren selten ist
 * (höchstens ein Viertel — sonst ist es die Füllfarbe, kein Umriss). 0 = kein durchgehender Umriss.
 */
export function umrissFarbe(t: Teil): number {
  const zahl = new Uint32Array(256), innen = new Uint32Array(256);
  let n = 0, m = 0;
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
    const v = t.teil[y * t.w + x];
    if (!v) continue;
    if (amRand(t, x, y)) { zahl[v]++; n++; } else { innen[v]++; m++; }
  }
  let best = 0;
  for (let v = 1; v < 256; v++) if (zahl[v] > zahl[best]) best = v;
  return n >= 8 && m > 0 && zahl[best] >= n * 0.6 && innen[best] <= m * 0.25 ? best : 0;
}

/** Randpixel in der Umrissfarbe durch die Farbe dahinter ersetzen (die Figur bleibt gleich groß) */
function ohneUmriss(t: Teil, farbe: number): Teil {
  if (!farbe) return t;
  const { teil, w, h } = t, n = teil.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (teil[y * w + x] !== farbe || !amRand(t, x, y)) continue;
    // nach innen suchen: erst in der Zeile, dann in der Spalte, je bis zu 3 Pixel weit
    let neu = 0;
    for (let s = 1; s <= 3 && !neu; s++) for (const [dx, dy] of [[s, 0], [-s, 0], [0, s], [0, -s]]) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const v = teil[Y * w + X];
      if (v && v !== farbe) { neu = v; break; }
    }
    if (neu) n[y * w + x] = neu;
  }
  return { teil: n, w, h };
}

/** belegte Abschnitte einer Zeile: [von, bis] (einschließlich) */
function laeufe(wert: (i: number) => number, n: number): [number, number][] {
  const aus: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (!wert(i)) continue;
    const a = i;
    while (i + 1 < n && wert(i + 1)) i++;
    aus.push([a, i]);
  }
  return aus;
}

/**
 * Rückseite aus dem Vorderbild ableiten: Der Rand jeder Zeile bleibt, das Innere bekommt links die Farbe des
 * linken, rechts die des rechten Viertels — Gesicht, Knöpfe und Aufdrucke verschwinden, Haare und Kleidung
 * laufen durch. Im Viertel zählt eine Farbe umso mehr, je weiter sie nach oben und unten reicht: ein Auge am
 * Rand ist ein einzelnes Pixel, Haut und Stoff sind Flächen. Angegeben in den Spalten des Vorderbilds (nicht gespiegelt).
 */
export function rueckseite(front: Teil, umriss = 0): Teil {
  const { teil, w, h } = front, n = teil.slice(), zahl = new Uint32Array(256);
  /** wie viele Pixel derselben Farbe stehen in dieser Spalte übereinander (höchstens 6) */
  const hoehe = (x: number, y: number) => {
    const v = teil[y * w + x];
    let n = 1;
    for (let j = y - 1; j >= 0 && n < 6 && teil[j * w + x] === v; j--) n++;
    for (let j = y + 1; j < h && n < 6 && teil[j * w + x] === v; j++) n++;
    return n;
  };
  const haeufig = (y: number, a: number, b: number) => {
    let best = 0;
    for (let x = a; x <= b; x++) { const v = teil[y * w + x]; if (v === umriss) continue; zahl[v] += hoehe(x, y); if (zahl[v] > zahl[best] || !best) best = v; }
    for (let x = a; x <= b; x++) zahl[teil[y * w + x]] = 0;
    return best;
  };
  for (let y = 0; y < h; y++) for (const [a, b] of laeufe(x => teil[y * w + x], w)) {
    const breit = b - a + 1;
    if (breit < 4) continue;
    const q = Math.max(1, Math.round(breit / 4)), links = haeufig(y, a + 1, a + q), rechts = haeufig(y, b - q, b - 1), mitte = (a + b) / 2;
    for (let x = a + 1; x < b; x++) { const v = x <= mitte ? links || rechts : rechts || links; if (v) n[y * w + x] = v; }
  }
  return { teil: n, w, h };
}

/**
 * Seitenbild in der Höhe an das Vorderbild angleichen: sein belegter Bereich (oben bis unten) wird auf den des
 * Vorderbilds gelegt, zeilenweise mit nächstem Nachbarn. `zeilen[y]` nennt die Quellzeile des Seitenbilds für
 * Zeile y (−1 = leer). null, wenn beide schon übereinstimmen (oder eins leer ist).
 */
export function zeilenAngleichen(front: Teil, seite: Teil): { zeilen: Int32Array; versatz: number; gestreckt: boolean } | null {
  const spanneY = ({ teil, w, h }: Teil): [number, number] | null => {
    let a = h, b = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (teil[y * w + x]) { if (y < a) a = y; if (y > b) b = y; break; }
    return b < 0 ? null : [a, b];
  };
  const f = spanneY(front), s = spanneY(seite);
  if (!f || !s || (f[0] === s[0] && f[1] === s[1])) return null;
  const zeilen = new Int32Array(front.h).fill(-1), fh = f[1] - f[0] + 1, sh = s[1] - s[0] + 1;
  for (let y = f[0]; y <= f[1]; y++) zeilen[y] = s[0] + Math.min(sh - 1, Math.floor((y - f[0] + 0.5) * sh / fh));
  return { zeilen, versatz: f[1] - s[1], gestreckt: fh !== sh };
}

/** das angeglichene Seitenbild (siehe `zeilenAngleichen`); unverändert, wenn nichts zu tun ist */
export function seiteAngleichen(front: Teil, seite: Teil): Teil {
  const a = zeilenAngleichen(front, seite);
  if (!a) return seite;
  const n = new Uint8Array(seite.w * front.h);
  for (let y = 0; y < front.h; y++) if (a.zeilen[y] >= 0) n.set(seite.teil.subarray(a.zeilen[y] * seite.w, (a.zeilen[y] + 1) * seite.w), y * seite.w);
  return { teil: n, w: seite.w, h: front.h };
}

/**
 * Körper aus zwei Ansichten, gedreht und gezeichnet.
 *
 * Aufbau: Das Vorderbild gibt je Zeile die Breite, das Seitenbild die Tiefe. Statt des vollen Quaders (»visual
 * hull« — er wirkt bei 45° um 40 % zu breit) bekommt jede Zeile eine Super-Ellipse als Querschnitt; die mittlere
 * Spalte und die mittlere Tiefe bleiben immer stehen, damit 0° genau das Vorderbild und 90° genau das Seitenbild
 * zeigt. Hat eine Zeile vorn und seitlich gleich viele Abschnitte (zwei Beine im Schritt), gehören sie paarweise
 * zusammen; sonst bekommen schmale Abschnitte (Arme neben dem Rumpf) auch nur eine geringe Tiefe.
 *
 * Farbe: Jede Fläche nimmt die Ansicht, zu der sie zeigt — vorn das Vorderbild, hinten die Rückseite, seitlich das
 * Seitenbild; bei schrägem Blick entscheidet die Wölbung des Querschnitts. Gezeichnet wird ohne Perspektive mit
 * einem Sehstrahl je Zielpixel (keine Löcher). Der Umriss wird vorher abgenommen und am Ergebnis neu gezogen; bei
 * 0°, 90°, 180° und 270° (ohne Kippen) bleiben die Bilder unberührt.
 *
 * null, wenn das Seitenbild leer ist.
 */
export function ansichtenBild(front: Teil, seite: Teil, umY: number, umX = 0, umZ = 0, o: AnsichtOptionen = {}): AnsichtBild | null {
  const { w, h } = front, sh = Math.min(h, seite.h);
  const spanne = o.tiefe ?? spanneX(seite, sh);
  if (!spanne) return null;
  const [s0, s1] = spanne, T = s1 - s0 + 1;
  const genau = umX % 360 === 0 && umZ % 360 === 0 && umY % 90 === 0;
  const uf = o.umriss !== false && !genau ? umrissFarbe(front) : 0;
  const us = o.umriss !== false && !genau ? umrissFarbe(seite) : 0;
  const vorn = ohneUmriss(front, uf), neben = ohneUmriss(seite, us);
  // Rückseite in den Spalten des Vorderbilds: gezeichnete Rückansicht gespiegelt auf dessen Breite gelegt, sonst abgeleitet
  const hinten = rueckseite(vorn, uf).teil;
  // Das Seitenbild weiß, wie es hinten aussieht: Wo die Rückseite die Farbe seiner Vorderkante hätte (Haut im
  // Gesicht), bekommt sie die seiner Hinterkante (Haare am Hinterkopf).
  const rand = us || umrissFarbe(seite), zahl = new Uint32Array(256);
  for (let y = 0; y < sh; y++) {
    let a = -1, b = -1;
    for (let j = s0; j <= s1 && j < seite.w; j++) { const v = seite.teil[y * seite.w + j]; if (v && v !== rand) { if (a < 0) a = j; b = j; } }
    if (a < 0) continue;
    // vorn: die häufigste Farbe der vorderen Hälfte (ein Auge an der Kante zählt so nicht)
    const hintenFarbe = seite.teil[y * seite.w + a];
    let vornFarbe = 0;
    for (let j = Math.ceil((a + b) / 2); j <= b; j++) { const v = seite.teil[y * seite.w + j]; if (v && v !== rand && (++zahl[v] > zahl[vornFarbe] || !vornFarbe)) vornFarbe = v; }
    for (let j = a; j <= b; j++) zahl[seite.teil[y * seite.w + j]] = 0;
    if (vornFarbe && hintenFarbe !== vornFarbe) for (let x = 0; x < w; x++) if (hinten[y * w + x] === vornFarbe) hinten[y * w + x] = hintenFarbe;
  }
  if (o.rueck) {
    const r = ohneUmriss(o.rueck, o.umriss !== false && !genau ? umrissFarbe(o.rueck) : 0), fb = spanneX(front), rb = spanneX(r);
    if (fb && rb) for (let y = 0; y < Math.min(h, r.h); y++) for (let x = fb[0]; x <= fb[1]; x++) {
      const c = rb[1] - (x - fb[0]);
      const v = c >= 0 && c < r.w ? r.teil[y * r.w + c] : 0;
      if (v) hinten[y * w + x] = v;
    }
  }
  const F = (x: number, y: number) => vorn.teil[y * w + x];
  const S = (k: number, y: number) => (y < sh && s0 + k < neben.w ? neben.teil[y * neben.w + s0 + k] : 0);

  // je Zeile: Abschnitte vorn und seitlich, und welche zusammengehören (Mitte und halbe Ausdehnung in x und Tiefe)
  const rund = Math.max(0, Math.min(1, o.rundung ?? STANDARD_RUNDUNG)), kantig = rund < 0.05, hoch = kantig ? 1 : 2 / rund;
  const idF = new Int16Array(w * h).fill(-1), idS = new Int16Array(T * h).fill(-1), anzS = new Uint16Array(h);
  const paare: (Float32Array | null)[] = Array(h).fill(null);
  for (let y = 0; y < h; y++) {
    const lf = laeufe(x => F(x, y), w), ls = laeufe(k => S(k, y), T);
    if (!lf.length || !ls.length) continue;
    lf.forEach(([a, b], i) => idF.fill(i, y * w + a, y * w + b + 1));
    ls.forEach(([a, b], i) => idS.fill(i, y * T + a, y * T + b + 1));
    anzS[y] = ls.length;
    const p = paare[y] = new Float32Array(lf.length * ls.length * 4), breitest = Math.max(...lf.map(([a, b]) => b - a + 1));
    const paarweise = lf.length === ls.length && lf.length > 1;
    lf.forEach(([a, b], i) => ls.forEach(([c, d], j) => {
      if (paarweise && i !== j) return;
      const bx = b - a + 1, tief = d - c + 1;
      // schmale Abschnitte neben einem breiten (Arme, Stab): höchstens anderthalbmal so tief wie breit
      const hz = !paarweise && bx < breitest * 0.6 && tief > bx * 1.5 ? Math.max(0.5, bx * 0.75) : tief / 2;
      p.set([(a + b + 1) / 2, bx / 2, (c + d + 1) / 2, hz], (i * ls.length + j) * 4);
    }));
  }
  const pot = (v: number) => (kantig ? 0 : v ** hoch);
  /** ist das Würfelchen (x, y, Tiefe k) Teil des Körpers? */
  const drin = (x: number, y: number, k: number) => {
    if (x < 0 || y < 0 || k < 0 || x >= w || y >= h || k >= T) return false;
    const i = idF[y * w + x], j = idS[y * T + k];
    if (i < 0 || j < 0) return false;
    const p = paare[y]!, q = (i * anzS[y] + j) * 4, hz = p[q + 3];
    if (!hz) return false;
    const du = Math.abs(x + 0.5 - p[q]), dv = Math.abs(k + 0.5 - p[q + 2]);
    if (dv > hz) return false;
    return kantig || du <= 0.5 || dv <= 0.5 || pot(du / p[q + 1]) + pot(dv / hz) <= 1;
  };

  // Drehpunkt auf ganzen Pixeln, damit 0° und 90° Pixel genau auf Pixel legen (auch bei ungerader Größe)
  const hw = Math.round(o.mitteX ?? Math.floor(w / 2)), hh = Math.round(o.mitteY ?? Math.floor(h / 2)), hd = Math.floor(T / 2);
  const { ex, ey, nv } = achsen(umY, umX, umZ);
  // Bildschirm (u, v, t) = Objekt (x, y, z) gedreht; Tiefe k = 0 liegt bei z = hd (hinten), die Figur schaut nach −z
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (const x of [-hw, w - hw]) for (const y of [-hh, h - hh]) for (const z of [hd - T, hd]) {
    const u = x * ex[0] + y * ey[0] + z * nv[0], v = x * ex[1] + y * ey[1] + z * nv[1], t = x * ex[2] + y * ey[2] + z * nv[2];
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); t0 = Math.min(t0, t); t1 = Math.max(t1, t);
  }
  // Ursprung auf ganze Pixel legen: bei 0° landet jedes Pixel genau auf sich selbst
  const U = Math.floor(u0 + 1e-6), V = Math.floor(v0 + 1e-6);
  const W = Math.max(1, Math.ceil(u1 - 1e-6) - U), H = Math.max(1, Math.ceil(v1 - 1e-6) - V);
  const n = new Uint8Array(W * H), tiefe = new Float32Array(W * H).fill(Infinity);
  // Richtung zur Kamera in Objektkoordinaten (x, y, z)
  const kam = [-ex[2], -ey[2], -nv[2]];
  /** Farbe des getroffenen Würfelchens: die offene Seite, die am meisten zur Kamera und zur Wölbung passt */
  const farbe = (x: number, y: number, k: number) => {
    let nx = 0, nz = 0;
    if (!kantig) {
      const p = paare[y]!, q = (idF[y * w + x] * anzS[y] + idS[y * T + k]) * 4;
      const a = (x + 0.5 - p[q]) / p[q + 1], c = (k + 0.5 - p[q + 2]) / p[q + 3];
      nx = Math.sign(a) * Math.abs(a) ** (hoch - 1) / p[q + 1]; nz = -Math.sign(c) * Math.abs(c) ** (hoch - 1) / p[q + 3];
      const l = Math.hypot(nx, nz);
      if (l > 1e-6) { nx /= l; nz /= l; } else { nx = 0; nz = 0; }
    }
    let best = 0, wahl = 0;
    for (let r = 0; r < 6; r++) {
      const dx = r === 0 ? 1 : r === 1 ? -1 : 0, dy = r === 2 ? 1 : r === 3 ? -1 : 0, dz = r === 4 ? 1 : r === 5 ? -1 : 0;
      const s = dx * kam[0] + dy * kam[1] + dz * kam[2];
      if (s <= 1e-6 || drin(x + dx, y + dy, k - dz)) continue;
      const g = s * (kantig ? 1 : 0.3 + Math.max(0, dx * nx + dz * nz));
      if (g > best) { best = g; wahl = r + 1; }
    }
    if (wahl === 1 || wahl === 2) return S(k, y) || F(x, y);
    if (wahl === 5) return hinten[y * w + x] || F(x, y);
    return F(x, y);
  };
  // Sehstrahl je Zielpixel: von vorn nach hinten in halben Schritten, das erste Würfelchen zählt
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const u = X + 0.5 + U, v = Y + 0.5 + V;
    for (let t = t0 + 0.25; t < t1; t += 0.5) {
      const x = Math.floor(u * ex[0] + v * ex[1] + t * ex[2] + hw), y = Math.floor(u * ey[0] + v * ey[1] + t * ey[2] + hh);
      const k = Math.floor(hd - (u * nv[0] + v * nv[1] + t * nv[2]));
      if (!drin(x, y, k)) continue;
      n[Y * W + X] = farbe(x, y, k); tiefe[Y * W + X] = t;
      break;
    }
  }
  if (uf) umrissZiehen(n, W, H, uf);
  return { teil: n, w: W, h: H, tiefe, u0: U, v0: V };
}

/** alle Randpixel einer Figur in einer Farbe */
function umrissZiehen(z: Uint8Array, w: number, h: number, farbe: number) {
  const t = { teil: z, w, h }, rand: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (z[y * w + x] && amRand(t, x, y)) rand.push(y * w + x);
  for (const i of rand) z[i] = farbe;
}

/**
 * Körper aus Vorder- und Seitenbild drehen (siehe `ansichtenBild`). 0° zeigt genau das Vorderbild, +90° um y genau
 * das Seitenbild (ohne leere Spalten), 180° die Rückseite, 270° das Seitenbild gespiegelt.
 */
export function ansichtenDrehen(front: Teil, seite: Teil, umY: number, umX = 0, umZ = 0, o: AnsichtOptionen = {}): Teil {
  // schaut das Seitenbild nach links: gespiegelt rechnen und andersherum drehen — so zeigt +90° wieder genau das Seitenbild
  const b = o.seiteLinks ? ansichtenBild(front, spiegelnTeil(seite), -umY, umX, umZ, { ...o, seiteLinks: false }) : ansichtenBild(front, seite, umY, umX, umZ, o);
  return b ? { teil: b.teil, w: b.w, h: b.h } : drehen3d(front, umY, umX, umZ);
}

/** ein Körperteil: Vorder- und Seitenbild (gleich groß wie die anderen Teile), auf Wunsch eine Rückansicht */
export interface AnsichtTeil { front: Teil; seite: Teil; rueck?: Teil | null }

/**
 * Mehrere Körperteile (z. B. je Ebene: Rumpf, Arm, Waffe) gemeinsam drehen: alle teilen sich Drehpunkt und Tiefe,
 * jedes wird für sich aufgebaut und umrandet, das vordere verdeckt das hintere. Ein Teil ohne Seitenbild ist ein
 * flaches Blatt in der Mitte der Tiefe.
 */
export function ansichtenTeile(teile: AnsichtTeil[], umY: number, umX = 0, umZ = 0, o: AnsichtOptionen = {}): AnsichtBild | null {
  const links = !!o.seiteLinks, winkel = links ? -umY : umY;
  const seiten = teile.map(t => (links ? spiegelnTeil(t.seite) : t.seite));
  // gemeinsame Tiefe: der belegte Bereich aller Seitenbilder
  let s0 = Infinity, s1 = -Infinity;
  for (const s of seiten) { const sp = spanneX(s); if (sp) { s0 = Math.min(s0, sp[0]); s1 = Math.max(s1, sp[1]); } }
  if (s1 < 0) return null;
  const mitte = Math.floor((s0 + s1) / 2);
  let aus: AnsichtBild | null = null;
  teile.forEach((t, i) => {
    if (!t.front.teil.some(v => v)) return;
    let seite = seiten[i];
    if (!spanneX(seite)) {
      // kein Seitenbild: ein Pixel tief, in der Mitte
      const n = new Uint8Array(seite.w * seite.h);
      for (let y = 0; y < Math.min(seite.h, t.front.h); y++) for (let x = 0; x < t.front.w; x++) if (t.front.teil[y * t.front.w + x]) { n[y * seite.w + mitte] = t.front.teil[y * t.front.w + x]; break; }
      seite = { teil: n, w: seite.w, h: seite.h };
    }
    const b = ansichtenBild(t.front, seite, winkel, umX, umZ, { ...o, seiteLinks: false, rueck: t.rueck, tiefe: [s0, s1] });
    if (!b) return;
    if (!aus) { aus = b; return; }
    for (let k = 0; k < b.teil.length; k++) if (b.teil[k] && b.tiefe[k] < aus.tiefe[k]) { aus.teil[k] = b.teil[k]; aus.tiefe[k] = b.tiefe[k]; }
  });
  return aus;
}

/** Zeilen waagrecht verschieben: Bogen (Parabel, Mitte am weitesten) oder Welle (Sinus) entlang y */
function biegenY(t: Teil, o: VerformOptionen): Teil {
  const k = Math.round(o.wert), betrag = Math.abs(k);
  const versatz = (y: number) => {
    const r = (y + 0.5) / t.h;
    return o.art === "bogen" ? Math.round(k * (1 - (2 * r - 1) ** 2)) + (k < 0 ? betrag : 0)
      : Math.round(k * Math.sin(2 * Math.PI * Math.max(0.5, o.wellen) * r)) + betrag;
  };
  const W = t.w + (o.art === "bogen" ? betrag : 2 * betrag), n = new Uint8Array(W * t.h);
  for (let y = 0; y < t.h; y++) {
    const d = versatz(y);
    for (let x = 0; x < t.w; x++) n[y * W + x + d] = t.teil[y * t.w + x];
  }
  return { teil: n, w: W, h: t.h };
}
