"use client";
/**
 * Pixel-Studio: Feld »Farben anpassen« (wie IrfanView). Liegt über der Leinwand, ohne sie zu verdecken; jede
 * Änderung ist sofort in Leinwand, Vorschau und Bilderreihe zu sehen. Gespeichert wird erst mit »Übernehmen«.
 */
import type { ReactNode } from "react";
import { istNeutral, NEUTRAL, type Korrektur } from "@/pixel/farbkorrektur";
import { tr } from "@/i18n";

const REGLER: { id: Exclude<keyof Korrektur, "graustufen" | "negativ">; label: string; min: number; max: number; schritt: number; titel: string }[] = [
  { id: "helligkeit", label: tr("Helligkeit"), min: -255, max: 255, schritt: 1, titel: tr("alle Kanäle heller oder dunkler") },
  { id: "kontrast", label: tr("Kontrast"), min: -100, max: 100, schritt: 1, titel: tr("Abstand der Farben zum Mittelgrau") },
  { id: "gamma", label: tr("Gamma"), min: 0.1, max: 5, schritt: 0.05, titel: tr("Mitteltöne heller (> 1) oder dunkler (< 1), Schwarz und Weiß bleiben") },
  { id: "saettigung", label: tr("Sättigung"), min: -100, max: 100, schritt: 1, titel: tr("−100 = grau, +100 = doppelt so kräftig") },
  { id: "farbton", label: tr("Farbton"), min: -180, max: 180, schritt: 1, titel: tr("dreht alle Farben im Farbkreis") },
  { id: "rot", label: tr("Rot"), min: -255, max: 255, schritt: 1, titel: tr("Farbbalance: Rot-Kanal") },
  { id: "gruen", label: tr("Grün"), min: -255, max: 255, schritt: 1, titel: tr("Farbbalance: Grün-Kanal") },
  { id: "blau", label: tr("Blau"), min: -255, max: 255, schritt: 1, titel: tr("Farbbalance: Blau-Kanal") },
];
const FARBE: Partial<Record<keyof Korrektur, string>> = { rot: "accent-red-500", gruen: "accent-green-500", blau: "accent-blue-500" };

export function FarbKorrekturFeld({ k, setze, vorher, setVorher, palette, uebernehmen, abbrechen }: {
  k: Korrektur; setze: (k: Korrektur) => void; vorher: boolean; setVorher: (v: boolean) => void;
  /** Vorschau der Palette: alt und neu */
  palette: { alt: string[]; neu: string[] };
  uebernehmen: () => void; abbrechen: () => void;
}) {
  const reihe = (farben: string[], titel: string): ReactNode => (
    <div className="flex items-center gap-1" title={titel}>
      <span className="text-[10px] text-muted w-8">{titel}</span>
      <span className="flex flex-1 h-3 rounded-sm overflow-hidden border border-line">{farben.map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</span>
    </div>
  );
  return (
    <div className="absolute top-2 right-2 w-80 max-h-[calc(100%-1rem)] overflow-y-auto card p-2 shadow-xl text-sm flex flex-col gap-1.5" role="dialog" aria-label={tr("Farben anpassen")}>
      <div className="flex items-center gap-1">
        <b className="flex-1">{tr("🎨 Farben anpassen")}</b>
        <button className="px-1 text-muted hover:text-fg" title={tr("abbrechen (Esc)")} onClick={abbrechen}>✕</button>
      </div>
      <p className="text-xs text-muted">{tr("Wirkt auf die Palette, also auf alle Ebenen und Bilder. Die Leinwand zeigt das Ergebnis sofort, gespeichert wird erst mit »Übernehmen«.")}</p>
      {REGLER.map(r => (
        <label key={r.id} className="grid grid-cols-[4.5rem_1fr_3.2rem_1rem] items-center gap-1" title={r.titel}>
          <span className="text-xs">{r.label}</span>
          <input type="range" min={r.min} max={r.max} step={r.schritt} value={k[r.id]} className={FARBE[r.id] ?? ""}
            onChange={e => setze({ ...k, [r.id]: +e.target.value })} onDoubleClick={() => setze({ ...k, [r.id]: NEUTRAL[r.id] })} />
          <input type="number" className="input py-0 px-1 text-xs" min={r.min} max={r.max} step={r.schritt} value={k[r.id]} aria-label={r.label}
            onChange={e => { const v = +e.target.value; if (Number.isFinite(v)) setze({ ...k, [r.id]: Math.max(r.min, Math.min(r.max, v)) }); }} />
          <button className="text-xs text-muted hover:text-fg disabled:opacity-30" disabled={k[r.id] === NEUTRAL[r.id]} title={tr("zurück auf neutral")} onClick={e => { e.preventDefault(); setze({ ...k, [r.id]: NEUTRAL[r.id] }); }}>↺</button>
        </label>
      ))}
      <div className="flex gap-3 text-xs">
        <label className="flex items-center gap-1"><input type="checkbox" checked={k.graustufen} onChange={e => setze({ ...k, graustufen: e.target.checked })} />{tr("Graustufen")}</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={k.negativ} onChange={e => setze({ ...k, negativ: e.target.checked })} />{tr("Negativ")}</label>
      </div>
      {reihe(palette.alt, "vorher")}
      {reihe(palette.neu, "nachher")}
      <div className="flex flex-wrap items-center gap-1 pt-1">
        <button className={`chip ${vorher ? "chip-on" : ""}`} title={tr("gedrückt halten: Original auf der Leinwand zeigen")}
          onPointerDown={() => setVorher(true)} onPointerUp={() => setVorher(false)} onPointerLeave={() => vorher && setVorher(false)}>{tr("👁 Vorher")}</button>
        <button className="chip" disabled={istNeutral(k)} onClick={() => setze(NEUTRAL)}>{tr("Alles zurücksetzen")}</button>
        <span className="flex-1" />
        <button className="btn-secondary py-1" onClick={abbrechen}>{tr("Abbrechen")}</button>
        <button className="btn-primary py-1" disabled={istNeutral(k)} onClick={uebernehmen}>{tr("Übernehmen")}</button>
      </div>
    </div>
  );
}
