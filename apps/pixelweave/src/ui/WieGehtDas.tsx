"use client";
/**
 * Pixel-Studio: kurze, animierte »Wie geht das?«-Demos für die kniffligen Werkzeuge (Gelenke, Auswahl + Bewegung,
 * Transformieren …). Die Bilder rechnet lib/pixel/demos.ts mit denselben Funktionen wie das Studio; hier läuft nur der Player:
 * Schritte links, Bild rechts, Abspielen/Pause, Neustart, Schieber. Ein Klick auf einen Schritt springt zu seiner Stelle.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { DEMO_LISTE, demoBauen } from "@/pixel/demos";
import { Fenster } from "./Dialog";
import { tr } from "@/i18n";

const hexRgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export function WieGehtDas({ start, schliessen }: { start: string; schliessen: () => void }) {
  const [id, setId] = useState(DEMO_LISTE.some(d => d.id === start) ? start : DEMO_LISTE[0].id);
  const demo = useMemo(() => demoBauen(id), [id]);
  const [i, setI] = useState(0);
  const [spielt, setSpielt] = useState(() => typeof window === "undefined" || !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const leinwand = useRef<HTMLCanvasElement>(null);

  // Demo gewechselt: von vorn
  useEffect(() => { setI(0); }, [id]);

  // abspielen: jedes Bild bleibt seine Zeit stehen, am Ende geht es von vorn los
  useEffect(() => {
    if (!spielt || !demo) return;
    const t = setTimeout(() => setI(k => (k + 1) % demo.bilder.length), demo.bilder[Math.min(i, demo.bilder.length - 1)].ms);
    return () => clearTimeout(t);
  }, [spielt, i, demo]);

  // zeichnen
  useEffect(() => {
    const c = leinwand.current;
    if (!c || !demo) return;
    const b = demo.bilder[Math.min(i, demo.bilder.length - 1)], g = c.getContext("2d");
    if (!g) return;
    const img = g.createImageData(demo.w, demo.h), pal = demo.palette.map(hexRgb);
    for (let k = 0; k < b.zelle.length; k++) {
      const v = b.zelle[k];
      if (!v) { img.data.set([228, 228, 232, 255], k * 4); continue; }
      img.data.set([...pal[v - 1], 255], k * 4);
    }
    g.putImageData(img, 0, 0);
  }, [i, demo]);

  if (!demo) return null;
  const b = demo.bilder[Math.min(i, demo.bilder.length - 1)];
  const S = Math.max(4, Math.floor(340 / Math.max(demo.w, demo.h)));
  const springen = (s: number) => { const k = demo.bilder.findIndex(x => x.schritt === s); if (k >= 0) { setI(k); setSpielt(true); } };

  return (
    <Fenster titel={tr("🎬 Wie geht das? – kurz zum Zuschauen")} breite="max-w-[min(96vw,56rem)]" schliessen={schliessen}>
      <div className="flex flex-wrap gap-1" role="tablist">
        {DEMO_LISTE.map(d => (
          <button key={d.id} role="tab" aria-selected={d.id === id} className={`chip py-0 ${d.id === id ? "chip-on" : ""}`} onClick={() => setId(d.id)}>{d.icon} {d.titel}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 items-start">
        <div className="flex flex-col gap-2 items-center">
          <div className="relative rounded border border-line overflow-hidden" style={{ width: demo.w * S, height: demo.h * S }}>
            <canvas ref={leinwand} width={demo.w} height={demo.h} aria-label={tr("Demo: {0}", demo.titel)} style={{ width: demo.w * S, height: demo.h * S, imageRendering: "pixelated", display: "block" }} />
            <svg className="absolute inset-0 pointer-events-none" width={demo.w * S} height={demo.h * S} viewBox={`0 0 ${demo.w} ${demo.h}`} aria-hidden>
              {b.rahmen && <rect x={b.rahmen.x} y={b.rahmen.y} width={b.rahmen.w} height={b.rahmen.h} fill="none" stroke="#111827" strokeWidth={1.5} strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />}
              {b.linien?.map((l, k) => <line key={k} x1={l[0]} y1={l[1]} x2={l[2]} y2={l[3]} stroke="#111827" strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
              {b.punkte?.map((p, k) => <circle key={k} cx={p.x} cy={p.y} r={0.9} fill={p.farbe} stroke="#111827" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
            </svg>
          </div>
          {b.leiste && (
            <div className="flex gap-1" aria-label={tr("Zeitleiste")}>
              {Array.from({ length: b.leiste.n }, (_, k) => (
                <span key={k} className={`w-5 h-6 rounded border text-[10px] flex items-center justify-center ${k >= b.leiste!.von && k <= b.leiste!.bis ? "bg-accent text-accent-fg border-accent" : "bg-surface border-line text-muted"}`}>{k + 1}</span>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2 w-full" style={{ maxWidth: demo.w * S }}>
            <button className="chip py-0" onClick={() => setSpielt(s => !s)} aria-label={spielt ? tr("Pause") : tr("Abspielen")} title={spielt ? tr("Pause") : tr("Abspielen")}>{spielt ? "⏸" : "▶"}</button>
            <button className="chip py-0" onClick={() => { setI(0); setSpielt(true); }} aria-label={tr("Von vorn")} title={tr("Von vorn")}>⏮</button>
            <input type="range" className="flex-1" min={0} max={demo.bilder.length - 1} value={i} aria-label={tr("Stelle im Film")}
              onChange={e => { setSpielt(false); setI(+e.target.value); }} />
          </div>
        </div>
        <div className="flex-1 min-w-60 flex flex-col gap-3 text-sm">
          <p>{demo.kurz}</p>
          <ol className="flex flex-col gap-1">
            {demo.schritte.map((t, s) => (
              <li key={s}>
                <button className={`text-left w-full rounded px-2 py-1 flex gap-2 ${s === b.schritt ? "bg-accent/15 ring-1 ring-accent font-semibold" : "hover:bg-surface-hover"}`} onClick={() => springen(s)}
                  aria-current={s === b.schritt ? "step" : undefined}>
                  <span className="shrink-0 w-5 h-5 rounded-full bg-accent text-accent-fg text-xs flex items-center justify-center">{s + 1}</span>
                  <span>{t}</span>
                </button>
              </li>
            ))}
          </ol>
          <p className="text-muted">📍 {demo.wo}</p>
          {demo.tipp && <p className="text-muted">💡 {demo.tipp}</p>}
        </div>
      </div>
      <div className="flex justify-end"><button className="btn-primary" data-ok onClick={schliessen}>{tr("Schließen")}</button></div>
    </Fenster>
  );
}

/** Knopf »🎬 Zeig mir« neben einem kniffligen Werkzeug: öffnet die Demo `id` */
export function DemoKnopf({ id, text = tr("🎬 Zeig mir") }: { id: string; text?: string }) {
  const [offen, setOffen] = useState(false);
  return (
    <>
      <button type="button" className="chip py-0" title={tr("Kurze Animation: so geht es Schritt für Schritt")} onClick={() => setOffen(true)}>{text}</button>
      {offen && <WieGehtDas start={id} schliessen={() => setOffen(false)} />}
    </>
  );
}
