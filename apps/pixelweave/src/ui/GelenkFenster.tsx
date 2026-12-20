"use client";
/**
 * Pixel-Studio: Gelenke. Links die Figur mit ziehbaren Gelenken (oder zum Zuordnen der Pixel zu Gliedern),
 * rechts Glieder, Ansicht und die Bewegungen mit Vorschau. Erzeugt neue Bilder; die Zeichnung bleibt.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { dekodiere, hexZuRgb, kodiere, MAX_BILDER, type Projekt } from "@/pixel/dokument";
import {
  aktiveGelenke, bauplan, schwanzHaken, schwanzSetzen, bewegungenFuer, gelenkeSpiegeln, bewegungInfo, bewegungsPose, neuesGerippe, puppe, standardGelenke, stellen, umfang, VIER_VORLAGEN, zuordnen,
  type Art, type Bewegung, type Gerippe, type Seite,
} from "@/pixel/gerippe";
import { abtoenTabelle } from "@/pixel/abtoenen";
import { DemoKnopf } from "./WieGehtDas";
import { Fenster } from "./Dialog";
import { rgbaCanvas } from "./leinwand";
import { SCHACH } from "./PixelStudio";
import { tr } from "@/i18n";

const KNOCHEN_ZWEI: [string, string][] = [
  ["kopf", "hals"], ["hals", "becken"], ["hals", "schulterL"], ["hals", "schulterR"], ["becken", "huefteL"], ["becken", "huefteR"],
  ...(["L", "R"] as const).flatMap(s => [[`schulter${s}`, `ellbogen${s}`], [`ellbogen${s}`, `hand${s}`], [`huefte${s}`, `knie${s}`], [`knie${s}`, `fuss${s}`]] as [string, string][]),
];
/** Linien zwischen den Gelenken: beim Vierbeiner die Strecken der Glieder, dazu Bug–Rumpf und Hüfte–Rumpf */
const KNOCHEN_VIER: [string, string][] = [
  ...Object.values(bauplan("vierbein").bau).flatMap(b => (b.b ? [[b.a, b.b] as [string, string]] : [])),
  ["bugL", "widerrist"], ["bugR", "widerrist"], ["huefteL", "kruppe"], ["huefteR", "kruppe"],
];
const GELENK_NAME: Record<string, string> = {
  nase: tr("Nase"), genick: tr("Genick"), widerrist: tr("Widerrist (Halsansatz)"), kruppe: tr("Kruppe (Hüfte)"), schwanz: tr("Schwanz-Haken 1"), schwanz2: tr("Schwanz-Haken 2"), schwanz3: tr("Schwanz-Haken 3"), schwanz4: tr("Schwanz-Haken 4"),
  bugL: tr("Bug links (Schulter)"), vknieL: tr("Vorderknie links"), vfussL: tr("Vorderhuf links"), bugR: tr("Bug rechts (Schulter)"), vknieR: tr("Vorderknie rechts"), vfussR: tr("Vorderhuf rechts"),
  sprungL: tr("Sprunggelenk links"), hfussL: tr("Hinterhuf links"), sprungR: tr("Sprunggelenk rechts"), hfussR: tr("Hinterhuf rechts"),
  kopf: tr("Scheitel"), hals: tr("Hals"), becken: tr("Becken"),
  schulterL: tr("Schulter links"), ellbogenL: tr("Ellbogen links"), handL: tr("Handgelenk links"), schulterR: tr("Schulter rechts"), ellbogenR: tr("Ellbogen rechts"), handR: tr("Handgelenk rechts"),
  huefteL: tr("Hüfte links"), knieL: tr("Knie links"), fussL: tr("Fuß links"), huefteR: tr("Hüfte rechts"), knieR: tr("Knie rechts"), fussR: tr("Fuß rechts"),
};
const teilName = (t: string) => {
  const s = t.endsWith("L") ? " " + tr("links") : t.endsWith("R") ? " " + tr("rechts") : "", n = s ? t.slice(0, -1) : t;
  return ({ rumpf: tr("Rumpf"), kopf: tr("Kopf"), hals: tr("Hals"), schwanz: tr("Schwanz"), schwanz2: tr("Schwanz 2"), schwanz3: tr("Schwanz 3"), schwanz4: tr("Schwanz 4"), oberarm: tr("Oberarm"), unterarm: tr("Unterarm"), hand: tr("Hand"), oberschenkel: tr("Oberschenkel"), unterschenkel: tr("Unterschenkel"),
    oberV: tr("Vorderbein oben"), unterV: tr("Vorderbein unten"), oberH: tr("Hinterbein oben"), unterH: tr("Hinterbein unten") } as Record<string, string>)[n] + s;
};
/** Kantenlänge der Figurenansicht in Bildschirmpixeln */
const ANSICHT = 384;

export function GelenkFenster({ p, ebene, bild, schliessen, erzeugen }: {
  p: Projekt; ebene: string; bild: number; schliessen: (r: Gerippe) => void;
  erzeugen: (r: Gerippe, b: Bewegung, bilder: Uint8Array[]) => void;
}) {
  const w = p.breite, h = p.hoehe, z = p.zellen[ebene][bild];
  const [r, setR] = useState<Gerippe>(() => p.gerippe ?? neuesGerippe(z, w, h));
  const plan = bauplan(r.art), vier = r.art === "vierbein";
  /** Gelenke der eingeschalteten Glieder; die der abgewählten gibt es nicht mehr */
  const aktiv = useMemo(() => aktiveGelenke(r), [r.art, r.aus]); // eslint-disable-line react-hooks/exhaustive-deps -- nur Bauplan und Auswahl zählen
  const farbeVon = (t: string) => plan.glieder.find(g => g.teile.includes(t))!.farbe;
  const manuell = useMemo(() => (r.manuell ? dekodiere(r.manuell, w * h) : new Uint8Array(w * h)), [r.manuell, w, h]);
  const [modus, setModus] = useState<"gelenke" | "teile">("gelenke");
  const [teil0, setTeil] = useState("unterarmL");
  const teil = plan.teile.includes(teil0) ? teil0 : plan.teile[1];
  const [bewegung0, setBewegung] = useState<Bewegung>("gehen");
  const liste = bewegungenFuer(r.art), bewegung = liste.some(b => b.id === bewegung0) ? bewegung0 : liste[0].id;
  const [winkArm, setWinkArm] = useState<Seite>("R");
  const [zeige, setZeige] = useState<string | null>(null);
  const zug = useRef<string | "malen" | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null), vorschau = useRef<HTMLCanvasElement>(null);
  const zoom = ANSICHT / Math.max(w, h);
  const info = bewegungInfo(bewegung);
  const kasten = useMemo(() => umfang(z, w), [z, w]);
  const hoehe = kasten ? kasten.y1 - kasten.y0 + 1 : h;

  const rgba = useMemo(() => {
    const pal = p.palette.map(hexZuRgb);
    return (zelle: Uint8Array) => {
      const d = new Uint8ClampedArray(w * h * 4);
      zelle.forEach((v, i) => { if (v) d.set([...(pal[v - 1] ?? [255, 0, 255]), 255], i * 4); });
      return rgbaCanvas(d, w, h);
    };
  }, [p.palette, w, h]);

  // die Figur mit Zuordnung und Gelenken
  useEffect(() => {
    const c = canvas.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    c.width = Math.round(w * zoom); c.height = Math.round(h * zoom);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(rgba(z), 0, 0, c.width, c.height);
    const zu = zuordnen(z, w, r.gelenke, manuell, r.art, r.aus);
    ctx.globalAlpha = modus === "teile" ? 0.65 : 0.35;
    zu.forEach((n, i) => { if (n) { ctx.fillStyle = farbeVon(plan.teile[n - 1]); ctx.fillRect((i % w) * zoom, Math.floor(i / w) * zoom, Math.ceil(zoom), Math.ceil(zoom)); } });
    ctx.globalAlpha = 1;
    const mitte = (g: string) => r.gelenke[g].map(v => (v + 0.5) * zoom) as [number, number];
    for (const [a, b] of vier ? KNOCHEN_VIER : KNOCHEN_ZWEI) {
      if (!aktiv.has(a) || !aktiv.has(b)) continue;
      ctx.strokeStyle = "#000"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(...mitte(a)); ctx.lineTo(...mitte(b)); ctx.stroke();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1; ctx.stroke();
    }
    for (const g of plan.gelenke) {
      if (!aktiv.has(g)) continue;
      ctx.fillStyle = g === zeige ? "#facc15" : g.endsWith("L") ? "#fca5a5" : g.endsWith("R") ? "#93c5fd" : "#fff";
      ctx.strokeStyle = "#000"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(...mitte(g), g === zeige ? 7 : 5, 0, 7); ctx.fill(); ctx.stroke();
    }
  }, [r, manuell, modus, zeige, z, w, h, zoom, rgba, plan, vier, aktiv]);

  // große Leinwände: die Vorschau erst nach dem Ziehen neu rechnen, sonst stockt es
  const [zieht, setZieht] = useState(false);
  const [fest, setFest] = useState(r);
  if ((!zieht || w * h <= 128 * 128) && fest !== r) setFest(r);
  const berechne = useCallback((g: Gerippe) => {
    const glieder = puppe(z, w, h, g, g.manuell ? dekodiere(g.manuell, w * h) : undefined, abtoenTabelle(p.palette, -1));
    return Array.from({ length: info.bilder }, (_, k) => stellen(glieder, w, h, g, bewegungsPose(info.id, k, g, hoehe, winkArm)));
  }, [z, w, h, p.palette, info, hoehe, winkArm]);
  // nach einem Wechsel des Bauplans hängt »fest« einen Durchlauf hinterher: nie die Bewegung des einen Baus am Gerippe des anderen rechnen
  const festPasst = (fest.art ?? "zweibein") === (r.art ?? "zweibein");
  const bilder = useMemo(() => berechne(festPasst ? fest : r), [berechne, festPasst, fest, r]);

  useEffect(() => {
    const c = vorschau.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    c.width = w; c.height = h;
    const fertig = bilder.map(rgba);
    let k = 0;
    const male = () => { ctx.clearRect(0, 0, w, h); ctx.drawImage(fertig[k], 0, 0); };
    male();
    // eine einmalige Bewegung bleibt am Ende kurz stehen
    let t = 0;
    const weiter = () => { t = window.setTimeout(() => { k = (k + 1) % fertig.length; male(); weiter(); }, !info.schleife && k === fertig.length - 1 ? 900 : info.dauer); };
    weiter();
    return () => window.clearTimeout(t);
  }, [bilder, info, w, h, rgba]);

  const punkt = (e: RPointerEvent<HTMLCanvasElement>): [number, number] => {
    const q = e.currentTarget.getBoundingClientRect();
    return [Math.floor((e.clientX - q.left) / q.width * w), Math.floor((e.clientY - q.top) / q.height * h)];
  };
  const male = ([x, y]: [number, number], weg: boolean) => {
    if (x < 0 || y < 0 || x >= w || y >= h || !z[y * w + x]) return;
    setR(alt => {
      const m = alt.manuell ? dekodiere(alt.manuell, w * h) : new Uint8Array(w * h);
      m[y * w + x] = weg ? 0 : plan.teile.indexOf(teil) + 1;
      return { ...alt, manuell: kodiere(m) };
    });
  };
  const setze = (g: string, [x, y]: [number, number]) =>
    setR(alt => ({ ...alt, gelenke: { ...alt.gelenke, [g]: [Math.max(0, Math.min(w - 1, x)), Math.max(0, Math.min(h - 1, y))] } }));
  const runter = (e: RPointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = punkt(e);
    if (modus === "teile") { zug.current = "malen"; setZieht(true); male(pt, e.button === 2); return; }
    let best: string | null = null, bd = Math.max(1.5, 14 / zoom);
    for (const g of plan.gelenke) { if (!aktiv.has(g)) continue; const d = Math.hypot(r.gelenke[g][0] - pt[0], r.gelenke[g][1] - pt[1]); if (d <= bd) { bd = d; best = g; } }
    zug.current = best; setZeige(best); setZieht(!!best);
  };
  const bewegen = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!zug.current) return;
    if (zug.current === "malen") male(punkt(e), (e.buttons & 2) !== 0); else setze(zug.current, punkt(e));
  };

  const loslassen = () => { zug.current = null; setZeige(null); setZieht(false); };

  const wahl = <T extends string>(wert: T, liste: [T, string][], setzeWert: (v: T) => void, label: string) => (
    <label className="flex items-center gap-1 whitespace-nowrap">{label}
      <select className="input text-xs py-0.5" value={wert} onChange={e => setzeWert(e.target.value as T)}>{liste.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
  );
  const kopie = (feld: "arm" | "bein", label: string) => wahl(r[feld] ?? "", [["", "wie gezeichnet"], ["L", "links → auch rechts"], ["R", "rechts → auch links"]],
    v => setR({ ...r, [feld]: v || undefined }), label);
  /** Bauplan wechseln: Gelenke und Zuordnung beginnen neu */
  const artWechseln = (art: Art) => { if (art !== (r.art ?? "zweibein")) setR(neuesGerippe(z, w, h, art === "vierbein" ? art : undefined, art === "vierbein" ? r.vorlage : undefined)); };
  const zuSchmal = bewegung === "hinlegen" && w < hoehe;
  const voll = p.bilder.length + info.bilder > MAX_BILDER;

  return (
    <Fenster titel={tr("🦴 Gelenke und Bewegungen")} breite="max-w-[min(96vw,64rem)]" schliessen={() => schliessen(r)}>
      {!kasten ? <p className="text-sm">{tr("Auf der aktiven Ebene ist in diesem Bild nichts gezeichnet. Erst eine Figur zeichnen (am besten stehend, Arme etwas vom Körper weg).")}</p> : (
        <div className="flex flex-wrap gap-4 text-sm">
          <div className="flex flex-col gap-2" style={{ width: ANSICHT }}>
            <div className="flex flex-wrap items-center gap-1">
              <button className={`chip ${modus === "gelenke" ? "chip-on" : ""}`} onClick={() => setModus("gelenke")}>{tr("● Gelenke ziehen")}</button>
              <button className={`chip ${modus === "teile" ? "chip-on" : ""}`} onClick={() => setModus("teile")}>{tr("🖌️ Pixel zuordnen")}</button>
              <span className="flex-1" />
              <DemoKnopf id="gelenke" />
              <button className="chip" title={tr("Gelenke und Zuordnung auf den Anfang")} onClick={() => setR({ ...r, gelenke: standardGelenke(z, w, h, r.art, r.vorlage, !!r.links), manuell: "" })}>↺</button>
            </div>
            <div className="rounded border border-line self-center" style={SCHACH}>
              <canvas ref={canvas} className="touch-none block" style={{ width: w * zoom, height: h * zoom, cursor: modus === "teile" ? "crosshair" : "grab" }}
                onContextMenu={e => e.preventDefault()} onPointerDown={runter} onPointerMove={bewegen}
                onPointerUp={loslassen} onPointerCancel={loslassen} />
            </div>
            {modus === "teile" ? <>
              <div className="flex flex-wrap gap-1" role="group" aria-label={tr("Glied zum Malen")}>
                {plan.teile.map(t => <button key={t} className={`chip py-0 text-xs ${teil === t ? "chip-on" : ""}`} onClick={() => setTeil(t)}>
                  <span className="inline-block w-2 h-2 rounded-full mr-1" style={{ background: farbeVon(t) }} />{teilName(t)}</button>)}
              </div>
              <p className="text-xs text-muted">{tr("Links malt Pixel zum gewählten Glied, rechts gibt sie an die Automatik zurück.")}</p>
            </> : <p className="text-xs text-muted">{zeige ? GELENK_NAME[zeige] : tr("Punkte auf die Gelenke der Figur ziehen. Die Farben zeigen, welcher Pixel zu welchem Glied gehört.")}</p>}
          </div>

          <div className="flex-1 min-w-[18rem] flex flex-col gap-3">
            <div className="flex flex-wrap gap-2 items-center">
              {wahl<Art>(r.art ?? "zweibein", [["zweibein", tr("Zweibeiner (Mensch, Zwerg …)")], ["vierbein", tr("Vierbeiner (Pferd, Wolf, Hase …)")]], artWechseln, tr("Bauplan"))}
              {vier && wahl(r.vorlage ?? VIER_VORLAGEN[0].id, VIER_VORLAGEN.map(v => [v.id, v.label] as [string, string]),
                v => setR({ ...r, vorlage: v, gelenke: standardGelenke(z, w, h, "vierbein", v, !!r.links), manuell: "" }), tr("Vorlage"))}
              {!vier && wahl(r.ansicht, [["vorn", "von vorn"], ["seite", tr("von der Seite")]], v => setR({ ...r, ansicht: v }), tr("Figur"))}
              {r.ansicht === "seite" && <>
                {wahl(r.links ? "links" : "rechts", [["rechts", tr("nach rechts")], ["links", tr("nach links")]],
                  v => setR({ ...r, links: v === "links", ...(vier && (v === "links") !== !!r.links ? { gelenke: gelenkeSpiegeln(r.gelenke, z, w) } : {}) }), "schaut")}
                {wahl(r.hinten, [["L", "links (rot)"], ["R", "rechts (blau)"]], v => setR({ ...r, hinten: v }), "hinten liegt")}
              </>}
            </div>
            <fieldset className="flex flex-wrap gap-x-3 gap-y-1">
              <legend className="text-xs font-bold text-muted" title={tr("Abgewählte Glieder verlieren ihre Gelenke. Ihre Pixel gehören dann zum nächsten Glied und bleiben im Bild.")}>{tr("Glieder mit Gelenken")}</legend>
              {plan.glieder.filter(g => !(vier && g.id === "schwanz")).map(g => (
                <label key={g.id} className="flex items-center gap-1">
                  <input type="checkbox" checked={!g.teile.every(t => r.aus.includes(t))}
                    onChange={e => setR({ ...r, aus: e.target.checked ? r.aus.filter(t => !g.teile.includes(t)) : [...r.aus, ...g.teile] })} />
                  <span className="inline-block w-2 h-2 rounded-full" style={{ background: g.farbe }} />{g.label}</label>
              ))}
              {vier && <label className="flex items-center gap-1" title={tr("Der Schwanz kann bis zu vier Haken haben. Die Spitze bleibt, wo sie ist; die Haken verteilen sich gleichmäßig.")}>
                <span className="inline-block w-2 h-2 rounded-full" style={{ background: plan.glieder.find(g => g.id === "schwanz")!.farbe }} />{tr("Schwanz")}<select className="input text-xs py-0.5" value={schwanzHaken(r)} onChange={e => setR(schwanzSetzen(r, +e.target.value))}>
                  {[[0, tr("aus")], [1, tr("1 Haken")], [2, tr("2 Haken")], [3, tr("3 Haken")], [4, tr("4 Haken")]].map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                </select></label>}
              <p className="basis-full text-xs text-muted">{tr("Abgewählte Glieder verlieren ihre Gelenke, ihre Pixel bleiben im Bild und bewegen sich mit dem nächsten Glied (z. B. Beine ab bei einer schwebenden Figur).")}</p>
            </fieldset>
            <fieldset className="flex flex-wrap gap-2 items-center">
              <legend className="text-xs font-bold text-muted">{tr("Von der anderen Seite übernehmen")}</legend>
              {plan.paare.map(q => <span key={q.feld}>{kopie(q.feld, q.label)}</span>)}
              <label className="flex items-center gap-1" title={tr("das übernommene Glied eine Stufe dunkler, wenn es hinten liegt")}><input type="checkbox" checked={r.dunkel} onChange={e => setR({ ...r, dunkel: e.target.checked })} />{tr("dunkler")}</label>
            </fieldset>
            <div className="flex flex-wrap items-center gap-1">
              {liste.map(b => <button key={b.id} className={`chip ${bewegung === b.id ? "chip-on" : ""}`} onClick={() => setBewegung(b.id)}>{b.icon} {b.label}</button>)}
              {bewegung === "winken" && r.ansicht === "vorn" && wahl(winkArm, [["R", tr("rechter Arm")], ["L", tr("linker Arm")]], setWinkArm, "")}
            </div>
            <div className="rounded self-start p-1 border border-line" style={SCHACH}>
              <canvas ref={vorschau} aria-label={tr("Vorschau: {0}", info.label)} style={{ imageRendering: "pixelated", width: w * Math.max(1, Math.floor(224 / Math.max(w, h))), maxWidth: "100%" }} />
            </div>
            {zuSchmal && <p className="text-xs text-bad">{tr("Zum Hinlegen ist die Leinwand zu schmal: erst Bild → Leinwandgröße breiter machen (mindestens {0} Pixel).", hoehe)}</p>}
            {voll && <p className="text-xs text-bad">{tr("Dafür sind nicht mehr genug Bilder frei (höchstens {0}).", MAX_BILDER)}</p>}
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted flex-1">{tr("{0} neue Bilder mit dem Tag »{1}« hinter dem aktuellen; nur die aktive Ebene bewegt sich.", info.bilder, info.label.toLowerCase())}</span>
              <button className="btn-primary" disabled={voll} onClick={() => erzeugen(r, bewegung, fest === r ? bilder : berechne(r))}>{tr("Bilder erzeugen")}</button>
            </div>
          </div>
        </div>
      )}
    </Fenster>
  );
}
