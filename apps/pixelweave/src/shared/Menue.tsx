"use client";
/**
 * Menüleiste (zuerst im Pixel-Studio) wie in einem Malprogramm (Datei, Bearbeiten, Bild …) und einklappbare Felder
 * für die Seitenleiste. Ein offenes Menü wechselt beim Überfahren zum Nachbarn, Esc oder ein Klick daneben schließt.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { tr } from "@/i18n";

export type Eintrag =
  | { text: string; tun: () => void; taste?: string; aus?: boolean; an?: boolean; titel?: string }
  | { kopf: string }
  | "-";
export interface Menue { titel: string; eintraege: Eintrag[] }

export function Menueleiste({ menues }: { menues: Menue[] }) {
  const [offen, setOffen] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (offen === null) return;
    const zu = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOffen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOffen(null); };
    window.addEventListener("pointerdown", zu);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", zu); window.removeEventListener("keydown", esc); };
  }, [offen]);
  return (
    <div ref={ref} role="menubar" className="flex items-center">
      {menues.map((m, i) => (
        <div key={m.titel} className="relative">
          <button role="menuitem" aria-haspopup="menu" aria-expanded={offen === i}
            className={`px-2.5 py-1 rounded text-sm ${offen === i ? "bg-surface-hover" : "hover:bg-surface-hover"}`}
            onClick={() => setOffen(offen === i ? null : i)} onPointerEnter={() => { if (offen !== null) setOffen(i); }}>{m.titel}</button>
          {offen === i && (
            <div role="menu" className="absolute left-0 top-full z-50 mt-0.5 min-w-64 card p-1 shadow-xl flex flex-col max-h-[85vh] overflow-y-auto">
              {m.eintraege.map((e, k) => e === "-" ? <hr key={k} className="my-1 border-line" />
                : "kopf" in e ? <span key={k} className="px-2 pt-1.5 pb-0.5 text-[11px] uppercase tracking-wide text-muted">{e.kopf}</span>
                : (
                  <button key={k} role="menuitem" disabled={e.aus} title={e.titel}
                    className="flex items-center gap-2 px-2 py-1 rounded text-left text-sm hover:bg-surface-hover disabled:opacity-40 disabled:hover:bg-transparent"
                    onClick={() => { setOffen(null); e.tun(); }}>
                    <span className="w-4 text-center text-xs">{e.an ? "✓" : ""}</span>
                    <span className="flex-1 whitespace-nowrap">{e.text}</span>
                    {e.taste && <span className="text-xs text-muted pl-4">{e.taste.replace(/^Strg/, tr("Strg"))}</span>}
                  </button>
                ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** einklappbares Feld der Seitenleiste; `fuellen` lässt es den freien Platz nehmen (mit eigenem Rollbalken) */
export function Panel({ titel, aktionen, children, fuellen, start = true }: { titel: ReactNode; aktionen?: ReactNode; children: ReactNode; fuellen?: boolean; start?: boolean }) {
  const [offen, setOffen] = useState(start);
  return (
    <section className={`flex flex-col border-b border-line min-h-0 ${offen && fuellen ? "flex-1" : "shrink-0"}`}>
      <div className="flex items-center gap-1 px-2 py-1 bg-surface-hover/60 text-xs">
        <button className="flex-1 text-left font-bold flex items-center gap-1" aria-expanded={offen} onClick={() => setOffen(!offen)}>
          <span className="text-muted w-3">{offen ? "▾" : "▸"}</span>{titel}
        </button>
        {offen && aktionen}
      </div>
      {offen && <div className={`p-2 flex flex-col gap-2 min-h-0 ${fuellen ? "overflow-y-auto" : ""}`}>{children}</div>}
    </section>
  );
}
