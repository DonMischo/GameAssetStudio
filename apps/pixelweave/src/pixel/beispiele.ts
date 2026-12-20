/**
 * Pixel-Studio: eingebaute Beispielprojekte. Sie zeigen, was das Studio kann (Ebenen, Bewegung,
 * Tags, Modifier, Farbzyklus, Kacheln), und entstehen beim Öffnen aus Zeichen-Rastern und denselben
 * Funktionen, die auch die Knöpfe benutzen.
 */
import { neuesProjekt, neueId, type Projekt } from "./dokument";
import { bewegungEinfuegen, STANDARD_BEWEGUNG } from "./animation";
import { bildEinfuegen } from "./werkzeuge";
import BIBLIOTHEKARIN from "./bibliothekarin.json";
import WOLPERTINGER from "./wolpertinger.json";
import { neuesGerippe } from "./gerippe";
import { tr } from "@/i18n";

/** Zeichenraster → Zelle; Zeichen laut `farben` (Zeichen → Palettenwert), alles andere durchsichtig */
function raster(zeilen: string[], w: number, h: number, farben: Record<string, number>): Uint8Array {
  const z = new Uint8Array(w * h);
  zeilen.slice(0, h).forEach((zeile, y) => { for (let x = 0; x < Math.min(w, zeile.length); x++) z[y * w + x] = farben[zeile[x]] ?? 0; });
  return z;
}

function schleim(): Projekt {
  // 1 dunkel · 2 Grün dunkel · 3 Grün · 4 Hellgrün · 5 Weiß
  const p = neuesProjekt(16, 16, ["#1a1c2c", "#257179", "#38b764", "#a7f070", "#f4f4f4"]);
  const figur = p.ebenen[0].id, schatten = neueId();
  p.ebenen[0].name = tr("Figur");
  p.ebenen.unshift({ id: schatten, name: tr("Schatten"), sichtbar: true, deckkraft: 0.35 });
  const f = { d: 2, g: 3, l: 4, w: 5, k: 1 };
  p.zellen[figur] = [raster([
    "................",
    "................",
    "................",
    "................",
    "................",
    "......gggg......",
    "....gglllggg....",
    "...gllwllgggg...",
    "..gglwlllggggd..",
    "..ggkwgggkwggd..",
    "..ggkkgggkkggd..",
    ".gggggggggggggd.",
    ".ggggggkkggggdd.",
    "..dgggggggggddd.",
    "...dddddddddd...",
    "................",
  ], 16, 16, f)];
  p.zellen[schatten] = [raster([...Array(15).fill(""), "...kkkkkkkkkk..."], 16, 16, f)];
  // Atmen im Stand (alle Bilder 1–6), dahinter Hüpfen (7–14); der Schatten bleibt liegen
  bewegungEinfuegen(p, 0, [figur], { ...STANDARD_BEWEGUNG, art: "atmen", bilder: 6, staerke: 0.16 }, 140, "stehen");
  bildEinfuegen(p, p.bilder.length - 1, false);
  const letztes = p.bilder.length - 1;
  p.zellen[figur][letztes] = p.zellen[figur][0].slice();
  p.zellen[schatten][letztes] = p.zellen[schatten][0].slice();
  bewegungEinfuegen(p, letztes, [figur], { ...STANDARD_BEWEGUNG, art: "huepfen", bilder: 8, weite: 4 }, 90, tr("hüpfen"));
  // Umriss als Modifier: ändert keine Pixel, wirkt in allen Bildern
  p.ebenen.find(e => e.id === figur)!.mods = [{ id: neueId(), art: "umriss", an: true, lage: "aussen", farbe: "#1a1c2c", breite: 1, deckkraft: 100 }];
  return p;
}

function feuer(): Projekt {
  // 1 dunkel · 2/3 Holz · 4 Rot · 5 Orange · 6 Gelb · 7 Glut-Weiß
  const p = neuesProjekt(16, 16, ["#1a1c2c", "#5a3a26", "#8d5a3b", "#b13e53", "#ef7d57", "#ffcd75", "#fff3c4"]);
  const holz = p.ebenen[0].id, flamme = neueId();
  p.ebenen[0].name = tr("Holz");
  p.ebenen.push({ id: flamme, name: tr("Flamme"), sichtbar: true, deckkraft: 1 });
  const f = { k: 1, b: 2, B: 3, r: 4, o: 5, y: 6, w: 7 };
  p.zellen[flamme] = [raster([
    "................",
    ".......r........",
    "......rr..r.....",
    ".....rorr.rr....",
    "....rroorrorr...",
    "....roooyoorr...",
    "...rroyyyyorr...",
    "...royywwyyor...",
    "...royywwyyor...",
    "....royyyyor....",
    ".....rooooor....",
    "......rrrrr.....",
  ], 16, 16, f)];
  p.zellen[holz] = [raster([
    "", "", "", "", "", "", "", "", "", "", "", "",
    "..bBBb....bBBb..",
    "...bBBBbbBBBb...",
    "....bBBBBBBb....",
    "...kkkkkkkkkk...",
  ], 16, 16, f)];
  // Rot → Orange → Gelb im Kreis: die Flamme flackert, ohne dass ein Pixel wandert
  bewegungEinfuegen(p, 0, [flamme], { ...STANDARD_BEWEGUNG, art: "farbzyklus", bilder: 6, farbVon: 4, farbBis: 6 }, 110, "flackern");
  return p;
}

function wasser(): Projekt {
  // 1 Tiefe · 2 Wasser · 3 Welle · 4 Gischt
  const p = neuesProjekt(16, 16, ["#1b2a4a", "#2d5f8a", "#4f97c9", "#a7d7f0"]);
  const id = p.ebenen[0].id;
  p.ebenen[0].name = tr("Wasser");
  const z = new Uint8Array(256).fill(2);
  // Muster mit Periode 8: passt nahtlos an jede Nachbarkachel
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const a = x % 8, b = y % 8, i = y * 16 + x;
    if (b === 2 && a <= 2) z[i] = a === 1 ? 4 : 3;
    if (b === 3 && (a === 3 || a === 4)) z[i] = 3;
    if (b === 6 && a >= 4 && a <= 6) z[i] = a === 5 ? 4 : 3;
    if (b === 7 && (a === 7 || a === 0)) z[i] = 3;
    if (b === 0 && a === 5) z[i] = 1;
    if (b === 4 && a === 1) z[i] = 1;
  }
  p.zellen[id] = [z];
  p.kachel = 16;
  // 2 Pixel je Bild nach rechts, mit Umlauf: nach 8 Bildern ist die Kachel einmal herum
  bewegungEinfuegen(p, 0, [id], { ...STANDARD_BEWEGUNG, art: "verschieben", bilder: 8, dx: 16, dy: 0, umlauf: true }, 120, tr("strömen"));
  return p;
}

/**
 * Lexi, unsere Bibliothekarin (die Begleiterin unten rechts): eine Auswahl ihrer Animationen
 * hintereinander, je eine als Tag (alle zusammen wären mehr Bilder, als das Studio fasst).
 * Bilder, Palette und Auswahl schreibt scripts/begleiterin/zeichne.py.
 */
function bibliothekarin(): Projekt {
  const p = neuesProjekt(64, 64, BIBLIOTHEKARIN.palette);
  const id = p.ebenen[0].id;
  p.ebenen[0].name = tr("Lexi");
  const wert = Object.fromEntries([...BIBLIOTHEKARIN.alphabet].map((z, i) => [z, i + 1]));
  const zelle = (name: string) => raster((BIBLIOTHEKARIN.bilder as Record<string, string[]>)[name], 64, 64, wert);
  p.bilder = []; p.zellen[id] = []; p.tags = [];
  for (const [tag, a] of Object.entries(BIBLIOTHEKARIN.animationen)) {
    p.tags.push({ name: tag, von: p.bilder.length, bis: p.bilder.length + a.bilder.length - 1 });
    for (const name of a.bilder) { p.bilder.push({ dauer: a.ms }); p.zellen[id].push(zelle(name)); }
  }
  return p;
}

/**
 * Wolpertinger aus einem KI-Tilesheet, aufbereitet von scripts/ruhesafari/sprite_aufbereiten.py:
 * 64 × 64 je Bild, Fläche 64 × 80 (Platz für Sprünge), je Ablauf ein Tag. Der Bogen-Versatz
 * (dy) ist in die Bilder eingerechnet, Dauer je Bild aus dem Ablauf.
 */
function wolpertinger(): Projekt {
  const W = WOLPERTINGER as { breite: number; hoehe: number; palette: string[]; alphabet: string; bilder: Record<string, string[]>; animationen: Record<string, { bilder: string[]; ms: number[]; dy: number[] }> };
  const extra = 16;
  const p = neuesProjekt(W.breite, W.hoehe + extra, W.palette);
  const id = p.ebenen[0].id;
  p.ebenen[0].name = tr("Wolpertinger");
  const wert = Object.fromEntries([...W.alphabet].map((z, i) => [z, i + 1]));
  p.bilder = []; p.zellen[id] = []; p.tags = [];
  // »huepfen« zuerst: Bild 1 steht auf allen vieren, dazu passen die Gelenke (Vierbeiner, Vorlage Hase)
  const tags = Object.entries(W.animationen).sort(([a], [b]) => Number(b === "huepfen") - Number(a === "huepfen"));
  for (const [tag, a] of tags) {
    p.tags.push({ name: tag, von: p.bilder.length, bis: p.bilder.length + a.bilder.length - 1 });
    a.bilder.forEach((b, i) => {
      const oben = Array(Math.max(0, extra - (a.dy[i] ?? 0))).fill("");
      p.bilder.push({ dauer: a.ms[i] });
      p.zellen[id].push(raster([...oben, ...W.bilder[b]], W.breite, W.hoehe + extra, wert));
    });
  }
  p.gerippe = neuesGerippe(p.zellen[id][0], p.breite, p.hoehe, "vierbein", "hase");
  return p;
}

export const BEISPIELE: { id: string; name: string; text: string; bauen: () => Projekt }[] = [
  { id: "bibliothekarin", name: tr("Lexi, unsere Bibliothekarin"), text: tr("Die Begleiterin unten rechts: 64×64, Tags von »idle« über »hallo« und »umschauen« bis »schlafen«. Als Kopie bearbeiten und ihr ein neues Outfit malen!"), bauen: bibliothekarin },
  { id: "wolpertinger", name: tr("Wolpertinger"), text: tr("Aus einem 4×4-Tilesheet aufbereitet: Tags »huepfen«, »sitzen«, »fliegen«, »ruhen« mit eigener Dauer je Bild und Sprungbogen. Bild 1 steht auf allen vieren: 🦴 Gelenke hat dafür schon den Vierbeiner (Vorlage Hase) eingestellt — Hoppeln, Grasen und Schwanz wedeln erzeugen neue Bilder. Läuft auch in der Ruhe-Safari (Fantasie, Pixel-Stil)."), bauen: wolpertinger },
  { id: "schleim", name: tr("Schleim"), text: tr("Zwei Ebenen (Figur und halbdurchsichtiger Schatten), Tags »stehen« und »hüpfen«, Umriss als Modifier."), bauen: schleim },
  { id: "feuer", name: tr("Lagerfeuer"), text: tr("Farbzyklus: Rot, Orange und Gelb wandern im Kreis — die Flamme flackert, ohne dass ein Pixel sich bewegt."), bauen: feuer },
  { id: "wasser", name: tr("Wasser-Kachel"), text: tr("Nahtlose 16×16-Kachel (Kachel 3×3 in der Vorschau), die per Verschieben mit Umlauf strömt."), bauen: wasser },
];
