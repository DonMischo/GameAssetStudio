"use client";
/** Game-engine export: option controls (shared by the Export dialog) and the multi-project atlas dialog. */
import { useEffect, useMemo, useState } from "react";
import { ausDaten, type Projekt } from "@/pixel/dokument";
import { ENGINE_FORMATS, exportAtlas, zipFiles, slug, type EngineFormat, type ExportOptions } from "@/pixel/engines";
import { store } from "@/shared/store";
import { herunterladen } from "./leinwand";
import { Fenster } from "./Dialog";
import { tr } from "@/i18n";

export interface EngineEinst extends ExportOptions { format: EngineFormat }
export const ENGINE_START: EngineEinst = { format: "phaser", padding: 2, extrude: 1, trim: true, dedupe: true, pot: false };

/** Runs the export and returns a human summary line; throws a readable Error (e.g. frames too big). */
export function engineZip(projects: { name: string; p: Projekt }[], e: EngineEinst, name?: string) {
  const r = exportAtlas(projects, e.format, { ...e, name });
  const base = r.files[0].name.replace(/\.png$/, "");
  return { zip: new Blob([zipFiles(r.files) as BlobPart], { type: "application/zip" }), file: `${base}-${e.format}.zip`, summary: r.summary };
}

export function EngineOptionen({ e, setze, info }: { e: EngineEinst; setze: (e: EngineEinst) => void; info?: string }) {
  const f = ENGINE_FORMATS.find(x => x.id === e.format)!;
  const zahl = (k: "padding" | "extrude", max: number) => <input type="number" className="input w-16 py-0.5" min={0} max={max} value={e[k] ?? 0}
    onChange={ev => setze({ ...e, [k]: Math.max(0, Math.min(max, Math.round(+ev.target.value) || 0)) })} />;
  return <div className="flex flex-col gap-2 text-sm">
    <div className="flex flex-wrap gap-1">{ENGINE_FORMATS.map(x => <button key={x.id} className={`chip ${e.format === x.id ? "chip-on" : ""}`} onClick={() => setze({ ...e, format: x.id })}>{x.label}</button>)}</div>
    <p className="text-xs text-muted">{f.files} · <code>{f.usage}</code></p>
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <label className="flex items-center gap-2" title={tr("leere Pixel zwischen den Bildern")}>{tr("Abstand")}{zahl("padding", 16)}</label>
      <label className="flex items-center gap-2" title={tr("Randpixel um jedes Bild wiederholen: verhindert Linien an den Kanten, wenn Sprites skaliert oder geglättet werden")}>{tr("Rand wiederholen")}{zahl("extrude", 8)}</label>
      <label className="flex items-center gap-1" title={tr("durchsichtige Ränder abschneiden (spart Platz; die Lage wird mitgespeichert)")}><input type="checkbox" checked={e.trim !== false} onChange={ev => setze({ ...e, trim: ev.target.checked })} />{tr("zuschneiden")}</label>
      <label className="flex items-center gap-1" title={tr("gleiche Bilder nur einmal ablegen")}><input type="checkbox" checked={e.dedupe !== false} onChange={ev => setze({ ...e, dedupe: ev.target.checked })} />{tr("Doppelte teilen")}</label>
      <label className="flex items-center gap-1" title={tr("Breite und Höhe als Zweierpotenz (nötig für manche Mobilgeräte und Kompression)")}><input type="checkbox" checked={!!e.pot} onChange={ev => setze({ ...e, pot: ev.target.checked })} />{tr("Zweierpotenz")}</label>
    </div>
    {info && <p className="text-xs text-muted">{info}</p>}
  </div>;
}

/** Live summary of the atlas the current options produce (or the error that stops it). */
export function useEngineInfo(projects: { name: string; p: Projekt }[], e: EngineEinst) {
  return useMemo(() => {
    try { const r = exportAtlas(projects, e.format, e); const s = r.summary; return { text: tr("Atlas {0} × {1} px · {2} Bilder ({3} verschiedene) · {4} Animationen", s.width, s.height, s.frames, s.uniqueFrames, s.animations), fehler: false }; }
    catch (x) { return { text: x instanceof Error ? x.message : String(x), fehler: true }; }
  }, [projects, e]);
}

/** Pack several library projects into one atlas for an engine. */
export function AtlasFenster({ ids, schliessen }: { ids: number[]; schliessen: () => void }) {
  const [projekte, setProjekte] = useState<{ name: string; p: Projekt }[] | null>(null);
  const [fehler, setFehler] = useState("");
  const [e, setE] = useState<EngineEinst>(ENGINE_START);
  const [name, setName] = useState("atlas");
  useEffect(() => {
    Promise.all(ids.map(async id => { const v = await store.laden(id); return { name: v.name, p: ausDaten(v.daten) }; }))
      .then(setProjekte).catch(x => setFehler(x instanceof Error ? x.message : String(x)));
  }, [ids]);
  const info = useEngineInfo(projekte ?? [], e);
  const speichern = () => {
    if (!projekte) return;
    try { const z = engineZip(projekte, e, name.trim() || "atlas"); herunterladen(z.file, z.zip); schliessen(); }
    catch (x) { setFehler(x instanceof Error ? x.message : String(x)); }
  };
  return (
    <Fenster titel={tr("🎮 Atlas für eine Engine")} breite="max-w-lg" schliessen={schliessen}>
      <p className="text-sm text-muted">{tr("{0} Projekte werden zu einem Bild gepackt. Jede Marke (Tag) wird eine Animation.", ids.length)}</p>
      <label className="flex items-center gap-2 text-sm">{tr("Name")}<input className="input flex-1" value={name} maxLength={60} onChange={ev => setName(ev.target.value)} /></label>
      <EngineOptionen e={e} setze={setE} />
      {fehler ? <p className="text-sm text-bad">{fehler}</p> : projekte ? <p className={`text-xs ${info.fehler ? "text-bad" : "text-muted"}`}>{info.text}</p> : <p className="text-xs text-muted">{tr("Lade …")}</p>}
      <div className="flex justify-end gap-2">
        <button className="btn-secondary" onClick={schliessen}>{tr("Abbrechen")}</button>
        <button className="btn-primary" disabled={!projekte || info.fehler} onClick={speichern}>{tr("Als ZIP speichern")}</button>
      </div>
    </Fenster>
  );
}
export { slug };
