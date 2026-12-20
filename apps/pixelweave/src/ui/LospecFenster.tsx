"use client";
/**
 * Pixel-Studio: Paletten von Lospec (lospec.com, Sammlung freier Pixelart-Paletten). Die beliebten sind fest
 * eingebaut (gehen ohne Netz und hinter Schulfiltern); andere holt unser Server per Name, notfalls der Browser.
 * Gesendet wird nur der Name der Palette.
 */
import { useState } from "react";
import { LOSPEC_PALETTEN } from "@/pixel/lospecPaletten";
import { Fenster } from "./Dialog";
import { tr } from "@/i18n";

/** Eingabe → Lospec-Kennung: »Endesga 32« → »endesga-32«; ein eingefügter Link wird auf die Kennung gekürzt */
export function lospecKennung(eingabe: string): string {
  const s = eingabe.trim().toLowerCase().replace(/^https?:\/\/lospec\.com\/palette-list\//, "").replace(/\.json$|\/$/g, "");
  return s.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Antwort von Lospec prüfen: nur echte Hex-Farben, höchstens 255 */
export function lospecFarben(j: unknown): { name: string; farben: string[] } | null {
  const o = j as { name?: unknown; colors?: unknown };
  if (!o || !Array.isArray(o.colors)) return null;
  const farben = o.colors.filter((c): c is string => typeof c === "string" && /^[0-9a-f]{6}$/i.test(c)).slice(0, 255).map(c => `#${c.toLowerCase()}`);
  return farben.length ? { name: typeof o.name === "string" ? o.name.slice(0, 60) : tr("Lospec"), farben } : null;
}

export function LospecFenster({ schliessen, ersetzen, anhaengen }: { schliessen: () => void; ersetzen: (farben: string[]) => void; anhaengen: (farben: string[]) => void }) {
  const [eingabe, setEingabe] = useState("");
  const [lage, setLage] = useState<"leer" | "laedt" | "fehler">("leer");
  const [pal, setPal] = useState<{ name: string; farben: string[] } | null>(null);
  const holen = async (name: string) => {
    const k = lospecKennung(name);
    if (!k) return;
    setEingabe(k); setPal(null);
    const fest = LOSPEC_PALETTEN.find(p => p.id === k);
    if (fest) { setPal({ name: fest.name, farben: fest.farben }); setLage("leer"); return; }
    setLage("laedt");
    // Electron fetches in the main process (no CORS); a plain browser fetches directly
    const roh = window.pixelweave?.fetchLospec
      ? window.pixelweave.fetchLospec(k)
      : fetch(`https://lospec.com/palette-list/${encodeURIComponent(k)}.json`).then(r => (r.ok ? r.json() : null));
    const p = await roh.then(lospecFarben).catch(() => null);
    setPal(p); setLage(p ? "leer" : "fehler");
  };
  return (
    <Fenster titel={tr("🌐 Palette von Lospec")} breite="max-w-lg" schliessen={schliessen}>
      <p className="text-sm text-muted">{tr("Name oder Link einer Palette von")}{" "}<a className="underline" href="https://lospec.com/palette-list" target="_blank" rel="noreferrer">lospec.com</a>{tr(", z. B. »Endesga 32«.")}</p>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); holen(eingabe); }}>
        <input className="input flex-1" value={eingabe} placeholder="pico-8" aria-label={tr("Name der Palette")} onChange={e => setEingabe(e.target.value)} />
        <button className="btn-primary" disabled={lage === "laedt"}>{tr("Laden")}</button>
      </form>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 max-h-56 overflow-y-auto pr-1">
        {LOSPEC_PALETTEN.map(p => (
          <button key={p.id} className={`chip text-xs py-0.5 flex-col items-start gap-0.5 ${eingabe === p.id ? "chip-on" : ""}`} title={p.autor ? `von ${p.autor}` : undefined} onClick={() => holen(p.id)}>
            <span>{p.name} <span className="text-muted">({p.farben.length})</span></span>
            <span className="flex h-2 w-full overflow-hidden rounded-sm">{p.farben.slice(0, 32).map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</span>
          </button>))}
      </div>
      {lage === "laedt" && <p className="text-sm text-muted">{tr("lädt …")}</p>}
      {lage === "fehler" && <p className="text-sm text-bad">{tr("Diese Palette gibt es bei Lospec nicht, oder Lospec ist von hier aus nicht erreichbar. Die eingebauten Paletten oben gehen immer.")}</p>}
      {pal && <>
        <p className="text-sm font-bold">{tr("{0} · {1} Farben", pal.name, pal.farben.length)}</p>
        <div className="flex flex-wrap gap-0.5">{pal.farben.map((c, i) => <span key={i} title={c} className="w-5 h-5 rounded-sm border border-line" style={{ background: c }} />)}</div>
        <div className="flex flex-wrap justify-end gap-2">
          <button className="btn-secondary" title={tr("nur Farben, die noch fehlen, kommen dazu")} onClick={() => { anhaengen(pal.farben); schliessen(); }}>{tr("Farben anhängen")}</button>
          <button className="btn-primary" title={tr("jedes Pixel bekommt die ähnlichste Farbe der neuen Palette")} onClick={() => { ersetzen(pal.farben); schliessen(); }}>{tr("Palette ersetzen")}</button>
        </div>
      </>}
    </Fenster>
  );
}
