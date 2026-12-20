/**
 * Pixel-Studio: Auswahl als Rechteck mit optionaler Maske (Lasso, Zauberstab, Kombinationen).
 * `maske` hat w × h Werte (1 = ausgewählt) relativ zu (x, y); ohne Maske ist das ganze Rechteck gewählt.
 */
import { linie, type Punkt, type Rahmen } from "./werkzeuge";

export interface Auswahl extends Rahmen { maske?: Uint8Array | null }

export const drin = (a: Auswahl, x: number, y: number) =>
  x >= a.x && y >= a.y && x < a.x + a.w && y < a.y + a.h && (!a.maske || a.maske[(y - a.y) * a.w + (x - a.x)] === 1);

/** Maske über die ganze Leinwand → knappe Auswahl (null, wenn leer) */
export function ausMaske(m: Uint8Array, W: number, H: number): Auswahl | null {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, maske = new Uint8Array(w * h);
  let voll = true;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = m[(y0 + y) * W + x0 + x] ? 1 : 0; maske[y * w + x] = v; if (!v) voll = false; }
  return { x: x0, y: y0, w, h, maske: voll ? null : maske };
}

/** Auswahl → Maske über die ganze Leinwand */
export function zuMaske(a: Auswahl | null, W: number, H: number): Uint8Array {
  const m = new Uint8Array(W * H);
  if (!a) return m;
  for (let y = Math.max(0, a.y); y < Math.min(H, a.y + a.h); y++) for (let x = Math.max(0, a.x); x < Math.min(W, a.x + a.w); x++) if (drin(a, x, y)) m[y * W + x] = 1;
  return m;
}

/** neu, dazu (Shift) oder weg (Alt) */
export function kombinieren(alt: Auswahl | null, neu: Auswahl | null, art: "neu" | "dazu" | "weg", W: number, H: number): Auswahl | null {
  if (art === "neu" || !alt) return art === "weg" ? null : neu;
  const a = zuMaske(alt, W, H), b = zuMaske(neu, W, H);
  for (let i = 0; i < a.length; i++) a[i] = art === "dazu" ? a[i] | b[i] : a[i] & (b[i] ^ 1);
  return ausMaske(a, W, H);
}

/** Lasso: Pixel, deren Mitte im Vieleck liegt, plus der Rand selbst (Pfad wird geschlossen) */
export function lasso(pfad: Punkt[], W: number, H: number): Auswahl | null {
  if (!pfad.length) return null;
  const m = new Uint8Array(W * H), n = pfad.length;
  if (n >= 3) for (let y = 0; y < H; y++) {
    const py = y + 0.5, xs: number[] = [];
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pfad[i], [bx, by] = pfad[(i + 1) % n];
      const y0 = ay + 0.5, y1 = by + 0.5;
      if ((y0 <= py) !== (y1 <= py)) xs.push(ax + 0.5 + (py - y0) / (y1 - y0) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x < Math.min(W, Math.ceil(xs[k + 1] - 0.5)); x++) m[y * W + x] = 1;
  }
  // der Rand (auch die schließende Kante) gehört dazu
  for (let i = 0; i < n; i++) for (const [x, y] of linie(pfad[i][0], pfad[i][1], pfad[(i + 1) % n][0], pfad[(i + 1) % n][1]))
    if (x >= 0 && y >= 0 && x < W && y < H) m[y * W + x] = 1;
  return ausMaske(m, W, H);
}

/** Kantenpixel: gesetzte Pixel, die an einen anderen Wert oder den Leinwandrand grenzen (Umrisse und Farbgrenzen) */
export function kantenPixel(z: Uint8Array, W: number, H: number): Uint8Array {
  const k = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, v = z[i];
    if (v && (x === 0 || y === 0 || x === W - 1 || y === H - 1 || z[i - 1] !== v || z[i + 1] !== v || z[i - W] !== v || z[i + W] !== v)) k[i] = 1;
  }
  return k;
}

/** magnetisch: nächstes Kantenpixel im Umkreis r, sonst der Punkt selbst */
export function einrasten(k: Uint8Array, W: number, H: number, x: number, y: number, r: number): Punkt {
  let best: Punkt = [x, y], bd = Infinity;
  for (let j = Math.max(0, y - r); j <= Math.min(H - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(W - 1, x + r); i++) {
    const d = (i - x) ** 2 + (j - y) ** 2;
    if (k[j * W + i] && d <= r * r && d < bd) { bd = d; best = [i, j]; }
  }
  return best;
}

/** kürzester Weg (8er-Nachbarn) über Kantenpixel von a nach b mit höchstens `max` Schritten; ohne Weg null */
export function kantenWeg(k: Uint8Array, W: number, H: number, a: Punkt, b: Punkt, max: number): Punkt[] | null {
  const ia = a[1] * W + a[0], ib = b[1] * W + b[0];
  if (!k[ia] || !k[ib]) return null;
  const vor = new Map<number, number>([[ia, -1]]);
  let rand = [ia];
  for (let s = 0; s < max && rand.length && !vor.has(ib); s++) {
    const neu: number[] = [];
    for (const i of rand) {
      const x = i % W, y = (i - x) / W;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, j = ny * W + nx;
        if ((dx || dy) && nx >= 0 && ny >= 0 && nx < W && ny < H && k[j] && !vor.has(j)) { vor.set(j, i); neu.push(j); }
      }
    }
    rand = neu;
  }
  if (!vor.has(ib)) return null;
  const weg: Punkt[] = [];
  for (let i = ib; i !== -1; i = vor.get(i)!) weg.push([i % W, Math.floor(i / W)]);
  return weg.reverse();
}

/**
 * Zauberstab: gleicher Palettenwert, zusammenhängend oder überall. Zusammenhängend zählen auch
 * Ecken (8er-Nachbarn), sonst zerfallen schräge Pixel-Linien (Schwert, Stab) in Einzelpixel.
 */
export function zauberstab(z: Uint8Array, W: number, H: number, x: number, y: number, ueberall = false, ecken = true): Auswahl | null {
  if (x < 0 || y < 0 || x >= W || y >= H) return null;
  const v = z[y * W + x], m = new Uint8Array(W * H);
  if (ueberall) { for (let i = 0; i < z.length; i++) if (z[i] === v) m[i] = 1; return ausMaske(m, W, H); }
  const stapel = [y * W + x];
  m[y * W + x] = 1;
  while (stapel.length) {
    const i = stapel.pop()!, px = i % W, py = (i - px) / W;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || (!ecken && dx && dy)) continue;
      const nx = px + dx, ny = py + dy, j = ny * W + nx;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H && !m[j] && z[j] === v) { m[j] = 1; stapel.push(j); }
    }
  }
  return ausMaske(m, W, H);
}

/** Pixel der Auswahl als eigene Zelle (außerhalb der Maske 0) */
export function ausschnittAuswahl(z: Uint8Array, W: number, a: Auswahl): Uint8Array {
  const n = new Uint8Array(a.w * a.h);
  for (let j = 0; j < a.h; j++) for (let i = 0; i < a.w; i++) if (!a.maske || a.maske[j * a.w + i]) n[j * a.w + i] = z[(a.y + j) * W + a.x + i];
  return n;
}

/** Pixel der Auswahl durchsichtig machen */
export function leeren(z: Uint8Array, W: number, a: Auswahl) {
  for (let j = 0; j < a.h; j++) for (let i = 0; i < a.w; i++) if (!a.maske || a.maske[j * a.w + i]) z[(a.y + j) * W + a.x + i] = 0;
}

/** Kanten der Auswahl (für die »Ameisen«): je Pixelkante [x0, y0, x1, y1] in Pixelkoordinaten */
export function kanten(a: Auswahl): [number, number, number, number][] {
  if (!a.maske) return [[a.x, a.y, a.x + a.w, a.y], [a.x + a.w, a.y, a.x + a.w, a.y + a.h], [a.x, a.y + a.h, a.x + a.w, a.y + a.h], [a.x, a.y, a.x, a.y + a.h]];
  const aus: [number, number, number, number][] = [], m = a.maske, w = a.w, h = a.h;
  const an = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!an(x, y)) continue;
    const X = a.x + x, Y = a.y + y;
    if (!an(x, y - 1)) aus.push([X, Y, X + 1, Y]);
    if (!an(x, y + 1)) aus.push([X, Y + 1, X + 1, Y + 1]);
    if (!an(x - 1, y)) aus.push([X, Y, X, Y + 1]);
    if (!an(x + 1, y)) aus.push([X + 1, Y, X + 1, Y + 1]);
  }
  return aus;
}
