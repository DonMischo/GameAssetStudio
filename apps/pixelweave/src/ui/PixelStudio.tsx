"use client";
/** PixelWeave: library (own projects, examples, creatures, new, import) and editor. Projects are local files. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { projektDateiLesen, store, type ProjektKurz } from "@/shared/store";
import { ausDaten, MAX_SEITE, neuesProjekt, PALETTEN, zuDaten, type PixelDaten } from "@/pixel/dokument";
import { gifLesen, gifZuProjekt } from "@/pixel/gifLesen";
import { BEISPIELE } from "@/pixel/beispiele";
import { ERSTES_BILD_GROESSE, KREATUR_GRUPPEN, KREATUREN, kreaturBild, ladeKreaturProjekt } from "@/pixel/kreaturen";
import { SELTENHEIT_NAME, SELTENHEIT_ZEICHEN } from "@/shared/seltenheit";
import { vorschauPng } from "./leinwand";
import Editor from "./Editor";
import ImportDialog from "./ImportDialog";
import { FormatWahl } from "./FormatWahl";
import { useDialog } from "./Dialog";
import { AtlasFenster } from "./EngineExport";
import { tr, LANGS, getLang, setLang, isLang } from "@/i18n";
import { THEMES, getTheme, setTheme, isTheme } from "@/shared/thema";

type Offen = { id: number; name: string; daten: PixelDaten; fremd: boolean };

export default function PixelStudio({ action }: { action?: ReactNode }) {
  const [offen, setOffen] = useState<Offen | null>(null);
  if (offen) return (
    <Editor key={offen.id} id={offen.id} name={offen.name} daten={offen.daten} nurLesen={offen.fremd}
      zurueck={() => setOffen(null)}
      kopieren={async (name, daten) => {
        const neu = await store.anlegen({ name, daten, vorschau: vorschauPng(ausDaten(daten)) });
        setOffen({ id: neu.id, name: neu.name, daten: neu.daten, fremd: false });
      }} />
  );
  return <Bibliothek action={action} oeffne={setOffen} />;
}

function Bibliothek({ action, oeffne }: { action?: ReactNode; oeffne: (o: Offen) => void }) {
  const [eigene, setEigene] = useState<ProjektKurz[] | null>(null);
  const [fehler, setFehler] = useState("");
  const [neu, setNeu] = useState({ name: tr("Mein Sprite"), breite: 16, hoehe: 16, palette: PALETTEN[0].id });
  const [importDatei, setImportDatei] = useState<File | null>(null);
  const [gewaehlt, setGewaehlt] = useState<number[]>([]);
  const [atlasOffen, setAtlasOffen] = useState(false);
  const datei = useRef<HTMLInputElement>(null);
  const dlg = useDialog();
  // example previews need a canvas: build them in the browser only
  const [beispielBilder, setBeispielBilder] = useState<Record<string, string>>({});
  const [reiter, setReiter] = useState<"beispiele" | "kreaturen">("beispiele");
  const [thema, setThema] = useState(getTheme);
  useEffect(() => { setBeispielBilder(Object.fromEntries(BEISPIELE.map(b => [b.id, vorschauPng(b.bauen())]))); }, []);

  const laden = useCallback(() => {
    store.liste().then(setEigene).catch(e => { setEigene([]); setFehler(meldung(e)); });
  }, []);
  useEffect(laden, [laden]);

  async function anlegen(daten: PixelDaten, name: string) {
    setFehler("");
    try {
      const r = await store.anlegen({ name, daten, vorschau: vorschauPng(ausDaten(daten)) });
      oeffne({ id: r.id, name: r.name, daten: r.daten, fremd: false });
    } catch (e) { setFehler(meldung(e)); }
  }

  async function oeffnen(k: ProjektKurz) {
    try {
      const r = await store.laden(k.id);
      oeffne({ id: r.id, name: r.name, daten: r.daten, fremd: false });
    } catch (e) { setFehler(meldung(e)); }
  }

  async function importieren(f: File) {
    try {
      const name = f.name.replace(/\.[^.]+$/, "").slice(0, 80) || tr("Import");
      // animiertes GIF: alle Bilder samt Dauer
      if (f.type === "image/gif" || /\.gif$/i.test(f.name)) {
        const g = gifLesen(new Uint8Array(await f.arrayBuffer()));
        if (g.bilder.length > 1) return await anlegen(zuDaten(gifZuProjekt(g)), name);
      }
      if (/\.(json|pixelweave)$/i.test(f.name)) {
        const projekt = projektDateiLesen(await f.text());
        if (!projekt) throw new Error(tr("Das ist keine PixelWeave-Projektdatei."));
        return await anlegen(projekt.daten, projekt.name ?? name.replace(/\.ttpixel$/, ""));
      }
      // sonst: Dialog mit Raster, Größe, Hintergrund und Farben
      setImportDatei(f);
    } catch (e) { setFehler(meldung(e)); }
  }

  return (
    <div className="flex flex-col gap-5 p-4 sm:p-6 max-w-[var(--seite-breite)] mx-auto w-full">
      <header className="flex items-center gap-3">
        <div className="flex-1"><h1 className="text-2xl font-bold">{tr("👾 PixelWeave")}</h1>
          <p className="text-muted text-sm">{tr("Sprites, Figuren und Kacheln Pixel für Pixel zeichnen und animieren. Projekte liegen als Dateien auf deinem Rechner.")}</p></div>
        {action}
        <label className="text-xs text-muted flex items-center gap-2">{tr("Sprache")}
          <select className="input w-auto py-1" value={getLang()} onChange={e => { if (isLang(e.target.value)) setLang(e.target.value); }}>
            {LANGS.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="theme-pick text-xs text-muted flex items-center gap-2">{tr("Design")}
          <select className="input w-auto py-1" value={thema} onChange={e => { if (isTheme(e.target.value)) { setTheme(e.target.value); setThema(e.target.value); } }}>
            {THEMES.map(t => <option key={t.id} value={t.id}>{t.id === "ege" ? tr("EGE (hell)") : t.name}</option>)}
          </select>
        </label>
      </header>
      {fehler && <p className="text-bad text-sm">{fehler}</p>}

      <section className="card p-4 flex flex-col gap-3">
        <h2 className="font-bold">{tr("✨ Neues Projekt")}</h2>
        <div className="flex flex-wrap gap-3 items-end">
          <label className="flex flex-col gap-1 text-sm">{tr("Name")}<input className="input" value={neu.name} maxLength={80} onChange={e => setNeu({ ...neu, name: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-sm">{tr("Palette")}<select className="input" value={neu.palette} onChange={e => setNeu({ ...neu, palette: e.target.value })}>
              {PALETTEN.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <button className="btn-primary" onClick={() => anlegen(zuDaten(neuesProjekt(neu.breite, neu.hoehe, PALETTEN.find(p => p.id === neu.palette)!.farben)), neu.name.trim() || tr("Ohne Namen"))}>{tr("Anlegen")}</button>
        </div>
        <FormatWahl w={neu.breite} h={neu.hoehe} max={MAX_SEITE} setze={(breite, hoehe) => setNeu({ ...neu, breite, hoehe })} />
        <div className="flex flex-wrap gap-3 items-center text-sm border-t border-line pt-3">
          <button className="btn-secondary" onClick={() => datei.current?.click()}>{tr("🖼️ Bild oder Projektdatei importieren …")}</button>
          <span className="text-muted">{tr("Das Bild wird in Originalgröße gelesen. Im Dialog stellst du Raster (große quadratische Bilder: 4×4-Sprite-Sheet mit Tags je Zeile), Bildgröße, Hintergrund und Farbanzahl ein. Animierte GIFs werden direkt mit allen Bildern übernommen.")}</span>
          <input ref={datei} type="file" accept="image/png,image/gif,image/jpeg,image/webp,.json,.pixelweave" hidden onChange={e => { const f = e.target.files?.[0]; if (f) importieren(f); e.target.value = ""; }} />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2 items-center" role="tablist">
          <button role="tab" aria-selected={reiter === "beispiele"} className={reiter === "beispiele" ? "chip chip-on" : "chip"} onClick={() => setReiter("beispiele")}>{tr("🌟 Beispiele")}</button>
          <button role="tab" aria-selected={reiter === "kreaturen"} className={reiter === "kreaturen" ? "chip chip-on" : "chip"} onClick={() => setReiter("kreaturen")}>{tr("🐉 Kreaturen ({0})", KREATUREN.length)}</button>
        </div>
        {reiter === "beispiele" ? <>
          <p className="text-muted text-sm">{tr("Zum Ansehen und Abspielen; »Als Kopie bearbeiten« legt eins in deine Projekte, dann kannst du alles darin ändern.")}</p>
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
            {BEISPIELE.map((b, k) => (
              <button key={b.id} className="card p-2 flex gap-3 items-center text-left hover:border-line-active"
                onClick={() => oeffne({ id: -1 - k, name: b.name, daten: zuDaten(b.bauen()), fremd: true })}>
                <span className="w-20 h-20 shrink-0 rounded-lg flex items-center justify-center" style={SCHACH}>
                  {beispielBilder[b.id] && <img src={beispielBilder[b.id]} alt="" style={{ imageRendering: "pixelated", width: "88%", height: "88%", objectFit: "contain" }} />}
                </span>
                <span className="flex flex-col gap-0.5 min-w-0">
                  <span className="font-semibold text-sm">{b.name}</span>
                  <span className="text-xs text-muted">{b.text}</span>
                </span>
              </button>
            ))}
          </div>
        </> : <Kreaturen oeffnen={async (k, i) => {
          try { oeffne({ id: -1000 - i, name: k.name, daten: zuDaten(await ladeKreaturProjekt(k)), fremd: true }); }
          catch (e) { setFehler(meldung(e)); }
        }} />}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-bold">{tr("📁 Meine Projekte")}</h2>
          {eigene && eigene.length > 0 && <>
            <span className="text-xs text-muted">{tr("Mit dem Häkchen wählen, dann als ein Atlas für eine Spiel-Engine packen:")}</span>
            <button className="btn-secondary py-1" disabled={!gewaehlt.length} onClick={() => setAtlasOffen(true)}>{tr("🎮 Atlas packen ({0})", gewaehlt.length)}</button>
          </>}
        </div>
        {eigene === null ? <p className="text-muted text-sm">{tr("Lade …")}</p>
          : eigene.length === 0 ? <p className="text-muted text-sm">{tr("Noch keine Projekte. Leg oben eins an!")}</p>
          : <Raster liste={eigene} oeffnen={oeffnen} gewaehlt={gewaehlt} waehle={id => setGewaehlt(g => g.includes(id) ? g.filter(x => x !== id) : [...g, id])} loeschen={async k => {
              if (!(await dlg.bestaetigen(tr("»{0}« löschen?", k.name), tr("Das Projekt ist danach weg."), { ok: tr("Löschen"), gefahr: true }))) return;
              await store.loeschen(k.id).catch(e => setFehler(meldung(e)));
              laden();
            }} />}
      </section>

      {dlg.element}
      {atlasOffen && <AtlasFenster ids={gewaehlt} schliessen={() => setAtlasOffen(false)} />}
      {importDatei && <ImportDialog datei={importDatei} schliessen={() => setImportDatei(null)}
        fertig={(q, name) => { setImportDatei(null); anlegen(zuDaten(q), name); }} />}
    </div>
  );
}

function Raster({ liste, oeffnen, loeschen, gewaehlt, waehle }: {
  liste: ProjektKurz[]; oeffnen: (k: ProjektKurz) => void; loeschen?: (k: ProjektKurz) => void;
  gewaehlt?: number[]; waehle?: (id: number) => void;
}) {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
      {liste.map(k => (
        <div key={k.id} className="card p-2 flex flex-col gap-1 hover:border-line-active">
          <button onClick={() => oeffnen(k)} className="aspect-square rounded-lg flex items-center justify-center overflow-hidden" style={SCHACH}>
            {k.vorschau
              ? <img src={k.vorschau} alt="" className="max-w-full max-h-full" style={{ imageRendering: "pixelated", width: "88%", height: "88%", objectFit: "contain" }} />
              : <span className="text-3xl">👾</span>}
          </button>
          <div className="flex items-center gap-1">
            <button onClick={() => oeffnen(k)} className="flex-1 min-w-0 text-left">
              <div className="font-semibold text-sm truncate">{k.name}</div>
              <div className="text-xs text-muted">{k.breite}×{k.hoehe}{k.bilder > 1 ? tr(" · {0} Bilder", k.bilder) : ""}</div>
            </button>
            {waehle && <input type="checkbox" aria-label={tr("für den Atlas wählen")} title={tr("für den Atlas wählen")} checked={!!gewaehlt?.includes(k.id)} onChange={() => waehle(k.id)} />}
            {loeschen && <button title={tr("Löschen")} className="text-muted hover:text-bad px-1" onClick={() => loeschen(k)}>🗑</button>}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Fabelwesen-Bögen (je 16 Bilder, vier Tags), nach Lebensraum gefiltert */
function Kreaturen({ oeffnen }: { oeffnen: (k: (typeof KREATUREN)[number], i: number) => void }) {
  const [gruppe, setGruppe] = useState<string>("alle");
  const liste = KREATUREN.map((k, i) => ({ k, i })).filter(({ k }) => gruppe === "alle" || (gruppe === "andere" ? !k.gruppe : k.gruppe === gruppe));
  return <>
    <p className="text-muted text-sm">{tr("Animierte Fabelwesen, je 16 Bilder mit den Tags »ruhig«, »bewegen«, »aktion« und »ausruhen«. Sie laufen auch in der Ruhe-Safari. »Als Kopie bearbeiten« legt eins in deine Projekte.")}</p>
    <div className="flex flex-wrap gap-1">
      {[["alle", tr("Alle")], ...Object.entries(KREATUR_GRUPPEN), ["andere", tr("Weitere")]].map(([id, name]) => (
        <button key={id} className={gruppe === id ? "chip chip-on" : "chip"} onClick={() => setGruppe(id)}>{name}</button>
      ))}
    </div>
    <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))" }}>
      {liste.map(({ k, i }) => (
        <button key={k.id} className="card p-2 flex flex-col gap-1 items-center text-center hover:border-line-active" title={k.info} onClick={() => oeffnen(k, i)}>
          <span className="w-20 h-20 rounded-lg" style={SCHACH}>
            {/* erstes Bild des Bogens (oben links) */}
            <span className="block w-full h-full" role="img" aria-label={k.name}
              style={{ backgroundImage: `url(${kreaturBild(k.id)})`, backgroundSize: ERSTES_BILD_GROESSE, imageRendering: "pixelated" }} />
          </span>
          <span className="font-semibold text-xs">{k.name}</span>
          <span className="text-[11px] text-muted">{SELTENHEIT_ZEICHEN[k.seltenheit]} {SELTENHEIT_NAME[k.seltenheit]}</span>
        </button>
      ))}
    </div>
  </>;
}

/** Schachbrett für durchsichtige Pixel */
export const SCHACH = { background: "repeating-conic-gradient(#c8c8c8 0% 25%, #f0f0f0 0% 50%) 50% / 16px 16px" };

export function meldung(e: unknown) {
  const t = e instanceof Error ? e.message : String(e);
  try { const d = JSON.parse(t).detail; if (typeof d === "string") return d; } catch { /* kein JSON */ }
  return t || tr("Fehler");
}
