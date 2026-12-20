"use client";
/**
 * Pixel-Studio: Kachelkarte malen. Links die Kacheln (jedes Bild des Projekts) und die Gelände (Tags mit 16
 * Randkacheln), rechts die Karte. Gelände sucht sich je Feld die passende Randkachel selbst aus.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { MAX_BILDER, MAX_SEITE, neuesProjekt, zusammensetzenIndex, type Projekt } from "@/pixel/dokument";
import { AUTO_BILDER, feldBild, fuelleKarte, gelaendeTags, karteGroesse, lageDrehen, lageSpiegeln, MAX_KARTE, neueKarte, setzeFeld, type Pinsel } from "@/pixel/karte";
import { drehen90, spiegelnH } from "@/pixel/werkzeuge";
import { bildCanvas, dateiname, herunterladen } from "./leinwand";
import { Fenster } from "./Dialog";
import { SCHACH } from "./PixelStudio";
import { tr } from "@/i18n";

type Wz = "malen" | "leeren" | "fuellen";
/** größte Seite der Karten-Leinwand in Bildschirmpixeln */
const MAX_ANZEIGE = 4096;

/** ein Kachelbild in seiner Lage (gespiegelt, gedreht) zeichnen */
function kachelZeichnen(ctx: CanvasRenderingContext2D, bild: CanvasImageSource, x: number, y: number, w: number, h: number, d: number) {
  if (!d) return ctx.drawImage(bild, x, y, w, h);
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((d & 3) * Math.PI / 2);
  if (d & 4) ctx.scale(-1, 1);
  ctx.drawImage(bild, -w / 2, -h / 2, w, h);
  ctx.restore();
}

export function KartenFenster({ p, ver, bild, name, nurLesen, merke, neu, neuesProjekt: anlegen, schliessen }: {
  p: Projekt; ver: number; bild: number; name: string; nurLesen: boolean; merke: () => void; neu: () => void;
  neuesProjekt: (name: string, q: Projekt) => void; schliessen: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [wz, setWz] = useState<Wz>("malen");
  const [pinsel, setPinsel] = useState<Pinsel>({ bild });
  const [gitter, setGitter] = useState(true);
  const [hover, setHover] = useState(-1);
  // Lage, in der die nächste Kachel gesetzt wird
  const [lage, setLage] = useState(0);
  const [zeit, setZeit] = useState(0);
  // läuft ein Strich? dazu das zuletzt gesetzte Feld (jedes Feld nur einmal je Bewegung)
  const zug = useRef(false), letztes = useRef(-1);
  const k = p.karte, tw = p.breite, th = p.hoehe;
  const gelaende = gelaendeTags(p);
  const zooms = [1, 2, 3, 4, 6, 8].filter(z => !k || Math.max(k.w * tw, k.h * th) * z <= MAX_ANZEIGE);
  const [zoomWahl, setZoom] = useState(Math.max(1, Math.min(4, Math.floor(48 / Math.max(tw, th)))));
  const zoom = zooms.includes(zoomWahl) ? zoomWahl : zooms[zooms.length - 1] ?? 1;
  const quadratisch = tw === th;
  const animationen = p.tags.filter(t => t.bis > t.von && t.bis - t.von + 1 !== AUTO_BILDER && t.bis < p.bilder.length);
  const bewegt = !!k?.gelaende.some(g => g?.startsWith("~"));
  useEffect(() => {
    if (!bewegt) return;
    const start = Date.now(), t = setInterval(() => setZeit(Date.now() - start), 60);
    return () => clearInterval(t);
  }, [bewegt]);
  // Kachelbilder einmal je Änderung
  const kacheln = useMemo(() => p.bilder.map((_, i) => bildCanvas(p, i)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ver zeigt Änderungen am Projekt an
    [p, ver]);

  useEffect(() => {
    const c = ref.current, ctx = c?.getContext("2d");
    if (!c || !ctx || !k) return;
    c.width = k.w * tw * zoom; c.height = k.h * th * zoom;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, c.width, c.height);
    for (let i = 0; i < k.w * k.h; i++) {
      const b = feldBild(k, p.tags, i, p.bilder, zeit), x = i % k.w, y = (i - x) / k.w;
      if (b >= 0 && kacheln[b]) kachelZeichnen(ctx, kacheln[b], x * tw * zoom, y * th * zoom, tw * zoom, th * zoom, k.dreh?.[i] ?? 0);
    }
    if (gitter) {
      ctx.strokeStyle = "rgba(0,0,0,0.25)"; ctx.lineWidth = 1; ctx.beginPath();
      for (let x = 1; x < k.w; x++) { ctx.moveTo(x * tw * zoom + 0.5, 0); ctx.lineTo(x * tw * zoom + 0.5, c.height); }
      for (let y = 1; y < k.h; y++) { ctx.moveTo(0, y * th * zoom + 0.5); ctx.lineTo(c.width, y * th * zoom + 0.5); }
      ctx.stroke();
    }
    if (hover >= 0) { ctx.strokeStyle = "#ff00d4"; ctx.lineWidth = 2; ctx.strokeRect((hover % k.w) * tw * zoom + 1, Math.floor(hover / k.w) * th * zoom + 1, tw * zoom - 2, th * zoom - 2); }
  }, [k, p.tags, p.bilder, kacheln, tw, th, zoom, gitter, hover, ver, zeit]);

  const feld = (e: RPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * k!.w), y = Math.floor((e.clientY - r.top) / r.height * k!.h);
    return x >= 0 && y >= 0 && x < k!.w && y < k!.h ? y * k!.w + x : -1;
  };
  const anwenden = (i: number, rechts: boolean) => {
    const pz: Pinsel = rechts || wz === "leeren" ? { leer: true } : "gelaende" in pinsel ? pinsel : { ...pinsel, dreh: lage };
    if (wz === "fuellen") fuelleKarte(p.karte!, i, pz); else setzeFeld(p.karte!, i, pz);
    neu();
  };
  const groesse = (w: number, h: number) => { if (nurLesen) return; merke(); p.karte = karteGroesse(p.karte!, Math.max(1, Math.min(MAX_KARTE, w)), Math.max(1, Math.min(MAX_KARTE, h))); neu(); };

  /** Karte in Pixeln (je Feld das zusammengesetzte Bild), zum Zeitpunkt `ms` */
  const alsIndex = (ms = 0) => {
    const W = k!.w * tw, H = k!.h * th, z = new Uint8Array(W * H), cache = new Map<number, Uint8Array>();
    for (let i = 0; i < k!.w * k!.h; i++) {
      const b = feldBild(k!, p.tags, i, p.bilder, ms);
      if (b < 0) continue;
      if (!cache.has(b)) cache.set(b, zusammensetzenIndex(p, b));
      const d = k!.dreh?.[i] ?? 0, x0 = (i % k!.w) * tw, y0 = Math.floor(i / k!.w) * th;
      let q = cache.get(b)!;
      if (d & 4) q = spiegelnH(q, tw, th);
      for (let r = 0, bw = tw, bh = th; r < (d & 3); r++, [bw, bh] = [bh, bw]) q = drehen90(q, bw, bh);
      for (let y = 0; y < th; y++) z.set(q.subarray(y * tw, (y + 1) * tw), (y0 + y) * W + x0);
    }
    return { z, W, H };
  };
  const png = () => {
    const c = document.createElement("canvas"), ctx = c.getContext("2d");
    c.width = k!.w * tw; c.height = k!.h * th;
    if (ctx) ctx.imageSmoothingEnabled = false;
    if (ctx) for (let i = 0; i < k!.w * k!.h; i++) { const b = feldBild(k!, p.tags, i, p.bilder); if (b >= 0) kachelZeichnen(ctx, kacheln[b], (i % k!.w) * tw, Math.floor(i / k!.w) * th, tw, th, k!.dreh?.[i] ?? 0); }
    herunterladen(`${dateiname(name)}-karte.png`, c.toDataURL("image/png"));
  };
  const alsProjekt = () => {
    // mit animierten Kacheln: so viele Bilder wie die längste Animation, jedes so lang wie ihr Bild dort
    const laengste = animationen.filter(t => k!.gelaende.includes(`~${t.name}`)).sort((a, b) => (b.bis - b.von) - (a.bis - a.von))[0];
    const n = laengste ? Math.min(MAX_BILDER, laengste.bis - laengste.von + 1) : 1;
    const dauern = Array.from({ length: n }, (_, i) => (laengste ? p.bilder[laengste.von + i].dauer : 120));
    const bilder = dauern.map((_, i) => alsIndex(dauern.slice(0, i).reduce((s, d) => s + d, 0)));
    const { W, H } = bilder[0], q = neuesProjekt(W, H, [...p.palette]);
    q.bilder = dauern.map(dauer => ({ dauer }));
    q.zellen[q.ebenen[0].id] = bilder.map(b => b.z);
    anlegen(tr("{0} (Karte)", name), q);
  };

  const wzKnopf = (w: Wz, t: string, titel: string) => <button className={`chip ${wz === w ? "chip-on" : ""}`} title={titel} onClick={() => setWz(w)}>{t}</button>;
  const lageKnopf = (t: string, titel: string, f: (d: number) => number) => <button className="chip px-1.5" title={titel} onClick={() => setLage(f)}>{t}</button>;
  const kachelKnopf = (b: number, titel: string, gewaehlt: boolean, wahl: Pinsel, text?: string) => (
    <button key={titel} title={titel} onClick={() => { setPinsel(wahl); if (wz === "leeren") setWz("malen"); }}
      className={`rounded p-0.5 border flex flex-col items-center ${gewaehlt ? "border-accent bg-accent/10" : "border-line hover:bg-surface-hover"}`}>
      <canvas width={tw} height={th} ref={c => { const ctx = c?.getContext("2d"); if (c && ctx && kacheln[b]) { ctx.clearRect(0, 0, tw, th); ctx.drawImage(kacheln[b], 0, 0); } }}
        style={{ imageRendering: "pixelated", width: 36, height: 36 * th / tw, ...SCHACH, backgroundSize: "8px 8px" }} />
      {text && <span className="text-[10px] truncate max-w-[3.5rem]">{text}</span>}
    </button>
  );

  return (
    <Fenster titel={tr("🗺️ Kachelkarte")} breite="max-w-[min(96vw,80rem)]" schliessen={schliessen}>
      {!k ? (
        <div className="flex flex-col gap-2 text-sm">
          <p>{tr("Jedes Bild des Projekts ist eine Kachel ({0}×{1}). Die Karte setzt sie zu einem Level zusammen. Gelände sind Tags mit genau 16 Bildern — Bild → »16 Randkacheln erzeugen« macht so einen Satz aus einer Kachel.", tw, th)}</p>
          <button className="btn-primary self-start" disabled={nurLesen} onClick={() => { merke(); p.karte = neueKarte(Math.min(MAX_KARTE, Math.max(4, Math.floor(320 / tw))), Math.min(MAX_KARTE, Math.max(3, Math.floor(180 / th)))); neu(); }}>{tr("Karte anlegen")}</button>
        </div>
      ) : <>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {wzKnopf("malen", tr("✏️ Malen"), tr("Kachel oder Gelände setzen (Rechtsklick leert)"))}
          {wzKnopf("leeren", tr("🧽 Leeren"), tr("Felder leeren"))}
          {wzKnopf("fuellen", tr("🪣 Füllen"), tr("zusammenhängende gleiche Felder füllen"))}
          <span className="flex items-center gap-0.5" role="group" aria-label={tr("Lage der Kachel")}>
            {lageKnopf("↻", quadratisch ? tr("nächste Kacheln um 90° gedreht setzen") : tr("nächste Kacheln um 180° gedreht setzen (nicht quadratisch)"), d => lageDrehen(d, quadratisch))}
            {lageKnopf("⇆", "links/rechts gespiegelt setzen", lageSpiegeln)}
            {lageKnopf("⇅", "oben/unten gespiegelt setzen", d => lageDrehen(lageDrehen(lageSpiegeln(d))))}
            {lage > 0 && <button className="chip chip-on px-1.5" title={tr("Lage zurücksetzen")} onClick={() => setLage(0)}>{(lage & 3) * 90}°{lage & 4 ? " ⇆" : ""} ✕</button>}
          </span>
          <span className="w-px self-stretch bg-line" />
          <label className="flex items-center gap-1">{tr("Felder")}<input type="number" className="input w-16 py-0.5" min={1} max={MAX_KARTE} value={k.w} onChange={e => groesse(+e.target.value || 1, k.h)} />×
            <input type="number" className="input w-16 py-0.5" min={1} max={MAX_KARTE} value={k.h} onChange={e => groesse(k.w, +e.target.value || 1)} /></label>
          <span className="text-xs text-muted">{k.w * tw}×{k.h * th} px</span>
          <span className="flex items-center gap-0.5">{zooms.map(z => <button key={z} className={`chip py-0 ${zoom === z ? "chip-on" : ""}`} onClick={() => setZoom(z)}>×{z}</button>)}</span>
          <label className="flex items-center gap-1"><input type="checkbox" checked={gitter} onChange={e => setGitter(e.target.checked)} />{tr("Gitter")}</label>
          <span className="flex-1" />
          <button className="chip" onClick={png}>{tr("⬇️ PNG")}</button>
          <button className="chip" disabled={k.w * tw > MAX_SEITE || k.h * th > MAX_SEITE} title={tr("die Karte als ein Bild in ein neues Projekt (höchstens {0}×{1})", MAX_SEITE, MAX_SEITE)} onClick={alsProjekt}>{tr("🖼️ als neues Projekt")}</button>
        </div>
        <div className="flex gap-3 min-h-0">
          <div className="w-48 shrink-0 flex flex-col gap-2 max-h-[65vh] overflow-y-auto pr-1">
            {gelaende.length > 0 && <>
              <span className="text-xs font-bold text-muted">{tr("Gelände (Auto-Tiling)")}</span>
              <div className="flex flex-wrap gap-1">{gelaende.map(t => kachelKnopf(t.von + 15, tr("Gelände »{0}«: Randkacheln suchen sich je Feld selbst aus", t.name), "gelaende" in pinsel && pinsel.gelaende === t.name, { gelaende: t.name }, t.name))}</div>
            </>}
            {animationen.length > 0 && <>
              <span className="text-xs font-bold text-muted">{tr("Animiert (Tags)")}</span>
              <div className="flex flex-wrap gap-1">{animationen.map(t => kachelKnopf(t.von, tr("Animation »{0}«: das Feld spielt die Bilder {1}–{2} ab", t.name, t.von + 1, t.bis + 1), "anim" in pinsel && pinsel.anim === t.name, { anim: t.name }, `▶ ${t.name}`))}</div>
            </>}
            <span className="text-xs font-bold text-muted">{tr("Kacheln (Bilder)")}</span>
            <div className="flex flex-wrap gap-1">{p.bilder.map((_, b) => kachelKnopf(b, tr("Bild {0}", b + 1), "bild" in pinsel && pinsel.bild === b, { bild: b }, String(b + 1)))}</div>
          </div>
          <div className="flex-1 min-w-0 overflow-auto max-h-[65vh] rounded border border-line" style={SCHACH}>
            <canvas ref={ref} className="touch-none" style={{ imageRendering: "pixelated", display: "block", cursor: "crosshair" }}
              onContextMenu={e => e.preventDefault()}
              onPointerDown={e => { const i = feld(e); if (i < 0 || nurLesen) return; e.currentTarget.setPointerCapture(e.pointerId); merke(); zug.current = wz !== "fuellen"; letztes.current = i; anwenden(i, e.button === 2); }}
              onPointerMove={e => { const i = feld(e); if (i !== hover) setHover(i); if (zug.current && i >= 0 && i !== letztes.current) { letztes.current = i; anwenden(i, (e.buttons & 2) !== 0); } }}
              onPointerUp={() => { zug.current = false; }} onPointerLeave={() => setHover(-1)} />
          </div>
        </div>
        <p className="text-xs text-muted">{tr("Linke Maustaste setzt, rechte leert. Gelände: Kachel 1 seines Tags hat keinen Nachbarn, Kachel 16 Nachbarn ringsum (oben 1, rechts 2, unten 4, links 8). Animierte Kacheln laufen hier mit; »als neues Projekt« macht daraus Bilder für ein GIF. Die Karte wird mit dem Projekt gespeichert.")}</p>
      </>}
    </Fenster>
  );
}
