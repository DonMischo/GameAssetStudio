/**
 * Local project store. In Electron projects are plain `.pixelweave` JSON files in <userData>/projects
 * (the MCP server reads the same folder); in a browser they live in localStorage.
 */
import { ausDaten, zuDaten, type PixelDaten } from "@/pixel/dokument";

export interface ProjektKurz {
  id: number; name: string; breite: number; hoehe: number; bilder: number;
  vorschau: string | null; aktualisiert_am: string | null;
}
export interface ProjektVoll { id: number; name: string; vorschau: string | null; aktualisiert_am: string | null; daten: PixelDaten }
export interface ProjektEntwurf { name: string; daten: PixelDaten; vorschau?: string | null }

interface FileApi {
  list(): Promise<string[]>;
  read(file: string): Promise<string | null>;
  write(file: string, text: string): Promise<void>;
  remove(file: string): Promise<void>;
}
declare global { interface Window { pixelweave?: { isElectron: boolean; projects: FileApi; fetchLospec(slug: string): Promise<unknown> }; __pixelweaveFlush?: () => Promise<unknown> } }

const FORMAT = "pixelweave";
const dateiName = (id: number) => `${id}.pixelweave`;
const kurz = (v: ProjektVoll): ProjektKurz => ({
  id: v.id, name: v.name, breite: v.daten.breite, hoehe: v.daten.hoehe, bilder: v.daten.bilder?.length ?? 1,
  vorschau: v.vorschau, aktualisiert_am: v.aktualisiert_am,
});

/** Parses a project file; null when it is not one of ours. */
export function projektAusText(text: string): ProjektVoll | null {
  try {
    const o = JSON.parse(text);
    if (!o || o.format !== FORMAT || typeof o.id !== "number" || !o.daten) return null;
    return { id: o.id, name: String(o.name ?? "Ohne Namen").slice(0, 80), daten: o.daten, vorschau: o.vorschau ?? null, aktualisiert_am: o.aktualisiert_am ?? null };
  } catch { return null; }
}
/** Reads a project from a file someone picked: the exported project file (bare data, no name) or a .pixelweave file. Null when it is neither. */
export function projektDateiLesen(text: string): { daten: PixelDaten; name?: string } | null {
  try {
    const o = JSON.parse(text), v = projektAusText(text), d = v ? v.daten : o;
    if (typeof d?.breite !== "number" || typeof d.hoehe !== "number" || !d.zellen || typeof d.zellen !== "object") return null;
    if (![d.palette, d.ebenen, d.bilder, d.tags ?? []].every(Array.isArray) || !d.palette.every((f: unknown) => typeof f === "string")) return null;
    return { daten: zuDaten(ausDaten(d)), name: v?.name };
  } catch { return null; }
}
export const projektZuText = (v: ProjektVoll) => JSON.stringify({ format: FORMAT, version: 1, ...v });

function backend(): FileApi {
  if (typeof window !== "undefined" && window.pixelweave?.projects) return window.pixelweave.projects;
  const key = (f: string) => `pixelweave:${f}`;
  return {
    async list() { return Object.keys(localStorage).filter(k => k.startsWith("pixelweave:") && k.endsWith(".pixelweave")).map(k => k.slice(11)); },
    async read(f) { return localStorage.getItem(key(f)); },
    async write(f, t) { localStorage.setItem(key(f), t); },
    async remove(f) { localStorage.removeItem(key(f)); },
  };
}

export const store = {
  async liste(): Promise<ProjektKurz[]> {
    const b = backend();
    const alle: ProjektVoll[] = [];
    for (const f of await b.list()) {
      const t = await b.read(f); const p = t ? projektAusText(t) : null;
      if (p) alle.push(p);
    }
    return alle.sort((a, c) => (c.aktualisiert_am ?? "").localeCompare(a.aktualisiert_am ?? "")).map(kurz);
  },
  async laden(id: number): Promise<ProjektVoll> {
    const t = await backend().read(dateiName(id)); const p = t ? projektAusText(t) : null;
    if (!p) throw new Error("Projekt nicht gefunden");
    return p;
  },
  async anlegen(e: ProjektEntwurf): Promise<ProjektVoll> {
    const b = backend();
    const ids = (await b.list()).map(f => parseInt(f, 10)).filter(n => Number.isFinite(n));
    const v: ProjektVoll = { id: Math.max(0, ...ids) + 1, name: e.name, daten: e.daten, vorschau: e.vorschau ?? null, aktualisiert_am: new Date().toISOString() };
    await b.write(dateiName(v.id), projektZuText(v));
    return v;
  },
  async speichern(id: number, patch: Partial<ProjektEntwurf>): Promise<void> {
    const alt = await store.laden(id);
    const neu: ProjektVoll = { ...alt, ...patch, vorschau: patch.vorschau ?? alt.vorschau, aktualisiert_am: new Date().toISOString() };
    await backend().write(dateiName(id), projektZuText(neu));
  },
  async loeschen(id: number): Promise<void> { await backend().remove(dateiName(id)); },
};

/** useState that remembers its value in localStorage. */
import { useCallback, useEffect, useState, type SetStateAction } from "react";
export function useGemerkt<T>(name: string, start: T) {
  const schluessel = `pixelweave:pref:${name}`;
  const [wert, setWert] = useState<T>(start);
  useEffect(() => {
    try {
      const roh = localStorage.getItem(schluessel); const x: unknown = roh == null ? null : JSON.parse(roh);
      if (x !== null && typeof x === typeof start && Array.isArray(x) === Array.isArray(start)) setWert(x as T);
    } catch { /* broken or blocked: keep the start value */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schluessel]);
  const setzen = useCallback((x: SetStateAction<T>) => setWert(alt => {
    const neu = typeof x === "function" ? (x as (a: T) => T)(alt) : x;
    try { localStorage.setItem(schluessel, JSON.stringify(neu)); } catch { /* convenience only */ }
    return neu;
  }), [schluessel]);
  return [wert, setzen] as const;
}
