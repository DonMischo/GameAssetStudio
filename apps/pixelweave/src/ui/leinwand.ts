/**
 * Pixel-Studio im Browser: Canvas-Helfer für PNG, Vorschau, Sprite-Sheet, Download und Bild-Import.
 * Andere Werkzeuge, die ein gespeichertes Projekt zeigen wollen, nehmen `bildCanvas`.
 */
import { zusammensetzen, type Projekt } from "@/pixel/dokument";
import { spriteSheet } from "@/pixel/export";
import { BOX_ARTEN } from "@/pixel/boxen";
import { kostuemNamen, SCRATCH_AUFLOESUNG, sprite3, folgeSkript, type Kostuem } from "@/pixel/scratch";
import { tr } from "@/i18n";

export function rgbaCanvas(rgba: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  if (ctx) ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  return c;
}

/** ein Bild des Projekts als Canvas, um `zoom` vergrößert (ohne Weichzeichnen) */
export function bildCanvas(p: Projekt, bild: number, zoom = 1): HTMLCanvasElement {
  const roh = rgbaCanvas(zusammensetzen(p, bild), p.breite, p.hoehe);
  if (zoom === 1) return roh;
  const c = document.createElement("canvas");
  c.width = p.breite * zoom; c.height = p.hoehe * zoom;
  const ctx = c.getContext("2d");
  if (ctx) { ctx.imageSmoothingEnabled = false; ctx.drawImage(roh, 0, 0, c.width, c.height); }
  return c;
}

export const pngVon = (p: Projekt, bild: number, zoom = 1) => bildCanvas(p, bild, zoom).toDataURL("image/png");

/** kleines Vorschaubild für die Bibliothek: Bild 1, höchstens 96 px */
export function vorschauPng(p: Projekt): string {
  const s = Math.max(p.breite, p.hoehe), zoom = Math.max(1, Math.floor(96 / s));
  if (s * zoom <= 96) return pngVon(p, 0, zoom);
  const roh = bildCanvas(p, 0), f = 96 / s, c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(p.breite * f)); c.height = Math.max(1, Math.round(p.hoehe * f));
  const ctx = c.getContext("2d");
  if (ctx) { ctx.imageSmoothingEnabled = false; ctx.drawImage(roh, 0, 0, c.width, c.height); }
  return c.toDataURL("image/png");
}

export function sheetPng(p: Projekt, spalten: number, zoom = 1): { png: string; json: string } {
  const s = spriteSheet(p, spalten), c = document.createElement("canvas");
  c.width = s.breite * zoom; c.height = s.hoehe * zoom;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    s.bilder.forEach((b, k) => ctx.drawImage(bildCanvas(p, k), b.x * zoom, b.y * zoom, b.w * zoom, b.h * zoom));
  }
  const json = { ...s, breite: s.breite * zoom, hoehe: s.hoehe * zoom, bilder: s.bilder.map(b => ({
    ...b, x: b.x * zoom, y: b.y * zoom, w: b.w * zoom, h: b.h * zoom,
    ...(b.boxen ? { boxen: b.boxen.map(x => ({ ...x, x: x.x * zoom, y: x.y * zoom, w: x.w * zoom, h: x.h * zoom })) } : {}),
    ...(b.anker ? { anker: [b.anker[0] * zoom + Math.floor(zoom / 2), b.anker[1] * zoom + Math.floor(zoom / 2)] } : {}),
    ...(b.punkte ? { punkte: b.punkte.map(q => ({ ...q, x: q.x * zoom + Math.floor(zoom / 2), y: q.y * zoom + Math.floor(zoom / 2) })) } : {}),
  })) };
  return { png: c.toDataURL("image/png"), json: JSON.stringify(json, null, 1) };
}

/** Canvas → PNG-Bytes (für ZIP-Dateien wie .sprite3) */
async function pngBytes(c: HTMLCanvasElement): Promise<Uint8Array> {
  const b = await new Promise<Blob | null>(ok => c.toBlob(ok, "image/png"));
  if (!b) throw new Error("Bild ließ sich nicht erzeugen.");
  return new Uint8Array(await b.arrayBuffer());
}

/**
 * Scratch-Figuren: die Figur selbst und je Boxart mit Boxen eine Hitbox-Figur (siehe lib/pixel/scratch.ts).
 * `schritt` = Scratch-Schritte je Pixel; gespeichert wird doppelt so fein (bitmapResolution 2).
 */
export async function scratchFiguren(p: Projekt, name: string, schritt: number): Promise<{ datei: string; daten: Uint8Array }[]> {
  const z = schritt * SCRATCH_AUFLOESUNG, namen = kostuemNamen(p.bilder.length, p.tags);
  const figur = name.trim().slice(0, 40) || tr("Figur");
  const mitte = (k: number): [number, number] => {
    const a = p.bilder[k].anker;
    return a ? [Math.round((a[0] + 0.5) * z), Math.round((a[1] + 0.5) * z)] : [Math.round(p.breite * z / 2), Math.round(p.hoehe * z / 2)];
  };
  const kostueme = async (bild: (k: number) => HTMLCanvasElement): Promise<Kostuem[]> =>
    Promise.all(p.bilder.map(async (_, k) => { const [mitteX, mitteY] = mitte(k); return { name: namen[k], png: await pngBytes(bild(k)), mitteX, mitteY }; }));
  const aus = [{ datei: `${figur}.sprite3`, daten: sprite3(figur, await kostueme(k => bildCanvas(p, k, z))) }];
  for (const art of BOX_ARTEN) {
    if (!p.bilder.some(b => b.boxen?.some(x => x.art === art.id))) continue;
    const boxName = `${figur} ${art.label}`;
    const leer = (k: number) => {
      const c = document.createElement("canvas");
      c.width = p.breite * z; c.height = p.hoehe * z;
      const ctx = c.getContext("2d");
      if (ctx) { ctx.fillStyle = art.farbe; for (const b of p.bilder[k].boxen ?? []) if (b.art === art.id) ctx.fillRect(b.x * z, b.y * z, b.w * z, b.h * z); }
      return c;
    };
    const hinweis = tr("{0}-Boxen von »{1}« ({2}). Das Skript macht diese Figur unsichtbar und lässt sie »{3}« folgen: Ort, Richtung, Größe, Kostümnummer. Im Spiel z. B. in der Gegner-Figur: falls <wird [{4}] berührt?>. Zum Ansehen den Geist-Block abziehen. Wichtig: »{5}« darf nicht umbenannt werden.", art.label, figur, art.text, figur, boxName, figur);
    aus.push({ datei: `${boxName}.sprite3`, daten: sprite3(boxName, await kostueme(leer), folgeSkript(figur), hinweis) });
  }
  return aus;
}

export function herunterladen(name: string, inhalt: string | Blob) {
  const url = typeof inhalt === "string" ? inhalt : URL.createObjectURL(inhalt);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  if (typeof inhalt !== "string") setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Bilddatei lesen; zu große Bilder werden auf höchstens `max` px verkleinert */
export function bildDateiLesen(datei: File, max = 256): Promise<{ rgba: Uint8ClampedArray; w: number; h: number }> {
  return new Promise((ok, fehler) => {
    const url = URL.createObjectURL(datei), img = new Image();
    img.onload = () => {
      const f = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * f)), h = Math.max(1, Math.round(img.height * f));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d")!;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      ok({ rgba: ctx.getImageData(0, 0, w, h).data, w, h });
    };
    img.onerror = () => { URL.revokeObjectURL(url); fehler(new Error("Bild konnte nicht gelesen werden")); };
    img.src = url;
  });
}

/** Dateiname aus dem Projektnamen */
export const dateiname = (name: string) => (name.trim() || "pixel").replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 60);
