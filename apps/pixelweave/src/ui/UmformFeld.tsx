"use client";

import { useState, type ReactNode } from "react";
import { DemoKnopf } from "./WieGehtDas";
import { DREHEN_180, DREHEN_LINKS, DREHEN_RECHTS, drehenUm, SPIEGELN_H, SPIEGELN_V, skalierenAuf, type Umformung } from "@/pixel/umformen";
import { tr } from "@/i18n";

const MAX_KANTE = 512;

export interface UmformEinst { alleBilder: boolean; alleEbenen: boolean }
export const UMFORM_START: UmformEinst = { alleBilder: false, alleEbenen: false };

function Haken({ an, setze, titel, children }: { an: boolean; setze: (v: boolean) => void; titel?: string; children: ReactNode }) {
  return <label className="flex items-center gap-1 cursor-pointer" title={titel}><input type="checkbox" checked={an} onChange={e => setze(e.target.checked)} />{children}</label>;
}

/**
 * Optionen der Werkzeuge »Spiegeln« und »Transformieren«. `bereich`: Maße des Bereichs, auf den sie wirken
 * (Auswahl, sonst bei Transformieren der Inhalt der Ebene, bei Spiegeln die ganze Leinwand); null = leer.
 */
export function UmformFeld({ art, e, setze, bereich, auswahl, bilder, ebenen, tun }: {
  art: "spiegeln" | "transformieren"; e: UmformEinst; setze: (e: UmformEinst) => void;
  bereich: { w: number; h: number } | null; auswahl: boolean; bilder: number; ebenen: number;
  tun: (f: Umformung, modus: "ganz" | "inhalt") => void;
}) {
  const modus = art === "spiegeln" ? "ganz" : "inhalt";
  // eingetippte Maße gelten nur für den Bereich, für den sie getippt wurden
  const [masse, setMaße] = useState<{ fuer: string; b: number; h: number } | null>(null);
  const [halten, setHalten] = useState(true);
  const [winkel, setWinkel] = useState(45);
  const gradOk = (v: number) => Math.max(-360, Math.min(360, Math.round(v) || 0));
  const fuer = bereich ? `${bereich.w}x${bereich.h}` : "";
  const b = masse?.fuer === fuer ? masse.b : bereich?.w ?? 0, h = masse?.fuer === fuer ? masse.h : bereich?.h ?? 0;
  const kante = (v: number) => Math.max(1, Math.min(MAX_KANTE, Math.round(v) || 1));
  const aendertB = (v: number) => bereich && setMaße({ fuer, b: kante(v), h: halten ? kante(v * bereich.h / bereich.w) : h });
  const aendertH = (v: number) => bereich && setMaße({ fuer, h: kante(v), b: halten ? kante(v * bereich.w / bereich.h) : b });
  const knopf = (text: string, titel: string, f: Umformung) => <button className="chip px-1.5" title={titel} disabled={!bereich} onClick={() => tun(f, modus)}>{text}</button>;
  return (
    <div className="flex flex-col gap-1.5 text-xs w-full">
      <span className="text-muted flex items-center gap-2">
        <DemoKnopf id="transformieren" />
        {auswahl ? tr("auf die Auswahl") : art === "spiegeln" ? tr("auf die ganze Leinwand") : tr("auf den Inhalt der Ebene")}
        {bereich ? ` (${bereich.w} × ${bereich.h} px)` : " – leer"}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        {knopf("⇆ links/rechts", "links und rechts vertauschen", SPIEGELN_H)}
        {knopf("⇅ oben/unten", "oben und unten vertauschen", SPIEGELN_V)}
        {art === "transformieren" && <>
          {knopf("↻ 90°", tr("um 90° im Uhrzeigersinn drehen"), DREHEN_RECHTS)}
          {knopf("↺ 90°", tr("um 90° gegen den Uhrzeigersinn drehen"), DREHEN_LINKS)}
          {knopf("180°", tr("auf den Kopf stellen"), DREHEN_180)}
        </>}
      </div>
      {art === "spiegeln" && <span className="text-muted">{tr("Klick auf die Leinwand: links = ⇆, rechts = ⇅. Ohne Auswahl wird die ganze Leinwand gespiegelt.")}</span>}
      {art === "transformieren" && bereich && <>
        <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-line">
          <span className="text-muted">{tr("Größe")}</span>
          <input type="number" className="input w-14 py-0 text-xs" aria-label={tr("Breite")} min={1} max={MAX_KANTE} value={b} onChange={ev => aendertB(+ev.target.value)} />
          <span>×</span>
          <input type="number" className="input w-14 py-0 text-xs" aria-label={tr("Höhe")} min={1} max={MAX_KANTE} value={h} onChange={ev => aendertH(+ev.target.value)} />
          <span>px</span>
          <Haken an={halten} setze={setHalten} titel={tr("Breite und Höhe ändern sich im gleichen Verhältnis")}>🔗</Haken>
          <button className="btn-primary py-0.5 px-2 text-xs" disabled={b === bereich.w && h === bereich.h} onClick={() => tun(skalierenAuf(b, h), modus)}>{tr("✔ Skalieren")}</button>
        </div>
        <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-line">
          <span className="text-muted">{tr("Drehen um")}</span>
          <input type="number" className="input w-16 py-0 text-xs" aria-label={tr("Drehwinkel in Grad")} min={-360} max={360} step={1} value={winkel} onChange={ev => setWinkel(gradOk(+ev.target.value))} />
          <span>°</span>
          <button className="btn-primary py-0.5 px-2 text-xs" disabled={winkel % 360 === 0} title={tr("plus = im Uhrzeigersinn, minus = dagegen")} onClick={() => tun(drehenUm(winkel), modus)}>{tr("✔ Drehen")}</button>
          {[-45, 45].map(g => <button key={g} className="chip px-1.5" title={`um ${Math.abs(g)}° ${g > 0 ? tr("im Uhrzeigersinn") : tr("gegen den Uhrzeigersinn")}`} onClick={() => tun(drehenUm(g), modus)}>{g > 0 ? "↻" : "↺"} {Math.abs(g)}°</button>)}
        </div>
        <div className="flex flex-wrap gap-1">
          <button className="chip px-1.5" title={tr("doppelt so groß")} disabled={bereich.w * 2 > MAX_KANTE || bereich.h * 2 > MAX_KANTE} onClick={() => tun(skalierenAuf(bereich.w * 2, bereich.h * 2), modus)}>×2</button>
          <button className="chip px-1.5" title={tr("halb so groß")} disabled={bereich.w < 2 && bereich.h < 2} onClick={() => tun(skalierenAuf(kante(bereich.w / 2), kante(bereich.h / 2)), modus)}>×½</button>
        </div>
        <span className="text-muted">{tr("Drehwinkel von −360° bis 360°: plus = im Uhrzeigersinn. Der Ausschnitt wird größer, damit alles hineinpasst. Ohne Glätten, die Mitte bleibt. Was über die Leinwand hinausragt, wird abgeschnitten.")}</span>
      </>}
      <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-line">
        <Haken an={e.alleBilder} setze={v => setze({ ...e, alleBilder: v })} titel={tr("dasselbe in allen {0} Bildern", bilder)}>{tr("alle Bilder")}</Haken>
        {ebenen > 1 && <Haken an={e.alleEbenen} setze={v => setze({ ...e, alleEbenen: v })} titel={tr("auf allen Ebenen, nicht nur der aktiven")}>{tr("alle Ebenen")}</Haken>}
      </div>
    </div>
  );
}
