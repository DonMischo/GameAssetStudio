"use client";
/** Pixel-Studio: Breite × Höhe frei eingeben, ein Seitenverhältnis festhalten oder ein übliches Format wählen */
import { useState } from "react";
import { FORMAT_GRUPPEN, mitVerhaeltnis, verhaeltnis, VERHAELTNISSE } from "@/pixel/formate";

export function FormatWahl({ w, h, setze, max }: { w: number; h: number; setze: (w: number, h: number) => void; max: number }) {
  const [fest, setFest] = useState("frei");
  const r = VERHAELTNISSE.find(v => v.id === fest)?.r ?? null;
  const aendern = (nw: number, nh: number, seite: "w" | "h") => { const [a, b] = mitVerhaeltnis(nw, nh, seite, r, max); setze(a, b); };
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap gap-3 items-end">
        <label className="flex flex-col gap-1">Breite
          <input className="input w-20" type="number" min={1} max={max} value={w} onChange={e => aendern(+e.target.value, h, "w")} /></label>
        <label className="flex flex-col gap-1">Höhe
          <input className="input w-20" type="number" min={1} max={max} value={h} onChange={e => aendern(w, +e.target.value, "h")} /></label>
        <label className="flex flex-col gap-1" title="beim Ändern von Breite oder Höhe zieht die andere Seite mit">Verhältnis
          <select className="input" value={fest} onChange={e => {
            const v = e.target.value; setFest(v);
            const nr = VERHAELTNISSE.find(x => x.id === v)?.r ?? null;
            if (nr) { const [a, b] = mitVerhaeltnis(w, h, "w", nr, max); setze(a, b); }
          }}>
            {VERHAELTNISSE.map(v => <option key={v.id} value={v.id}>{v.id === "frei" ? "frei" : `${v.id} halten`}</option>)}
          </select></label>
        <span className="text-xs text-muted pb-2">{verhaeltnis(w, h)}{Math.max(w, h) > 256 ? " · groß: eher Szene oder Hintergrund" : ""} · höchstens {max} je Seite</span>
      </div>
      {FORMAT_GRUPPEN.map(g => (
        <div key={g.titel} className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-muted w-36 shrink-0">{g.titel}</span>
          {g.formate.filter(f => f.w <= max && f.h <= max).map(f => (
            <button key={f.name} type="button" title={f.text} className={`chip ${w === f.w && h === f.h ? "chip-on" : ""}`}
              onClick={() => { setFest("frei"); setze(f.w, f.h); }}>{f.name}</button>
          ))}
        </div>
      ))}
    </div>
  );
}
