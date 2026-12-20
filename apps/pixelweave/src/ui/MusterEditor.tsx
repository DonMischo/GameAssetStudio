"use client";
/**
 * Pixel-Studio: eigenes Muster (Textur für den Muster-Pinsel) im Raster zeichnen. Ein Klick schaltet ein
 * Feld weiter: leer → a (gewählte Farbe) → b (andere Farbe) → leer; Ziehen malt den Wert des ersten Felds.
 */
import { useState } from "react";
import { musterAusRaster, musterZuRaster, type Muster } from "@/pixel/muster";
import { Fenster } from "./Dialog";
import { tr } from "@/i18n";

const MAX = 16;

export function MusterEditor({ start, farbeA, farbeB, speichern, loeschen, schliessen }: {
  start: Muster | null; farbeA: string; farbeB: string;
  speichern: (m: Muster) => void; loeschen?: () => void; schliessen: () => void;
}) {
  const r0 = start ? musterZuRaster(start) : { werte: Array(64).fill(0), w: 8, h: 8 };
  const [name, setName] = useState(start?.name ?? tr("Mein Muster"));
  const [w, setW] = useState(r0.w);
  const [h, setH] = useState(r0.h);
  const [werte, setWerte] = useState<number[]>(r0.werte);
  const [malt, setMalt] = useState<number | null>(null);

  const groesse = (nw: number, nh: number) => {
    nw = Math.max(1, Math.min(MAX, nw)); nh = Math.max(1, Math.min(MAX, nh));
    setWerte(alt => Array.from({ length: nw * nh }, (_, i) => { const x = i % nw, y = Math.floor(i / nw); return x < w && y < h ? alt[y * w + x] : 0; }));
    setW(nw); setH(nh);
  };
  const setze = (i: number, v: number) => setWerte(alt => alt.map((x, k) => (k === i ? v : x)));
  const farbe = (v: number) => (v === 1 ? farbeA : v === 2 ? farbeB : "transparent");
  const zelle = Math.max(12, Math.min(28, Math.floor(320 / Math.max(w, h))));

  return (
    <Fenster titel={tr("🧩 Eigenes Muster")} schliessen={schliessen} breite="max-w-xl">
      <div className="flex flex-col gap-3 text-sm" onPointerUp={() => setMalt(null)} onPointerLeave={() => setMalt(null)}>
        <label className="flex items-center gap-2">{tr("Name")}{" "}<input className="input flex-1" value={name} onChange={e => setName(e.target.value)} /></label>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1">{tr("Breite")}{" "}<input type="number" className="input w-16" min={1} max={MAX} value={w} onChange={e => groesse(+e.target.value || 1, h)} /></label>
          <label className="flex items-center gap-1">{tr("Höhe")}{" "}<input type="number" className="input w-16" min={1} max={MAX} value={h} onChange={e => groesse(w, +e.target.value || 1)} /></label>
          <button className="chip" onClick={() => setWerte(werte.map(() => 0))}>{tr("leeren")}</button>
        </div>
        <p className="text-xs text-muted">{tr("Klick: leer → a (gewählte Farbe) → b (andere Farbe). Ziehen malt weiter. Das Muster liegt fest am Leinwandraster und kachelt nahtlos.")}</p>
        <div className="flex flex-wrap gap-4 items-start">
          <div role="grid" aria-label={tr("Muster-Raster")} className="grid select-none border border-line" style={{ gridTemplateColumns: `repeat(${w}, ${zelle}px)`, backgroundImage: "repeating-conic-gradient(#ccc 0 25%, #fff 0 50%)", backgroundSize: "12px 12px" }}>
            {werte.map((v, i) => (
              <button key={i} type="button" aria-label={tr("Feld {0}, {1}: {2}", (i % w) + 1, Math.floor(i / w) + 1, ".ab"[v])}
                className="border border-line/40 text-[10px] font-bold text-white/80"
                style={{ width: zelle, height: zelle, background: farbe(v) }}
                onPointerDown={e => { e.preventDefault(); const n = (v + 1) % 3; setze(i, n); setMalt(n); }}
                onPointerEnter={() => { if (malt !== null) setze(i, malt); }}>{v ? ".ab"[v] : ""}</button>
            ))}
          </div>
          <div className="flex flex-col gap-1 items-center">
            <span className="text-xs text-muted">{tr("Vorschau")}</span>
            <div className="grid border border-line" style={{ gridTemplateColumns: `repeat(${w * 3}, 6px)` }}>
              {Array.from({ length: w * 3 * h * 3 }, (_, i) => {
                const x = i % (w * 3), y = Math.floor(i / (w * 3));
                return <span key={i} style={{ width: 6, height: 6, background: farbe(werte[(y % h) * w + (x % w)]) }} />;
              })}
            </div>
          </div>
        </div>
        <div className="flex gap-2 justify-end">
          {loeschen && <button className="btn-danger mr-auto" onClick={loeschen}>{tr("🗑 Löschen")}</button>}
          <button className="btn-secondary" onClick={schliessen}>{tr("Abbrechen")}</button>
          <button className="btn-primary" disabled={!werte.some(Boolean)}
            onClick={() => speichern(musterAusRaster(start?.id ?? `eigen-${Date.now().toString(36)}`, name, werte, w, h))}>{tr("Speichern")}</button>
        </div>
      </div>
    </Fenster>
  );
}
