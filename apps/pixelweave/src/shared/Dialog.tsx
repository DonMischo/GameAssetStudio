"use client";
/**
 * Dialoge (zuerst im Pixel-Studio) statt prompt/confirm/alert. `Fenster` ist der Rahmen (abgedunkelter Hintergrund,
 * Escape schließt, Tasten gehen nicht an die Kürzel des Editors), `useDialog` liefert Fragen als Promise:
 *
 *   const dlg = useDialog();
 *   if (!(await dlg.bestaetigen("Ebene löschen?", "…"))) return;
 *   …
 *   return <>{…}{dlg.element}</>;
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { tr } from "@/i18n";

export function Fenster({ titel, children, schliessen, breite = "max-w-md" }: {
  titel: ReactNode; children: ReactNode; schliessen: () => void; breite?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // erstes Eingabefeld (sonst der erste Knopf) bekommt den Fokus
    const el = box.current?.querySelector<HTMLElement>("input:not([type=checkbox]):not([type=range]), select, textarea") ?? box.current?.querySelector<HTMLElement>("button[data-ok]");
    el?.focus();
    if (el instanceof HTMLInputElement) el.select();
  }, []);
  return (
    <div className="fixed inset-0 z-70 flex items-center justify-center bg-black/50 p-4" onPointerDown={e => { if (e.target === e.currentTarget) schliessen(); }}
      onKeyDown={e => { e.stopPropagation(); if (e.key === "Escape") schliessen(); }} onKeyUp={e => e.stopPropagation()}>
      <div ref={box} role="dialog" aria-modal="true" className={`card w-full ${breite} max-h-[92vh] overflow-y-auto p-4 flex flex-col gap-3 shadow-xl`}>
        <h2 className="font-bold">{titel}</h2>
        {children}
      </div>
    </div>
  );
}

export interface DialogFeld { id: string; label: string; wert: string | number; zahl?: boolean; min?: number; max?: number }
interface Anfrage {
  titel: string; text?: ReactNode; felder?: DialogFeld[]; ok?: string; abbrechen?: string | false; gefahr?: boolean;
  fertig: (werte: Record<string, string> | null) => void;
}

function Frage({ a }: { a: Anfrage }) {
  const [werte, setWerte] = useState<Record<string, string>>(() => Object.fromEntries((a.felder ?? []).map(f => [f.id, String(f.wert)])));
  const ok = () => a.fertig(werte);
  return (
    <Fenster titel={a.titel} schliessen={() => a.fertig(a.abbrechen === false ? {} : null)}>
      {a.text && <div className="text-sm whitespace-pre-line">{a.text}</div>}
      {a.felder?.length ? (
        <form className="flex flex-wrap gap-3" onSubmit={e => { e.preventDefault(); ok(); }}>
          {a.felder.map(f => (
            <label key={f.id} className={`flex flex-col gap-1 text-sm ${f.zahl ? "" : "flex-1 min-w-48"}`}>{f.label}
              <input className={`input ${f.zahl ? "w-24" : ""}`} type={f.zahl ? "number" : "text"} min={f.min} max={f.max} value={werte[f.id]}
                onChange={e => setWerte({ ...werte, [f.id]: e.target.value })} />
            </label>
          ))}
          <button type="submit" hidden />
        </form>
      ) : null}
      <div className="flex justify-end gap-2">
        {a.abbrechen !== false && <button className="btn-secondary" onClick={() => a.fertig(null)}>{a.abbrechen ?? tr("Abbrechen")}</button>}
        <button data-ok className={a.gefahr ? "btn-danger" : "btn-primary"} onClick={ok}>{a.ok ?? "OK"}</button>
      </div>
    </Fenster>
  );
}

const ganz = (s: string, min: number, max: number, sonst: number) => Math.max(min, Math.min(max, Math.round(+s) || sonst));

export function useDialog() {
  const [a, setA] = useState<Anfrage | null>(null);
  const frage = useCallback((o: Omit<Anfrage, "fertig">) => new Promise<Record<string, string> | null>(res => {
    setA({ ...o, fertig: w => { setA(null); res(w); } });
  }), []);
  const bestaetigen = useCallback((titel: string, text?: ReactNode, o: { ok?: string; gefahr?: boolean } = {}) =>
    frage({ titel, text, ...o }).then(r => r !== null), [frage]);
  const eingabe = useCallback((titel: string, label: string, wert = "", text?: ReactNode) =>
    frage({ titel, text, felder: [{ id: "v", label, wert }] }).then(r => (r ? r.v.trim() || null : null)), [frage]);
  const groesse = useCallback((titel: string, w: number, h: number, text?: ReactNode, max = 256) =>
    frage({ titel, text, felder: [{ id: "w", label: tr("Breite"), wert: w, zahl: true, min: 1, max }, { id: "h", label: tr("Höhe"), wert: h, zahl: true, min: 1, max }] })
      .then(r => (r ? [ganz(r.w, 1, max, w), ganz(r.h, 1, max, h)] as [number, number] : null)), [frage]);
  const hinweis = useCallback((titel: string, text?: ReactNode) => frage({ titel, text, abbrechen: false }).then(() => undefined), [frage]);
  return { element: a ? <Frage key={a.titel} a={a} /> : null, frage, bestaetigen, eingabe, groesse, hinweis };
}
