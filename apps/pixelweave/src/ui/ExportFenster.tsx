"use client";
/**
 * Pixel-Studio: Exportieren mit Vergrößerung. Pixelgrafik wird nur ganzzahlig und ohne Glätten vergrößert
 * (nächster Nachbar), sonst wird sie in Folien und Textprogrammen unscharf.
 */
import { useMemo, useState } from "react";
import { gif, spriteSheet } from "@/pixel/export";
import { zuDaten, type Projekt } from "@/pixel/dokument";
import { dateiname, herunterladen, pngVon, scratchFiguren, sheetPng } from "./leinwand";
import { Fenster } from "./Dialog";
import { tr } from "@/i18n";
import { EngineOptionen, ENGINE_START, engineZip, useEngineInfo, type EngineEinst } from "./EngineExport";

type Art = "png" | "gif" | "sheet" | "scratch" | "json" | "engine";
const ZOOMS = [1, 2, 3, 4, 6, 8, 10, 12, 16];
/** größte Seite einer Ausgabe (Browser-Canvas und GIF-Größe) */
const MAX_AUSGABE = 4096;

export function ExportFenster({ p, name, bild, melde, schliessen }: { p: Projekt; name: string; bild: number; melde?: (t: string) => void; schliessen: () => void }) {
  const [art, setArt] = useState<Art>("png");
  const [zoom, setZoom] = useState(Math.max(1, Math.min(8, Math.floor(512 / Math.max(p.breite, p.hoehe)))));
  const [tag, setTag] = useState(-1);
  const [eng, setEng] = useState<EngineEinst>(ENGINE_START);
  const engProjekte = useMemo(() => [{ name, p }], [name, p]);
  const engInfo = useEngineInfo(art === "engine" ? engProjekte : [], eng);
  const [spalten, setSpalten] = useState(Math.min(p.bilder.length, 8));
  const t = p.tags[tag];
  const sheet = spriteSheet(p, spalten);
  const [bw, bh] = art === "sheet" ? [sheet.breite, sheet.hoehe] : [p.breite, p.hoehe];
  // Scratch speichert doppelt so fein (bitmapResolution 2); die Vergrößerung zählt dort in Scratch-Schritten je Pixel
  const passt = (z: number) => Math.max(bw, bh) * z * (art === "scratch" ? 2 : 1) <= MAX_AUSGABE;
  const boxen = p.bilder.some(b => b.boxen?.length);
  const z = passt(zoom) ? zoom : Math.max(1, ...ZOOMS.filter(passt));
  const n = dateiname(name), x = z > 1 ? `-x${z}` : "";
  const speichern = async () => {
    if (art === "engine") {
      const e = engineZip(engProjekte, eng); herunterladen(e.file, e.zip);
      melde?.(tr("»{0}« exportiert: {1}", name, tr("Spiel-Engine")));
      return schliessen();
    }
    if (art === "scratch") {
      for (const f of await scratchFiguren(p, name, z)) herunterladen(f.datei, new Blob([f.daten as BlobPart], { type: "application/x.scratch.sprite3" }));
    } else if (art === "png") herunterladen(`${n}${x}.png`, pngVon(p, bild, z));
    else if (art === "gif") herunterladen(`${n}${t ? `-${dateiname(t.name)}` : ""}${x}.gif`, new Blob([gif(p, z, t ? Math.min(t.von, p.bilder.length - 1) : 0, t ? Math.min(t.bis, p.bilder.length - 1) : p.bilder.length - 1) as BlobPart], { type: "image/gif" }));
    else if (art === "sheet") {
      const s = sheetPng(p, spalten, z);
      herunterladen(`${n}-sheet${x}.png`, s.png);
      herunterladen(`${n}-sheet${x}.json`, new Blob([s.json], { type: "application/json" }));
    } else herunterladen(`${n}.ttpixel.json`, new Blob([JSON.stringify(zuDaten(p))], { type: "application/json" }));
    melde?.(`»${name}« exportiert: ${{ png: "PNG", gif: "GIF", sheet: tr("Sprite-Sheet"), scratch: tr("Scratch-Figur"), json: tr("Projektdatei") }[art]}${art !== "json" && z > 1 ? ` ×${z}` : ""}`);
    schliessen();
  };
  const knopf = (a: Art, text: string, titel: string) => <button className={`chip ${art === a ? "chip-on" : ""}`} title={titel} onClick={() => { setArt(a); if (a === "scratch") setZoom(Math.max(1, Math.round(64 / Math.max(p.breite, p.hoehe)))); }}>{text}</button>;
  return (
    <Fenster titel={tr("⬇️ Exportieren")} breite="max-w-lg" schliessen={schliessen}>
      <div className="flex flex-wrap gap-1">
        {knopf("png", tr("🖼️ PNG"), tr("das aktuelle Bild"))}
        {knopf("gif", tr("🎞️ GIF"), tr("die Animation (alle Bilder oder ein Tag)"))}
        {knopf("sheet", tr("🧱 Sprite-Sheet"), tr("alle Bilder in einem Raster als PNG, dazu ein JSON mit Lage, Dauer, Tags, Hitboxen und Ankerpunkt"))}
        {knopf("scratch", tr("🐱 Scratch-Figur"), tr("eine .sprite3 je Figur zum Hochladen in Scratch: alle Bilder als Kostüme, Ankerpunkt als Drehpunkt, Hitboxen als eigene unsichtbare Figuren"))}
        {knopf("engine", tr("🎮 Spiel-Engine"), tr("Atlas-Bild plus Daten für Phaser, PixiJS, Godot, libGDX u. a.: Animationen aus den Tags, zugeschnitten und mit Rand, als ZIP"))}
        {knopf("json", tr("💾 Projektdatei"), tr("zum Weitergeben oder Sichern; lässt sich wieder importieren"))}
      </div>
      {art === "gif" && p.tags.length > 0 && <label className="flex items-center gap-2 text-sm">{tr("Bilder")}<select className="input py-0.5" value={tag} onChange={e => setTag(+e.target.value)}>
          <option value={-1}>{tr("alle (")}{p.bilder.length})</option>
          {p.tags.map((x, i) => <option key={i} value={i}>🏷️ {x.name} ({x.von + 1}–{x.bis + 1})</option>)}
        </select></label>}
      {art === "sheet" && <label className="flex items-center gap-2 text-sm">{tr("Spalten")}<input type="number" className="input w-20 py-0.5" min={1} max={p.bilder.length} value={spalten} onChange={e => setSpalten(Math.max(1, Math.min(p.bilder.length, Math.round(+e.target.value) || 1)))} />
        <span className="text-xs text-muted">{tr("{0} Zeilen", Math.ceil(p.bilder.length / spalten))}</span></label>}
      {art === "scratch" && <div className="text-xs text-muted flex flex-col gap-1">
        <p>{tr("In Scratch: Figur wählen → »Figur hochladen« und die Datei(en) auswählen. Jedes Bild wird ein Kostüm (Tags geben die Namen, z. B. »laufen1«), der Ankerpunkt ist der Drehpunkt.")}</p>
        {boxen ? <p>{tr("Dazu kommt je Boxart eine eigene Figur (»{0} Körper«, »… Treffer«). Ihr Skript macht sie unsichtbar und lässt sie der Figur folgen — abfragen mit »wird [… Treffer] berührt?«. Alle Dateien zusammen hochladen und die Figur nicht umbenennen.", name.trim() || tr("Figur"))}</p>
          : <p>{tr("Ohne Hitboxen entsteht nur die Figur. Boxen setzt das Werkzeug 🎯 (H).")}</p>}
      </div>}
      {art === "engine" && <EngineOptionen e={eng} setze={setEng} info={engInfo.text} />}
      {art !== "json" && art !== "engine" && <>
        <div className="flex flex-wrap items-center gap-1 text-sm">{tr("Vergrößerung")}{ZOOMS.map(k => <button key={k} disabled={!passt(k)} className={`chip ${z === k ? "chip-on" : ""}`} onClick={() => setZoom(k)}>×{k}</button>)}
        </div>
        <p className="text-xs text-muted">{tr("{0} Ganzzahlig und ohne Glätten vergrößert — so bleibt Pixelgrafik in Folien und Dokumenten scharf.", art === "scratch" ? tr("In Scratch: {0} × {1} Schritte (1 Pixel = {2} Schritte), gespeichert doppelt so fein.", bw * z, bh * z, z) : tr("Ergebnis: {0} × {1} Pixel.", bw * z, bh * z))}</p>
      </>}
      <div className="flex justify-end gap-2">
        <button className="btn-secondary" onClick={schliessen}>{tr("Abbrechen")}</button>
        <button className="btn-primary" disabled={art === "engine" && engInfo.fehler} onClick={speichern}>{tr("Speichern")}</button>
      </div>
    </Fenster>
  );
}
