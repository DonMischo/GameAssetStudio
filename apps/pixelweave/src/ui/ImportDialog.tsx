"use client";
/**
 * Pixel-Studio: Import-Dialog. Liest das Bild in Originalgröße, zeigt es mit Raster, und stellt ein:
 * Raster (Standard bei großen quadratischen Bildern: 4×4) oder Figuren automatisch finden, Zielgröße je Bild,
 * Hintergrund freistellen (Klick ins Original wählt die Farbe, entfernt eine Fläche oder schützt sie), Farbanzahl,
 * Palette, Dithering, Tags je Zeile. Die Rechnung steckt in lib/pixel/importieren.ts; hier nur Vorschau und Regler.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_SEITE, PALETTEN, type Projekt } from "@/pixel/dokument";
import { felder, hintergrundVorschlag, importBauen, importVorschlag, TOLERANZ_START, type Feld, type HintergrundArt, type ImportErgebnis, type ImportOptionen, type Rgba, type Saat } from "@/pixel/importieren";
import { Fenster } from "./Dialog";
import { bildCanvas, bildDateiLesen, rgbaCanvas } from "./leinwand";
import { SCHACH, meldung } from "./PixelStudio";
import { tr } from "@/i18n";

const GROESSEN = [256, 128, 96, 64, 48, 32, 24, 16];
const FARBZAHLEN = [4, 8, 16, 32, 64, 128, 255];

export default function ImportDialog({ datei, projektPalette, passend, schliessen, fertig }: {
  datei: File;
  /** im Editor: die Palette des Projekts als Wahl */
  projektPalette?: string[];
  /** im Editor: die Leinwand — die Bildgröße startet so, dass sie hineinpasst */
  passend?: [number, number];
  schliessen: () => void;
  fertig: (projekt: Projekt, name: string) => void;
}) {
  const [quelle, setQuelle] = useState<Rgba | null>(null);
  const [o, setO] = useState<ImportOptionen | null>(null);
  const [palWahl, setPalWahl] = useState("eigen");
  const [name, setName] = useState(datei.name.replace(/\.[^.]+$/, "").slice(0, 80) || tr("Import"));
  const [erg, setErg] = useState<ImportErgebnis | null>(null);
  const [fehler, setFehler] = useState("");
  const [rechnet, setRechnet] = useState(false);
  // was ein Klick ins Original tut: Hintergrundfarbe wählen, Fläche entfernen, Fläche behalten
  const [klick, setKlick] = useState<"farbe" | Saat["art"]>("farbe");
  const zielFolgt = useRef(false);

  const [pw, ph] = passend ?? [0, 0];
  useEffect(() => {
    bildDateiLesen(datei, 4096).then(({ rgba, w, h }) => {
      setQuelle({ d: rgba, w, h });
      const v = importVorschlag(w, h);
      // ein einzelnes Bild: freistellen nur, wenn der Rand nach einem Hintergrund aussieht
      if (v.spalten * v.zeilen === 1) { v.hg = hintergrundVorschlag({ d: rgba, w, h }); v.toleranz = TOLERANZ_START[v.hg]; }
      if (pw && ph) {
        const f = Math.min(1, pw / v.zielW, ph / v.zielH);
        v.zielW = Math.max(1, Math.floor(v.zielW * f)); v.zielH = Math.max(1, Math.floor(v.zielH * f));
      }
      setO(v);
    }).catch(e => setFehler(meldung(e)));
  }, [datei, pw, ph]);

  const palette = palWahl === "eigen" ? null : palWahl === "projekt" ? projektPalette ?? null : PALETTEN.find(p => p.id === palWahl)?.farben ?? null;
  useEffect(() => {
    if (!quelle || !o) return;
    setRechnet(true);
    const t = setTimeout(() => {
      try {
        const e = importBauen(quelle, { ...o, palette });
        // gerade auf »Figuren finden« umgestellt: die Bildgröße folgt der größten gefundenen Figur
        if (zielFolgt.current && o.felderArt === "auto") {
          zielFolgt.current = false;
          const [w, h] = e.feld, f = Math.min(1, MAX_SEITE / Math.max(w, h)), zielW = Math.max(1, Math.round(w * f)), zielH = Math.max(1, Math.round(h * f));
          if (zielW !== o.zielW || zielH !== o.zielH) { setO({ ...o, zielW, zielH }); return; }
        }
        setErg(e); setFehler("");
      } catch (e) { setFehler(meldung(e)); }
      setRechnet(false);
    }, 150);
    return () => clearTimeout(t);
  }, [quelle, o, palette]);

  if (!quelle || !o) return (
    <Fenster titel={tr("🖼️ Bild importieren")} schliessen={schliessen}>
      <p className="text-sm text-muted">{fehler || tr("Lese das Bild …")}</p>
    </Fenster>
  );

  const figuren = o.felderArt === "auto", mehrere = !figuren && o.spalten * o.zeilen > 1;
  // Feldgröße im Original: beim Raster gerechnet, bei »Figuren finden« die größte gefundene Figur
  const [fw, fh] = figuren ? erg?.feld ?? [quelle.w, quelle.h] : [Math.floor(quelle.w / o.spalten), Math.floor(quelle.h / o.zeilen)];
  /** Zielgröße aus der längeren Seite, Seitenverhältnis des Feldes */
  const ziel = (lang: number, sp = o.spalten, ze = o.zeilen) => {
    const w = figuren ? fw : Math.floor(quelle.w / sp), h = figuren ? fh : Math.floor(quelle.h / ze), f = Math.min(lang, MAX_SEITE) / Math.max(w, h);
    return { zielW: Math.max(1, Math.min(MAX_SEITE, Math.round(w * f))), zielH: Math.max(1, Math.min(MAX_SEITE, Math.round(h * f))) };
  };
  const setze = (n: Partial<ImportOptionen>) => setO({ ...o, ...n });
  /** Art des Freistellens wechseln: »automatisch« braucht eine kleinere Toleranz als die übrigen */
  const setzeHg = (hg: HintergrundArt) => setze({ hg, ...((hg === "auto") !== (o.hg === "auto") ? { toleranz: TOLERANZ_START[hg] } : {}) });
  const klickInsBild = (x: number, y: number, c: [number, number, number], e: { shiftKey: boolean; altKey: boolean }) => {
    const art = e.altKey ? "halten" : e.shiftKey ? "weg" : klick;
    if (art === "farbe") setze({ hgFarbe: c, hg: o.hg === "aus" || o.hg === "hell" ? "rand" : o.hg });
    else setze({ saat: [...o.saat, { x, y, art }].slice(-40), hg: o.hg === "aus" ? "auto" : o.hg, ...(o.hg === "aus" ? { toleranz: TOLERANZ_START.auto } : {}) });
  };
  const raster = (sp: number, ze: number) => {
    sp = Math.max(1, Math.min(16, sp || 1)); ze = Math.max(1, Math.min(16, ze || 1));
    setO({ ...o, spalten: sp, zeilen: ze, ...ziel(Math.min(Math.max(o.zielW, o.zielH), Math.max(Math.floor(quelle.w / sp), Math.floor(quelle.h / ze))), sp, ze) });
  };
  const lang = Math.max(o.zielW, o.zielH);
  const zahl = (wert: number, setzen: (v: number) => void, min: number, max: number) => (
    <input type="number" className="input w-16 py-0.5" min={min} max={max} value={wert} onChange={e => setzen(Math.max(min, Math.min(max, Math.round(+e.target.value) || min)))} />
  );
  const regler = (label: string, wert: number, setzen: (v: number) => void, min: number, max: number, titel?: string) => (
    <label className="flex items-center gap-2 text-sm" title={titel}>{label}
      <input type="range" min={min} max={max} value={wert} className="flex-1 min-w-24" onChange={e => setzen(+e.target.value)} />
      <span className="w-8 text-right text-xs">{wert}</span></label>
  );

  return (
    <Fenster titel={tr("🖼️ Bild importieren")} schliessen={schliessen} breite="max-w-5xl">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <div className="text-xs text-muted">{tr("Original {0}×{1} · {2} {3}×{4}", quelle.w, quelle.h, figuren ? tr("größte Figur") : tr("Feld"), fw, fh)}</div>
          <Original quelle={quelle} rahmen={figuren ? erg?.rahmen ?? [] : felder(quelle.w, quelle.h, o.spalten, o.zeilen)} saat={o.saat} klick={klickInsBild} />
          <div className="flex flex-wrap items-center gap-1 text-xs" role="group" aria-label={tr("Was ein Klick ins Original tut")}>
            <span className="text-muted">{tr("Klick ins Bild:")}</span>
            <button className={`chip py-0 ${klick === "farbe" ? "chip-on" : ""}`} aria-pressed={klick === "farbe"} title={tr("die angeklickte Farbe gilt als Hintergrund")} onClick={() => setKlick("farbe")}>{tr("🎨 Hintergrundfarbe")}</button>
            <button className={`chip py-0 ${klick === "weg" ? "chip-on" : ""}`} aria-pressed={klick === "weg"} title={tr("diese Fläche fällt auch weg — z. B. ein eingeschlossenes Stück Hintergrund zwischen Arm und Körper (auch Shift+Klick)")} onClick={() => setKlick("weg")}>{tr("✂️ auch entfernen")}</button>
            <button className={`chip py-0 ${klick === "halten" ? "chip-on" : ""}`} aria-pressed={klick === "halten"} title={tr("diese Fläche bleibt stehen — z. B. ein weißes Hemd vor weißem Hintergrund (auch Alt+Klick)")} onClick={() => setKlick("halten")}>{tr("🛡️ behalten")}</button>
            {o.saat.length > 0 && <>
              <span className="text-muted">{o.saat.length} {o.saat.length === 1 ? tr("Marke") : tr("Marken")}</span>
              <button className="chip py-0" title={tr("die letzte Marke zurücknehmen")} onClick={() => setze({ saat: o.saat.slice(0, -1) })}>↶</button>
              <button className="chip py-0" title={tr("alle Marken löschen")} onClick={() => setze({ saat: [] })}>{tr("alle weg")}</button>
            </>}
          </div>
          <div className="text-xs text-muted flex items-center gap-2">
            {tr("Ergebnis")}{" "}{rechnet && <span>{tr("· rechnet …")}</span>}
            {erg && <span>{tr("· {0} {1} · {2} Farben · {3}×{4}{5}", erg.projekt.bilder.length, erg.projekt.bilder.length === 1 ? tr("Bild") : tr("Bilder"), erg.projekt.palette.length, erg.projekt.breite, erg.projekt.hoehe, erg.leer ? tr(" · {0} leere Felder weggelassen", erg.leer) : "")}</span>}
          </div>
          {erg && <Ergebnis erg={erg} spalten={figuren ? Math.max(1, ...zeilenLaengen(erg.rahmen)) : o.spalten} />}
        </div>

        <div className="flex flex-col gap-3 text-sm">
          <label className="flex flex-col gap-1">{tr("Name")}<input className="input" value={name} maxLength={80} onChange={e => setName(e.target.value)} /></label>

          <fieldset className="flex flex-col gap-2 border-t border-line pt-2">
            <legend className="font-semibold">{tr("🔲 Raster und Größe")}</legend>
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label={tr("Felder")}>
              <button className={`chip ${!figuren ? "chip-on" : ""}`} aria-pressed={!figuren} title={tr("gleich große Felder in Spalten und Zeilen")} onClick={() => {
                const w = Math.floor(quelle.w / o.spalten), h = Math.floor(quelle.h / o.zeilen), f = Math.min(1, MAX_SEITE / Math.max(w, h));
                setO({ ...o, felderArt: "raster", zielW: Math.max(1, Math.round(w * f)), zielH: Math.max(1, Math.round(h * f)) });
              }}>{tr("▦ Raster")}</button>
              <button className={`chip ${figuren ? "chip-on" : ""}`} aria-pressed={figuren} title={tr("sucht die einzelnen Figuren im freigestellten Bild, ordnet sie zeilenweise und stellt alle mit den Füßen auf dieselbe Linie — für Sheets, deren Figuren nicht genau im Raster stehen")}
                onClick={() => { zielFolgt.current = true; setze({ felderArt: "auto", ...(o.hg === "aus" && hintergrundVorschlag(quelle) === "auto" ? { hg: "auto", toleranz: TOLERANZ_START.auto } : {}) }); }}>{tr("🔍 Figuren finden")}</button>
            </div>
            {!figuren ? <div className="flex flex-wrap items-center gap-2">
              {tr("Spalten")}{" "}{zahl(o.spalten, v => raster(v, o.zeilen), 1, 16)} {" "}{tr("Zeilen")}{" "}{zahl(o.zeilen, v => raster(o.spalten, v), 1, 16)}
              <button className="chip" onClick={() => raster(1, 1)}>{tr("1 Bild")}</button>
              <button className={`chip ${o.spalten === 4 && o.zeilen === 4 ? "chip-on" : ""}`} onClick={() => raster(4, 4)}>{tr("4×4-Sheet")}</button>
            </div> : <p className="text-xs text-muted">{tr("{0} — dafür muss der Hintergrund freigestellt (oder schon durchsichtig) sein. Alle Figuren bekommen denselben Maßstab.", erg ? `${erg.felder} ${erg.felder === 1 ? tr("Figur") : tr("Figuren")} gefunden` : "sucht …")}</p>}
            <div className="flex flex-wrap items-center gap-1">{tr("Bildgröße")}{fw <= MAX_SEITE && fh <= MAX_SEITE && <button className={`chip ${o.zielW === fw && o.zielH === fh ? "chip-on" : ""}`} onClick={() => setze(ziel(Math.max(fw, fh)))}>{tr("Original")}</button>}
              {GROESSEN.filter(g => g < Math.max(fw, fh)).map(g => <button key={g} className={`chip ${lang === g ? "chip-on" : ""}`} onClick={() => setze(ziel(g))}>{g}</button>)}
              <span className="flex items-center gap-1 ml-1">{zahl(o.zielW, v => setze({ zielW: v }), 1, MAX_SEITE)}×{zahl(o.zielH, v => setze({ zielH: v }), 1, MAX_SEITE)}</span>
            </div>
            <label className="flex items-center gap-2">{tr("Verkleinern")}<select className="input py-0.5" value={o.skalierung} onChange={e => setze({ skalierung: e.target.value as ImportOptionen["skalierung"] })}>
                <option value="mittel">{tr("Mittelwert (glatt, für Fotos)")}</option>
                <option value="haeufig">{tr("Häufigste Farbe (scharf, für KI-Pixelart)")}</option>
                <option value="naechster">{tr("Nächster Pixel (hart, für echte Pixelgrafik)")}</option>
              </select></label>
          </fieldset>

          <fieldset className="flex flex-col gap-2 border-t border-line pt-2">
            <legend className="font-semibold">{tr("✂️ Hintergrund freistellen")}</legend>
            <select className="input py-0.5" value={o.hg} onChange={e => setzeHg(e.target.value as HintergrundArt)}>
              <option value="aus">{tr("nicht freistellen")}</option>
              <option value="auto">{tr("automatisch (Verläufe, Schatten, saubere Kanten)")}</option>
              <option value="rand">{tr("Randfarbe vom Rand her entfernen")}</option>
              <option value="hell">{tr("helles Weiß/Grau vom Rand her (Lichter innen bleiben)")}</option>
              <option value="farbe">{tr("eine Farbe überall entfernen (auch Löcher)")}</option>
            </select>
            {o.hg === "auto" && <p className="text-xs text-muted">{tr("Der Hintergrund wird aus dem Rand geschätzt (auch Verlauf oder Schachbrett). An Kanten hält das Entfernen an; Kantenpixel bekommen die reine Farbe der Figur statt eines hellen Saums.")}</p>}
            {(o.hg === "auto" || o.hg === "rand" || o.hg === "farbe") && <div className="flex items-center gap-2">
              {tr("Farbe")}{" "}<span className="w-6 h-6 rounded border border-line inline-block" style={o.hgFarbe ? { background: `rgb(${o.hgFarbe.join(",")})` } : SCHACH} />
              <span className="text-xs text-muted">{o.hgFarbe ? tr("gewählt") : o.hg === "auto" ? tr("aus dem Rand geschätzt") : o.jeFeld && mehrere ? tr("häufigste Randfarbe je Feld") : tr("häufigste Randfarbe")}</span>
              {o.hgFarbe && <button className="chip" onClick={() => setze({ hgFarbe: null })}>{tr("automatisch")}</button>}
            </div>}
            {(o.hg === "auto" || o.hg === "rand" || o.hg === "farbe") && regler(tr("Toleranz"), o.toleranz, v => setze({ toleranz: v }), 0, o.hg === "auto" ? 80 : 160, o.hg === "auto" ? tr("wie stark eine Farbe vom geschätzten Hintergrund abweichen darf; bis zur Hälfte gilt sie sicher als Hintergrund, darüber nur abseits von Kanten") : tr("wie stark eine Farbe von der Hintergrundfarbe abweichen darf"))}
            {o.hg === "auto" && regler(tr("Schatten"), o.schatten, v => setze({ schatten: v }), 0, 70, tr("weiche Schatten bis zu dieser Stärke (Prozent dunkler als der Hintergrund) fallen mit weg; 0 = Schatten bleiben"))}
            {o.hg === "hell" && regler(tr("ab Helligkeit"), o.hell, v => setze({ hell: v }), 150, 252, tr("Pixel mindestens so hell (und kaum farbig) gelten als Hintergrund"))}
            {o.hg !== "aus" && regler(o.hg === "auto" ? tr("Kante") : tr("Saum"), o.saum, v => setze({ saum: v }), 0, 3, o.hg === "auto" ? tr("so viele Pixel tief wird die Kante entmischt (Kantenglättung des Originals); 0 = Kante bleibt, wie sie ist") : tr("so viele Pixel heller Rand (Kantenglättung) werden an der Figur noch entfernt"))}
            {o.hg !== "aus" && o.hg !== "farbe" && mehrere && <label className="flex items-center gap-1"><input type="checkbox" checked={o.jeFeld} onChange={e => setze({ jeFeld: e.target.checked })} /> {" "}{tr("je Feld vom Feldrand her")}</label>}
            {o.hg !== "aus" && o.hg !== "farbe" && <>
              {o.jeFeld && mehrere && <label className="flex items-center gap-1" title={tr("Hintergrund, den Flügel oder Beine nur in einem Bild einschließen: ist die Stelle im Bild davor oder danach (gleiche Zeile) offen, fällt sie auch hier weg. Augen und Lichter bleiben, weil sie in jedem Bild in der Figur liegen.")}>
                <input type="checkbox" checked={o.lochFolge} onChange={e => setze({ lochFolge: e.target.checked })} /> {" "}{tr("eingeschlossene Flächen über die Folge")}</label>}
              {regler(tr("Löcher ab"), o.lochGroesse, v => setze({ lochGroesse: v }), 0, 400, tr("eingeschlossene Flächen in Hintergrundfarbe ab so vielen Pixeln (im Original) entfernen; 0 = aus. Klein lassen schützt Augen und Lichter."))}
            </>}
            {regler(tr("Deckkraft-Schwelle"), o.alphaSchwelle, v => setze({ alphaSchwelle: v }), 1, 255, tr("halbdurchsichtige Pixel darunter werden durchsichtig, darüber deckend"))}
          </fieldset>

          <fieldset className="flex flex-col gap-2 border-t border-line pt-2">
            <legend className="font-semibold">{tr("🎨 Farben")}</legend>
            <div className="flex flex-wrap items-center gap-1">
              {palette && o.dither !== "aus" && o.skalierung !== "haeufig" ? <span className="text-xs text-muted">{tr("Mit Dithering wird direkt auf die Palette gerastert.")}</span> : <>
                {tr("höchstens")}{" "}{zahl(o.farben, v => setze({ farben: v }), 2, 255)}
                {FARBZAHLEN.map(n => <button key={n} className={`chip ${o.farben === n ? "chip-on" : ""}`} onClick={() => setze({ farben: n })}>{n}</button>)}
              </>}
            </div>
            <label className="flex items-center gap-2">{tr("Palette")}<select className="input py-0.5 flex-1" value={palWahl} onChange={e => setPalWahl(e.target.value)}>
                <option value="eigen">{tr("eigene Farben aus dem Bild")}</option>
                {projektPalette && <option value="projekt">{tr("Palette des Projekts ({0})", projektPalette.length)}</option>}
                {PALETTEN.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></label>
            {palette && o.dither === "aus" && <p className="text-xs text-muted">{tr("Erst auf {0} Farben reduziert, dann jede auf die ähnlichste der Palette.", o.farben)}</p>}
            {o.skalierung === "haeufig" ? <p className="text-xs text-muted">{tr("»Häufigste Farbe« rastert nicht: jedes Pixel bekommt eine Farbe, die im Original an dieser Stelle wirklich vorkommt.")}</p>
              : <label className="flex items-center gap-2">{tr("Dithering")}<select className="input py-0.5" value={o.dither} onChange={e => setze({ dither: e.target.value as ImportOptionen["dither"] })}>
                  <option value="aus">{tr("aus (klare Flächen)")}</option>
                  <option value="floyd">{tr("Floyd-Steinberg (Verläufe, für Einzelbilder)")}</option>
                  <option value="bayer">{tr("Geordnet, 4×4 (flimmert in Animationen nicht)")}</option>
                </select></label>}
          </fieldset>

          {(mehrere || (erg?.felder ?? 1) > 1) && (
            <fieldset className="flex flex-col gap-2 border-t border-line pt-2">
              <legend className="font-semibold">{tr("🎞️ Animation")}</legend>
              {(figuren ? (erg?.projekt.tags.length ?? 0) > 0 : o.zeilen > 1) && <label className="flex flex-col gap-1">{tr("Tags je Zeile (mit Komma)")}<input className="input" value={o.tags.slice(0, figuren ? Math.max(1, erg?.projekt.tags.length ?? 1) : o.zeilen).join(", ")} onChange={e => setze({ tags: e.target.value.split(",").map(t => t.trim()) })} /></label>}
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1"><input type="checkbox" checked={o.leereWeg} onChange={e => setze({ leereWeg: e.target.checked })} /> {" "}{tr("leere Felder weglassen")}</label>
                <label className="flex items-center gap-1">{tr("Dauer")}{" "}{zahl(o.dauer, v => setze({ dauer: v }), 20, 2000)} ms</label>
              </div>
            </fieldset>
          )}
        </div>
      </div>
      {fehler && <p className="text-bad text-sm">{fehler}</p>}
      <div className="flex justify-end gap-2">
        <button className="btn-secondary" onClick={schliessen}>{tr("Abbrechen")}</button>
        <button data-ok className="btn-primary" disabled={!erg || rechnet} onClick={() => erg && fertig(erg.projekt, name.trim() || tr("Import"))}>{tr("Importieren")}</button>
      </div>
    </Fenster>
  );
}

/** so viele Felder hat jede Zeile */
const zeilenLaengen = (r: Feld[]) => { const z: number[] = []; for (const f of r) z[f.zeile] = (z[f.zeile] ?? 0) + 1; return z.length ? z : [1]; };

/** Original mit den Feldern als Rahmen und den Klick-Marken; ein Klick meldet Stelle und Farbe */
function Original({ quelle, rahmen, saat, klick }: {
  quelle: Rgba; rahmen: Feld[]; saat: Saat[];
  klick: (x: number, y: number, c: [number, number, number], e: { shiftKey: boolean; altKey: boolean }) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const bild = useMemo(() => rgbaCanvas(quelle.d as Uint8ClampedArray, quelle.w, quelle.h), [quelle]);
  const f = Math.min(1, 440 / Math.max(quelle.w, quelle.h)) * (quelle.w < 110 && quelle.h < 110 ? Math.floor(220 / Math.max(quelle.w, quelle.h)) : 1);
  const w = Math.max(1, Math.round(quelle.w * f)), h = Math.max(1, Math.round(quelle.h * f));
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    c.width = w; c.height = h;
    ctx.imageSmoothingEnabled = f < 1;
    ctx.drawImage(bild, 0, 0, w, h);
    ctx.strokeStyle = "rgba(59,93,201,0.85)"; ctx.lineWidth = 1; ctx.beginPath();
    for (const r of rahmen) ctx.rect(Math.round(r.x * f) + 0.5, Math.round(r.y * f) + 0.5, Math.max(1, Math.round(r.w * f) - 1), Math.max(1, Math.round(r.h * f) - 1));
    ctx.stroke();
    // Marken: rot = auch entfernen, grün = behalten
    for (const s of saat) {
      const x = (s.x + 0.5) * f, y = (s.y + 0.5) * f;
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = s.art === "weg" ? "#dc2626" : "#16a34a"; ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }, [bild, w, h, f, rahmen, saat]);
  return (
    <div className="rounded-lg p-1 flex justify-center" style={SCHACH}>
      <canvas ref={ref} className="max-w-full cursor-crosshair" style={{ imageRendering: f >= 1 ? "pixelated" : "auto" }} onClick={e => {
        const r = e.currentTarget.getBoundingClientRect();
        const x = Math.min(quelle.w - 1, Math.floor((e.clientX - r.left) / r.width * quelle.w)), y = Math.min(quelle.h - 1, Math.floor((e.clientY - r.top) / r.height * quelle.h));
        const o = (y * quelle.w + x) * 4;
        klick(x, y, [quelle.d[o], quelle.d[o + 1], quelle.d[o + 2]], e);
      }} />
    </div>
  );
}

/** alle Bilder als Sheet (so viele Spalten wie das Raster) und darunter die Animation */
function Ergebnis({ erg, spalten }: { erg: ImportErgebnis; spalten: number }) {
  const sheet = useRef<HTMLCanvasElement>(null), anim = useRef<HTMLCanvasElement>(null);
  const p = erg.projekt, n = p.bilder.length, sp = Math.min(spalten, n), ze = Math.ceil(n / sp);
  const s = Math.max(1, Math.floor(440 / Math.max(p.breite * sp, p.hoehe * ze)));
  const f = Math.min(1, 440 / Math.max(p.breite * sp, p.hoehe * ze));
  const [tag, setTag] = useState(-1);
  const [k, setK] = useState(0);
  useEffect(() => {
    const c = sheet.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    c.width = Math.max(1, Math.round(p.breite * sp * s * f)); c.height = Math.max(1, Math.round(p.hoehe * ze * s * f));
    ctx.imageSmoothingEnabled = false;
    const bw = p.breite * s * f, bh = p.hoehe * s * f;
    for (let i = 0; i < n; i++) ctx.drawImage(bildCanvas(p, i), (i % sp) * bw, Math.floor(i / sp) * bh, bw, bh);
  }, [p, n, sp, ze, s, f]);
  const t = p.tags[tag];
  const von = t ? t.von : 0, bis = t ? t.bis : n - 1;
  useEffect(() => {
    const z = setTimeout(() => setK(x => (x < von || x >= bis ? von : x + 1)), p.bilder[0]?.dauer ?? 120);
    return () => clearTimeout(z);
  }, [k, von, bis, p]);
  useEffect(() => {
    const c = anim.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const a = Math.max(1, Math.floor(128 / Math.max(p.breite, p.hoehe))), b = Math.min(1, 128 / Math.max(p.breite, p.hoehe));
    c.width = Math.round(p.breite * a * b); c.height = Math.round(p.hoehe * a * b);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bildCanvas(p, Math.min(Math.max(k, von), bis)), 0, 0, c.width, c.height);
  }, [p, k, von, bis]);
  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-lg p-1 flex justify-center" style={SCHACH}><canvas ref={sheet} className="max-w-full" style={{ imageRendering: "pixelated" }} /></div>
      {n > 1 && <div className="flex items-center gap-2">
        <div className="rounded-lg p-1" style={SCHACH}><canvas ref={anim} style={{ imageRendering: "pixelated" }} /></div>
        {p.tags.length > 0 && <select className="input py-0.5 text-sm" value={tag} onChange={e => { setTag(+e.target.value); setK(0); }}>
          <option value={-1}>{tr("alle Bilder")}</option>
          {p.tags.map((x, i) => <option key={i} value={i}>{x.name}</option>)}
        </select>}
      </div>}
    </div>
  );
}
