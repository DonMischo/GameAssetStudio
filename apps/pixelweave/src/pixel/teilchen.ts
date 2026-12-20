/**
 * Pixel-Studio: Teilchen-Helfer für Effekte, die Funken, Flammen, Blasen oder Blitze malen.
 *
 * Alles ist zustandslos: Bild k wird allein aus der Zeit t berechnet, ohne die Bilder davor zu kennen.
 * - Der Zufall kommt aus einem Hash (`zufall(seed, i)`): Teilchen i würfelt in jedem Bild gleich.
 * - Ein Teilchen hat Geburtszeit und Lebensdauer; im Bild wird nur gemalt, wer gerade lebt (`strom`, `schleife`).
 * - Die Bahn ist eine Formel (`flug`), kein Schritt für Schritt gerechneter Verlauf. Darum geht jedes Bild
 *   einzeln (Vorschau, Zwischenbilder, Schleifen) und ein Effekt sieht mit gleichem Seed immer gleich aus.
 * Zeiten sind Bruchteile des Effekts (t = 0…1), Geschwindigkeiten Pixel je Effektdauer.
 * Technik und Idee: wie bei vielen Pixel-Effekt-Bibliotheken üblich (Hash-Zufall, geschlossene Bahnformel).
 */

/** fester Zufall 0…1 aus zwei Zahlen */
export function zufall(a: number, b = 0) {
  let x = Math.imul(a + 0x632be5ab, 0x9e3779b1) ^ Math.imul(b + 0x85ebca6b, 0xc2b2ae35);
  x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12; x = Math.imul(x, 0x297a2d39); x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

/** Würfel eines Teilchens: `w(0)`, `w(1)` … geben je Teilchen feste Zahlen 0…1 */
export type Wuerfel = (feld: number) => number;
const wuerfel = (seed: number, i: number): Wuerfel => feld => zufall(seed * 7919 + i, feld + 1);

/** Ort nach der Zeit u, mit Schwerkraft g und Luftwiderstand drag (beide in Pixel und Effektdauer) */
export function flug(x: number, y: number, vx: number, vy: number, u: number, g = 0, drag = 0): [number, number] {
  if (drag < 1e-6) return [x + vx * u, y + vy * u + 0.5 * g * u * u];
  const f = (1 - Math.exp(-drag * u)) / drag, vt = g / drag;
  return [x + vx * f, y + vt * u + (vy - vt) * f];
}

/** Ein Schwung: n Teilchen, alle zur Zeit 0 geboren (Explosion, Treffer, Funkenflug) */
export function schwarm(n: number, seed: number, fn: (i: number, w: Wuerfel) => void) {
  for (let i = 0; i < n; i++) fn(i, wuerfel(seed, i));
}

/**
 * Ein Strom: ab t0 kommen bis t1 `rate`-mal je Effektdauer neue Teilchen. `fn` bekommt für jedes lebende
 * Teilchen sein Alter u (0…1 seines Lebens), die Nummer und seine Würfel.
 */
export function strom(t: number, t0: number, t1: number, rate: number, seed: number, leben: number,
  fn: (u: number, i: number, w: Wuerfel, alter: number) => void) {
  const n = Math.floor((Math.min(t, t1) - t0) * rate);
  for (let i = 0; i <= n; i++) {
    const alter = t - (t0 + i / rate);
    if (alter >= 0 && alter < leben) fn(alter / leben, i, wuerfel(seed, i), alter);
  }
}

/**
 * Ein Kreislauf für Schleifen: `anzahl` Teilchen, jedes kommt alle `periode` wieder. Bild n wäre wieder
 * Bild 0 (t = k/n), wenn `periode` 1 oder ein Bruchteil von 1 ist. Die Schleife schließt sich nahtlos.
 */
export function schleife(t: number, periode: number, anzahl: number, seed: number, leben: number,
  fn: (u: number, i: number, w: Wuerfel) => void) {
  for (let i = 0; i < anzahl; i++) {
    const w = wuerfel(seed, i), geboren = w(0) * periode;
    const alter = (((t - geboren) % periode) + periode) % periode;
    if (alter < leben) fn(alter / leben, i, w);
  }
}

/** Blitzlinie von (x0,y0) nach (x1,y1): wiederholt die Mitte seitlich verschieben (Mittelpunkt-Verschiebung) */
export function blitzLinie(x0: number, y0: number, x1: number, y1: number, seed: number, zack = 0.2, tiefe = 5): [number, number][] {
  let pts: [number, number][] = [[x0, y0], [x1, y1]];
  for (let d = 0; d < tiefe; d++) {
    const neu: [number, number][] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
      const off = (zufall(seed * 131 + d, i) * 2 - 1) * zack * len;
      neu.push([(ax + bx) / 2 - dy / len * off, (ay + by) / 2 + dx / len * off], pts[i]);
    }
    pts = neu;
  }
  return pts;
}
