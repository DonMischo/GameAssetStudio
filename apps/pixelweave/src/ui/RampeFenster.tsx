"use client";
/** Pixel-Studio: Farbrampe aus einer Farbe (»Hue Shifter«) mit Reglern und Vorschau. */
import { useState } from "react";
import { farbrampe } from "@/pixel/modifier";
import { Fenster } from "./Dialog";
import { tr } from "@/i18n";

export function RampeFenster({ grund, palette, frei, anhaengen, schliessen }: {
  grund: string; palette: string[]; /** so viele Farben passen noch in die Palette */ frei: number;
  anhaengen: (farben: string[]) => void; schliessen: () => void;
}) {
  const [farbe, setFarbe] = useState(grund);
  const [w, setW] = useState({ stufen: 2, licht: 13, drehung: 12, satt: 0 });
  const rampe = farbrampe(farbe, w.stufen, w.licht / 100, w.drehung, w.satt / 100);
  const neu = [...new Set(rampe)].filter(c => !palette.includes(c));
  const regler = (feld: keyof typeof w, label: string, min: number, max: number, einheit: string, titel: string) => (
    <label className="contents" title={titel}>
      <span>{label}</span>
      <input type="range" className="w-full" min={min} max={max} value={w[feld]} onChange={e => setW({ ...w, [feld]: +e.target.value })} />
      <span className="text-xs text-right">{w[feld]}{einheit}</span>
    </label>
  );
  return (
    <Fenster titel={tr("🌈 Farbrampe")} schliessen={schliessen}>
      <div className="flex flex-col gap-3 text-sm">
        <label className="flex items-center gap-2">{tr("Grundfarbe")}{" "}<input type="color" value={farbe} onChange={e => setFarbe(e.target.value)} /></label>
        <div className="flex rounded-lg overflow-hidden border border-line h-12" role="img" aria-label={tr("Farbrampe: {0}", rampe.join(", "))}>
          {rampe.map((c, i) => <span key={i} title={c} className="flex-1" style={{ background: c }} />)}
        </div>
        <div className="grid grid-cols-[auto_1fr_3rem] items-center gap-x-2 gap-y-1">
          {regler("stufen", tr("Stufen je Seite"), 1, 5, "", tr("so viele dunklere und so viele hellere Töne"))}
          {regler("licht", tr("Helligkeit"), 3, 25, " %", tr("Helligkeitsabstand von Stufe zu Stufe"))}
          {regler("drehung", tr("Farbton"), 0, 40, "°", tr("wie weit Schatten Richtung Blau und Licht Richtung Gelb wandern"))}
          {regler("satt", tr("Sättigung"), -15, 15, " %", tr("je Stufe kräftiger (+) oder blasser (−)"))}
        </div>
        <div className="flex items-center gap-2 justify-end">
          <span className="text-xs text-muted flex-1">{neu.length > frei ? tr("Die Palette ist voll.") : neu.length ? tr("{0} neue Farben", neu.length) : tr("Alle Farben sind schon in der Palette.")}</span>
          <button className="btn-secondary" onClick={schliessen}>{tr("Abbrechen")}</button>
          <button className="btn-primary" disabled={!neu.length || neu.length > frei} onClick={() => { anhaengen(neu); schliessen(); }}>{tr("In die Palette")}</button>
        </div>
      </div>
    </Fenster>
  );
}
