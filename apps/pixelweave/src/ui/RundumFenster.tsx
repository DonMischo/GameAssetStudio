"use client";
/**
 * Pixel-Studio: Rundum-Ansichten erzeugen. Das aktuelle Bild ist die Ansicht von vorn, ein zweites die von der
 * Seite, ein drittes auf Wunsch die von hinten. Links stehen die Quellen nebeneinander mit Hilfslinien für Kopf
 * und Füße, rechts die Vorschau: ein Regler dreht die Figur, darunter alle Blickrichtungen, die entstehen.
 * Die Rechnung steckt in lib/pixel/rundum.ts.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { hexZuRgb, MAX_BILDER, type Projekt } from "@/pixel/dokument";
import { richtungsNamen, rundumBild, rundumGrundlage, STANDARD_RUNDUM, type RundumOptionen } from "@/pixel/rundum";
import { useGemerkt } from "@/shared/store";
import { Fenster } from "./Dialog";
import { SCHACH } from "./PixelStudio";
import { tr } from "@/i18n";

/** Palettenwerte als Canvas, ganzzahlig vergrößert */
function Zelle({ z, p, groesse, linien, titel }: { z: Uint8Array; p: Projekt; groesse: number; linien?: [number, number] | null; titel?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const s = Math.max(1, Math.floor(groesse / Math.max(p.breite, p.hoehe)));
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    c.width = p.breite; c.height = p.hoehe;
    const pal = p.palette.map(hexZuRgb), img = ctx.createImageData(p.breite, p.hoehe);
    z.forEach((v, i) => { if (v) { const [r, g, b] = pal[v - 1] ?? [255, 0, 255]; img.data.set([r, g, b, 255], i * 4); } });
    ctx.putImageData(img, 0, 0);
  }, [z, p]);
  return (
    <span className="relative inline-block rounded shrink-0" style={{ ...SCHACH, width: p.breite * s, height: p.hoehe * s, maxWidth: "100%" }} title={titel}>
      <canvas ref={ref} className="block w-full h-full" style={{ imageRendering: "pixelated" }} />
      {/* Hilfslinien: Oberkante und Unterkante der Figur im Vorderbild */}
      {linien?.map((y, k) => <span key={k} className="absolute left-0 right-0 border-t border-dashed border-accent pointer-events-none" style={{ top: `${(y / p.hoehe) * 100}%` }} />)}
    </span>
  );
}

export function RundumFenster({ p, ver, ebene, bild, schliessen, los }: {
  p: Projekt; ver: number; ebene: string; bild: number; schliessen: () => void; los: (o: RundumOptionen) => void;
}) {
  const vorschlag = bild + 1 < p.bilder.length ? bild + 1 : Math.max(0, bild - 1);
  // Einstellungen je Person gemerkt; die Bildnummern gelten nur für dieses Öffnen
  const [gemerkt, setGemerkt] = useGemerkt<Partial<RundumOptionen>>("pixel-rundum", {});
  const [o, setO0] = useState<RundumOptionen>({ ...STANDARD_RUNDUM, ...gemerkt, seitenBild: vorschlag, rueckBild: -1 });
  const setO = (n: Partial<RundumOptionen>) => {
    const neu = { ...o, ...n };
    setO0(neu);
    const { seitenBild: _s, rueckBild: _r, ...rest } = neu;
    setGemerkt(rest);
  };
  // die gemerkten Einstellungen kommen erst nach dem ersten Zeichnen aus dem Browser
  useEffect(() => { setO0(alt => ({ ...alt, ...gemerkt, seitenBild: alt.seitenBild, rueckBild: alt.rueckBild })); }, [gemerkt]);
  const [winkel, setWinkel] = useState(45);
  const [dreht, setDreht] = useState(false);
  useEffect(() => {
    if (!dreht) return;
    const t = setInterval(() => setWinkel(w => (w + 15) % 360), 120);
    return () => clearInterval(t);
  }, [dreht]);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- `ver` zählt die Änderungen am Projekt
  const g = useMemo(() => rundumGrundlage(p, ebene, bild, o), [p, ver, ebene, bild, o]);
  const n = Math.max(2, Math.min(32, o.richtungen));
  const eins = useMemo(() => rundumBild(p, g, o, winkel), [p, g, o, winkel]);
  const alle = useMemo(() => Array.from({ length: n }, (_, k) => rundumBild(p, g, o, k * 360 / n)), [p, g, o, n]);
  const namen = richtungsNamen(n), abgeschnitten = alle.some(a => a.abgeschnitten), frei = MAX_BILDER - p.bilder.length;

  // Quellen: bei »jede Ebene« alle sichtbaren Ebenen übereinander
  const quelle = (k: number) => {
    const z = new Uint8Array(p.breite * p.hoehe);
    if (k < 0 || k >= p.bilder.length) return z;
    for (const e of p.ebenen) if (o.jeEbene ? e.sichtbar : e.id === ebene) p.zellen[e.id][k].forEach((v, i) => { if (v) z[i] = v; });
    return z;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const vorn = useMemo(() => quelle(bild), [p, ver, bild, ebene, o.jeEbene]), seite = useMemo(() => quelle(o.seitenBild), [p, ver, o.seitenBild, ebene, o.jeEbene]);
  const linien = useMemo<[number, number] | null>(() => {
    let a = -1, b = -1;
    for (let y = 0; y < p.hoehe; y++) for (let x = 0; x < p.breite; x++) if (vorn[y * p.breite + x]) { if (a < 0) a = y; b = y + 1; break; }
    return a < 0 ? null : [a, b];
  }, [vorn, p]);

  const bilderWahl = (wert: number, setze: (v: number) => void, leer?: string) => (
    <select className="input text-xs py-0.5" value={wert} onChange={e => setze(+e.target.value)}>
      {leer && <option value={-1}>{leer}</option>}
      {p.bilder.map((_, i) => <option key={i} value={i} disabled={i === bild}>{tr("Bild {0}{1}", i + 1, i === bild ? " (vorn)" : "")}</option>)}
    </select>
  );
  const regler = (label: string, wert: number, setze: (v: number) => void, min: number, max: number, einheit: string, titel: string) => (
    <label className="flex items-center gap-2" title={titel}>{label}
      <input type="range" min={min} max={max} value={wert} className="flex-1 min-w-20" onChange={e => setze(+e.target.value)} />
      <span className="w-10 text-right text-xs">{wert}{einheit}</span></label>
  );
  const gross = Math.min(160, Math.max(64, Math.floor(900 / Math.max(3, n))));

  return (
    <Fenster titel={tr("🧭 Rundum-Ansichten erzeugen")} breite="max-w-4xl" schliessen={schliessen}>
      <p className="text-sm text-muted">{tr("Aus der Ansicht von vorn (dieses Bild) und einer von der Seite entsteht die Figur in jeder Blickrichtung — als neue Bilder hinter diesem, jede mit eigenem Tag. So kann eine Spielfigur in alle Richtungen laufen.")}</p>
      <div className="grid gap-4 md:grid-cols-2 text-sm">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1 items-center"><Zelle z={vorn} p={p} groesse={128} linien={linien} /><span className="text-xs">{tr("vorn: Bild {0}", bild + 1)}</span></div>
            <div className="flex flex-col gap-1 items-center"><Zelle z={seite} p={p} groesse={128} linien={linien} />{bilderWahl(o.seitenBild, v => setO({ seitenBild: v }))}</div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs" role="group" aria-label={tr("Blickrichtung im Seitenbild")}>
            {tr("Die Figur im Seitenbild schaut nach")}<button className={`chip py-0 ${!o.seiteLinks ? "chip-on" : ""}`} aria-pressed={!o.seiteLinks} onClick={() => setO({ seiteLinks: false })}>{tr("rechts →")}</button>
            <button className={`chip py-0 ${o.seiteLinks ? "chip-on" : ""}`} aria-pressed={o.seiteLinks} onClick={() => setO({ seiteLinks: true })}>{tr("← links")}</button>
          </div>
          {!g.fehlt && (g.versatz !== 0 || g.gestreckt) && (
            <p className="text-xs rounded border border-line px-2 py-1">
              {tr("Das Seitenbild sitzt")}{" "}{g.gestreckt ? tr("in anderer Höhe und ist anders hoch") : tr("{0} Pixel zu {1}", Math.abs(g.versatz), g.versatz > 0 ? "hoch" : "tief")} {" "}{tr("(die gestrichelten Linien zeigen Kopf und Füße von vorn).")}{" "}
              <label className="inline-flex items-center gap-1"><input type="checkbox" checked={o.angleichen} onChange={e => setO({ angleichen: e.target.checked })} /> {" "}{tr("beim Erzeugen angleichen")}</label>
            </p>
          )}
          <label className="flex items-center gap-2 text-xs" title={tr("so gezeichnet, wie man die Figur von hinten sieht; ohne Bild: Gesicht und Aufdrucke fallen weg, am Hinterkopf steht die Farbe von der Rückkante des Seitenbilds")}>{tr("Rückseite")}{bilderWahl(o.rueckBild, v => setO({ rueckBild: v }), "automatisch ableiten")}</label>
          <label className="flex items-center gap-1 text-xs" title={tr("Rumpf, Arme, Waffe auf eigenen Ebenen: jedes Teil bekommt seine eigene Tiefe aus seinem Seitenbild, vorn liegende verdecken die hinteren. Das Ergebnis kommt zusammen in die aktive Ebene.")}>
            <input type="checkbox" checked={o.jeEbene} onChange={e => setO({ jeEbene: e.target.checked })} /> {" "}{tr("jede sichtbare Ebene ist ein eigenes Körperteil")}</label>
          <div className="flex flex-col gap-1.5 border-t border-line pt-2">
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label={tr("Blickrichtungen")}>{tr("Richtungen")}{[4, 8, 16].map(k => <button key={k} className={`chip ${n === k ? "chip-on" : ""}`} aria-pressed={n === k} onClick={() => setO({ richtungen: k })}>{k}</button>)}
            </div>
            {regler(tr("Rundung"), o.rundung, v => setO({ rundung: v }), 0, 100, " %", tr("Querschnitt der Figur: 0 = kantig wie ein Karton, 100 = rund. Bei schrägem Blick wirkt eine kantige Figur zu breit."))}
            {regler(tr("Von oben"), o.neigung, v => setO({ neigung: v }), 0, 45, "°", tr("Blick schräg von oben (für Spiele mit Draufsicht); 0 = genau von der Seite. Die Füße bleiben stehen."))}
            <label className="flex items-center gap-1" title={tr("der Umriss wird vor dem Drehen abgenommen und danach neu gezogen — sonst wandert er als dunkler Streifen ins Innere. Bei 0°, 90°, 180° und 270° bleiben die Bilder unberührt.")}>
              <input type="checkbox" checked={o.umriss} onChange={e => setO({ umriss: e.target.checked })} /> {" "}{tr("Umriss neu ziehen")}</label>
            <div className="flex flex-wrap items-center gap-3">
              {n <= 8 && <label className="flex items-center gap-1" title={tr("vorn, rechts, hinten, links … — ein Spiel spielt dann genau die Richtung ab, in die die Figur läuft; sonst ein Tag »rundum« über alle Bilder")}>
                <input type="checkbox" checked={o.tagJeRichtung} onChange={e => setO({ tagJeRichtung: e.target.checked })} /> {" "}{tr("Tag je Richtung")}</label>}
              <label className="flex items-center gap-1">{tr("Dauer")}<input type="number" className="input w-16 py-0.5" min={20} max={2000} step={10} value={o.dauer} onChange={e => setO({ dauer: Math.max(20, Math.min(2000, +e.target.value || 150)) })} /> ms</label>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 items-center">
          {g.fehlt ? <p className="text-bad text-sm self-start">{g.fehlt}</p> : <>
            <Zelle z={eins.zelle} p={p} groesse={224} />
            <div className="flex items-center gap-2 w-full">
              <button className="btn-secondary py-0.5 px-2" title={tr("drehen lassen")} onClick={() => setDreht(!dreht)}>{dreht ? "⏸" : "▶"}</button>
              <input type="range" min={0} max={359} step={1} value={winkel} className="flex-1" aria-label={tr("Blickwinkel")} onChange={e => { setDreht(false); setWinkel(+e.target.value); }} />
              <span className="w-10 text-right text-xs">{winkel}°</span>
            </div>
            <div className="flex flex-wrap justify-center gap-1">
              {alle.map((a, k) => (
                <button key={k} className="flex flex-col items-center gap-0.5 rounded p-0.5 hover:bg-surface-hover" title={tr("{0} ({1}°) — anklicken zeigt sie groß", namen[k], Math.round(k * 360 / n))} onClick={() => { setDreht(false); setWinkel(Math.round(k * 360 / n)); }}>
                  <Zelle z={a.zelle} p={p} groesse={Math.min(72, gross)} />
                  <span className="text-[10px] text-muted">{namen[k]}</span>
                </button>
              ))}
            </div>
          </>}
        </div>
      </div>
      {abgeschnitten && <p className="text-xs text-bad">{tr("In mindestens einer Richtung ragt die Figur über die Leinwand und wird abgeschnitten — Bild → Leinwandgröße macht Platz.")}</p>}
      {frei < n && <p className="text-xs text-bad">{tr("Für {0} Richtungen fehlen freie Bilder (noch {1} von {2}).", n, frei, MAX_BILDER)}</p>}
      <div className="flex justify-end gap-2">
        <button className="btn-secondary" onClick={schliessen}>{tr("Abbrechen")}</button>
        <button data-ok className="btn-primary" disabled={!!g.fehlt || frei < n} onClick={() => los(o)}>{tr("{0} Bilder erzeugen", n)}</button>
      </div>
    </Fenster>
  );
}
