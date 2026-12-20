"use client";
/** Pixel-Studio: Farbrampe aus einer Farbe (»Hue Shifter«) mit Reglern und Vorschau. */
import { useState } from "react";
import { farbrampe } from "@/pixel/modifier";
import { Fenster } from "./Dialog";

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
    <Fenster titel="🌈 Farbrampe" schliessen={schliessen}>
      <div className="flex flex-col gap-3 text-sm">
        <label className="flex items-center gap-2">Grundfarbe <input type="color" value={farbe} onChange={e => setFarbe(e.target.value)} /></label>
        <div className="flex rounded-lg overflow-hidden border border-line h-12" role="img" aria-label={`Farbrampe: ${rampe.join(", ")}`}>
          {rampe.map((c, i) => <span key={i} title={c} className="flex-1" style={{ background: c }} />)}
        </div>
        <div className="grid grid-cols-[auto_1fr_3rem] items-center gap-x-2 gap-y-1">
          {regler("stufen", "Stufen je Seite", 1, 5, "", "so viele dunklere und so viele hellere Töne")}
          {regler("licht", "Helligkeit", 3, 25, " %", "Helligkeitsabstand von Stufe zu Stufe")}
          {regler("drehung", "Farbton", 0, 40, "°", "wie weit Schatten Richtung Blau und Licht Richtung Gelb wandern")}
          {regler("satt", "Sättigung", -15, 15, " %", "je Stufe kräftiger (+) oder blasser (−)")}
        </div>
        <div className="flex items-center gap-2 justify-end">
          <span className="text-xs text-muted flex-1">{neu.length > frei ? "Die Palette ist voll." : neu.length ? `${neu.length} neue Farben` : "Alle Farben sind schon in der Palette."}</span>
          <button className="btn-secondary" onClick={schliessen}>Abbrechen</button>
          <button className="btn-primary" disabled={!neu.length || neu.length > frei} onClick={() => { anhaengen(neu); schliessen(); }}>In die Palette</button>
        </div>
      </div>
    </Fenster>
  );
}
