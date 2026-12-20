"use client";
/**
 * Pixel-Studio: Werkzeugkasten wie in GIMP. Verwandte Werkzeuge liegen in Gruppen; der Knopf einer Gruppe zeigt
 * immer sein festes erstes Werkzeug (das Symbol wechselt nie, das aktive Werkzeug ist nur hervorgehoben), die übrigen
 * öffnet das Dreieck, ein Rechtsklick oder langes Drücken (Tablet). Alle Symbole kommen aus Symbole.tsx. Darunter
 * die Malhilfen (Symmetrie, Dither) und die beiden Farben. Der Kasten steht links als Leiste oder schwebt als
 * verschiebbares Fenster über der Leinwand. Esc wechselt zum Standardwerkzeug (anfangs die Hand zum Verschieben
 * der Ansicht); Strg+Klick auf ein Werkzeug macht es zum Standard.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PixelSymbol } from "./Symbole";
import { tr } from "@/i18n";

export type Werkzeug = "hand" | "vieleck" | "koerper" | "stift" | "radierer" | "abtoenen" | "fuellen" | "linie" | "rechteck" | "ellipse" | "pipette" | "auswahl" | "lasso" | "zauberstab" | "verschieben" | "drehen" | "verformen" | "spiegeln" | "transformieren" | "box" | "vektor";

export const WERKZEUGE: { id: Werkzeug; icon: ReactNode; label: string; taste: string }[] = [
  { id: "hand", icon: <PixelSymbol id="hand" />, label: tr("Hand (Ansicht verschieben)"), taste: "N" },
  { id: "stift", icon: <PixelSymbol id="stift" />, label: tr("Stift"), taste: "B" },
  { id: "radierer", icon: <PixelSymbol id="radierer" />, label: tr("Radierer"), taste: "E" },
  { id: "abtoenen", icon: <PixelSymbol id="abtoenen" />, label: tr("Abtönen"), taste: "U" },
  { id: "fuellen", icon: <PixelSymbol id="fuellen" />, label: tr("Füllen"), taste: "G" },
  { id: "linie", icon: <PixelSymbol id="linie" />, label: tr("Linie"), taste: "L" },
  { id: "rechteck", icon: <PixelSymbol id="rechteck" />, label: tr("Rechteck"), taste: "R" },
  { id: "ellipse", icon: <PixelSymbol id="ellipse" />, label: tr("Ellipse"), taste: "O" },
  { id: "vieleck", icon: <PixelSymbol id="vieleck" />, label: tr("Formen (Stern, Vieleck, Herz …)"), taste: "P" },
  { id: "koerper", icon: <PixelSymbol id="koerper" />, label: tr("3D-Körper (Würfel, Kugel …)"), taste: "K" },
  { id: "vektor", icon: <PixelSymbol id="vektor" />, label: tr("Formen-Feder (Vektor)"), taste: "F" },
  { id: "pipette", icon: <PixelSymbol id="pipette" />, label: tr("Pipette"), taste: "I" },
  { id: "auswahl", icon: <PixelSymbol id="auswahl" />, label: tr("Auswahl"), taste: "M" },
  { id: "lasso", icon: <PixelSymbol id="lasso" />, label: tr("Lasso"), taste: "Q" },
  { id: "zauberstab", icon: <PixelSymbol id="zauberstab" />, label: tr("Zauberstab"), taste: "W" },
  { id: "verschieben", icon: <PixelSymbol id="verschieben" />, label: tr("Verschieben"), taste: "V" },
  { id: "drehen", icon: <PixelSymbol id="drehen" />, label: tr("Drehen"), taste: "T" },
  { id: "verformen", icon: <PixelSymbol id="verformen" />, label: tr("Verformen"), taste: "D" },
  { id: "spiegeln", icon: <PixelSymbol id="spiegeln" />, label: tr("Spiegeln"), taste: "S" },
  { id: "transformieren", icon: <PixelSymbol id="transformieren" />, label: tr("Transformieren (Skalieren, 90°-Drehen, Spiegeln)"), taste: "X" },
  { id: "box", icon: <PixelSymbol id="box" />, label: tr("Hitbox und Anker"), taste: "H" },
];

export const GRUPPEN: { id: string; label: string; werkzeuge: Werkzeug[] }[] = [
  { id: "hand", label: tr("Ansicht"), werkzeuge: ["hand"] },
  { id: "auswahl", label: tr("Auswählen"), werkzeuge: ["auswahl", "lasso", "zauberstab"] },
  { id: "trafo", label: tr("Verschieben und Umformen"), werkzeuge: ["verschieben", "drehen", "verformen", "spiegeln", "transformieren"] },
  { id: "malen", label: tr("Malen"), werkzeuge: ["stift", "abtoenen"] },
  { id: "radierer", label: tr("Radieren"), werkzeuge: ["radierer"] },
  { id: "fuellen", label: tr("Füllen"), werkzeuge: ["fuellen"] },
  { id: "formen", label: tr("Formen"), werkzeuge: ["linie", "rechteck", "ellipse", "vieleck", "koerper"] },
  { id: "vektor", label: tr("Vektor-Formen"), werkzeuge: ["vektor"] },
  { id: "pipette", label: tr("Farbe aufnehmen"), werkzeuge: ["pipette"] },
  { id: "spiel", label: tr("Für Spiele"), werkzeuge: ["box"] },
];

export const werkzeugInfo = (w: Werkzeug) => WERKZEUGE.find(x => x.id === w)!;
export const gruppeVon = (w: Werkzeug) => GRUPPEN.find(g => g.werkzeuge.includes(w))!;

export interface Malhilfen { spiegelX: boolean; spiegelY: boolean; dither: boolean }

const MERK = "hp_pixel_werkzeugkasten";
type Lage = { schwebend: boolean; x: number; y: number };
export function lageLesen(): Lage {
  try { const o = JSON.parse(localStorage.getItem(MERK) ?? ""); if (typeof o?.x === "number") return { schwebend: !!o.schwebend, x: o.x, y: o.y }; } catch { /* Standard */ }
  return { schwebend: false, x: 12, y: 12 };
}
export function lageMerken(l: Lage) { try { localStorage.setItem(MERK, JSON.stringify(l)); } catch { /* nur für jetzt */ } }

const STANDARD = "hp_pixel_standardwerkzeug";
export function standardLesen(): Werkzeug {
  try { const w = localStorage.getItem(STANDARD); if (WERKZEUGE.some(x => x.id === w)) return w as Werkzeug; } catch { /* Standard */ }
  return "hand";
}
export function standardMerken(w: Werkzeug) { try { localStorage.setItem(STANDARD, w); } catch { /* nur für jetzt */ } }

export function Werkzeugkasten({ wz, setWz, standard, setStandard, hilfen, setHilfen, lage, setLage, farben }: {
  wz: Werkzeug; setWz: (w: Werkzeug) => void; standard: Werkzeug; setStandard: (w: Werkzeug) => void; hilfen: Malhilfen; setHilfen: (h: Malhilfen) => void;
  lage: Lage; setLage: (l: Lage) => void; farben: ReactNode;
}) {
  const [offen, setOffen] = useState<{ gruppe: string; x: number; y: number } | null>(null);
  const lang = useRef<{ t: number; ausgeloest: boolean } | null>(null);
  const kasten = useRef<HTMLDivElement>(null);
  const ziehen = useRef<{ dx: number; dy: number } | null>(null);
  const s = lage.schwebend;

  useEffect(() => {
    if (!offen) return;
    const zu = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element).closest?.("[data-flyout]")) setOffen(null); };
    window.addEventListener("pointerdown", zu, true);
    window.addEventListener("keydown", zu, true);
    return () => { window.removeEventListener("pointerdown", zu, true); window.removeEventListener("keydown", zu, true); };
  }, [offen]);

  const oeffne = (gruppe: string, el: Element) => { const r = el.getBoundingClientRect(); setOffen({ gruppe, x: r.right + 4, y: r.top }); };

  const knopf = (g: typeof GRUPPEN[number]) => {
    // fest: Symbol und Wirkung des Knopfs hängen nicht davon ab, was zuletzt gewählt war
    const w = g.werkzeuge[0];
    const i = werkzeugInfo(w), mehr = g.werkzeuge.length > 1, aktiv = g.werkzeuge.includes(wz);
    return (
      <div key={g.id} className="relative">
        <button title={`${i.label} (${i.taste})${w === standard ? tr(" · Standard (Esc)") : tr(" · Strg+Klick: als Standard für Esc")}${mehr ? tr(" · {0}: Dreieck, Rechtsklick oder lange drücken für die anderen", g.label) : ""}`}
          aria-label={i.label} aria-pressed={aktiv}
          onClick={e => { if (lang.current?.ausgeloest) { e.preventDefault(); return; } if (e.ctrlKey || e.metaKey) setStandard(w); setWz(w); }}
          onContextMenu={e => { e.preventDefault(); if (mehr) oeffne(g.id, e.currentTarget); }}
          onPointerDown={e => {
            if (!mehr) return;
            const el = e.currentTarget;
            lang.current = { ausgeloest: false, t: window.setTimeout(() => { if (lang.current) lang.current.ausgeloest = true; oeffne(g.id, el); }, 450) };
          }}
          onPointerUp={() => { if (lang.current) window.clearTimeout(lang.current.t); window.setTimeout(() => { lang.current = null; }, 0); }}
          onPointerLeave={() => { if (lang.current && !lang.current.ausgeloest) { window.clearTimeout(lang.current.t); lang.current = null; } }}
          className={`w-9 h-8 shrink-0 rounded-md text-lg flex items-center justify-center ${aktiv ? "bg-accent text-accent-fg" : "hover:bg-surface-hover"}`}>{i.icon}</button>
        {g.werkzeuge.includes(standard) && <span className="absolute left-0.5 top-0.5 w-1.5 h-1.5 rounded-full bg-amber-400 pointer-events-none" title={tr("Standardwerkzeug (Esc)")} />}
        {mehr && <button aria-label={tr("{0}: weitere Werkzeuge", g.label)} title={`${g.label}: ${g.werkzeuge.map(x => werkzeugInfo(x).label).join(", ")}`}
          onClick={e => oeffne(g.id, e.currentTarget.parentElement!)}
          className="absolute right-0 bottom-0 w-3.5 h-3.5 flex items-end justify-end p-px">
          <span className={`w-0 h-0 border-l-[5px] border-l-transparent border-b-[5px] ${aktiv ? "border-b-accent-fg" : "border-b-muted"}`} />
        </button>}
      </div>
    );
  };

  const hilfe = (an: boolean, setze: () => void, icon: string, titel: string) => (
    <button title={titel} aria-label={titel} aria-pressed={an} onClick={setze}
      className={`w-9 h-7 rounded-md text-base flex items-center justify-center ${an ? "bg-accent/20 ring-1 ring-accent" : "hover:bg-surface-hover text-muted"}`}><PixelSymbol id={icon} /></button>
  );

  const flyout = offen && GRUPPEN.find(g => g.id === offen.gruppe);
  const inhalt = <>
    <div className={s ? "grid grid-cols-2 gap-0.5" : "flex flex-col items-center gap-0.5"}>{GRUPPEN.map(knopf)}</div>
    <span className={`bg-line ${s ? "h-px w-full my-1" : "h-px w-8 my-1 shrink-0"}`} />
    <div className={s ? "grid grid-cols-2 gap-0.5" : "flex flex-col items-center gap-0.5"} role="group" aria-label={tr("Malhilfen")}>
      {hilfe(hilfen.spiegelX, () => setHilfen({ ...hilfen, spiegelX: !hilfen.spiegelX }), "hilfe:spiegelX", tr("Symmetrie links/rechts: jeder Strich wird gespiegelt"))}
      {hilfe(hilfen.spiegelY, () => setHilfen({ ...hilfen, spiegelY: !hilfen.spiegelY }), "hilfe:spiegelY", tr("Symmetrie oben/unten: jeder Strich wird gespiegelt"))}
      {hilfe(hilfen.dither, () => setHilfen({ ...hilfen, dither: !hilfen.dither }), "hilfe:dither", tr("Dither: nur jedes zweite Pixel (Schachbrett) – für Verläufe"))}
    </div>
    <span className={`bg-line ${s ? "h-px w-full my-1" : "h-px w-8 my-1 shrink-0"}`} />
    <div className="flex flex-col items-center gap-0.5">{farben}</div>
  </>;

  const menue = flyout && (
    <div data-flyout role="menu" aria-label={flyout.label} className="fixed z-[75] card p-1 shadow-xl min-w-44" style={{ left: offen.x, top: offen.y }}>
      <p className="px-2 py-0.5 text-[11px] uppercase tracking-wide text-muted">{flyout.label}</p>
      {flyout.werkzeuge.map(x => { const i = werkzeugInfo(x); return (
        <button key={x} role="menuitemradio" aria-checked={wz === x} title={tr("Strg+Klick: als Standard für Esc")} onClick={e => { if (e.ctrlKey || e.metaKey) setStandard(x); setWz(x); setOffen(null); }}
          className={`w-full flex items-center gap-2 px-2 py-1 rounded text-sm text-left ${wz === x ? "bg-accent text-accent-fg" : "hover:bg-surface-hover"}`}>
          <span className="w-5 text-center">{i.icon}</span><span className="flex-1">{i.label}{x === standard && <span className="ml-1 text-amber-500" title={tr("Standard (Esc)")}>●</span>}</span><span className="text-xs opacity-70">{i.taste}</span>
        </button>); })}
    </div>
  );

  if (!s) return (
    <nav aria-label={tr("Werkzeuge")} className="w-12 shrink-0 border-r border-line bg-surface flex flex-col items-center gap-0.5 py-1 overflow-y-auto">
      {inhalt}
      <button className="mt-1 text-xs text-muted hover:text-fg shrink-0" title={tr("Werkzeugkasten als schwebendes Fenster über die Leinwand legen")} onClick={() => setLage({ ...lage, schwebend: true })}>⧉</button>
      {menue}
    </nav>
  );

  // schwebend: an der Titelzeile verschieben, im Bereich der Leinwand gehalten
  const halten = (x: number, y: number) => {
    const el = kasten.current, eltern = el?.offsetParent as HTMLElement | null;
    if (!el || !eltern) return { x, y };
    return { x: Math.max(0, Math.min(eltern.clientWidth - el.offsetWidth, x)), y: Math.max(0, Math.min(eltern.clientHeight - el.offsetHeight, y)) };
  };
  return (
    <nav ref={kasten} aria-label={tr("Werkzeuge")} className="absolute z-20 card shadow-xl p-1 flex flex-col items-center w-[5.6rem] max-h-full overflow-y-auto"
      style={{ left: lage.x, top: lage.y }}>
      <div className="w-full flex items-center gap-1 mb-1 px-0.5 cursor-move touch-none select-none text-[11px] text-muted" title={tr("ziehen zum Verschieben")}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); ziehen.current = { dx: e.clientX - lage.x, dy: e.clientY - lage.y }; }}
        onPointerMove={e => { if (ziehen.current) setLage({ ...lage, ...halten(e.clientX - ziehen.current.dx, e.clientY - ziehen.current.dy) }); }}
        onPointerUp={() => { ziehen.current = null; }}>
        <span className="flex-1">{tr("⠿ Werkzeuge")}</span>
        <button className="hover:text-fg" title={tr("wieder als Leiste links andocken")} onPointerDown={e => e.stopPropagation()} onClick={() => setLage({ ...lage, schwebend: false })}>⇤</button>
      </div>
      {inhalt}
      {menue}
    </nav>
  );
}
