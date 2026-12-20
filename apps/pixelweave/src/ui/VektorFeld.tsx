"use client";
/** Pixel-Studio: Einstellungen der Formen-Feder (Vektorwerkzeug). */
import { useState } from "react";
import type { Form } from "@/pixel/formdaten";
import { toeneVon } from "@/pixel/vektor";
import { tr } from "@/i18n";

export function VektorFeld({ form, punkt, baut, rund, setRund, palette, farbe, aendere, punktEcke, punktWeg, formWeg, fertig, rastern, zwischen, kannZwischen }: {
  /** die gewählte Form (oder die, die gerade entsteht) */
  form: Form | null; punkt: number; baut: boolean;
  /** Vorgabe für neue Formen */
  rund: boolean; setRund: (v: boolean) => void;
  palette: string[]; farbe: [number, number];
  aendere: (f: (x: Form) => void) => void;
  punktEcke: () => void; punktWeg: () => void; formWeg: () => void; fertig: () => void; rastern: () => void;
  zwischen: (n: number) => void; kannZwischen: boolean;
}) {
  const [n, setN] = useState(3);
  const feld = (wert: number) => <span className="w-3 h-3 rounded-sm border border-line inline-block align-middle" style={{ background: wert ? palette[wert - 1] : "transparent" }} />;
  return (
    <div className="flex flex-col gap-1.5 text-xs w-full">
      <span className="text-muted">
        {baut ? tr("Klicken setzt Punkte. Klick auf den ersten schließt, auf den letzten (oder Enter) endet offen.")
          : form ? tr("Punkte ziehen, Kreise auf den Strecken ziehen neue heraus, Alt+Klick löscht einen Punkt.")
            : tr("Klick ins Leere beginnt eine Form, Klick auf eine Form wählt sie.")}
      </span>
      {form?.koerper && <span className="text-muted">{tr("Körper: die zwei Eckpunkte ziehen den Rahmen auf. Farben und Tonstufen rechnet das Studio aus der Palette.")}</span>}
      {!form?.koerper && <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className="flex items-center gap-1"><input type="checkbox" checked={form ? form.rund : rund} onChange={e => { const v = e.target.checked; setRund(v); if (form) aendere(x => { x.rund = v; }); }} />{tr("rund")}</label>
        {form && <label className="flex items-center gap-1"><input type="checkbox" checked={form.zu} onChange={e => { const v = e.target.checked; aendere(x => { x.zu = v; }); }} />{tr("geschlossen")}</label>}
      </div>}
      {form && <>
        <div className="flex flex-wrap items-center gap-1">
          <span className="w-10 text-muted">{tr("Rand")}</span>{feld(form.rand)}
          <button className="chip" onClick={() => aendere(x => { x.rand = farbe[0]; })}>{tr("linke Farbe")} {feld(farbe[0])}</button>
          <button className="chip" onClick={() => aendere(x => { x.rand = 0; })}>{tr("ohne")}</button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="w-10 text-muted">{tr("Fläche")}</span>{feld(form.fuell)}
          <button className="chip" onClick={() => aendere(x => { x.fuell = farbe[1]; x.zu = true; if (x.koerper) x.koerper.toene = toeneVon(palette, farbe[1]); })}>{tr("rechte Farbe")} {feld(farbe[1])}</button>
          <button className="chip" onClick={() => aendere(x => { x.fuell = 0; if (x.koerper) x.koerper.toene = toeneVon(palette, 0); })}>{tr("ohne")}</button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {baut && <button className="chip chip-on" onClick={fertig}>{tr("✔ fertig")}</button>}
          {!form.koerper && <button className="chip" disabled={punkt < 0 || !form.rund} title={tr("Knick oder Rundung am gewählten Punkt")} onClick={punktEcke}>{form.punkte[punkt]?.ecke ? "◜ rund" : tr("◣ Ecke")}</button>}
          {!form.koerper && <button className="chip" disabled={punkt < 0} onClick={punktWeg}>{tr("− Punkt")}</button>}
          <button className="chip" onClick={formWeg}>{tr("🗑 Form")}</button>
        </div>
      </>}
      <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-line">
        <button className="chip" disabled={!kannZwischen} title={tr("Bild kopieren (⧉), dort Punkte verschieben, zurück aufs erste Bild: fügt die Übergänge dazwischen ein")} onClick={() => zwischen(n)}>{tr("🎞️ Zwischenbilder")}</button>
        <input type="number" className="input w-12 py-0 text-xs" min={1} max={15} value={n} aria-label={tr("Anzahl Zwischenbilder")} onChange={e => setN(Math.max(1, Math.min(15, +e.target.value || 1)))} />
        <span className="flex-1" />
        <button className="chip" title={tr("alle Formen dieser Ebene in diesem Bild werden zu normalen Pixeln")} onClick={rastern}>{tr("▦ Rastern")}</button>
      </div>
    </div>
  );
}
