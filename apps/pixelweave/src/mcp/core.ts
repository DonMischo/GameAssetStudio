/**
 * Headless editing core for the MCP server (bundled to mcp/core.mjs by scripts/build-mcp.mjs).
 * Pure functions on project documents; no DOM, no file access.
 */
import { ausDaten, hexZuRgb, MAX_BILDER, MAX_EBENEN, MAX_FARBEN, MAX_SEITE, neueId, neuesProjekt, PALETTEN, zuDaten, zusammensetzen, leereZelle, type PixelDaten, type Projekt } from "@/pixel/dokument";
import { gif as gifBytes, spriteSheet } from "@/pixel/export";
import { exportAtlas, ENGINE_FORMATS, type EngineFormat, type ExportOptions } from "@/pixel/engines";
import { encodePng } from "@/pixel/png";

export { PALETTEN, MAX_SEITE, MAX_BILDER, MAX_EBENEN, MAX_FARBEN };
export type { PixelDaten };

const HEX = /^#[0-9a-fA-F]{6}$/;
const int = (v: unknown, name: string) => {
  if (typeof v !== "number" || !Number.isInteger(v)) throw new Error(`${name} must be an integer`);
  return v;
};

export function createProject(width: number, height: number, palette?: string | string[]): PixelDaten {
  int(width, "width"); int(height, "height");
  if (width < 1 || height < 1 || width > MAX_SEITE || height > MAX_SEITE) throw new Error(`width and height must be 1..${MAX_SEITE}`);
  let farben = PALETTEN[0].farben;
  if (typeof palette === "string") {
    const p = PALETTEN.find(x => x.id === palette); if (!p) throw new Error(`unknown palette "${palette}" (known: ${PALETTEN.map(x => x.id).join(", ")})`);
    farben = p.farben;
  } else if (Array.isArray(palette)) {
    if (!palette.length || palette.length > MAX_FARBEN || !palette.every(c => HEX.test(c))) throw new Error(`palette must be 1..${MAX_FARBEN} colors like "#rrggbb"`);
    farben = palette.map(c => c.toLowerCase());
  }
  return zuDaten(neuesProjekt(width, height, farben));
}

export function summarize(d: PixelDaten) {
  return {
    width: d.breite, height: d.hoehe, frames: d.bilder.length, durations_ms: d.bilder.map(b => b.dauer),
    layers: d.ebenen.map((e, i) => ({ index: i, id: e.id, name: e.name, visible: e.sichtbar, opacity: e.deckkraft })),
    palette: d.palette, tags: d.tags.map(t => ({ name: t.name, from: t.von, to: t.bis })),
  };
}

function open(d: PixelDaten) { return ausDaten(d); }
function layer(p: Projekt, ref: unknown): string {
  const i = ref === undefined ? 0 : typeof ref === "number" ? ref : p.ebenen.findIndex(e => e.id === ref || e.name === ref);
  const e = p.ebenen[i]; if (!e) throw new Error(`no such layer: ${String(ref)}`);
  return e.id;
}
function frameIdx(p: Projekt, f: unknown) {
  const k = f === undefined ? 0 : int(f, "frame");
  if (k < 0 || k >= p.bilder.length) throw new Error(`frame ${k} out of range 0..${p.bilder.length - 1}`);
  return k;
}
/** palette index + 1 (0 = transparent); adds the color when missing */
function colorValue(p: Projekt, c: unknown): number {
  if (c === "transparent" || c === null) return 0;
  if (typeof c !== "string" || !HEX.test(c)) throw new Error(`color must be "#rrggbb" or "transparent", got ${JSON.stringify(c)}`);
  const hex = c.toLowerCase(); let k = p.palette.findIndex(x => x.toLowerCase() === hex);
  if (k < 0) { if (p.palette.length >= MAX_FARBEN) throw new Error(`palette is full (${MAX_FARBEN} colors)`); p.palette.push(hex); k = p.palette.length - 1; }
  return k + 1;
}

export function setPixels(d: PixelDaten, a: { layer?: number | string; frame?: number; pixels: { x: number; y: number; color: string }[] }): PixelDaten {
  if (!Array.isArray(a.pixels) || a.pixels.length > 50000) throw new Error("pixels must be a list of at most 50000 {x,y,color}");
  const p = open(d), id = layer(p, a.layer), z = p.zellen[id][frameIdx(p, a.frame)];
  for (const px of a.pixels) {
    int(px.x, "x"); int(px.y, "y");
    if (px.x < 0 || px.y < 0 || px.x >= p.breite || px.y >= p.hoehe) throw new Error(`pixel (${px.x},${px.y}) is outside ${p.breite}x${p.hoehe}`);
    z[px.y * p.breite + px.x] = colorValue(p, px.color);
  }
  return zuDaten(p);
}

export function fillRect(d: PixelDaten, a: { layer?: number | string; frame?: number; x: number; y: number; w: number; h: number; color: string }): PixelDaten {
  const p = open(d), id = layer(p, a.layer), z = p.zellen[id][frameIdx(p, a.frame)], v = colorValue(p, a.color);
  for (const n of ["x", "y", "w", "h"] as const) int(a[n], n);
  for (let y = Math.max(0, a.y); y < Math.min(p.hoehe, a.y + a.h); y++) for (let x = Math.max(0, a.x); x < Math.min(p.breite, a.x + a.w); x++) z[y * p.breite + x] = v;
  return zuDaten(p);
}

export function drawLine(d: PixelDaten, a: { layer?: number | string; frame?: number; x0: number; y0: number; x1: number; y1: number; color: string }): PixelDaten {
  const p = open(d), id = layer(p, a.layer), z = p.zellen[id][frameIdx(p, a.frame)], v = colorValue(p, a.color);
  let { x0, y0 } = a; const { x1, y1 } = a;
  for (const n of [x0, y0, x1, y1]) int(n, "coordinate");
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 4 * (MAX_SEITE + 1); guard++) {
    if (x0 >= 0 && y0 >= 0 && x0 < p.breite && y0 < p.hoehe) z[y0 * p.breite + x0] = v;
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return zuDaten(p);
}

export function addFrame(d: PixelDaten, a: { copy_of?: number; duration_ms?: number }): PixelDaten {
  const p = open(d); if (p.bilder.length >= MAX_BILDER) throw new Error(`at most ${MAX_BILDER} frames`);
  const von = a.copy_of === undefined ? undefined : frameIdx(p, a.copy_of);
  p.bilder.push({ dauer: Math.max(10, Math.min(5000, a.duration_ms ?? (von !== undefined ? p.bilder[von].dauer : 120))) });
  for (const e of p.ebenen) p.zellen[e.id].push(von === undefined ? leereZelle(p) : new Uint8Array(p.zellen[e.id][von]));
  return zuDaten(p);
}

export function addLayer(d: PixelDaten, a: { name?: string }): PixelDaten {
  const p = open(d); if (p.ebenen.length >= MAX_EBENEN) throw new Error(`at most ${MAX_EBENEN} layers`);
  const id = neueId();
  p.ebenen.push({ id, name: (a.name ?? `Layer ${p.ebenen.length + 1}`).slice(0, 40), sichtbar: true, deckkraft: 1 });
  p.zellen[id] = p.bilder.map(() => leereZelle(p));
  return zuDaten(p);
}

export function addTag(d: PixelDaten, a: { name: string; from: number; to: number }): PixelDaten {
  const p = open(d); int(a.from, "from"); int(a.to, "to");
  if (a.from < 0 || a.to < a.from || a.to >= p.bilder.length) throw new Error(`tag range must satisfy 0 <= from <= to < ${p.bilder.length}`);
  p.tags.push({ name: String(a.name).slice(0, 40), von: a.from, bis: a.to });
  return zuDaten(p);
}

/** RGBA of one frame, scaled by an integer zoom */
export function renderRgba(d: PixelDaten, frame = 0, zoom = 1) {
  const p = open(d), k = frameIdx(p, frame), z = Math.max(1, Math.min(32, Math.floor(zoom)));
  if (p.breite * z > 4096 || p.hoehe * z > 4096) throw new Error("zoomed image would exceed 4096 px");
  const src = zusammensetzen(p, k), w = p.breite * z, h = p.hoehe * z, out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (Math.floor(y / z) * p.breite + Math.floor(x / z)) * 4, o = (y * w + x) * 4;
    out[o] = src[s]; out[o + 1] = src[s + 1]; out[o + 2] = src[s + 2]; out[o + 3] = src[s + 3];
  }
  return { width: w, height: h, rgba: out };
}
export function renderGif(d: PixelDaten, zoom = 1) { return gifBytes(open(d), Math.max(1, Math.min(16, Math.floor(zoom)))); }
export function sheetLayout(d: PixelDaten, columns?: number) { return spriteSheet(open(d), columns); }
export function sheetRgba(d: PixelDaten, columns?: number, zoom = 1) {
  const p = open(d), lay = spriteSheet(p, columns), z = Math.max(1, Math.min(16, Math.floor(zoom)));
  const w = lay.breite * z, h = lay.hoehe * z, out = new Uint8Array(w * h * 4);
  lay.bilder.forEach((b, k) => {
    const f = renderRgba(d, k, z);
    for (let y = 0; y < f.height; y++) out.set(f.rgba.subarray(y * f.width * 4, (y + 1) * f.width * 4), ((b.y * z + y) * w + b.x * z) * 4);
  });
  return { width: w, height: h, rgba: out, layout: lay };
}
export const colorToRgb = hexZuRgb;

export { ENGINE_FORMATS, encodePng };
/** Atlas + engine data files for one or more projects (see src/pixel/engines.ts). */
export function exportForEngine(projects: { name: string; daten: PixelDaten }[], format: string, o: ExportOptions = {}) {
  if (!ENGINE_FORMATS.some(f => f.id === format)) throw new Error(`unknown format "${format}" (known: ${ENGINE_FORMATS.map(f => f.id).join(", ")})`);
  for (const k of ["padding", "extrude"] as const) { const v = o[k]; if (v !== undefined && (!Number.isInteger(v) || v < 0 || v > 16)) throw new Error(`${k} must be an integer 0..16`); }
  return exportAtlas(projects.map(x => ({ name: x.name, p: open(x.daten) })), format as EngineFormat, o);
}
