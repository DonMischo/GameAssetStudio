"use client";
/**
 * Pixel-Studio: der Editor. Das Projekt liegt in einem Ref (Zeichnen ändert Zellen an Ort und Stelle),
 * `ver` zählt Änderungen fürs Neuzeichnen und fürs automatische Speichern. Jede Änderung legt vorher
 * eine Kopie auf die Rückgängig-Liste (`merke`).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode, type WheelEvent as RWheelEvent } from "react";
import { store } from "@/shared/store";
import {
  ausDaten, groesse, hexZuRgb, klonen, leereZelle, MAX_BILDER, MAX_EBENEN, MAX_FARBEN, naechsteFarbe, neueId, PALETTEN,
  MAX_SEITE, schnappschuss, speicher, zuDaten, zusammensetzen, zusammensetzenIndex, type Ebene, type PixelDaten, type Projekt, type Tag,
} from "@/pixel/dokument";
import {
  alleZellen, bildEinfuegen, bilderLoeschen, bildVerschieben, ditherAn, drehen90, drehenProjekt, ebeneVerschmelzen, einsetzen, skaliereTeil,
  ellipse, farbeEntfernen, farbenTauschen, fuellen, leinwandGroesse, linie, rechteck, schatten, setze,
  skalieren, spiegelnH, spiegelnV, spiegelpunkte, umfaerben, umriss, verschieben, type Punkt,
} from "@/pixel/werkzeuge";
import { gif } from "@/pixel/export";
import { BEWEGUNGEN, BEWEGUNGS_GRUPPEN, bewegungAufBereich, bewegungEinfuegen, bewegungsPlatz, STANDARD_BEWEGUNG, WAFFEN, WAFFEN_START, type BewegungsOptionen } from "@/pixel/animation";
import { effektAufBereich, EFFEKTE, heldIn, istEffekt, PHASEN, zwischenbilder, type PhasenWahl } from "@/pixel/effekte";
import { neuerModifier, type Modifier } from "@/pixel/modifier";
import { aufGewaehlteBilder, bereichSchieben, bilderEinfuegen, einbacken, inselnOrdnen, inselnZuBildern, sheetZuBildern } from "@/pixel/befehle";
import { bildCanvas, bildDateiLesen, dateiname, herunterladen, pngVon, rgbaCanvas, sheetPng, vorschauPng } from "./leinwand";
import { meldung, SCHACH } from "./PixelStudio";
import { Fenster, useDialog } from "./Dialog";
import { FormatWahl } from "./FormatWahl";
import { Menueleiste, Panel, type Eintrag, type Menue } from "./Menue";
import { ExportFenster } from "./ExportFenster";
import { LospecFenster } from "./LospecFenster";
import { gruppeVon, lageLesen, lageMerken, standardLesen, standardMerken, Werkzeugkasten, WERKZEUGE, werkzeugInfo, type Werkzeug } from "./Werkzeugkasten";
import { FarbKorrekturFeld } from "./FarbKorrektur";
import { HitboxHilfe } from "./HitboxHilfe";
import { DemoKnopf, WieGehtDas } from "./WieGehtDas";
import { korrigierePalette, NEUTRAL as KORR_NEUTRAL, type Korrektur } from "@/pixel/farbkorrektur";
import { KartenFenster } from "./KartenFenster";
import { AUTO_BILDER, randKacheln } from "@/pixel/karte";
import { pruefen, type Befund } from "@/pixel/pruefen";
import { BOX_ARTEN, bildZusatz, boxBei, boxUm, kappen, MAX_PUNKTE, MAX_PUNKTNAME, punktNamen, punktSetzen, type BoxArt } from "@/pixel/boxen";
import { abtoenTabelle, farbUmriss, randAbdunkeln } from "@/pixel/abtoenen";
import { form2d, FORM_EINST, FORMEN_2D, koerper3d, KOERPER as KOERPER_3D, type Form2D, type Koerper as Koerper3D } from "@/pixel/formen";
import { unterschied, zeitrafferBilder, zeitrafferProjekt, type Schritt } from "@/pixel/zeitraffer";
import { drehenTeil, KOERPER, STANDARD_VERFORMEN, type Koerper, verformAktiv, verformen, verformNull, type Teil, type VerformOptionen } from "@/pixel/verformen";
import { ausMaske, ausschnittAuswahl, drin, einrasten, kanten, kantenPixel, kantenWeg, kombinieren, lasso, leeren, zauberstab, zuMaske, type Auswahl } from "@/pixel/auswahl";
import { MAX_PINSEL, MUSTER, musterWert, PINSEL_FORMEN, pinselPunkte, type Muster, type PinselForm } from "@/pixel/muster";
import { aufPaletteSetzen } from "@/pixel/importieren";
import { useGemerkt } from "@/shared/store";
import ImportDialog from "./ImportDialog";
import { MusterEditor } from "./MusterEditor";
import { RundumFenster } from "./RundumFenster";
import { rundumEinfuegen } from "@/pixel/rundum";
import { RampeFenster } from "./RampeFenster";
import { koerperEffekteFuer, koerperEffektEinfuegen, KOERPER_EFFEKTE, STANDARD_KOERPER, type KoerperEffekt, type KoerperOptionen } from "@/pixel/koerperEffekte";
import { formAusRahmen, FORM_WERKZEUGE, formBei, formenPruefen, formenVon, formenZwischen, formFarben, mitten, rastern, zelleZeichnen, type FormWerkzeug } from "@/pixel/vektor";
import { formenKopie, formKopie, MAX_FORMEN, MAX_KNOTEN, type Form } from "@/pixel/formdaten";
import { VektorFeld } from "./VektorFeld";
import { PixelSymbol } from "./Symbole";
import { UMFORM_START, UmformFeld, type UmformEinst } from "./UmformFeld";
import { bereichUmformen, inhaltsRahmen, SPIEGELN_H, SPIEGELN_V, type Umformung } from "@/pixel/umformen";
import { GelenkFenster } from "./GelenkFenster";
import { bewegungInfo, neuesGerippe, type Bewegung as GelenkBewegung, type Gerippe } from "@/pixel/gerippe";
import { tr } from "@/i18n";

type Dlg = ReturnType<typeof useDialog>;

const ZOOMS = [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64];
/** Rückgängig-Liste: höchstens so viele Pixel insgesamt (Zellen, die mehrere Stände teilen, zählen einmal) und so viele Schritte */
const UNDO_PIXEL = 24_000_000;
const UNDO_SCHRITTE = 200;
/** größere Projekte (Pixel × Bilder × Ebenen) zeichnen keinen Zeitraffer auf */
const ZEITRAFFER_MAX = 8_000_000;
/** Fangradius des magnetischen Lassos in Pixeln */
const MAGNET = 3;

interface Rahmen { x: number; y: number; w: number; h: number }
type AuswahlModus = "neu" | "dazu" | "weg";
type Zug =
  | { art: "malen"; letzter: Punkt; wert: number; wert2: number; pfad: Punkt[]; alt: Map<number, number>; stempel?: Punkt }
  | { art: "form"; start: Punkt; ende: Punkt; wert: number; wert2: number }
  | { art: "auswahl"; start: Punkt; modus: AuswahlModus }
  | { art: "box"; start: Punkt; boxArt: BoxArt }
  | { art: "lasso"; pfad: Punkt[]; modus: AuswahlModus; magnet: Uint8Array | null }
  | { art: "schieben"; start: Punkt; teil: Uint8Array; r: Auswahl; dx: number; dy: number }
  | { art: "pan"; sx: number; sy: number; ox: number; oy: number }
  | { art: "drehen"; mx: number; my: number; a0: number; w0: number }
  | { art: "verformen"; sx: number; sy: number; w0: number; x0: number }
  // Vektor: ein Punkt (k ≥ 0) oder die ganze Form (k = -1) wird gezogen; `gemerkt` = liegt schon auf der Rückgängig-Liste
  | { art: "vektor"; id: string; k: number; letzter: Punkt; gemerkt: boolean };
/** Einstellungen der Werkzeuge Drehen und Verformen (wirken auf die Auswahl, sonst die ganze Ebene) */
/** `seite`: Bild mit der Seitenansicht für »3D annehmen: Vorder- + Seitenbild« (−1 = keins) */
interface Trafo { winkel: number; glatt: boolean; v: VerformOptionen; alleBilder: boolean; seite: number }
const TRAFO_START: Trafo = { winkel: 0, glatt: true, v: STANDARD_VERFORMEN, alleBilder: false, seite: -1 };

export default function Editor({ id, name: name0, daten, nurLesen, zurueck, kopieren, gespeichert, melde }: {
  id: number; name: string; daten: PixelDaten; nurLesen: boolean;
  zurueck: () => void; kopieren: (name: string, daten: PixelDaten) => Promise<void>;
  /** Für den Sitzungsstand: nach jedem Speichern Name und Maße (keine Bilddaten). */
  gespeichert?: (name: string, breite: number, hoehe: number, bilder: number) => void;
  /** Für den Sitzungsverlauf (z. B. Exporte). */
  melde?: (text: string) => void;
}) {
  const pRef = useRef<Projekt>(null as unknown as Projekt);
  if (!pRef.current) pRef.current = ausDaten(daten);
  const p = pRef.current;
  const [ver, setVer] = useState(0);
  const neu = useCallback(() => setVer(v => v + 1), []);
  const [ebene, setEbene] = useState(p.ebenen[p.ebenen.length - 1].id);
  const [bild, setBild] = useState(0);
  const [bereich, setBereich0] = useState<[number, number]>([0, 0]);
  // mit Strg+Klick einzeln gewählte Bilder; gemerkt wird das Bild selbst, so bleibt die Wahl beim Verschieben richtig
  const [einzeln, setEinzeln] = useState<ReadonlySet<Projekt["bilder"][number]>>(new Set());
  const setBereich = (b: [number, number]) => { setBereich0(b); setEinzeln(new Set()); };
  const [wz, setWz] = useState<Werkzeug>("stift");
  const [farbe, setFarbe] = useState<[number, number]>([Math.min(1, p.palette.length), 0]);
  // eigene Muster je Person (gelten in allen Projekten); null = Editor zu, "neu" = neues Muster
  const [eigeneMuster, setEigeneMuster] = useGemerkt<Muster[]>("pixel-muster", []);
  const [musterEdit, setMusterEdit] = useState<Muster | "neu" | null>(null);
  const alleMuster = [...MUSTER, ...eigeneMuster];
  const [ablageVer, setAblageVer] = useState(0);
  const pngStempel = useRef<HTMLInputElement>(null);
  const [opt, setOpt] = useState({ form: "quadrat" as PinselForm, muster: MUSTER[0].id, pixelgenau: true, spiegelX: false, spiegelY: false, dither: false, magnet: true, groesse: 1, dichte: 25, global: false, raster: true, zwiebel: false, kachel3: false, boxen: false, boxArt: "koerper" as BoxArt | "anker" | "punkt", punkt: "", vektorRund: true, vektorModus: false,
    formArt: "stern" as Form2D, koerperArt: "quader" as Koerper3D, ...FORM_EINST });
  const [ansicht, setAnsicht] = useState({ zoom: 8, ox: 0, oy: 0 });
  const [abspielen, setAbspielen] = useState(false);
  const [name, setName] = useState(name0);
  const [status, setStatus] = useState<"gespeichert" | "ungespeichert" | "speichert" | "fehler">("gespeichert");
  const [fehler, setFehler] = useState("");
  // kurzer Hinweis (kein Fehler), verschwindet von selbst
  const [hinweis, setHinweis0] = useState("");
  const hinweisZeit = useRef(0);
  const setHinweis = (t: string) => { setHinweis0(t); window.clearTimeout(hinweisZeit.current); hinweisZeit.current = window.setTimeout(() => setHinweis0(""), 3500); };
  useEffect(() => () => window.clearTimeout(hinweisZeit.current), []);
  const [auswahlVer, setAuswahlVer] = useState(0);
  const [trafo, setTrafo] = useState<Trafo>(TRAFO_START);
  const [umform, setUmform] = useState<UmformEinst>(UMFORM_START);
  const trafoMerk = useRef<{ schluessel: string; erg: ReturnType<typeof trafoRechnen> } | null>(null);
  const undo = useRef<Projekt[]>([]), redo = useRef<Projekt[]>([]);
  // »Wiederholen«, wie es vor dem letzten Merken war (für einen Zug, den eine Zwei-Finger-Geste abbricht)
  const redoDavor = useRef<Projekt[]>([]);
  // fertig zusammengesetzte Bilder der Leinwand, solange sich nichts ändert; `strich` zählt Änderungen an Ort und Stelle
  const bildMerk = useRef<Record<string, { key: string; c: HTMLCanvasElement }>>({});
  const strich = useRef(0);
  const auswahl = useRef<Auswahl | null>(null);
  const ablage = useRef<{ teil: Uint8Array; w: number; h: number } | null>(null);
  const zug = useRef<Zug | null>(null);
  const zeiger = useRef<Punkt | null>(null);
  const leertaste = useRef(false);
  // Zeiger: welcher gerade zeichnet, welche Finger aufliegen, eine laufende Zwei-Finger-Geste, wann zuletzt ein Stift da war
  const zugZeiger = useRef(-1);
  const finger = useRef(new Map<number, { x: number; y: number }>());
  const geste = useRef<{ abstand: number; mx: number; my: number; stufe: number; zoom: number; ox: number; oy: number; zeit: number; bewegt: boolean; anzahl: number } | null>(null);
  const stiftZeit = useRef(-1e9);
  const radSumme = useRef(0);
  const koord = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null);
  const farbEingabe = useRef<HTMLInputElement>(null), bildEingabe = useRef<HTMLInputElement>(null);
  const farbZiel = useRef<{ wert: number; gemerkt: boolean } | null>(null);
  // Palette auf dem Tablet: lange drücken wählt die rechte Farbe
  const langZeit = useRef(0), langGedrueckt = useRef(false);
  const dlg = useDialog();
  const [importDatei, setImportDatei] = useState<File | null>(null);
  // Arbeitsfläche: Felder rechts, Zeitleiste, Dialoge
  const [dock, setDock] = useState(true);
  useEffect(() => { if (window.innerWidth < 1024) setDock(false); }, []);
  const [zeitOffen, setZeitOffen] = useState(true);
  const [bilderZu, setBilderZu] = useState(false);
  const [boxHilfe, setBoxHilfe] = useState(false);
  const [demoOffen, setDemoOffen] = useState(false);
  // Esc wechselt zum Standardwerkzeug (Strg+Klick im Werkzeugkasten legt es fest)
  const [standard, setStandard0] = useState(standardLesen);
  const standardRef = useRef(standard);
  const setStandard = (w: Werkzeug) => { standardRef.current = w; setStandard0(w); standardMerken(w); };
  // Werkzeugeinstellungen als schwebendes Feld; ✕ blendet es für dieses Werkzeug aus, bis es neu gewählt wird
  const [optZu, setOptZu] = useState<Werkzeug | null>(null);
  const [optLage, setOptLage0] = useState<{ x: number; y: number }>(() => {
    try { const o = JSON.parse(localStorage.getItem("hp_pixel_werkzeugoptionen") ?? ""); if (typeof o?.x === "number") return o; } catch { /* Standard */ }
    return { x: 112, y: 8 };
  });
  const setOptLage = (l: { x: number; y: number }) => { setOptLage0(l); try { localStorage.setItem("hp_pixel_werkzeugoptionen", JSON.stringify(l)); } catch { /* nur für jetzt */ } };
  const optZiehen = useRef<{ dx: number; dy: number } | null>(null);
  const optBox = useRef<HTMLDivElement>(null);
  const waehleWz = (w: Werkzeug) => { setWz(w); setOptZu(null); };
  // Farben anpassen: Vorschau ändert die Palette nur vorläufig; offen sperrt Malen, Kürzel und Speichern
  const [korr, setKorr0] = useState<{ alt: string[]; k: Korrektur; vorher: boolean } | null>(null);
  const korrOffen = useRef(false);
  const [kastenLage, setKastenLage0] = useState(lageLesen);
  const setKastenLage = (l: typeof kastenLage) => { setKastenLage0(l); lageMerken(l); };
  const [bewegungOffen, setBewegungOffen] = useState(false);
  const [rundumOffen, setRundumOffen] = useState(false);
  const [formatOffen, setFormatOffen] = useState<[number, number] | null>(null);
  const [hilfe, setHilfe] = useState(false);
  const [exportOffen, setExportOffen] = useState(false);
  const [lospecOffen, setLospecOffen] = useState(false);
  const [rampeOffen, setRampeOffen] = useState(false);
  const [gelenkeOffen, setGelenkeOffen] = useState(false);
  const [karteOffen, setKarteOffen] = useState(false);
  // Vektor: gewählte Form und Punkt; `baut` = die gewählte Form bekommt noch Punkte
  const [wahl, setWahl] = useState<{ id: string; punkt: number; baut: boolean; wo: string } | null>(null);
  // Pixel-Prüfung: Befunde des aktuellen Bildes, `pruefMarke` = welcher Befund auf der Leinwand markiert ist
  const [pruefung, setPruefung] = useState<Befund[] | null>(null);
  const [pruefMarke, setPruefMarke] = useState(0);
  const markiert = pruefung?.[pruefMarke]?.pixel ?? null;

  // aktive Ebene/Bild gültig halten (nach Löschen, Rückgängig …)
  const ebeneOk = p.ebenen.some(e => e.id === ebene) ? ebene : p.ebenen[p.ebenen.length - 1].id;
  const bildOk = Math.min(bild, p.bilder.length - 1);
  const zelle = () => p.zellen[ebeneOk][bildOk];
  // gewählte Bilder der Zeitleiste: die einzeln gewählten, sonst der Bereich um das aktuelle, sonst nur dieses
  const [von, bis] = [Math.min(...bereich), Math.min(Math.max(...bereich), p.bilder.length - 1)];
  const einzelnOk = p.bilder.flatMap((b, k) => (einzeln.has(b) ? [k] : []));
  const gewaehlt = einzelnOk.length ? einzelnOk : bildOk >= von && bildOk <= bis ? Array.from({ length: bis - von + 1 }, (_, i) => von + i) : [bildOk];
  /** Strg+Klick (oder Rechtsklick): ein Bild zur Wahl dazu oder aus ihr heraus */
  const umschalten = (k: number) => {
    const s = new Set(gewaehlt.map(i => p.bilder[i]));
    const weg = s.has(p.bilder[k]);
    if (weg && s.size === 1) return;
    if (weg) s.delete(p.bilder[k]); else s.add(p.bilder[k]);
    const jetzt = !weg ? k : k === bildOk ? p.bilder.findIndex(b => s.has(b)) : bildOk;
    setBild(jetzt);
    setBereich0([jetzt, jetzt]);
    setEinzeln(s);
  };

  // Zeitraffer: jede Änderung als Unterschied zum Stand davor (nur in dieser Sitzung, nicht bei sehr großen Projekten)
  const zr = useRef<{ start: Projekt; letzter: Projekt; schritte: Schritt[]; aus: boolean } | null>(null);
  if (!zr.current) zr.current = { start: klonen(p), letzter: klonen(p), schritte: [], aus: groesse(p) > ZEITRAFFER_MAX };
  const aufnehmen = useCallback(() => {
    const z = zr.current!;
    if (z.aus) return;
    const s = unterschied(z.letzter, pRef.current);
    if (s) { z.schritte.push(s); z.letzter = schnappschuss(pRef.current, z.letzter); }
  }, []);
  const [zeitraffer, setZeitraffer] = useState<ReturnType<typeof zeitrafferBilder> | null>(null);
  // Referenzbild (Foto oder Skizze) unter oder über den Pixeln, wird nicht gespeichert
  const [referenz, setReferenz] = useState<Referenz | null>(null);
  const referenzEingabe = useRef<HTMLInputElement>(null);

  /** vor jeder Änderung: Kopie auf die Rückgängig-Liste */
  const merke = useCallback(() => {
    aufnehmen();
    // der Stand teilt alle unveränderten Zellen mit dem Stand davor (dem des Zeitraffers oder dem obersten der Liste)
    undo.current.push(schnappschuss(pRef.current, zr.current!.aus ? undo.current[undo.current.length - 1] : zr.current!.letzter));
    while (undo.current.length > 1 && (undo.current.length > UNDO_SCHRITTE || speicher(undo.current) > UNDO_PIXEL)) undo.current.shift();
    redoDavor.current = redo.current;
    redo.current = [];
    setStatus("ungespeichert");
  }, [aufnehmen]);
  const rueckgaengig = useCallback((vor: boolean) => {
    if (korrOffen.current) return;
    aufnehmen();
    const von = vor ? redo.current : undo.current, nach = vor ? undo.current : redo.current;
    const q = von.pop();
    if (!q) return;
    nach.push(schnappschuss(pRef.current, q));
    // die Stände der Liste sind eingefroren (sie teilen Zellen): weitergearbeitet wird auf einer Kopie
    pRef.current = klonen(q);
    setStatus("ungespeichert");
    neu();
  }, [neu, aufnehmen]);

  // ---- Speichern (verzögert nach jeder Änderung; sofort beim Verlassen und wenn das Fenster schließt)
  const speicherKette = useRef<Promise<boolean>>(Promise.resolve(true));
  const jetztSpeichern = useRef(() => speicherKette.current);
  /** Speichert Ausstehendes (nacheinander, nie zwei zugleich); false = hat nicht geklappt. */
  jetztSpeichern.current = () => {
    if (nurLesen || (status !== "ungespeichert" && status !== "fehler")) return speicherKette.current;
    return speicherKette.current = speicherKette.current.then(async () => {
      setStatus("speichert");
      try {
        // solange »Farben anpassen« offen ist, trägt das Projekt die Vorschau-Palette: gespeichert wird die echte
        const q = korr ? { ...pRef.current, palette: [...korr.alt] } : pRef.current, n = name.trim() || tr("Ohne Namen");
        await store.speichern(id, { name: n, daten: zuDaten(q), vorschau: vorschauPng(q) });
        setStatus(s => s === "speichert" ? "gespeichert" : s);
        setFehler("");
        gespeichert?.(n, q.breite, q.hoehe, q.bilder.length);
        return true;
      } catch (e) { setStatus("fehler"); setFehler(meldung(e)); return false; }
    });
  };
  useEffect(() => {
    if (nurLesen || status !== "ungespeichert" || korr) return;
    const t = setTimeout(() => void jetztSpeichern.current(), 1200);
    return () => clearTimeout(t);
  }, [ver, name, status, id, nurLesen, korr]);
  // das Hauptprogramm ruft dies, bevor es das Fenster schließt
  useEffect(() => {
    window.__pixelweaveFlush = () => jetztSpeichern.current();
    return () => { const rest = jetztSpeichern.current(); window.__pixelweaveFlush = () => rest; };
  }, []);
  /** Zur Bibliothek, sobald alles gespeichert ist. Klappt das nicht, bleibt der Editor beim ersten Mal offen und zeigt den Fehler. */
  const verlassen = async () => { if (await jetztSpeichern.current() || status === "fehler") zurueck(); };

  // ---- Ansicht einpassen
  const einpassen = useCallback(() => {
    const b = box.current;
    if (!b) return;
    const q = pRef.current, roh = Math.min(b.clientWidth / q.breite, b.clientHeight / q.hoehe) * 0.88;
    const zoom = [...ZOOMS].reverse().find(z => z <= roh) ?? 1;
    setAnsicht({ zoom, ox: Math.round((b.clientWidth - q.breite * zoom) / 2), oy: Math.round((b.clientHeight - q.hoehe * zoom) / 2) });
  }, []);
  useEffect(() => { einpassen(); }, [einpassen]);

  // ---- Zeichnen der Leinwand
  const zeichne = useCallback(() => {
    const c = canvas.current, b = box.current;
    if (!c || !b) return;
    const q = pRef.current, dpr = window.devicePixelRatio || 1, W = b.clientWidth, H = b.clientHeight;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const { zoom, ox, oy } = ansicht, bw = q.breite * zoom, bh = q.hoehe * zoom;
    // Schachbrett
    // Kästchen am Pixelraster ausgerichtet: groß gezoomt 2×2 je Pixel, klein gezoomt über ganze Pixel
    const kz = zoom >= 16 ? zoom / 2 : zoom * Math.max(1, Math.ceil(8 / zoom));
    ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, bw, bh); ctx.clip();
    for (let y = 0; y * kz < bh; y++) for (let x = 0; x * kz < bw; x++) {
      ctx.fillStyle = (x + y) % 2 ? "#cfcfcf" : "#f2f2f2";
      ctx.fillRect(ox + x * kz, oy + y * kz, kz, kz);
    }
    ctx.restore();
    const refZeichnen = () => {
      if (!referenz?.sichtbar) return;
      const f = Math.min(bw / referenz.bild.naturalWidth, bh / referenz.bild.naturalHeight) * referenz.skala / 100;
      const rw = referenz.bild.naturalWidth * f, rh = referenz.bild.naturalHeight * f;
      ctx.save(); ctx.globalAlpha = referenz.deckkraft / 100; ctx.imageSmoothingEnabled = true;
      ctx.beginPath(); ctx.rect(ox, oy, bw, bh); ctx.clip();
      ctx.drawImage(referenz.bild, ox + (bw - rw) / 2 + referenz.dx * bw / 100, oy + (bh - rh) / 2 + referenz.dy * bh / 100, rw, rh);
      ctx.restore();
    };
    if (!referenz?.oben) refZeichnen();
    ctx.imageSmoothingEnabled = false;
    const bi = Math.min(bild, q.bilder.length - 1);
    // Zusammensetzen kostet bei großen Bildern mit Ebenen und Modifiern Zeit: nur neu, wenn sich etwas geändert hat
    const stand = `${ver}|${strich.current}|${bi}|${q.breite}x${q.hoehe}`;
    const gemerkt = (art: string, key: string, baue: () => HTMLCanvasElement) => {
      const m = bildMerk.current;
      if (m[art]?.key !== key) m[art] = { key, c: baue() };
      return m[art].c;
    };
    if (opt.zwiebel) {
      if (bi > 0) { ctx.globalAlpha = 0.3; ctx.drawImage(gemerkt("davor", stand, () => bildCanvas(q, bi - 1)), ox, oy, bw, bh); }
      if (bi < q.bilder.length - 1) { ctx.globalAlpha = 0.15; ctx.drawImage(gemerkt("danach", stand, () => bildCanvas(q, bi + 1)), ox, oy, bw, bh); }
      ctx.globalAlpha = 1;
    }
    // aktuelles Bild, mit Vorschau der laufenden Form bzw. des verschobenen Ausschnitts
    const eid = q.ebenen.some(e => e.id === ebene) ? ebene : q.ebenen[q.ebenen.length - 1].id;
    const echt = q.zellen[eid][bi];
    const z = zug.current;
    const tv = trafoVorschau(q, echt, `${ver}|${auswahlVer}|${bi}|${eid}`);
    if (z?.art === "form" || z?.art === "schieben" || tv) {
      const mitVorschau = () => {
        const tmp = echt.slice();
        if (z?.art === "form") formSetzen(tmp, q, z);
        else if (z?.art === "schieben") einsetzen(tmp, q.breite, q.hoehe, z.teil, z.r.w, z.r.h, z.r.x + z.dx, z.r.y + z.dy);
        else if (tv) { leeren(tmp, q.breite, tv.r); einsetzen(tmp, q.breite, q.hoehe, tv.teil.teil, tv.teil.w, tv.teil.h, tv.x0, tv.y0); }
        q.zellen[eid][bi] = tmp;
        const c = rgbaCanvas(zusammensetzen(q, bi), q.breite, q.hoehe);
        q.zellen[eid][bi] = echt;
        return c;
      };
      // Drehen/Verformen steht still, solange nur die Maus wandert; Form und Verschieben ändern sich mit jedem Schritt
      ctx.drawImage(z?.art === "form" || z?.art === "schieben" ? mitVorschau() : gemerkt("trafo", `${stand}|${eid}|${trafoMerk.current?.schluessel}`, mitVorschau), ox, oy, bw, bh);
    } else ctx.drawImage(gemerkt("bild", `${stand}|${eid}`, () => rgbaCanvas(zusammensetzen(q, bi), q.breite, q.hoehe)), ox, oy, bw, bh);
    if (referenz?.oben) refZeichnen();
    ctx.imageSmoothingEnabled = false;
    // Raster
    if (opt.raster && zoom >= 6) {
      ctx.strokeStyle = "rgba(0,0,0,0.12)"; ctx.lineWidth = 1; ctx.beginPath();
      for (let x = 1; x < q.breite; x++) { ctx.moveTo(ox + x * zoom + 0.5, oy); ctx.lineTo(ox + x * zoom + 0.5, oy + bh); }
      for (let y = 1; y < q.hoehe; y++) { ctx.moveTo(ox, oy + y * zoom + 0.5); ctx.lineTo(ox + bw, oy + y * zoom + 0.5); }
      ctx.stroke();
    }
    if (q.kachel > 0) {
      ctx.strokeStyle = "rgba(59,93,201,0.7)"; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let x = q.kachel; x < q.breite; x += q.kachel) { ctx.moveTo(ox + x * zoom, oy); ctx.lineTo(ox + x * zoom, oy + bh); }
      for (let y = q.kachel; y < q.hoehe; y += q.kachel) { ctx.moveTo(ox, oy + y * zoom); ctx.lineTo(ox + bw, oy + y * zoom); }
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 1; ctx.strokeRect(ox - 0.5, oy - 0.5, bw + 1, bh + 1);
    // Auswahl
    // Auswahl: »Ameisen« an den Kanten der Maske; beim Ziehen das neue Rechteck bzw. der Lasso-Pfad
    const ameisen = (pfad: () => void) => {
      ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
      ctx.strokeStyle = "#000"; ctx.beginPath(); pfad(); ctx.stroke();
      ctx.strokeStyle = "#fff"; ctx.lineDashOffset = 3; ctx.beginPath(); pfad(); ctx.stroke();
      ctx.setLineDash([]); ctx.lineDashOffset = 0;
    };
    const a = auswahl.current;
    if (a && !(z?.art === "auswahl" && z.modus === "neu") && !(z?.art === "lasso" && z.modus === "neu")) {
      const sx = z?.art === "schieben" ? z.dx : 0, sy = z?.art === "schieben" ? z.dy : 0;
      const k = kanten(a);
      ameisen(() => { for (const [x0, y0, x1, y1] of k) { ctx.moveTo(ox + (x0 + sx) * zoom + 0.5, oy + (y0 + sy) * zoom + 0.5); ctx.lineTo(ox + (x1 + sx) * zoom + 0.5, oy + (y1 + sy) * zoom + 0.5); } });
    }
    if (z?.art === "auswahl" && zeiger.current) {
      const r = rahmenAus(z.start, zeiger.current);
      ameisen(() => ctx.rect(ox + r.x * zoom + 0.5, oy + r.y * zoom + 0.5, r.w * zoom - 1, r.h * zoom - 1));
    }
    if (z?.art === "lasso" && z.pfad.length) {
      ameisen(() => { z.pfad.forEach(([x, y], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, ox + (x + 0.5) * zoom, oy + (y + 0.5) * zoom)); ctx.closePath(); });
    }
    // Hitboxen und Anker des aktuellen Bildes
    if (wz === "box" || opt.boxen) {
      const bb = q.bilder[bi], zg = z?.art === "box" && zeiger.current ? [{ art: z.boxArt, ...rahmenAus(z.start, zeiger.current) }] : [];
      for (const x of [...(bb.boxen ?? []), ...zg]) {
        const f = BOX_ARTEN.find(a => a.id === x.art)!.farbe;
        ctx.fillStyle = f + "33"; ctx.fillRect(ox + x.x * zoom, oy + x.y * zoom, x.w * zoom, x.h * zoom);
        ctx.strokeStyle = f; ctx.lineWidth = 2; ctx.strokeRect(ox + x.x * zoom + 1, oy + x.y * zoom + 1, x.w * zoom - 2, x.h * zoom - 2);
      }
      if (bb.anker) {
        const ax = ox + (bb.anker[0] + 0.5) * zoom, ay = oy + (bb.anker[1] + 0.5) * zoom, l = Math.max(6, zoom);
        ctx.strokeStyle = "#000"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(ax - l, ay); ctx.lineTo(ax + l, ay); ctx.moveTo(ax, ay - l); ctx.lineTo(ax, ay + l); ctx.stroke();
        ctx.strokeStyle = "#facc15"; ctx.lineWidth = 1.5; ctx.stroke();
      }
      for (const [i, a] of (bb.punkte ?? []).entries()) {
        // Namen auf demselben Pixel untereinander schreiben
        const ty = 12 * bb.punkte!.slice(0, i).filter(x => x.x === a.x && x.y === a.y).length - 2;
        const ax = ox + (a.x + 0.5) * zoom, ay = oy + (a.y + 0.5) * zoom, l = Math.max(5, zoom / 2);
        ctx.strokeStyle = "#000"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(ax - l, ay); ctx.lineTo(ax + l, ay); ctx.moveTo(ax, ay - l); ctx.lineTo(ax, ay + l); ctx.stroke();
        ctx.font = "bold 11px sans-serif"; ctx.strokeText(a.name, ax + l + 2, ay + ty);
        ctx.strokeStyle = ctx.fillStyle = "#22d3ee"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillText(a.name, ax + l + 2, ay + ty);
      }
    }
    // Pixel-Prüfung: betroffene Pixel umrahmen
    if (markiert) {
      ctx.strokeStyle = "#ff00d4"; ctx.lineWidth = Math.max(1.5, Math.min(3, zoom / 4));
      for (const i of markiert) ctx.strokeRect(ox + (i % q.breite) * zoom + 1, oy + Math.floor(i / q.breite) * zoom + 1, zoom - 2, zoom - 2);
    }
    // Vektorformen: Punkte und Strecken der gewählten Form
    if (wz === "vektor") {
      for (const f of formenVon(q, eid, bi) ?? []) {
        const aktiv = f.id === wahl?.id, mx = (x: number) => ox + (x + 0.5) * zoom, my = (y: number) => oy + (y + 0.5) * zoom;
        ctx.strokeStyle = aktiv ? "#3b82f6" : "rgba(59,130,246,0.45)"; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
        ctx.beginPath(); f.punkte.forEach((k, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, mx(k.x), my(k.y)));
        if (f.zu) ctx.closePath();
        if (aktiv && wahl.baut && wahl.wo === `${eid}|${bi}` && zeiger.current) ctx.lineTo(mx(zeiger.current[0]), my(zeiger.current[1]));
        ctx.stroke(); ctx.setLineDash([]);
        if (!aktiv) continue;
        ctx.strokeStyle = "#1d4ed8";
        if (!wahl.baut) for (const m of mitten(f)) { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(mx(m.x), my(m.y), 3, 0, 7); ctx.fill(); ctx.stroke(); }
        f.punkte.forEach((k, i) => {
          ctx.fillStyle = i === wahl.punkt ? "#facc15" : "#fff";
          ctx.beginPath(); if (f.rund && !k.ecke) ctx.arc(mx(k.x), my(k.y), 5, 0, 7); else ctx.rect(mx(k.x) - 4, my(k.y) - 4, 8, 8); ctx.fill(); ctx.stroke();
        });
      }
    }
    // Zeiger: Pinselumriss
    const zp = zeiger.current;
    if (zp && !nurLesen && (wz === "stift" || wz === "radierer" || wz === "abtoenen")) {
      ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 1;
      const st = opt.form === "stempel" && wz !== "abtoenen" ? ablage.current : null;
      if (st) {
        // Stempel halb durchsichtig unter dem Zeiger
        const x0 = zp[0] - Math.floor(st.w / 2), y0 = zp[1] - Math.floor(st.h / 2), pal = q.palette.map(hexZuRgb), rgba = new Uint8ClampedArray(st.w * st.h * 4);
        st.teil.forEach((v, i) => { if (v) { const [r, g, b2] = pal[v - 1] ?? [255, 0, 255]; rgba.set([r, g, b2, 255], i * 4); } });
        ctx.globalAlpha = 0.55; ctx.drawImage(rgbaCanvas(rgba, st.w, st.h), ox + x0 * zoom, oy + y0 * zoom, st.w * zoom, st.h * zoom); ctx.globalAlpha = 1;
        ctx.strokeRect(ox + x0 * zoom + 0.5, oy + y0 * zoom + 0.5, st.w * zoom - 1, st.h * zoom - 1);
      } else for (const [x, y] of pinselPunkte(zp[0], zp[1], opt.groesse, opt.form === "spray" || opt.form === "stempel" ? "rund" : opt.form)) ctx.strokeRect(ox + x * zoom + 0.5, oy + y * zoom + 0.5, zoom - 1, zoom - 1);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- trafoVorschau liest dieselben Werte (trafo, wz)
  }, [ansicht, bild, ebene, opt, wz, nurLesen, trafo, ver, auswahlVer, markiert, referenz, wahl]);
  useEffect(() => { zeichne(); }, [zeichne, ver]);
  // Mausbewegungen bündeln: höchstens ein Neuzeichnen je Bildschirm-Bild
  const zeichneJetzt = useRef(zeichne);
  zeichneJetzt.current = zeichne;
  const bald = useRef(0);
  const zeichneBald = () => { if (!bald.current) bald.current = requestAnimationFrame(() => { bald.current = 0; zeichneJetzt.current(); }); };
  useEffect(() => () => cancelAnimationFrame(bald.current), []);
  useEffect(() => {
    const b = box.current;
    if (!b) return;
    const ro = new ResizeObserver(() => zeichne());
    ro.observe(b);
    return () => ro.disconnect();
  }, [zeichne]);

  // ---- Zeiger
  const pixelBei = (e: { clientX: number; clientY: number }): Punkt => {
    const r = canvas.current!.getBoundingClientRect();
    return [Math.floor((e.clientX - r.left - ansicht.ox) / ansicht.zoom), Math.floor((e.clientY - r.top - ansicht.oy) / ansicht.zoom)];
  };
  /** Zeigerposition in Pixeln mit Nachkommastellen (für den Drehwinkel) */
  const feinBei = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [(e.clientX - r.left - ansicht.ox) / ansicht.zoom, (e.clientY - r.top - ansicht.oy) / ansicht.zoom];
  };
  const innen = ([x, y]: Punkt) => x >= 0 && y >= 0 && x < p.breite && y < p.hoehe;

  /** ein Pinseltupfer: Form, Spiegeln, Dither; beim Muster malt »a« die Farbe `wert`, »b« die andere (`wert2`) */
  function malen(x: number, y: number, wert: number, wert2: number, alt?: Map<number, number>) {
    const q = pRef.current, z = q.zellen[ebeneOk][bildOk];
    strich.current++;
    const toenen = wz === "abtoenen" ? abtoenTabelle(q.palette, wert > 0 ? 1 : -1) : null;
    const form = toenen && (opt.form === "muster" || opt.form === "stempel") ? "quadrat" : opt.form;
    const m = !toenen && opt.form === "muster" ? alleMuster.find(k => k.id === opt.muster) ?? MUSTER[0] : null;
    for (const pt of pinselPunkte(x, y, opt.groesse, form, Math.random, opt.dichte / 100)) {
      for (const [a, b] of spiegelpunkte(pt, q.breite, q.hoehe, opt.spiegelX, opt.spiegelY)) {
        if (a < 0 || b < 0 || a >= q.breite || b >= q.hoehe || (opt.dither && !ditherAn(a, b))) continue;
        if (toenen) {
          // abtönen: jedes Pixel nur einmal je Strich, Durchsichtiges bleibt
          const i = b * q.breite + a;
          if (!z[i] || alt?.has(i)) continue;
          alt?.set(i, z[i]); z[i] = toenen[z[i]];
          continue;
        }
        let v = wert;
        // Muster: »b« mit durchsichtiger zweiter Farbe lässt den Pixel stehen (außer beim Radieren)
        if (m) { const mv = musterWert(m, a, b); if (!mv || (mv === 2 && !wert2 && wert)) continue; v = mv === 1 ? wert : wert2; }
        const i = b * q.breite + a;
        if (alt && !alt.has(i)) alt.set(i, z[i]);
        z[i] = v;
      }
    }
  }

  /**
   * Linie, Rechteck, Ellipse setzen (mit Spiegeln). Rechteck und Ellipse: Rand in der Farbe `wert`, Inneres in der
   * anderen Farbe aus »Farben« — ist die durchsichtig, bleibt nur der Rand. Mit Dither wird das Innere gerastert,
   * der Rand bleibt dicht; ohne Füllung wird der Rand gerastert.
   */
  function formSetzen(zl: Uint8Array, q: Projekt, z: { start: Punkt; ende: Punkt; wert: number; wert2: number }) {
    const dm = opt.dither ? ditherAn : undefined;
    const gespiegelt = (pts: Punkt[]) => pts.flatMap(pt => spiegelpunkte(pt, q.breite, q.hoehe, opt.spiegelX, opt.spiegelY));
    if (wz === "vieleck" || wz === "koerper") {
      // Rand in der gewählten Farbe; Flächen in der anderen, je Tonstufe entlang der Palette heller oder dunkler
      const [[x0, y0], [x1, y1]] = [z.start, z.ende];
      const e = wz === "vieleck" ? form2d(opt.formArt, x0, y0, x1, y1, opt) : koerper3d(opt.koerperArt, x0, y0, x1, y1);
      if (z.wert2) {
        const dunkler = abtoenTabelle(q.palette, -1), heller = abtoenTabelle(q.palette, 1), je = new Map<number, Punkt[]>();
        for (const [pt, t] of e.flaechen) {
          let v = z.wert2;
          for (let k = 0; k < Math.abs(t); k++) v = (t > 0 ? dunkler : heller)[v];
          (je.get(v) ?? je.set(v, []).get(v)!).push(pt);
        }
        for (const [v, pts] of je) setze(zl, q.breite, q.hoehe, gespiegelt(pts), v, dm);
        setze(zl, q.breite, q.hoehe, gespiegelt(e.rand), z.wert);
      } else setze(zl, q.breite, q.hoehe, gespiegelt(e.rand), z.wert, dm);
      return;
    }
    if (wz !== "linie" && z.wert2) {
      const rand = formPunkte(z, wz, false), aufRand = new Set(rand.map(([x, y]) => `${x},${y}`));
      const innen = formPunkte(z, wz, true).filter(([x, y]) => !aufRand.has(`${x},${y}`));
      setze(zl, q.breite, q.hoehe, gespiegelt(innen), z.wert2, dm);
      setze(zl, q.breite, q.hoehe, gespiegelt(rand), z.wert);
    } else setze(zl, q.breite, q.hoehe, gespiegelt(formPunkte(z, wz, false)), z.wert, dm);
  }

  /** Inhalt der Ablage mittig auf (x, y) setzen; radieren macht seine Pixel durchsichtig */
  function stempeln([x, y]: Punkt, radieren: boolean) {
    const a = ablage.current, q = pRef.current, z = q.zellen[ebeneOk][bildOk];
    if (!a) return;
    strich.current++;
    const x0 = x - Math.floor(a.w / 2), y0 = y - Math.floor(a.h / 2);
    for (let j = 0; j < a.h; j++) for (let i = 0; i < a.w; i++) {
      const v = a.teil[j * a.w + i], px = x0 + i, py = y0 + j;
      if (v && px >= 0 && py >= 0 && px < q.breite && py < q.hoehe) z[py * q.breite + px] = radieren ? 0 : v;
    }
  }

  /** pixelgenau: ein Eck-Pixel zwischen zwei schräg benachbarten Punkten wird zurückgenommen (keine »L«-Treppen) */
  function eckeWeg(z: Extract<Zug, { art: "malen" }>) {
    const f = z.pfad, n = f.length;
    if (wz === "abtoenen" || !opt.pixelgenau || opt.groesse !== 1 || opt.form === "spray" || opt.form === "muster" || n < 3) return;
    const [a, b, c] = [f[n - 3], f[n - 2], f[n - 1]];
    const nah = (u: Punkt, v: Punkt) => Math.abs(u[0] - v[0]) + Math.abs(u[1] - v[1]) === 1;
    if (!(nah(a, b) && nah(b, c) && Math.abs(a[0] - c[0]) === 1 && Math.abs(a[1] - c[1]) === 1)) return;
    const q = pRef.current, zelleJetzt = q.zellen[ebeneOk][bildOk];
    strich.current++;
    for (const [x, y] of spiegelpunkte(b, q.breite, q.hoehe, opt.spiegelX, opt.spiegelY)) {
      const i = y * q.breite + x;
      if (z.alt.has(i)) zelleJetzt[i] = z.alt.get(i)!;
    }
    f.splice(n - 2, 1);
  }

  function nimmFarbe([x, y]: Punkt, slot: 0 | 1) {
    const q = pRef.current;
    for (let k = q.ebenen.length - 1; k >= 0; k--) {
      const e = q.ebenen[k];
      if (!e.sichtbar) continue;
      const v = q.zellen[e.id][bildOk][y * q.breite + x];
      if (v) { setFarbe(f => slot ? [f[0], v] : [v, f[1]]); return; }
    }
    setFarbe(f => slot ? [f[0], 0] : [0, f[1]]);
  }

  function runter(e: RPointerEvent<HTMLCanvasElement>) {
    e.preventDefault();
    if (korrOffen.current) return;
    canvas.current!.setPointerCapture(e.pointerId);
    if (e.pointerType === "pen") stiftZeit.current = performance.now();
    if (e.pointerType === "touch") {
      // Handballen: kurz nach dem Stift zählt eine Berührung nicht
      if (performance.now() - stiftZeit.current < 800) return;
      finger.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (finger.current.size >= 2) { gesteStarten(); return; }
    }
    // ein zweiter Zeiger (Maus neben dem Finger) stört einen laufenden Zug nicht
    if (zug.current && zugZeiger.current !== e.pointerId) return;
    zugZeiger.current = e.pointerId;
    const pt = pixelBei(e);
    zeiger.current = pt;
    koordZeigen();
    if (e.button === 1 || leertaste.current || nurLesen || wz === "hand") {
      zug.current = { art: "pan", sx: e.clientX, sy: e.clientY, ox: ansicht.ox, oy: ansicht.oy };
      return;
    }
    const slot = e.button === 2 ? 1 : 0, wert = wz === "radierer" ? 0 : farbe[slot];
    const ebeneObj = p.ebenen.find(x => x.id === ebeneOk)!;
    if (!ebeneObj.sichtbar && ["stift", "radierer", "abtoenen", "fuellen", "linie", "rechteck", "ellipse", "vieleck", "koerper", "verschieben", "drehen", "verformen"].includes(wz)) {
      setFehler(tr("Diese Ebene ist ausgeblendet — erst einblenden (👁), dann zeichnen.")); return;
    }
    if (formenVon(p, ebeneOk, bildOk) && ["stift", "radierer", "abtoenen", "fuellen", "linie", "rechteck", "ellipse", "vieleck", "koerper", "verschieben"].includes(wz) && !e.altKey && !vektorAn) {
      setFehler(tr("Hier liegen Vektorformen. Mit der Formen-Feder (F) ändern, dort »▦ Rastern« wählen oder auf einer anderen Ebene malen.")); return;
    }
    // Alt bei den Mal- und Formwerkzeugen: kurz Pipette (links die linke, rechts die rechte Farbe)
    if (e.altKey && ["stift", "radierer", "fuellen", "linie", "rechteck", "ellipse", "vieleck", "koerper"].includes(wz)) { if (innen(pt)) nimmFarbe(pt, slot); return; }
    // Klick neben die Auswahl hebt sie auf: beim Verschieben überall daneben, sonst neben dem Bild.
    // Shift/Alt ändern die Auswahl weiter; Drehen und Verformen werden auch von außen gezogen.
    const a = auswahl.current;
    if (a && !e.shiftKey && !e.altKey && slot === 0 && wz !== "drehen" && wz !== "verformen" && wz !== "spiegeln" && wz !== "transformieren") {
      const nurAufheben = wz === "verschieben" && !drin(a, pt[0], pt[1]);
      if (nurAufheben || !innen(pt)) auswahlAufheben();
      if (nurAufheben) return;
    }
    switch (wz) {
      case "stift": case "radierer": {
        const wert2 = wz === "radierer" ? 0 : farbe[1 - slot];
        if (opt.form === "stempel") {
          if (!ablage.current) { setFehler(tr("Für den Stempel erst etwas auswählen und kopieren (Strg+C) — oder »📋 aus Auswahl« drücken.")); return; }
          merke(); stempeln(pt, wz === "radierer");
          zug.current = { art: "malen", letzter: pt, wert, wert2, pfad: [pt], alt: new Map(), stempel: pt }; neu(); break;
        }
        merke(); const alt = new Map<number, number>(); malen(pt[0], pt[1], wert, wert2, alt);
        zug.current = { art: "malen", letzter: pt, wert, wert2, pfad: [pt], alt }; neu(); break;
      }
      case "abtoenen": {
        // links dunkler, rechts heller
        merke(); const alt = new Map<number, number>(), richtung = slot ? 1 : -1;
        malen(pt[0], pt[1], richtung, 0, alt);
        zug.current = { art: "malen", letzter: pt, wert: richtung, wert2: 0, pfad: [pt], alt }; neu(); break;
      }
      case "fuellen":
        if (!innen(pt)) return;
        merke();
        for (const [x, y] of spiegelpunkte(pt, p.breite, p.hoehe, opt.spiegelX, opt.spiegelY)) fuellen(zelle(), p.breite, p.hoehe, x, y, wert, opt.global, opt.dither ? ditherAn : undefined);
        neu(); break;
      case "linie": case "rechteck": case "ellipse": case "vieleck": case "koerper":
        zug.current = { art: "form", start: pt, ende: pt, wert, wert2: farbe[1 - slot] }; zeichne(); break;
      case "pipette":
        if (innen(pt)) nimmFarbe(pt, slot);
        break;
      case "vektor": vektorRunter(e, pt, slot); break;
      case "auswahl":
        zug.current = { art: "auswahl", start: pt, modus: auswahlModus(e) }; zeichne(); break;
      case "box": {
        if (!innen(pt)) return;
        const b = p.bilder[bildOk];
        if (opt.boxArt === "punkt") {
          if (!e.altKey) aendern(() => punktSetzen(b, opt.punkt, [pt[0], pt[1]]));
          else if (b.punkte?.some(x => x.name === opt.punkt)) aendern(() => punktSetzen(b, opt.punkt, null));
          break;
        }
        if (e.altKey) { const k = boxBei(b.boxen, pt[0], pt[1]); if (k >= 0) aendern(() => { b.boxen!.splice(k, 1); if (!b.boxen!.length) delete b.boxen; }); break; }
        if (opt.boxArt === "anker") { aendern(() => { b.anker = [pt[0], pt[1]]; }); break; }
        zug.current = { art: "box", start: pt, boxArt: opt.boxArt }; zeichne(); break;
      }
      case "lasso": {
        // magnetisch: an Umrisse und Farbgrenzen der aktiven Ebene einrasten
        const magnet = opt.magnet ? kantenPixel(zelle(), p.breite, p.hoehe) : null;
        zug.current = { art: "lasso", pfad: [magnet ? einrasten(magnet, p.breite, p.hoehe, pt[0], pt[1], MAGNET) : pt], modus: auswahlModus(e), magnet }; zeichne(); break;
      }
      case "zauberstab":
        if (!innen(pt)) return;
        auswahl.current = kombinieren(auswahl.current, zauberstab(zelle(), p.breite, p.hoehe, pt[0], pt[1], opt.global), auswahlModus(e), p.breite, p.hoehe);
        setAuswahlVer(v => v + 1); zeichne(); break;
      case "drehen": {
        // um die Mitte der Auswahl: der Winkel folgt dem Zeiger
        const r = auswahl.current ?? { x: 0, y: 0, w: p.breite, h: p.hoehe }, [fx, fy] = feinBei(e), mx = r.x + r.w / 2, my = r.y + r.h / 2;
        zug.current = { art: "drehen", mx, my, a0: Math.atan2(fy - my, fx - mx), w0: trafo.winkel };
        break;
      }
      case "spiegeln":
        // Klick: links ⇆, rechts ⇅
        umformen(slot === 0 ? SPIEGELN_H : SPIEGELN_V, "ganz"); break;
      case "verformen":
        zug.current = { art: "verformen", sx: e.clientX, sy: e.clientY, w0: trafo.v.wert, x0: trafo.v.kippX };
        break;
      case "verschieben": {
        const r: Auswahl = auswahl.current ?? { x: 0, y: 0, w: p.breite, h: p.hoehe };
        merke();
        const teil = ausschnittAuswahl(zelle(), p.breite, r);
        leeren(zelle(), p.breite, r);
        zug.current = { art: "schieben", start: pt, teil, r, dx: 0, dy: 0 };
        zeichne(); break;
      }
    }
  }

  /** Index des Punkts, den der Zeiger trifft (7 Bildschirmpixel Fangradius) */
  function trifft(punkte: { x: number; y: number }[], e: { clientX: number; clientY: number }) {
    const [fx, fy] = feinBei(e), tol = Math.max(0.6, 7 / ansicht.zoom);
    let best = -1, bd = tol;
    punkte.forEach((k, i) => { const d = Math.hypot(k.x + 0.5 - fx, k.y + 0.5 - fy); if (d <= bd) { bd = d; best = i; } });
    return best;
  }
  const gewaehlteForm = () => formenVon(pRef.current, ebeneOk, bildOk)?.find(f => f.id === wahl?.id) ?? null;
  /** eine Änderung an den Formen dieser Zelle: merken, ändern, neu rastern */
  function formenAendern(f: (liste: Form[]) => Form[]) {
    if (nurLesen) return;
    merke();
    const b = pRef.current.bilder[bildOk];
    (b.formen ??= {})[ebeneOk] = f(b.formen[ebeneOk] ?? []);
    zelleZeichnen(pRef.current, ebeneOk, bildOk);
    strich.current++;
    neu();
  }
  const formAendern = (f: (x: Form) => void) => { if (wahl) formenAendern(l => { l.filter(x => x.id === wahl.id).forEach(f); return l; }); };
  const formWeg = () => { if (!wahl) return; formenAendern(l => l.filter(x => x.id !== wahl.id)); setWahl(null); };
  const punktWeg = () => {
    const f = gewaehlteForm();
    if (!f || !wahl || wahl.punkt < 0 || f.koerper) return;
    if (f.punkte.length <= 2) return formWeg();
    formAendern(x => { x.punkte.splice(wahl.punkt, 1); });
    setWahl({ ...wahl, punkt: -1 });
  };
  const hier = `${ebeneOk}|${bildOk}`;
  const baut = !!wahl?.baut && wahl.wo === hier;
  /** die entstehende Form beenden; ein einzelner Punkt bleibt als Punkt stehen */
  const formFertig = () => setWahl(w => w && { ...w, baut: false });

  function vektorRunter(e: RPointerEvent<HTMLCanvasElement>, pt: Punkt, slot: 0 | 1) {
    const liste = formenVon(p, ebeneOk, bildOk) ?? [], akt = liste.find(f => f.id === wahl?.id);
    if (akt && baut) {
      const k = trifft(akt.punkte, e);
      // Klick auf den ersten Punkt schließt, auf den letzten beendet offen
      if (k === 0 && akt.punkte.length > 2) { formAendern(x => { x.zu = true; x.fuell = farbe[1 - slot]; }); formFertig(); return; }
      if (k >= 0 && k === akt.punkte.length - 1) { formFertig(); return; }
      if (akt.punkte.length >= MAX_KNOTEN) { formFertig(); return; }
      formAendern(x => { x.punkte.push({ x: pt[0], y: pt[1] }); });
      setWahl({ ...wahl!, punkt: akt.punkte.length - 1 });
      return;
    }
    const ziehen = (id: string, k: number, gemerkt = false) => { zug.current = { art: "vektor", id, k, letzter: pt, gemerkt }; };
    if (akt) {
      const k = trifft(akt.punkte, e);
      if (k >= 0 && e.altKey) {
        if (akt.koerper) return;
        if (akt.punkte.length <= 2) return formWeg();
        formAendern(x => { x.punkte.splice(k, 1); }); setWahl({ id: akt.id, punkt: -1, baut: false, wo: hier }); return;
      }
      if (k >= 0) { setWahl({ id: akt.id, punkt: k, baut: false, wo: hier }); ziehen(akt.id, k); zeichne(); return; }
      const m = mitten(akt), mk = trifft(m, e);
      if (mk >= 0 && akt.punkte.length < MAX_KNOTEN) {
        const nach = m[mk].nach;
        formAendern(x => { x.punkte.splice(nach + 1, 0, { x: pt[0], y: pt[1] }); });
        setWahl({ id: akt.id, punkt: nach + 1, baut: false, wo: hier }); ziehen(akt.id, nach + 1, true); return;
      }
    }
    const t = formBei(liste, pt[0], pt[1]);
    if (t >= 0) { setWahl({ id: liste[t].id, punkt: -1, baut: false, wo: hier }); ziehen(liste[t].id, -1); zeichne(); return; }
    if (akt) { setWahl(null); zeichne(); return; }
    if (liste.length >= MAX_FORMEN || !innen(pt)) return;
    const id = neueId();
    const form: Form = { id, punkte: [{ x: pt[0], y: pt[1] }], zu: false, rund: opt.vektorRund, rand: farbe[slot], fuell: 0 };
    // gemalte Pixel nicht überschreiben: dann bekommt die Form eine eigene Ebene darüber
    if (!formenVon(p, ebeneOk, bildOk) && zelle().some(v => v)) {
      if (p.ebenen.length >= MAX_EBENEN) { setFehler(tr("Für Formen braucht es eine leere Ebene, aber mehr Ebenen gehen nicht.")); return; }
      const nid = neueId();
      merke();
      p.ebenen.splice(p.ebenen.findIndex(x => x.id === ebeneOk) + 1, 0, { id: nid, name: tr("Formen"), sichtbar: true, deckkraft: 1 });
      p.zellen[nid] = p.bilder.map(() => leereZelle(p));
      (p.bilder[bildOk].formen ??= {})[nid] = [form];
      zelleZeichnen(p, nid, bildOk);
      setEbene(nid); neu();
      setWahl({ id, punkt: 0, baut: true, wo: `${nid}|${bildOk}` });
      return;
    }
    formenAendern(l => [...l, form]);
    setWahl({ id, punkt: 0, baut: true, wo: hier });
  }

  /** die gewählte Vektorform dieser Zelle, mit ihren Pixeln als Auswahl (für »Effekte erzeugen«); sonst null */
  const formWahl = bewegungOffen ? (() => {
    const f = gewaehlteForm();
    const a = f && ausMaske(rastern([f], p.breite, p.hoehe).map(v => (v ? 1 : 0)), p.breite, p.hoehe);
    return f && a ? { form: f, auswahl: a } : null;
  })() : null;
  /** Vektormodus der Form-Werkzeuge ist an (Linie, Rechteck, Ellipse, Form, Körper) */
  const vektorAn = opt.vektorModus && FORM_WERKZEUGE.includes(wz as FormWerkzeug);
  /**
   * Ebene für eine neue Vektorform: die aktive, wenn sie schon Formen hat; sonst eine andere sichtbare Ebene mit Formen,
   * dann die leere aktive Ebene, zuletzt eine neue Ebene »Formen« darüber (`neu`).
   */
  function vektorZiel(q: Projekt): { id: string; neu: boolean; hinweis?: string } {
    const hat = (id: string) => !!formenVon(q, id, bildOk);
    if (hat(ebeneOk)) return { id: ebeneOk, neu: false };
    const andere = q.ebenen.find(e => e.sichtbar && hat(e.id));
    if (andere) return { id: andere.id, neu: false, hinweis: tr("Form auf Ebene »{0}«, die schon Vektorformen enthält.", andere.name) };
    if (!q.zellen[ebeneOk][bildOk].some(v => v)) return { id: ebeneOk, neu: false };
    return { id: "", neu: true, hinweis: tr("Neue Ebene »Formen« für Vektorformen angelegt.") };
  }
  function vektorFormSetzen(z: { start: Punkt; ende: Punkt; wert: number; wert2: number }) {
    const q = pRef.current;
    const form = formAusRahmen(wz as FormWerkzeug, z.start, z.ende, { id: neueId(), rand: z.wert, fuell: z.wert2, palette: q.palette, form2d: opt.formArt, koerper: opt.koerperArt, einst: opt });
    if (!form) { zeichne(); return; }
    const ziel = vektorZiel(q);
    if (ziel.neu && q.ebenen.length >= MAX_EBENEN) { setFehler(tr("Für Vektorformen braucht es eine freie Ebene, aber mehr Ebenen gehen nicht.")); zeichne(); return; }
    if ((formenVon(q, ziel.id, bildOk)?.length ?? 0) >= MAX_FORMEN) { setFehler(tr("Mehr als {0} Formen je Ebene gehen nicht.", MAX_FORMEN)); zeichne(); return; }
    let id = ziel.id;
    aendern(() => {
      if (ziel.neu) {
        id = neueId();
        q.ebenen.splice(q.ebenen.findIndex(x => x.id === ebeneOk) + 1, 0, { id, name: tr("Formen"), sichtbar: true, deckkraft: 1 });
        q.zellen[id] = q.bilder.map(() => leereZelle(q));
      }
      const b = q.bilder[bildOk];
      (b.formen ??= {})[id] = [...(b.formen[id] ?? []), form];
      zelleZeichnen(q, id, bildOk);
    });
    if (id !== ebeneOk) setEbene(id);
    if (ziel.hinweis) setHinweis(ziel.hinweis);
  }

  /** die Formen dieser Zelle werden normale Pixel */
  const formenRastern = () => { aendern(() => { const b = p.bilder[bildOk]; delete b.formen?.[ebeneOk]; if (b.formen && !Object.keys(b.formen).length) delete b.formen; }); setWahl(null); };
  /** zwischen diesem und dem nächsten Bild: Punkte gleicher Formen anteilig verschieben */
  const formenUeberblenden = (n: number) => {
    const a = formenVon(p, ebeneOk, bildOk), b = formenVon(p, ebeneOk, bildOk + 1);
    if (!a || !b) return;
    const anzahl = Math.min(n, MAX_BILDER - p.bilder.length);
    if (anzahl < 1) return setFehler(tr("Mehr als {0} Bilder gehen nicht.", MAX_BILDER));
    aendern(() => {
      for (let i = 0; i < anzahl; i++) {
        bildEinfuegen(p, bildOk + i, false);
        const neuBild = bildOk + i + 1;
        // die anderen Ebenen bleiben wie im ersten Bild
        for (const e of p.ebenen) p.zellen[e.id][neuBild] = p.zellen[e.id][bildOk].slice();
        const formen = formenKopie(p.bilder[bildOk].formen!);
        formen[ebeneOk] = formenZwischen(a, b, (i + 1) / (anzahl + 1));
        p.bilder[neuBild] = { dauer: p.bilder[bildOk].dauer, ...bildZusatz(p.bilder[bildOk]), formen };
        zelleZeichnen(p, ebeneOk, neuBild);
      }
    });
    setBereich([bildOk, bildOk + anzahl + 1]);
  };
  useEffect(() => { if (wz !== "vektor") setWahl(null); }, [wz]);
  /** Zwei (oder drei) Finger liegen auf: den laufenden Zug zurücknehmen, ab jetzt verschieben und zoomen */
  function gesteStarten() {
    zugAbbrechen();
    const [a, b] = [...finger.current.values()], r = canvas.current!.getBoundingClientRect();
    geste.current = {
      abstand: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2 - r.left, my: (a.y + b.y) / 2 - r.top,
      stufe: Math.max(0, ZOOMS.indexOf(ansicht.zoom)), zoom: ansicht.zoom, ox: ansicht.ox, oy: ansicht.oy,
      zeit: performance.now(), bewegt: geste.current?.bewegt ?? false, anzahl: Math.max(finger.current.size, geste.current?.anzahl ?? 0),
    };
  }
  /** einen begonnenen Zug verwerfen; was er schon gemalt hat, verschwindet wieder */
  function zugAbbrechen() {
    const z = zug.current;
    zug.current = null;
    if (!z) return;
    if (z.art === "malen" || z.art === "schieben" || (z.art === "vektor" && z.gemerkt)) {
      const q = undo.current.pop();
      if (q) pRef.current = klonen(q);
      // der abgebrochene Zug hat »Wiederholen« geleert: zurückgeben
      redo.current = redoDavor.current;
      neu();
    } else zeichneBald();
  }
  const koordZeigen = () => {
    const z = zeiger.current, q = pRef.current;
    if (koord.current) koord.current.textContent = z && z[0] >= 0 && z[1] >= 0 && z[0] < q.breite && z[1] < q.hoehe ? `x ${z[0]} · y ${z[1]}` : "—";
  };

  function bewegen(e: RPointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === "pen") stiftZeit.current = performance.now();
    if (e.pointerType === "touch" && finger.current.has(e.pointerId)) {
      finger.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const g = geste.current;
      if (g) {
        if (finger.current.size < 2) return; // ein Finger ist schon wieder oben: warten, bis alle weg sind
        const [a, b] = [...finger.current.values()], r = canvas.current!.getBoundingClientRect();
        const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top, verhaeltnis = Math.hypot(a.x - b.x, a.y - b.y) / g.abstand;
        const stufe = Math.max(0, Math.min(ZOOMS.length - 1, g.stufe + Math.round(Math.log(verhaeltnis) / Math.log(1.3)))), nz = ZOOMS[stufe];
        if (stufe !== g.stufe || Math.hypot(mx - g.mx, my - g.my) > 8) g.bewegt = true;
        // der Punkt unter der Mitte der Finger bleibt unter ihr
        if (g.bewegt) setAnsicht({ zoom: nz, ox: Math.round(mx - (g.mx - g.ox) * nz / g.zoom), oy: Math.round(my - (g.my - g.oy) * nz / g.zoom) });
        return;
      }
    }
    const z = zug.current;
    if (z && zugZeiger.current !== e.pointerId) return;
    const pt = pixelBei(e);
    zeiger.current = pt;
    koordZeigen();
    if (!z) { zeichneBald(); return; }
    if (z.art === "vektor") {
      const dx = pt[0] - z.letzter[0], dy = pt[1] - z.letzter[1];
      if (!dx && !dy) return;
      const b = pRef.current.bilder[bildOk], f = b.formen?.[ebeneOk]?.find(x => x.id === z.id);
      if (!f) return;
      if (!z.gemerkt) { merke(); z.gemerkt = true; }
      // nach dem Merken: die lebende Form ändern
      (z.k < 0 ? f.punkte : [f.punkte[z.k]]).forEach(k => { if (k) { k.x += dx; k.y += dy; } });
      z.letzter = pt;
      zelleZeichnen(pRef.current, ebeneOk, bildOk);
      strich.current++; zeichneBald(); return;
    }
    if (z.art === "pan") { setAnsicht(a => ({ ...a, ox: z.ox + e.clientX - z.sx, oy: z.oy + e.clientY - z.sy })); return; }
    if (z.art === "drehen") {
      const [fx, fy] = feinBei(e);
      let w = z.w0 + (Math.atan2(fy - z.my, fx - z.mx) - z.a0) * 180 / Math.PI;
      w = ((Math.round(w) + 540) % 360) - 180;
      if (e.shiftKey) w = Math.round(w / 15) * 15;
      setTrafo(t => ({ ...t, winkel: w }));
      return;
    }
    if (z.art === "verformen") {
      // 3D drehen: waagrecht ziehen dreht um y, senkrecht um x; Bogen/Welle: waagrecht ändert den Ausschlag
      const d = Math.round((e.clientX - z.sx) / ansicht.zoom), dy = Math.round((e.clientY - z.sy) / ansicht.zoom), kippen = trafo.v.art === "kippen";
      const g = kippen ? 80 : 64, klemm = (x: number) => Math.max(-g, Math.min(g, x));
      setTrafo(t => ({ ...t, v: kippen ? { ...t.v, wert: klemm(z.w0 + d * 2), kippX: klemm(z.x0 + dy * 2) } : { ...t.v, wert: klemm(z.w0 + d) } }));
      return;
    }
    if (z.art === "malen" && z.stempel) {
      // Stempel: erst wieder, wenn der Zeiger eine Stempelbreite weiter ist
      const a = ablage.current;
      if (a && Math.max(Math.abs(pt[0] - z.stempel[0]) / a.w, Math.abs(pt[1] - z.stempel[1]) / a.h) >= 1) { stempeln(pt, wz === "radierer"); z.stempel = pt; }
      z.letzter = pt; zeichneBald(); return;
    }
    if (z.art === "malen") {
      for (const [x, y] of linie(z.letzter[0], z.letzter[1], pt[0], pt[1]).slice(1)) {
        malen(x, y, z.wert, z.wert2, z.alt);
        z.pfad.push([x, y]);
        eckeWeg(z);
      }
      z.letzter = pt; zeichneBald(); return;
    }
    if (z.art === "form") { z.ende = e.shiftKey ? gerade(z.start, pt, wz === "linie") : pt; zeichneBald(); return; }
    if (z.art === "schieben") { z.dx = pt[0] - z.start[0]; z.dy = pt[1] - z.start[1]; zeichneBald(); return; }
    if (z.art === "lasso") {
      z.pfad.push(...lassoStueck(z, z.pfad[z.pfad.length - 1], pt, true));
    }
    zeichneBald();
  }

  /** nächstes Lasso-Stück von l nach pt (ohne l): magnetisch entlang der Kante, sonst gerade */
  function lassoStueck(z: { magnet: Uint8Array | null }, l: Punkt, pt: Punkt, rasten: boolean): Punkt[] {
    const q = pRef.current, k = z.magnet;
    const ziel = k && rasten ? einrasten(k, q.breite, q.hoehe, pt[0], pt[1], MAGNET) : pt;
    if (l[0] === ziel[0] && l[1] === ziel[1]) return [];
    const weit = Math.max(Math.abs(ziel[0] - l[0]), Math.abs(ziel[1] - l[1]));
    return ((k && kantenWeg(k, q.breite, q.hoehe, l, ziel, 2 * weit + 6)) || linie(l[0], l[1], ziel[0], ziel[1])).slice(1);
  }

  function hoch(e: RPointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === "touch" && finger.current.delete(e.pointerId) && geste.current) {
      // Geste endet, wenn alle Finger oben sind; kurz getippt ohne Bewegung: zwei Finger = rückgängig, drei = wiederholen
      if (finger.current.size > 0) return;
      const g = geste.current;
      geste.current = null;
      if (!g.bewegt && performance.now() - g.zeit < 350 && !nurLesen) rueckgaengig(g.anzahl >= 3);
      return;
    }
    if (zugZeiger.current !== e.pointerId) return;
    const z = zug.current;
    zug.current = null;
    if (!z) return;
    const q = pRef.current;
    if (z.art === "form") {
      if (vektorAn) vektorFormSetzen(z);
      else {
        merke();
        formSetzen(zelle(), q, z);
        neu();
      }
    } else if (z.art === "auswahl" && zeiger.current) {
      const r = rahmenAus(z.start, zeiger.current), k = schneide(r, q);
      // ein einzelner Klick ohne Shift/Alt hebt die Auswahl auf
      auswahl.current = z.modus === "neu" && !(k && (k.w > 1 || k.h > 1)) ? null : kombinieren(auswahl.current, k, z.modus, q.breite, q.hoehe);
      setAuswahlVer(v => v + 1); zeichne();
    } else if (z.art === "box" && zeiger.current) {
      const r = rahmenAus(z.start, zeiger.current), b = kappen({ art: z.boxArt, ...r }, q.breite, q.hoehe), bild = q.bilder[bildOk];
      if (b) aendern(() => { (bild.boxen ??= []).push(b); if (bild.boxen.length > 16) bild.boxen.shift(); });
      else zeichne();
    } else if (z.art === "lasso") {
      // magnetisch die Lücke zum Anfang entlang der Kante schließen
      if (z.magnet && z.pfad.length > 2) z.pfad.push(...lassoStueck(z, z.pfad[z.pfad.length - 1], z.pfad[0], false).slice(0, -1));
      auswahl.current = z.modus === "neu" && z.pfad.length < 3 ? null : kombinieren(auswahl.current, lasso(z.pfad, q.breite, q.hoehe), z.modus, q.breite, q.hoehe);
      setAuswahlVer(v => v + 1); zeichne();
    } else if (z.art === "schieben") {
      einsetzen(zelle(), q.breite, q.hoehe, z.teil, z.r.w, z.r.h, z.r.x + z.dx, z.r.y + z.dy);
      // die Maske wandert mit (ragt sie hinaus, bleibt nur der sichtbare Teil)
      if (auswahl.current) auswahl.current = innerhalb({ ...auswahl.current, x: auswahl.current.x + z.dx, y: auswahl.current.y + z.dy }, q);
      neu();
    } else if (z.art === "malen" || (z.art === "vektor" && z.gemerkt)) neu();
  }

  /** eine Zoomstufe weiter um einen Punkt der Leinwand (ohne Punkt: um die Mitte) */
  function zoomen(richtung: 1 | -1, mx?: number, my?: number) {
    const b = box.current;
    const cx = mx ?? (b ? b.clientWidth / 2 : 0), cy = my ?? (b ? b.clientHeight / 2 : 0);
    setAnsicht(a => {
      const k = ZOOMS.indexOf(a.zoom), nz = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (k < 0 ? 5 : k) + richtung))];
      return { zoom: nz, ox: Math.round(cx - (cx - a.ox) * nz / a.zoom), oy: Math.round(cy - (cy - a.oy) * nz / a.zoom) };
    });
  }
  function rad(e: RWheelEvent) {
    const weg = e.deltaY || e.deltaX;
    // Alt+Rad: Pinselgröße, Alt+Shift+Rad: Pinselform
    if (e.altKey) {
      const d = weg < 0 ? 1 : -1, n = PINSEL_FORMEN.length;
      if (e.shiftKey) setOpt(o => ({ ...o, form: PINSEL_FORMEN[(PINSEL_FORMEN.findIndex(f => f.id === o.form) + d + n) % n].id }));
      else setOpt(o => ({ ...o, groesse: Math.max(1, Math.min(MAX_PINSEL, o.groesse + d)) }));
      return;
    }
    // Mausrad: Zoom um den Zeiger. Ein Touchpad schickt viele kleine Schritte (und beim Spreizen »Strg+Rad«):
    // sie werden gesammelt, bis eine Zoomstufe voll ist.
    const voll = e.ctrlKey || e.metaKey ? 12 : 60;
    radSumme.current = Math.sign(weg) === Math.sign(radSumme.current) ? radSumme.current + weg : weg;
    if (Math.abs(radSumme.current) < voll) return;
    const richtung = radSumme.current < 0 ? 1 : -1;
    radSumme.current = 0;
    const r = canvas.current!.getBoundingClientRect();
    zoomen(richtung, e.clientX - r.left, e.clientY - r.top);
  }
  // der Editor füllt das Fenster: das Rad gehört der Leinwand (kein Seitenscrollen, kein Browser-Zoom)
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const h = (e: WheelEvent) => e.preventDefault();
    c.addEventListener("wheel", h, { passive: false });
    return () => c.removeEventListener("wheel", h);
  }, []);

  // ---- Drehen und Verformen
  /** steht für dieses Werkzeug eine Änderung aus? */
  const trafoOffen = (art: Werkzeug) => (art === "drehen" && trafo.winkel % 360 !== 0) || (art === "verformen" && verformAktiv(trafo.v));
  const trafoAn = trafoOffen(wz);
  /** Ergebnis für eine Zelle: Auswahl (sonst alles) herausnehmen, umrechnen, mittig wieder einsetzen */
  function trafoRechnen(z: Uint8Array, q: Projekt, art: Werkzeug = wz) {
    const r: Auswahl = auswahl.current ?? { x: 0, y: 0, w: q.breite, h: q.hoehe };
    const t: Teil = { teil: ausschnittAuswahl(z, q.breite, r), w: r.w, h: r.h };
    // Seitenansicht: dasselbe Rechteck aus dem gewählten Bild (ohne Maske), Zeilen passen so zum Vorderbild
    const sz = trafo.v.koerper === "ansichten" ? q.zellen[ebeneOk]?.[trafo.seite] : undefined;
    const seite: Teil | null = sz ? { teil: ausschnittAuswahl(sz, q.breite, { x: r.x, y: r.y, w: r.w, h: r.h }), w: r.w, h: r.h } : null;
    const teil = art === "drehen" ? drehenTeil(t, trafo.winkel, trafo.glatt) : verformen(t, trafo.v, seite);
    return { r, teil, x0: Math.round(r.x + r.w / 2 - teil.w / 2), y0: Math.round(r.y + r.h / 2 - teil.h / 2) };
  }
  /** Vorschau beim Zeichnen; gemerkt, damit Mausbewegungen nicht jedes Mal neu drehen */
  function trafoVorschau(q: Projekt, z: Uint8Array, stand: string) {
    if (!trafoAn || nurLesen) return null;
    const schluessel = `${stand}|${wz}|${JSON.stringify(trafo)}`;
    if (trafoMerk.current?.schluessel !== schluessel) trafoMerk.current = { schluessel, erg: trafoRechnen(z, q) };
    return trafoMerk.current.erg;
  }
  /** festschreiben; danach wirkt die nächste Drehung/Verformung auf diesen Stand */
  function trafoAnwenden(art: Werkzeug = wz) {
    if (!trafoOffen(art)) return;
    let neueAuswahl: Auswahl | null = null;
    aendern(() => {
      const q = pRef.current, ks = trafo.alleBilder ? q.bilder.map((_, k) => k) : [bildOk];
      for (const k of ks) {
        const z = q.zellen[ebeneOk][k], e = trafoRechnen(z, q, art);
        leeren(z, q.breite, e.r);
        einsetzen(z, q.breite, q.hoehe, e.teil.teil, e.teil.w, e.teil.h, e.x0, e.y0);
        if (k === bildOk) neueAuswahl = innerhalb({ x: e.x0, y: e.y0, w: e.teil.w, h: e.teil.h, maske: e.teil.teil.map(v => (v ? 1 : 0)) }, q);
      }
    });
    if (auswahl.current) auswahl.current = neueAuswahl;
    setAuswahlVer(v => v + 1);
    setTrafo(t => ({ ...t, winkel: 0, v: verformNull(t.v) }));
  }
  // wer das Werkzeug wechselt, behält die Drehung/Verformung (statt sie still zu verwerfen)
  const vorWz = useRef(wz);
  useEffect(() => {
    const alt = vorWz.current;
    vorWz.current = wz;
    if (alt !== wz && (alt === "drehen" || alt === "verformen")) trafoAnwenden(alt);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- nur beim Werkzeugwechsel
  }, [wz]);

  // ---- Spiegeln und Transformieren
  /** Ebenen und Bilder, auf die Spiegeln/Transformieren wirkt */
  const umformZiele = () => ({ eb: umform.alleEbenen ? p.ebenen.map(e => e.id) : [ebeneOk], bi: umform.alleBilder ? p.bilder.map((_, k) => k) : [bildOk] });
  /** Bereich: Auswahl, sonst die ganze Leinwand (»ganz«) oder der Inhalt der Ebenen (»inhalt«, null = leer) */
  const umformBereich = (modus: "ganz" | "inhalt"): Auswahl | null => {
    if (auswahl.current) return auswahl.current;
    if (modus === "ganz") return { x: 0, y: 0, w: p.breite, h: p.hoehe };
    const { eb, bi } = umformZiele();
    return inhaltsRahmen(eb.flatMap(id => bi.map(k => p.zellen[id][k])), p.breite, p.hoehe);
  };
  function umformen(f: Umformung, modus: "ganz" | "inhalt") {
    if (nurLesen) return;
    const { eb, bi } = umformZiele(), r = umformBereich(modus);
    if (eb.some(id => !p.ebenen.find(e => e.id === id)!.sichtbar)) { setFehler(tr("Eine dieser Ebenen ist ausgeblendet — erst einblenden (👁).")); return; }
    if (!r) { setHinweis(tr("Nichts zum Umformen: die Ebene ist leer.")); return; }
    let neu: Auswahl | null = null;
    aendern(() => {
      for (const id of eb) for (const k of bi) {
        const a = bereichUmformen(p.zellen[id][k], p.breite, p.hoehe, r, f);
        if (id === ebeneOk && k === bildOk) neu = a;
      }
    });
    if (auswahl.current) { auswahl.current = neu; setAuswahlVer(v => v + 1); }
    zeichne();
  }

  // ---- Befehle
  const aendern = (f: () => void) => {
    if (nurLesen) return;
    merke(); f();
    if (formenPruefen(pRef.current)) setFehler(tr("Formen sind dabei zu Pixeln geworden (Strg+Z holt sie zurück)."));
    neu();
  };
  // Malwerkzeug gewählt, aktive Ebene hat Vektorformen: zur nächsten malbaren Ebene wechseln (sonst eine neue anlegen)
  const malErst = useRef(true);
  useEffect(() => {
    if (malErst.current) { malErst.current = false; return; }
    if (nurLesen || !MAL_WERKZEUGE.includes(wz) || !formenVon(p, ebeneOk, bildOk) || vektorAn) return;
    const i = p.ebenen.findIndex(e => e.id === ebeneOk), alt = p.ebenen[i];
    const ziel = [...p.ebenen.slice(i + 1), ...p.ebenen.slice(0, i).reverse()].find(e => e.sichtbar && !formenVon(p, e.id, bildOk));
    if (ziel) { setEbene(ziel.id); setHinweis(tr("Weiter auf Ebene »{0}« – »{1}« enthält Vektorformen.", ziel.name, alt.name)); return; }
    if (p.ebenen.length >= MAX_EBENEN) return;
    const nid = neueId(), nname = tr("Ebene {0}", p.ebenen.length + 1);
    aendern(() => {
      p.ebenen.splice(i + 1, 0, { id: nid, name: nname, sichtbar: true, deckkraft: 1 });
      p.zellen[nid] = p.bilder.map(() => leereZelle(p));
    });
    setEbene(nid); setHinweis(tr("Neue Ebene »{0}« zum Malen – »{1}« enthält Vektorformen.", nname, alt.name));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- nur beim Wechsel des Werkzeugs (bei Ebene oder Bild würde Rückgängig die neue Ebene gleich wieder anlegen)
  }, [wz]);
  const korrSetzen = (n: typeof korr) => {
    korrOffen.current = !!n;
    setKorr0(n);
    if (n) pRef.current.palette = n.vorher ? [...n.alt] : korrigierePalette(n.alt, n.k);
    neu();
  };
  const korrAbbrechen = useRef(() => {});
  korrAbbrechen.current = () => { if (korr) { pRef.current.palette = [...korr.alt]; korrSetzen(null); } };
  const korrUebernehmen = () => {
    if (!korr) return;
    pRef.current.palette = [...korr.alt];
    const neuePalette = korrigierePalette(korr.alt, korr.k);
    korrSetzen(null);
    aendern(() => { pRef.current.palette = neuePalette; });
  };
  /** Bild als Stempel: auf die Palette abgebildet, Halbtransparentes unter 50 % bleibt frei, höchstens Leinwandgröße */
  const stempelLaden = (f: File) => {
    bildDateiLesen(f, Math.max(p.breite, p.hoehe)).then(({ rgba, w, h }) => {
      ablage.current = { teil: aufPaletteSetzen({ d: rgba, w, h }, p.palette.map(hexZuRgb), "aus"), w, h };
      setAblageVer(v => v + 1); zeichne();
    }).catch(() => dlg.hinweis(tr("Bild nicht lesbar"), tr("Diese Datei konnte nicht als Bild gelesen werden.")));
  };
  /** den Stempel selbst spiegeln, drehen, vergrößern oder verkleinern */
  const stempelAendern = (f: (a: { teil: Uint8Array; w: number; h: number }) => { teil: Uint8Array; w: number; h: number }) => {
    if (!ablage.current) return;
    ablage.current = f(ablage.current);
    setAblageVer(v => v + 1); zeichne();
  };
  /** die Auswahl aus diesem Bild auf eine neue Ebene darüber legen (z. B. eine Waffe, die sich allein bewegen soll) */
  const auswahlAufEbene = (name: string) => {
    const r = auswahl.current;
    if (!r || p.ebenen.length >= MAX_EBENEN) return;
    const nid = neueId();
    aendern(() => {
      const neu = p.bilder.map(() => leereZelle(p)), alt = p.zellen[ebeneOk][bildOk];
      einsetzen(neu[bildOk], p.breite, p.hoehe, ausschnittAuswahl(alt, p.breite, r), r.w, r.h, r.x, r.y);
      leeren(alt, p.breite, r);
      p.ebenen.splice(p.ebenen.findIndex(e => e.id === ebeneOk) + 1, 0, { id: nid, name, sichtbar: true, deckkraft: 1 });
      p.zellen[nid] = neu;
    });
    setEbene(nid);
  };
  const kopiereAuswahl = (ausschneiden: boolean) => {
    const r: Auswahl = auswahl.current ?? { x: 0, y: 0, w: p.breite, h: p.hoehe };
    ablage.current = { teil: ausschnittAuswahl(zelle(), p.breite, r), w: r.w, h: r.h };
    if (ausschneiden) aendern(() => leeren(zelle(), p.breite, r));
  };
  const einfuegen = () => {
    const a = ablage.current;
    if (!a) return;
    const x = auswahl.current?.x ?? 0, y = auswahl.current?.y ?? 0;
    aendern(() => einsetzen(zelle(), p.breite, p.hoehe, a.teil, a.w, a.h, x, y));
    auswahl.current = schneide({ x, y, w: a.w, h: a.h }, p);
    setWz("verschieben");
  };
  const auswahlLeeren = () => {
    const r = auswahl.current;
    if (!r) return;
    aendern(() => leeren(zelle(), p.breite, r));
  };

  const bilderWeg = () => {
    const nach = Math.max(0, gewaehlt[0] - 1);
    aendern(() => bilderLoeschen(p, gewaehlt));
    setBild(nach);
    setBereich([nach, nach]);
  };
  const bildLeeren = () => aendern(() => { for (const e of p.ebenen) p.zellen[e.id][bildOk].fill(0); });

  /** Bewegung aus den Gelenken: je Stellung ein neues Bild hinter dem aktuellen, mit Tag */
  const gelenkBilder = (r: Gerippe, art: GelenkBewegung, zellen: Uint8Array[]) => {
    const info = bewegungInfo(art);
    setGelenkeOffen(false);
    if (p.bilder.length + zellen.length > MAX_BILDER) return setFehler(tr("Dafür sind nicht genug Bilder frei (höchstens {0}).", MAX_BILDER));
    aendern(() => {
      const q = pRef.current;
      q.gerippe = r;
      zellen.forEach((z, k) => {
        const neuBild = bildOk + k + 1;
        bildEinfuegen(q, bildOk + k, false);
        for (const e of q.ebenen) q.zellen[e.id][neuBild] = e.id === ebeneOk ? z : q.zellen[e.id][bildOk].slice();
        const zusatz = bildZusatz(q.bilder[bildOk]);
        delete zusatz.formen?.[ebeneOk];
        q.bilder[neuBild] = { dauer: info.dauer, ...zusatz };
      });
      q.tags.push({ name: info.label.toLowerCase(), von: bildOk + 1, bis: bildOk + zellen.length });
    });
    // auf der Zeichnung bleiben: für die nächste Bewegung passen die Gelenke wieder
    setBereich([bildOk + 1, bildOk + zellen.length]);
    setAbspielen(true);
  };
  const gelenkeZu = (r: Gerippe) => {
    setGelenkeOffen(false);
    // nur angeschaut: nichts speichern
    const vorher = p.gerippe ?? neuesGerippe(p.zellen[ebeneOk][bildOk], p.breite, p.hoehe);
    if (!nurLesen && JSON.stringify(r) !== JSON.stringify(vorher)) aendern(() => { pRef.current.gerippe = r; });
  };

  // ---- Tasten
  useEffect(() => {
    const runterT = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      // nur Texteingaben sperren die Kürzel – Häkchen und Regler nicht
      const typ = t instanceof HTMLInputElement ? t.type : "";
      if (t && ((t.tagName === "INPUT" && !["checkbox", "range", "button", "color"].includes(typ)) || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (korrOffen.current) { if (e.key === "Escape") korrAbbrechen.current(); return; }
      // im Gelenke-Fenster gehören die Tasten nicht der Leinwand
      if (gelenkeOffen) return;
      const strg = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (e.key === " ") { leertaste.current = true; e.preventDefault(); return; }
      // [ und ] zuerst: auf deutschen Tastaturen liegen sie auf AltGr, und das meldet der Browser als Strg+Alt
      if (e.key === "[") { e.preventDefault(); setOpt(o => ({ ...o, groesse: Math.max(1, o.groesse - 1) })); return; }
      if (e.key === "]") { e.preventDefault(); setOpt(o => ({ ...o, groesse: Math.min(MAX_PINSEL, o.groesse + 1) })); return; }
      if (strg && k === "z") { e.preventDefault(); rueckgaengig(e.shiftKey); return; }
      if (strg && k === "y") { e.preventDefault(); rueckgaengig(true); return; }
      if (strg && k === "c") { e.preventDefault(); kopiereAuswahl(false); return; }
      if (strg && k === "x") { e.preventDefault(); kopiereAuswahl(true); return; }
      if (strg && k === "v") { e.preventDefault(); einfuegen(); return; }
      if (strg && k === "a") { e.preventDefault(); auswahl.current = { x: 0, y: 0, w: p.breite, h: p.hoehe }; setAuswahlVer(v => v + 1); zeichne(); return; }
      if (strg) return;
      if (e.key === "Tab") { e.preventDefault(); setDock(d => !d); return; }
      if ((e.key === "Delete" || e.key === "Backspace") && !(wz === "vektor" && wahl)) { e.preventDefault(); auswahlLeeren(); return; }
      if (wz === "vektor" && wahl) {
        if (e.key === "Enter") { e.preventDefault(); formFertig(); return; }
        if (e.key === "Escape") { if (baut) formFertig(); else setWahl(null); return; }
        if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); if (wahl.punkt >= 0) punktWeg(); else formWeg(); return; }
      }
      if (e.key === "Enter" && trafoAn) { e.preventDefault(); trafoAnwenden(); return; }
      if (e.key === "Escape" && trafoAn) { setTrafo(t => ({ ...t, winkel: 0, v: verformNull(t.v) })); return; }
      // Esc: erst eine Auswahl aufheben, sonst zum Standardwerkzeug
      if (e.key === "Escape") { if (auswahl.current) { auswahl.current = null; setAuswahlVer(v => v + 1); zeichne(); } else setWz(standardRef.current); return; }
      const w = WERKZEUGE.find(x => x.taste.toLowerCase() === k);
      if (w) { setWz(w.id); setOptZu(null); return; }
      if (e.altKey && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const d: Record<string, Punkt> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const [dx, dy] = d[e.key];
        const r = auswahl.current ?? { x: 0, y: 0, w: p.breite, h: p.hoehe };
        aendern(() => bereichSchieben(zelle(), p.breite, r, dx, dy));
        return;
      }
      if (k === "x") { setFarbe(f => [f[1], f[0]]); return; }
      // Ziffern 1–9: Pinselgröße direkt
      if (!e.altKey && /^[1-9]$/.test(e.key)) { setOpt(o => ({ ...o, groesse: Math.min(MAX_PINSEL, +e.key) })); return; }
      if (k === ",") { setBild(b => Math.max(0, b - 1)); return; }
      if (k === ".") { setBild(b => Math.min(pRef.current.bilder.length - 1, b + 1)); return; }
      if (k === "+" || k === "=") { zoomen(1); return; }
      if (k === "-") { zoomen(-1); return; }
      if (k === "0") { einpassen(); return; }
    };
    const hochT = (e: KeyboardEvent) => { if (e.key === " ") leertaste.current = false; };
    window.addEventListener("keydown", runterT);
    window.addEventListener("keyup", hochT);
    return () => { window.removeEventListener("keydown", runterT); window.removeEventListener("keyup", hochT); };
  });

  // ---- Palette
  function paletteLaden(farben: string[]) {
    aendern(() => {
      const q = pRef.current, neuRgb = farben.map(hexZuRgb), alt = q.palette.map(hexZuRgb);
      const abb = [0, ...alt.map(([r, g, b]) => naechsteFarbe(neuRgb, r, g, b))];
      alleZellen(q, z => z.map(v => abb[v] ?? 0));
      formFarben(q, v => abb[v] ?? 0);
      q.palette = [...farben];
    });
    setFarbe([1, 0]);
  }
  function farbeBearbeiten(wert: number) {
    if (nurLesen || !wert) return;
    farbZiel.current = { wert, gemerkt: false };
    const f = farbEingabe.current!;
    f.value = p.palette[wert - 1];
    f.click();
  }

  // ---- Import (Dialog) in die aktive Ebene, ab dem aktuellen Bild
  function importUebernehmen(q: Projekt) {
    setImportDatei(null);
    let n = 0;
    aendern(() => { n = bilderEinfuegen(pRef.current, ebeneOk, bildOk, q); });
    if (n < q.bilder.length) setFehler(tr("Nur {0} von {1} Bildern passten hinein (höchstens {2}).", n, q.bilder.length, MAX_BILDER));
    if (q.breite > p.breite || q.hoehe > p.hoehe) setFehler(tr("Das importierte Bild ({0}×{1}) ist größer als die Leinwand und wurde oben links abgeschnitten.", q.breite, q.hoehe));
  }

  const statusText = nurLesen ? tr("📚 Beispiel (nur ansehen)") : { gespeichert: tr("✓ gespeichert"), ungespeichert: tr("… ungespeichert"), speichert: tr("speichert …"), fehler: tr("⚠️ nicht gespeichert") }[status];
  const aktiveEbene = p.ebenen.find(e => e.id === ebeneOk)!;
  const ebIdx = p.ebenen.indexOf(aktiveEbene);

  /** 16 Randkacheln aus dem aktuellen Bild (aktive Ebene bekommt die Ränder) als Gelände-Tag hinten anhängen */
  const randSatz = async () => {
    if (p.bilder.length + AUTO_BILDER > MAX_BILDER) return setFehler(tr("Dafür braucht es {0} freie Bilder (höchstens {1}).", AUTO_BILDER, MAX_BILDER));
    if (!farbe[0]) return setFehler(tr("Erst links eine Randfarbe wählen (nicht durchsichtig)."));
    const n = await dlg.eingabe("16 Randkacheln", tr("Name des Geländes (wird ein Tag)"), "", tr("z. B. gras, wasser, mauer"));
    if (!n) return;
    aendern(() => {
      const von = p.bilder.length, saetze = randKacheln(p.zellen[ebeneOk][bildOk], p.breite, p.hoehe, farbe[0]);
      for (let m = 0; m < AUTO_BILDER; m++) {
        p.bilder.push({ dauer: p.bilder[bildOk].dauer });
        for (const e of p.ebenen) p.zellen[e.id].push(e.id === ebeneOk ? saetze[m] : p.zellen[e.id][bildOk].slice());
      }
      p.tags.push({ name: n.slice(0, 30), von, bis: von + AUTO_BILDER - 1 });
    });
  };
  const pruefenJetzt = () => { setPruefung(pruefen(zusammensetzenIndex(p, bildOk), p.breite, p.hoehe, p.palette)); setPruefMarke(0); };
  const auswahlAlles = () => { auswahl.current = { x: 0, y: 0, w: p.breite, h: p.hoehe }; setAuswahlVer(v => v + 1); zeichne(); };
  const auswahlAufheben = () => { auswahl.current = null; setAuswahlVer(v => v + 1); zeichne(); };
  const wzInfo = WERKZEUGE.find(w => w.id === wz)!;
  const menues: Menue[] = [
    { titel: tr("Datei"), eintraege: [
      { text: tr("← Zur Bibliothek"), tun: verlassen },
      nurLesen
        ? { text: tr("Als Kopie bearbeiten"), tun: () => { kopieren(tr("{0} (Kopie)", name), zuDaten(p)).catch(e => setFehler(meldung(e))); } }
        : { text: tr("Kopie anlegen"), tun: () => { kopieren(tr("{0} (Kopie)", name), zuDaten(p)).catch(e => setFehler(meldung(e))); }, titel: tr("dieses Projekt als neues Projekt in der Bibliothek") },
      ...(!nurLesen ? [{ text: tr("🖼️ Bild importieren …"), tun: () => bildEingabe.current?.click(), titel: tr("ab dem aktuellen Bild in die aktive Ebene; ein Sheet wird zu mehreren Bildern") }] : []),
      { kopf: tr("Exportieren") },
      { text: tr("⬇️ Exportieren …"), titel: tr("PNG, GIF oder Sprite-Sheet in beliebiger ganzzahliger Vergrößerung, GIF auch nur für einen Tag"), tun: () => setExportOffen(true) },
      ...exportEintraege(p, name, bildOk, melde),
    ] },
    ...(!nurLesen ? [{ titel: tr("Bearbeiten"), eintraege: [
      { text: tr("Rückgängig"), taste: "Strg+Z", aus: !undo.current.length, tun: () => rueckgaengig(false) },
      { text: tr("Wiederholen"), taste: "Strg+Y", aus: !redo.current.length, tun: () => rueckgaengig(true) },
      "-",
      { text: tr("Ausschneiden"), taste: "Strg+X", tun: () => kopiereAuswahl(true) },
      { text: tr("Kopieren"), taste: "Strg+C", tun: () => kopiereAuswahl(false) },
      { text: tr("Einfügen"), taste: "Strg+V", aus: !ablage.current, tun: einfuegen },
      { text: tr("Auswahl leeren"), taste: tr("Entf"), aus: !auswahl.current, tun: auswahlLeeren },
      { text: tr("🧹 Bild leeren (alle Ebenen)"), tun: bildLeeren },
      "-",
      { text: tr("Alles auswählen"), taste: "Strg+A", tun: auswahlAlles },
      { text: tr("Auswahl aufheben"), taste: tr("Esc"), aus: !auswahl.current, tun: auswahlAufheben },
      { text: tr("✂️ Auswahl → neue Ebene"), aus: !auswahl.current || p.ebenen.length >= MAX_EBENEN, tun: () => auswahlAufEbene(tr("Auswahl")) },
    ] as Eintrag[] },
    { titel: tr("Bild"), eintraege: bildEintraege({ dlg, p, farbe, aendern, zelle, ebene: ebeneOk, bild: bildOk, von, bis, einpassen, meldung: setFehler,
      neuesProjekt: (n, q) => kopieren(n, zuDaten(q)).catch(e => setFehler(meldung(e))), name, format: () => setFormatOffen([p.breite, p.hoehe]),
      farbenAnpassen: () => korrSetzen({ alt: [...p.palette], k: KORR_NEUTRAL, vorher: false }), rampe: () => setRampeOffen(true) }) }] : []),
    { titel: tr("Ansicht"), eintraege: [
      { text: tr("Vergrößern"), taste: "+", tun: () => zoomen(1) },
      { text: tr("Verkleinern"), taste: "−", tun: () => zoomen(-1) },
      { text: tr("Einpassen"), taste: "0", tun: einpassen },
      "-",
      { text: tr("Pixelraster"), an: opt.raster, tun: () => setOpt(o => ({ ...o, raster: !o.raster })) },
      { text: tr("🧅 Zwiebelhaut"), an: opt.zwiebel, titel: tr("vorheriges und nächstes Bild durchscheinen lassen"), tun: () => setOpt(o => ({ ...o, zwiebel: !o.zwiebel })) },
      { text: tr("🎯 Hitboxen und Anker zeigen"), an: opt.boxen, titel: tr("auch außerhalb des Hitbox-Werkzeugs"), tun: () => setOpt(o => ({ ...o, boxen: !o.boxen })) },
      { text: tr("Vorschau als Kachel 3×3"), an: opt.kachel3, titel: tr("passt der Rand nahtlos?"), tun: () => setOpt(o => ({ ...o, kachel3: !o.kachel3 })) },
      "-",
      { text: tr("📷 Referenzbild laden …"), titel: tr("ein Foto oder eine Skizze zum Nachzeichnen unter die Pixel legen (wird nicht gespeichert)"), tun: () => referenzEingabe.current?.click() },
      { text: tr("📷 Referenzbild zeigen"), aus: !referenz, an: !!referenz?.sichtbar, tun: () => setReferenz(r => r && { ...r, sichtbar: !r.sichtbar }) },
      { kopf: tr("Kachelraster") },
      ...[0, 8, 16, 32].map(k => ({ text: k ? `${k}×${k}` : tr("aus"), an: p.kachel === k, tun: () => { if (nurLesen) { p.kachel = k; neu(); } else aendern(() => { p.kachel = k; }); } })),
      "-",
      { text: tr("Felder rechts"), an: dock, taste: "Tab", tun: () => setDock(d => !d) },
      { text: tr("Zeitleiste"), an: zeitOffen, tun: () => setZeitOffen(z => !z) },
      { text: tr("Bilderreihe eingeklappt"), an: bilderZu, aus: !zeitOffen, titel: tr("nur die Knopfzeile der Zeitleiste zeigen — mehr Platz für die Leinwand"), tun: () => setBilderZu(z => !z) },
      { text: tr("Werkzeugkasten schwebend"), an: kastenLage.schwebend, aus: nurLesen, titel: tr("als verschiebbares Fenster über der Leinwand statt als Leiste links"), tun: () => setKastenLage({ ...kastenLage, schwebend: !kastenLage.schwebend }) },
    ] },
    { titel: tr("Animation"), eintraege: [
      { text: abspielen ? tr("⏸ Anhalten") : tr("▶ Abspielen"), aus: p.bilder.length < 2, tun: () => setAbspielen(!abspielen) },
      { text: tr("Vorheriges Bild"), taste: ",", tun: () => setBild(Math.max(0, bildOk - 1)) },
      { text: tr("Nächstes Bild"), taste: ".", tun: () => setBild(Math.min(p.bilder.length - 1, bildOk + 1)) },
      ...(!nurLesen ? [
        "-",
        { text: tr("＋ Leeres Bild dahinter"), aus: p.bilder.length >= MAX_BILDER, tun: () => { aendern(() => bildEinfuegen(p, bildOk, false)); setBild(bildOk + 1); setBereich([bildOk + 1, bildOk + 1]); } },
        { text: tr("⧉ Bild verdoppeln"), aus: p.bilder.length >= MAX_BILDER, tun: () => { aendern(() => bildEinfuegen(p, bildOk, true)); setBild(bildOk + 1); setBereich([bildOk + 1, bildOk + 1]); } },
        { text: gewaehlt.length > 1 ? tr("🗑 {0} Bilder löschen", gewaehlt.length) : tr("🗑 Bild löschen"), aus: p.bilder.length <= 1, tun: bilderWeg },
        "-",
        { text: tr("🦴 Gelenke: gehen, winken, knien …"), tun: () => setGelenkeOffen(true), titel: tr("Gelenke auf die Figur setzen; Arme und Beine bewegen sich um Ellbogen, Knie und Schultern") },
        { text: tr("🎬 Effekte erzeugen …"), tun: () => setBewegungOffen(true), titel: tr("aus diesem Bild eine Animation: hüpfen, drehen, Portal, Waffen-Schwünge, Körper drehen, Linse, Prisma …") },
        { text: tr("🧭 Rundum-Ansichten erzeugen …"), aus: p.bilder.length < 2, tun: () => setRundumOffen(true), titel: tr("aus der Ansicht von vorn (dieses Bild) und einer von der Seite die Figur in 4, 8 oder 16 Blickrichtungen, jede mit eigenem Tag") },
      ] as Eintrag[] : []),
    ] },
    { titel: tr("Extras"), eintraege: [
      { text: tr("⏱️ Zeitraffer …"), titel: tr("spielt ab, wie das Bild entstanden ist (seit dem Öffnen); als GIF speicherbar"), aus: zr.current.aus, tun: () => { aufnehmen(); setZeitraffer(zeitrafferBilder(zr.current!.start, zr.current!.schritte)); } },
      "-",
      { text: tr("🗺️ Kachelkarte …"), titel: tr("die Bilder des Projekts als Kacheln zu einem Level zusammensetzen, mit Auto-Tiling"), tun: () => setKarteOffen(true) },
      ...(!nurLesen ? [{ text: tr("🧱 16 Randkacheln erzeugen (Gelände) …"), titel: tr("aus dem aktuellen Bild 16 Kacheln mit Rand in der linken Farbe an den offenen Seiten, als Tag — für Auto-Tiling in der Kachelkarte"), tun: randSatz }] : []),
      "-",
      { text: tr("🔍 Pixel-Prüfung"), titel: tr("sucht typische Fehler im aktuellen Bild: Einzelpixel, unruhige Treppen, Banding, Kissen-Schattierung, ähnliche Farben"), tun: pruefenJetzt },
    ] },
    { titel: tr("Hilfe"), eintraege: [{ text: tr("⌨️ Tasten und Maus …"), tun: () => setHilfe(true) },
      { text: tr("🎬 Kurze Demos: Wie geht das? …"), titel: tr("animierte Anleitungen für Gelenke, Auswahl + Effekte, Transformieren, Vektor-Modus und Körper-Effekte"), tun: () => setDemoOffen(true) },
      { text: tr("🎯 Hitboxen und Anker erklärt …"), tun: () => setBoxHilfe(true) }] },
  ];

  return (
    <div className="fixed inset-0 z-[65] flex flex-col bg-page text-fg select-none">
      {/* Menüleiste */}
      <header className="flex items-center gap-1 px-1.5 h-10 border-b border-line bg-surface shrink-0 min-w-0">
        <button className="px-2 py-1 rounded hover:bg-surface-hover" title={tr("zur Bibliothek")} onClick={verlassen}>←</button>
        <span className="text-lg px-1" aria-hidden>👾</span>
        <Menueleiste menues={menues} />
        <input className="input font-bold min-w-0 w-28 sm:w-48 py-0.5 ml-2" value={name} maxLength={80} disabled={nurLesen} aria-label={tr("Name des Projekts")}
          onChange={e => { setName(e.target.value); setStatus("ungespeichert"); }} />
        <span className={`text-xs whitespace-nowrap hidden sm:inline ${status === "fehler" ? "text-bad" : "text-muted"}`}>{statusText}</span>
        <div className="flex-1" />
        {!nurLesen && <>
          <button className="px-2 py-1 rounded hover:bg-surface-hover disabled:opacity-30" title={tr("Rückgängig (Strg+Z)")} disabled={!undo.current.length} onClick={() => rueckgaengig(false)}>↶</button>
          <button className="px-2 py-1 rounded hover:bg-surface-hover disabled:opacity-30" title={tr("Wiederholen (Strg+Y)")} disabled={!redo.current.length} onClick={() => rueckgaengig(true)}>↷</button>
          <button className="px-2 py-1 rounded hover:bg-surface-hover" title={tr("Dieses Bild leeren, alle Ebenen (Strg+Z holt es zurück)")} aria-label={tr("Bild leeren")} onClick={bildLeeren}>🧹</button>
        </>}
        {nurLesen && <button className="btn-primary py-1" onClick={() => kopieren(tr("{0} (Kopie)", name), zuDaten(p)).catch(e => setFehler(meldung(e)))}>{tr("Als Kopie bearbeiten")}</button>}
        <button className={`px-2 py-1 rounded text-sm ${dock ? "bg-surface-hover" : "hover:bg-surface-hover"}`} title={tr("Felder rechts: Vorschau, Farben, Ebenen (Tab)")} onClick={() => setDock(!dock)}>▥</button>
      </header>

      <div className="flex flex-1 min-h-0 relative">
        {/* Werkzeugleiste */}
        {!nurLesen && (
          <Werkzeugkasten wz={wz} setWz={waehleWz} standard={standard} setStandard={setStandard} lage={kastenLage} setLage={setKastenLage}
            hilfen={{ spiegelX: opt.spiegelX, spiegelY: opt.spiegelY, dither: opt.dither }} setHilfen={h => setOpt(o => ({ ...o, ...h }))}
            farben={<>
              <div className="relative w-10 h-10 shrink-0" title={tr("linke und rechte Farbe (X tauscht)")}>
                <span className="absolute right-0 bottom-0"><Feld wert={farbe[1]} p={p} titel={tr("rechte Farbe")} /></span>
                <span className="absolute left-0 top-0 z-10"><Feld wert={farbe[0]} p={p} titel={tr("linke Farbe")} /></span>
              </div>
              <button className="text-xs text-muted shrink-0" title={tr("Farben tauschen (X)")} onClick={() => setFarbe([farbe[1], farbe[0]])}>⇄</button>
            </>} />
        )}

        {/* Leinwand + Zeitleiste */}
        <main className="flex-1 min-w-0 flex flex-col">
          <div ref={box} className="relative flex-1 min-h-0 bg-surface-hover/40 overflow-hidden touch-none"
            onPointerDownCapture={() => { if (dock && window.innerWidth < 1024) setDock(false); }}>
            <canvas ref={canvas} className="absolute inset-0 w-full h-full"
              style={{ cursor: nurLesen || wz === "hand" ? "grab" : wz === "verschieben" ? "move" : wz === "pipette" ? "copy" : "crosshair" }}
              onPointerDown={runter} onPointerMove={bewegen} onPointerUp={hoch} onPointerCancel={hoch}
              onPointerLeave={() => { if (!zug.current) { zeiger.current = null; koordZeigen(); zeichne(); } }}
              onContextMenu={e => e.preventDefault()} onWheel={rad} />
            {/* Werkzeugeinstellungen: schwebendes Feld, an der Titelzeile verschiebbar */}
            {!nurLesen && optZu !== wz && (MIT_OPTIONEN.has(wz) || gruppeVon(wz).werkzeuge.length > 1) && (
              <div ref={optBox} role="dialog" aria-label={tr("Einstellungen: {0}", wzInfo.label)}
                className="absolute z-20 card shadow-xl text-sm flex flex-col w-max max-w-[min(21rem,calc(100%-1rem))] max-h-[calc(100%-1rem)] overflow-auto"
                style={{ left: optLage.x, top: optLage.y }}>
                <div className="flex items-center gap-2 pl-2 pr-1 py-0.5 border-b border-line cursor-move select-none touch-none bg-surface-hover/50"
                  title={tr("ziehen zum Verschieben")}
                  onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); optZiehen.current = { dx: e.clientX - optLage.x, dy: e.clientY - optLage.y }; }}
                  onPointerMove={e => {
                    if (!optZiehen.current) return;
                    const el = optBox.current, par = box.current;
                    const x = e.clientX - optZiehen.current.dx, y = e.clientY - optZiehen.current.dy;
                    setOptLage(el && par ? { x: Math.max(0, Math.min(par.clientWidth - el.offsetWidth, x)), y: Math.max(0, Math.min(par.clientHeight - el.offsetHeight, y)) } : { x, y });
                  }}
                  onPointerUp={() => { optZiehen.current = null; }}>
                  <span className="font-bold whitespace-nowrap text-xs">{wzInfo.icon} {wzInfo.label}</span>
                  <span className="flex-1" />
                  <button className="px-1.5 text-muted hover:text-fg" title={tr("Einstellungen schließen (das Werkzeug bleibt gewählt; Klick auf das Werkzeug öffnet sie wieder)")}
                    aria-label={tr("Einstellungen schließen")} onPointerDown={e => e.stopPropagation()} onClick={() => setOptZu(wz)}>✕</button>
                </div>
                {gruppeVon(wz).werkzeuge.length > 1 && (
                  <div className="flex flex-wrap items-center gap-0.5 px-1.5 pt-1" role="group" aria-label={tr("{0}: Werkzeug wechseln", gruppeVon(wz).label)}>
                    {gruppeVon(wz).werkzeuge.map(x => { const i = werkzeugInfo(x); return (
                      <button key={x} title={`${i.label} (${i.taste})`} aria-pressed={wz === x} onClick={() => waehleWz(x)}
                        className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-xs ${wz === x ? "bg-accent text-accent-fg" : "hover:bg-surface-hover"}`}>
                        <span className="text-sm leading-none">{i.icon}</span>{i.label.replace(/ \(.*\)$/, "")}</button>); })}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1.5">
                  {wz === "abtoenen" && <span className="text-xs text-muted" title={tr("gewählt wird die nächste Farbe der Palette, die wirklich dunkler bzw. heller ist — der Farbton wandert dabei Richtung Blau bzw. Gelb")}>{tr("Linke Maustaste: dunkler · rechte: heller · jedes Pixel einmal je Strich")}</span>}
                  {(wz === "stift" || wz === "radierer" || wz === "abtoenen") && <>
                    {(opt.form !== "stempel" || wz === "abtoenen") && <label className="flex items-center gap-1" title={tr("Pinselgröße (Ziffern 1–9, Alt+Mausrad, [ und ])")}>{tr("Größe")}<input type="range" min={1} max={MAX_PINSEL} value={opt.groesse} onChange={e => setOpt({ ...opt, groesse: +e.target.value })} className="w-20" />
                      <span className="text-xs w-5">{opt.groesse}</span></label>}
                    <div className="flex gap-0.5" role="group" aria-label={tr("Pinselform")} title={tr("Pinselform (Alt+Shift+Mausrad)")}>
                      {PINSEL_FORMEN.filter(f => wz !== "abtoenen" || (f.id !== "muster" && f.id !== "stempel")).map(f => <button key={f.id} title={f.label} aria-pressed={opt.form === f.id} onClick={() => setOpt({ ...opt, form: f.id })}
                        className={`rounded px-1.5 py-0.5 text-lg leading-none ${opt.form === f.id ? "bg-accent text-accent-fg" : "hover:bg-surface-hover"}`}><PixelSymbol id={`pinsel:${f.id}`} /></button>)}
                    </div>
                    {opt.form === "spray" && <label className="flex items-center gap-1" title={tr("wie dicht ein Strich deckt")}>{tr("Dichte")}<input type="range" min={2} max={100} value={opt.dichte} onChange={e => setOpt({ ...opt, dichte: +e.target.value })} className="w-20" />
                      <span className="text-xs">{opt.dichte} %</span></label>}
                    {opt.form === "muster" && wz !== "abtoenen" && <div className="flex items-center gap-1">
                      <select className="input text-xs py-0.5" aria-label={tr("Muster")} title={tr("»a« malt die gewählte Farbe, »b« die andere")} value={opt.muster} onChange={e => setOpt({ ...opt, muster: e.target.value })}>
                        {MUSTER.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                        {eigeneMuster.length > 0 && <optgroup label={tr("Eigene")}>{eigeneMuster.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>}
                      </select>
                      {eigeneMuster.some(m => m.id === opt.muster) && <button className="chip px-1" title={tr("eigenes Muster bearbeiten")} onClick={() => setMusterEdit(eigeneMuster.find(m => m.id === opt.muster)!)}>✏️</button>}
                      <button className="chip px-1" title={tr("eigenes Muster zeichnen (wird für dich gemerkt)")} onClick={() => setMusterEdit("neu")}>{tr("＋ eigenes")}</button>
                    </div>}
                    {opt.form === "stempel" && wz !== "abtoenen" && <>
                      <button className="chip" title={tr("Auswahl (oder ganzes Bild) dieser Ebene wird der Stempel")} onClick={() => { kopiereAuswahl(false); setAblageVer(v => v + 1); zeichne(); }}>{tr("📋 aus Auswahl")}</button>
                      <button className="chip" title={tr("ein Bild (PNG) als Stempel laden: Farben auf die Palette, durchsichtige Stellen bleiben frei; höchstens so groß wie die Leinwand")} onClick={() => pngStempel.current?.click()}>{tr("🖼️ PNG laden")}</button>
                      <input ref={pngStempel} type="file" accept="image/png,image/gif,image/webp,image/jpeg" className="hidden" aria-label={tr("Bild als Stempel laden")} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) stempelLaden(f); }} />
                      <span className="text-xs text-muted" data-ver={ablageVer}>{ablage.current ? tr("Stempel {0}×{1}", ablage.current.w, ablage.current.h) : tr("Ablage leer")}</span>
                      {ablage.current && <span className="flex gap-0.5" role="group" aria-label={tr("Stempel ändern")}>
                        <button className="chip px-1" title={tr("Stempel um 90° drehen")} onClick={() => stempelAendern(a => ({ teil: drehen90(a.teil, a.w, a.h), w: a.h, h: a.w }))}>↻</button>
                        <button className="chip px-1" title={tr("links/rechts spiegeln")} onClick={() => stempelAendern(a => ({ ...a, teil: spiegelnH(a.teil, a.w, a.h) }))}>⇆</button>
                        <button className="chip px-1" title={tr("oben/unten spiegeln")} onClick={() => stempelAendern(a => ({ ...a, teil: spiegelnV(a.teil, a.w, a.h) }))}>⇅</button>
                        <button className="chip px-1" title={tr("doppelt so groß")} disabled={Math.max(ablage.current.w, ablage.current.h) * 2 > MAX_SEITE} onClick={() => stempelAendern(a => ({ teil: skaliereTeil(a.teil, a.w, a.h, a.w * 2, a.h * 2), w: a.w * 2, h: a.h * 2 }))}>×2</button>
                        <button className="chip px-1" title={tr("halb so groß")} disabled={ablage.current.w < 2 || ablage.current.h < 2} onClick={() => stempelAendern(a => { const w = Math.floor(a.w / 2), h = Math.floor(a.h / 2); return { teil: skaliereTeil(a.teil, a.w, a.h, w, h), w, h }; })}>½</button>
                      </span>}
                    </>}
                  </>}
                  {FORM_WERKZEUGE.includes(wz as FormWerkzeug) && <Haken an={opt.vektorModus} setze={v => setOpt({ ...opt, vektorModus: v })} titel={tr("Vektor: die Form bleibt veränderbar (Punkte ziehen mit der Formen-Feder) und liegt auf einer Vektor-Ebene – der aktiven, wenn sie Formen hat, sonst einer vorhandenen oder einer neuen. Spiegeln und Dither gelten dabei nicht.")}>{tr("◇ Vektor")}</Haken>}
                  {FORM_WERKZEUGE.includes(wz as FormWerkzeug) && <DemoKnopf id="vektor" />}
                  {wz === "stift" && opt.groesse === 1 && <Haken an={opt.pixelgenau} setze={v => setOpt({ ...opt, pixelgenau: v })} titel={tr("Striche ohne dicke Ecken: an Knicken bleibt kein zusätzliches Pixel stehen")}>{tr("◢ pixelgenau")}</Haken>}
                  {wz === "vieleck" && <>
                    <div className="flex gap-0.5" role="group" aria-label={tr("Form")}>
                      {FORMEN_2D.map(f => <button key={f.id} title={f.label} aria-label={f.label} aria-pressed={opt.formArt === f.id} onClick={() => setOpt({ ...opt, formArt: f.id })}
                        className={`rounded px-1.5 py-0.5 text-lg leading-none ${opt.formArt === f.id ? "bg-accent text-accent-fg" : "hover:bg-surface-hover"}`}><PixelSymbol id={`form:${f.id}`} /></button>)}
                    </div>
                    {(opt.formArt === "vieleck" || opt.formArt === "stern") && <label className="flex items-center gap-1" title={opt.formArt === "stern" ? tr("Anzahl der Zacken") : tr("Anzahl der Ecken")}>{opt.formArt === "stern" ? tr("Zacken") : tr("Ecken")}
                      <input type="number" className="input w-14 py-0 text-xs" min={3} max={32} value={opt.ecken} onChange={e => setOpt({ ...opt, ecken: Math.max(3, Math.min(32, Math.round(+e.target.value) || 3)) })} /></label>}
                    {opt.formArt === "stern" && <label className="flex items-center gap-1" title={tr("wie tief die Zacken eingeschnitten sind")}>{tr("Innen")}<input type="range" className="w-20" min={10} max={90} value={opt.innen} onChange={e => setOpt({ ...opt, innen: +e.target.value })} /><span className="text-xs w-8">{opt.innen} %</span></label>}
                    {!["herz", "abgerundet"].includes(opt.formArt) && <label className="flex items-center gap-1" title={tr("Drehung (Doppelklick: 0°)")}>↻
                      <input type="range" className="w-20" min={-180} max={180} step={15} value={opt.drehung} onDoubleClick={() => setOpt({ ...opt, drehung: 0 })} onChange={e => setOpt({ ...opt, drehung: +e.target.value })} /><span className="text-xs w-9">{opt.drehung}°</span></label>}
                    <span className="text-xs text-muted">{tr("Rand: gewählte Farbe · innen: die andere · Shift: gleich hoch wie breit")}</span>
                  </>}
                  {wz === "koerper" && <>
                    <div className="flex gap-0.5" role="group" aria-label={tr("Körper")}>
                      {KOERPER_3D.map(f => <button key={f.id} title={f.label} aria-label={f.label} aria-pressed={opt.koerperArt === f.id} onClick={() => setOpt({ ...opt, koerperArt: f.id })}
                        className={`rounded px-1.5 py-0.5 text-lg leading-none ${opt.koerperArt === f.id ? "bg-accent text-accent-fg" : "hover:bg-surface-hover"}`}><PixelSymbol id={`koerper:${f.id}`} /></button>)}
                    </div>
                    <span className="text-xs text-muted" title={tr("die Tonstufen sucht das Studio in der Palette — eine Palette mit Farbverläufen (Rampen) sieht am besten aus; Bild → Farbrampe hilft")}>{tr("Kanten: gewählte Farbe · Flächen: die andere, schattiert (Licht von oben links) · Shift: Würfel/Kugel")}</span>
                  </>}
                  {(wz === "rechteck" || wz === "ellipse") && <span className="text-xs text-muted" title={tr("mit Dither wird das Innere gerastert")}>{tr("Rand: gewählte Farbe · innen: die andere (durchsichtig = leer)")}</span>}
                  {(wz === "fuellen" || wz === "zauberstab") && <Haken an={opt.global} setze={v => setOpt({ ...opt, global: v })} titel={tr("alle Pixel dieser Farbe, nicht nur zusammenhängende")}>{tr("überall")}</Haken>}
                  {wz === "lasso" && <Haken an={opt.magnet} setze={v => setOpt({ ...opt, magnet: v })} titel={tr("rastet an Umrissen und Farbgrenzen der aktiven Ebene ein und folgt ihnen")}>{tr("🧲 magnetisch")}</Haken>}
                  {(wz === "auswahl" || wz === "lasso" || wz === "zauberstab") && <span className="text-xs text-muted">{tr("Shift: dazu · Alt: weg · Esc: aufheben")}</span>}
                  {wz === "vektor" && <VektorFeld form={gewaehlteForm()} punkt={wahl?.punkt ?? -1} baut={baut} rund={opt.vektorRund} setRund={v => setOpt(o => ({ ...o, vektorRund: v }))}
                    palette={p.palette} farbe={farbe} aendere={formAendern} punktEcke={() => { if (wahl) formAendern(x => { const k = x.punkte[wahl.punkt]; if (k) k.ecke = !k.ecke; }); }} punktWeg={punktWeg} formWeg={formWeg} fertig={formFertig} rastern={formenRastern}
                    zwischen={formenUeberblenden} kannZwischen={!!formenVon(p, ebeneOk, bildOk) && !!formenVon(p, ebeneOk, bildOk + 1)} />}
                  {(wz === "spiegeln" || wz === "transformieren") && <UmformFeld art={wz} e={umform} setze={setUmform} auswahl={!!auswahl.current}
                    bereich={(() => { const r = umformBereich(wz === "spiegeln" ? "ganz" : "inhalt"); return r && { w: r.w, h: r.h }; })()}
                    bilder={p.bilder.length} ebenen={p.ebenen.length} tun={umformen} />}
                  {wz === "box" && <BoxFeld p={p} bild={bildOk} art={opt.boxArt} punkt={opt.punkt} setArt={(a, n = "") => setOpt(o => ({ ...o, boxArt: a, punkt: n }))} aendern={aendern} dlg={dlg} />}
                  {(wz === "drehen" || wz === "verformen") && <TrafoFeld wz={wz} t={trafo} setze={setTrafo} an={trafoAn} anwenden={() => trafoAnwenden()} auswahl={!!auswahl.current} bilder={p.bilder.length} bild={bildOk} />}
                </div>
              </div>
            )}
            {referenz && <ReferenzLeiste r={referenz} setze={setReferenz} />}
            {korr && <FarbKorrekturFeld k={korr.k} setze={k => korrSetzen({ ...korr, k })} vorher={korr.vorher} setVorher={v => korrSetzen({ ...korr, vorher: v })}
              palette={{ alt: korr.alt, neu: korrigierePalette(korr.alt, korr.k) }} uebernehmen={korrUebernehmen} abbrechen={() => korrAbbrechen.current()} />}
            {pruefung && <PruefFeld befunde={pruefung} marke={pruefMarke} setMarke={setPruefMarke} neu={pruefenJetzt} zu={() => setPruefung(null)} />}
            {fehler && <p role="alert" className="absolute top-2 left-1/2 -translate-x-1/2 max-w-[90%] card px-3 py-1.5 text-sm text-bad shadow-lg">{fehler} <button className="underline ml-1" onClick={() => setFehler("")}>{tr("ok")}</button></p>}
            {hinweis && !fehler && <p role="status" className="absolute top-2 left-1/2 -translate-x-1/2 max-w-[90%] card px-3 py-1.5 text-sm shadow-lg pointer-events-none">{hinweis}</p>}
          </div>
          {zeitOffen && <Zeitleiste zu={bilderZu} setZu={setBilderZu} dlg={dlg} p={p} ver={ver} bild={bildOk} setBild={setBild} bereich={bereich} setBereich={setBereich} nurLesen={nurLesen}
            gewaehlt={gewaehlt} umschalten={umschalten} loeschen={bilderWeg}
            aendern={aendern} bewegungOeffnen={() => setBewegungOffen(true)} gelenkeOeffnen={() => setGelenkeOffen(true)} />}
          {/* Statusleiste */}
          <footer className="flex items-center gap-3 px-2 h-7 border-t border-line bg-surface text-xs text-muted shrink-0 whitespace-nowrap overflow-hidden">
            <span ref={koord} className="w-24">{zeiger.current && innen(zeiger.current) ? `x ${zeiger.current[0]} · y ${zeiger.current[1]}` : "—"}</span>
            <span>{tr("{0}×{1} · Bild {2}/{3}", p.breite, p.hoehe, bildOk + 1, p.bilder.length)}</span>
            <span className="flex items-center gap-1">
              <button className="px-1 hover:text-fg" title={tr("verkleinern (−)")} onClick={() => zoomen(-1)}>−</button>
              <span className="w-12 text-center">{ansicht.zoom * 100}%</span>
              <button className="px-1 hover:text-fg" title={tr("vergrößern (+)")} onClick={() => zoomen(1)}>+</button>
              <button className="px-1 hover:text-fg" title={tr("einpassen (0)")} onClick={einpassen}>⤢</button>
            </span>
            <label className="flex items-center gap-1"><input type="checkbox" checked={opt.raster} onChange={e => setOpt({ ...opt, raster: e.target.checked })} />{tr("Raster")}</label>
            <span className="truncate hidden md:inline">{tr("Mausrad: Zoom · Leertaste + Ziehen: verschieben · Alt+Mausrad oder 1–9: Pinselgröße · Alt+Klick: Farbe aufnehmen")}</span>
          </footer>
        </main>

        {/* Felder rechts: auf breiten Schirmen daneben, sonst darübergelegt */}
        {dock && (
          <aside className="w-64 shrink-0 border-l border-line bg-surface flex flex-col min-h-0 max-lg:absolute max-lg:right-0 max-lg:inset-y-0 max-lg:z-30 max-lg:shadow-2xl">
            <Panel titel={tr("👀 Vorschau")} aktionen={p.bilder.length > 1 && <button className="chip py-0" onClick={() => setAbspielen(!abspielen)}>{abspielen ? "⏸" : "▶"}</button>}>
              <Vorschau p={p} ver={ver} bild={bildOk} bereich={bereich} abspielen={abspielen} setAbspielen={setAbspielen} kachel3={opt.kachel3} />
            </Panel>
            <Panel titel={tr("🎨 Farben")}>
              <div className="grid grid-cols-8 gap-1 max-h-40 overflow-y-auto p-0.5">
                <button title={tr("durchsichtig")} onClick={() => setFarbe([0, farbe[1]])} onContextMenu={e => { e.preventDefault(); setFarbe([farbe[0], 0]); }}
                  className={`aspect-square rounded border ${farbe[0] === 0 ? "ring-2 ring-accent" : "border-line"}`} style={SCHACH} />
                {p.palette.map((c, k) => (
                  <button key={k} title={tr("{0} — Doppelklick: ändern · Rechtsklick oder lange drücken: rechte Farbe", c)}
                    onClick={() => { if (langGedrueckt.current) { langGedrueckt.current = false; return; } setFarbe([k + 1, farbe[1]]); }}
                    onPointerDown={e => { if (e.pointerType !== "mouse") { window.clearTimeout(langZeit.current); langZeit.current = window.setTimeout(() => { langGedrueckt.current = true; setFarbe(f => [f[0], k + 1]); }, 500); } }}
                    onPointerUp={() => window.clearTimeout(langZeit.current)} onPointerLeave={() => window.clearTimeout(langZeit.current)}
                    onContextMenu={e => { e.preventDefault(); setFarbe([farbe[0], k + 1]); }} onDoubleClick={() => farbeBearbeiten(k + 1)}
                    className={`aspect-square rounded border relative ${farbe[0] === k + 1 ? "ring-2 ring-accent z-10" : farbe[1] === k + 1 ? "ring-2 ring-line-active" : "border-line"}`}
                    style={{ background: c }} />
                ))}
              </div>
              {!nurLesen && (
                <div className="flex flex-wrap gap-1 text-xs">
                  <button className="chip" title={tr("neue Farbe")} disabled={p.palette.length >= MAX_FARBEN} onClick={() => {
                    aendern(() => p.palette.push(p.palette[Math.max(0, farbe[0] - 1)] ?? "#808080"));
                    setFarbe([p.palette.length, farbe[1]]);
                    farbeBearbeiten(p.palette.length);
                  }}>＋</button>
                  <button className="chip disabled:opacity-40" title={tr("Farbrampe aus der linken Farbe (hellere und dunklere Töne)")} aria-label={tr("Farbrampe")} disabled={!farbe[0]} onClick={() => setRampeOffen(true)}>🌈</button>
                  <button className="chip disabled:opacity-40" title={tr("Farbe ändern")} aria-label={tr("Farbe ändern")} disabled={!farbe[0]} onClick={() => farbeBearbeiten(farbe[0])}><FarbRad farbe={p.palette[farbe[0] - 1]} /></button>
                  <button className="chip" title={tr("Farbe entfernen")} disabled={!farbe[0] || p.palette.length <= 1} onClick={async () => {
                    const benutzt = Object.values(p.zellen).some(zs => zs.some(z => z.includes(farbe[0])));
                    if (benutzt && !(await dlg.bestaetigen(tr("Farbe entfernen?"), tr("Diese Farbe wird benutzt. Entfernen macht diese Pixel durchsichtig."), { ok: tr("Entfernen"), gefahr: true }))) return;
                    aendern(() => farbeEntfernen(pRef.current, farbe[0]));
                    setFarbe([Math.min(farbe[0], pRef.current.palette.length), 0]);
                  }}>－</button>
                  <button className="chip" disabled={farbe[0] <= 1} title={tr("nach links rücken")} onClick={() => { aendern(() => farbenTauschen(pRef.current, farbe[0], farbe[0] - 1)); setFarbe([farbe[0] - 1, farbe[1]]); }}>◀</button>
                  <button className="chip" disabled={!farbe[0] || farbe[0] >= p.palette.length} title={tr("nach rechts rücken")} onClick={() => { aendern(() => farbenTauschen(pRef.current, farbe[0], farbe[0] + 1)); setFarbe([farbe[0] + 1, farbe[1]]); }}>▶</button>
                  <div className="flex gap-1 w-full">
                  <select className="input text-xs py-0.5 flex-1 min-w-0" value="" aria-label={tr("Palette laden")} onChange={async e => { const pal = PALETTEN.find(x => x.id === e.target.value); if (pal && await dlg.bestaetigen(tr("Palette »{0}« laden?", pal.name), tr("Jedes Pixel bekommt die ähnlichste Farbe der neuen Palette."), { ok: tr("Laden") })) paletteLaden(pal.farben); }}>
                    <option value="">{tr("Palette laden …")}</option>
                    {PALETTEN.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                  <button className="chip shrink-0" title={tr("Palette von lospec.com per Name laden (z. B. PICO-8, Endesga 32)")} onClick={() => setLospecOffen(true)}>{tr("🌐 Lospec")}</button>
                  </div>
                </div>
              )}
              <input ref={farbEingabe} type="color" className="sr-only" onChange={e => {
                const z = farbZiel.current;
                if (!z) return;
                if (!z.gemerkt) { merke(); z.gemerkt = true; }
                pRef.current.palette[z.wert - 1] = e.target.value;
                neu();
              }} />
            </Panel>
            <Panel titel={tr("🗂️ Ebenen")} fuellen aktionen={!nurLesen && <>
              <button className="chip px-1 py-0" title={tr("neue Ebene")} disabled={p.ebenen.length >= MAX_EBENEN} onClick={() => {
                const nid = neueId();
                aendern(() => {
                  p.ebenen.splice(ebIdx, 0, { id: nid, name: tr("Ebene {0}", p.ebenen.length + 1), sichtbar: true, deckkraft: 1 });
                  p.zellen[nid] = p.bilder.map(() => leereZelle(p));
                });
                setEbene(nid);
              }}>＋</button>
              <button className="chip px-1 py-0" title={tr("Ebene verdoppeln")} disabled={p.ebenen.length >= MAX_EBENEN} onClick={() => {
                const nid = neueId();
                aendern(() => {
                  p.ebenen.splice(ebIdx + 1, 0, { ...aktiveEbene, id: nid, name: tr("{0} Kopie", aktiveEbene.name) });
                  p.zellen[nid] = p.zellen[ebeneOk].map(z => z.slice());
                  for (const b of p.bilder) if (b.formen?.[ebeneOk]) b.formen[nid] = b.formen[ebeneOk].map(formKopie);
                });
                setEbene(nid);
              }}>⧉</button>
              <button className="chip px-1 py-0" title={tr("mit der Ebene darunter verschmelzen")} disabled={ebIdx === 0} onClick={() => { aendern(() => ebeneVerschmelzen(pRef.current, ebIdx)); setEbene(p.ebenen[ebIdx - 1].id); }}>⤓</button>
              <button className="chip px-1 py-0" title={tr("Ebene löschen")} disabled={p.ebenen.length <= 1} onClick={async () => {
                if (!(await dlg.bestaetigen(tr("Ebene »{0}« löschen?", aktiveEbene.name), tr("Alle Bilder dieser Ebene gehen verloren (Rückgängig geht)."), { ok: tr("Löschen"), gefahr: true }))) return;
                aendern(() => { p.ebenen.splice(ebIdx, 1); delete p.zellen[ebeneOk]; });
              }}>🗑</button>
            </>}>
              <div className="flex flex-col gap-1">
                {[...p.ebenen].reverse().map(e => {
                  const k = p.ebenen.indexOf(e);
                  return (
                    <div key={e.id} className={`flex items-center gap-1 rounded-lg px-1.5 py-1 text-sm cursor-pointer ${e.id === ebeneOk ? "bg-accent/15 ring-1 ring-accent" : "hover:bg-surface-hover"}`} onClick={() => setEbene(e.id)}>
                      <button title={e.sichtbar ? tr("ausblenden") : tr("einblenden")} onClick={x => { x.stopPropagation(); e.sichtbar = !e.sichtbar; neu(); setStatus(nurLesen ? "gespeichert" : "ungespeichert"); }}>{e.sichtbar ? "👁" : "🙈"}</button>
                      <EbenenBild p={p} ver={ver} ebene={e.id} bild={bildOk} />
                      <span className="flex-1 truncate" title={tr("Doppelklick: umbenennen")} onDoubleClick={async () => { if (nurLesen) return; const n = await dlg.eingabe(tr("Ebene umbenennen"), tr("Name der Ebene"), e.name); if (n) aendern(() => { e.name = n.slice(0, 40); }); }}>{e.name}</span>
                      {!nurLesen && <>
                        <button className="text-xs text-muted" title={tr("nach oben")} disabled={k === p.ebenen.length - 1} onClick={x => { x.stopPropagation(); aendern(() => { p.ebenen.splice(k, 1); p.ebenen.splice(k + 1, 0, e); }); }}>▲</button>
                        <button className="text-xs text-muted" title={tr("nach unten")} disabled={k === 0} onClick={x => { x.stopPropagation(); aendern(() => { p.ebenen.splice(k, 1); p.ebenen.splice(k - 1, 0, e); }); }}>▼</button>
                      </>}
                    </div>
                  );
                })}
              </div>
              {!nurLesen && (
                <label className="flex items-center gap-2 text-xs">{tr("Deckkraft")}<input type="range" min={10} max={100} step={5} value={Math.round(aktiveEbene.deckkraft * 100)} className="flex-1"
                    onChange={e => { aktiveEbene.deckkraft = +e.target.value / 100; setStatus("ungespeichert"); neu(); }} />
                  {Math.round(aktiveEbene.deckkraft * 100)} %</label>
              )}
              {!nurLesen && <ModifierListe ebene={aktiveEbene} p={p} merke={merke} aendern={aendern} neu={() => { setStatus("ungespeichert"); neu(); }} />}
            </Panel>
          </aside>
        )}
      </div>

      {dlg.element}
      {bewegungOffen && !nurLesen && <Fenster titel={tr("🎬 Effekte erzeugen")} breite="max-w-3xl" schliessen={() => setBewegungOffen(false)}>
        <BewegungsFeld p={p} bild={bildOk} ebene={ebeneOk} auswahl={auswahl.current} form={formWahl} frei={MAX_BILDER - p.bilder.length + 1}
          koerperLos={(art, ko, dauer) => {
            const f = formWahl?.form;
            if (!f) return;
            let n = 0;
            aendern(() => { n = koerperEffektEinfuegen(p, bildOk, ebeneOk, f, art, ko, dauer); });
            if (!n) return setFehler(tr("Der Effekt ließ sich nicht erzeugen: für die Form fehlt ein Körper oder es ist kein Platz für neue Bilder."));
            setBereich([bildOk, bildOk + n - 1]); setAbspielen(true); setBewegungOffen(false);
          }}
          bereich={[Math.min(...bereich, p.bilder.length - 1), Math.min(Math.max(...bereich), p.bilder.length - 1)]}
          waffeEbene={auswahl.current && p.ebenen.length < MAX_EBENEN ? () => auswahlAufEbene(tr("Waffe")) : undefined}
          los={(o, alle, dauer, auf, neueEbene, innen, mitForm) => {
            const art = BEWEGUNGEN.find(b => b.id === o.art)!;
            // Auswahl für die Bewegung: auf Wunsch die gewählte Vektorform
            const sel = mitForm && formWahl ? formWahl.auswahl : auswahl.current;
            if (innen) {
              // Bewegung in den gewählten Bildern selbst (mit Auswahl nur deren Teil), keine neuen Bilder
              const [a, b] = [Math.min(...bereich), Math.min(Math.max(...bereich), p.bilder.length - 1)];
              aendern(() => { bewegungAufBereich(p, a, b, alle ? p.ebenen.map(e => e.id) : [ebeneOk], o, sel); });
              setBild(a); setBereich([a, b]); setAbspielen(true); setBewegungOffen(false);
              return;
            }
            let n = 0;
            const eart = o.art;
            // Effekt auf eigene Ebene (einzelnes Bild): leere Ebene »Effekt« über der aktiven anlegen und dort malen
            let mal = ebeneOk, ziel = alle ? p.ebenen.map(e => e.id) : [ebeneOk];
            const neuAnlegen = !!neueEbene && istEffekt(eart) && !auf && p.ebenen.length < MAX_EBENEN;
            if (auf && istEffekt(eart)) {
              // Effekt über die gewählten Bilder: Zwischenbilder einfügen, dann den Effekt über die ganze Strecke legen
              const [a, b] = [Math.min(...bereich), Math.max(...bereich)];
              aendern(() => {
                const bis = b + zwischenbilder(p, a, b, auf.zwischen);
                n = effektAufBereich(p, a, bis, alle ? p.ebenen.map(e => e.id) : [ebeneOk], eart, o, ebeneOk, neueEbene !== false);
                for (let k = a; k <= bis && n; k++) p.bilder[k].dauer = dauer;
              });
              if (!n) return setFehler(tr("Der Effekt braucht mindestens zwei Bilder je Abschnitt. Wähle mehr Bilder oder füge Zwischenbilder ein."));
              setBild(a); setBereich([a, a + n - 1]); setAbspielen(true); setBewegungOffen(false);
              return;
            }
            const neu: { id?: string } = {};
            aendern(() => {
              if (neuAnlegen) {
                const nid = neu.id = neueId();
                p.ebenen.push({ id: nid, name: tr("Effekt"), sichtbar: true, deckkraft: 1 });
                p.zellen[nid] = p.bilder.map(() => leereZelle(p));
                mal = nid;
                ziel = alle ? p.ebenen.map(e => e.id) : [nid];
              }
              n = bewegungEinfuegen(p, bildOk, ziel, o, dauer, art.label.toLowerCase(), mal, sel);
              // Waffe auf eigener Ebene: in jedem Bild des Schwungs eine Trefferbox um die Waffe
              if (WAFFEN.includes(o.art) && !alle && p.ebenen.length > 1) for (let k = bildOk; k < bildOk + n; k++) {
                const b = boxUm(p.zellen[ebeneOk][k], p.breite, p.hoehe, "treffer"), bb = p.bilder[k];
                bb.boxen = [...(bb.boxen ?? []).filter(x => x.art !== "treffer"), ...(b ? [b] : [])];
                if (!bb.boxen.length) delete bb.boxen;
              }
            });
            if (neu.id) setEbene(neu.id);
            setBereich([bildOk, bildOk + n - 1]); setAbspielen(true); setBewegungOffen(false);
          }} />
      </Fenster>}
      {rundumOffen && !nurLesen && <RundumFenster p={p} ver={ver} ebene={ebeneOk} bild={bildOk} schliessen={() => setRundumOffen(false)}
        los={o => {
          let n = 0;
          aendern(() => { n = rundumEinfuegen(p, ebeneOk, bildOk, o); });
          setRundumOffen(false);
          if (!n) return setFehler(tr("Die Rundum-Ansichten ließen sich nicht erzeugen (Seitenbild fehlt oder kein Platz für neue Bilder)."));
          setBild(bildOk + 1); setBereich([bildOk + 1, bildOk + n]); setAbspielen(true);
        }} />}
      {formatOffen && <Fenster titel={tr("Leinwandgröße")} breite="max-w-2xl" schliessen={() => setFormatOffen(null)}>
        <p className="text-sm text-muted">{tr("Der Inhalt bleibt mittig; was über den Rand ragt, wird abgeschnitten.")}</p>
        <FormatWahl w={formatOffen[0]} h={formatOffen[1]} max={MAX_SEITE} setze={(w, h) => setFormatOffen([w, h])} />
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setFormatOffen(null)}>{tr("Abbrechen")}</button>
          <button className="btn-primary" onClick={() => { const [w, h] = formatOffen; setFormatOffen(null); aendern(() => leinwandGroesse(p, w, h)); setTimeout(einpassen, 0); }}>{tr("Übernehmen")}</button>
        </div>
      </Fenster>}
      {karteOffen && <KartenFenster p={p} ver={ver} bild={bildOk} name={name} nurLesen={nurLesen} merke={merke} neu={neu} schliessen={() => setKarteOffen(false)}
        neuesProjekt={(n, q) => kopieren(n, zuDaten(q)).catch(e => setFehler(meldung(e)))} />}
      {exportOffen && <ExportFenster p={p} name={name} bild={bildOk} melde={melde} schliessen={() => setExportOffen(false)} />}
      {gelenkeOffen && !nurLesen && <GelenkFenster p={p} ebene={ebeneOk} bild={bildOk} schliessen={gelenkeZu} erzeugen={gelenkBilder} />}
      {rampeOffen && !!farbe[0] && <RampeFenster grund={p.palette[farbe[0] - 1]} palette={p.palette} frei={MAX_FARBEN - p.palette.length}
        anhaengen={farben => aendern(() => { pRef.current.palette.push(...farben); })} schliessen={() => setRampeOffen(false)} />}
      {lospecOffen && <LospecFenster schliessen={() => setLospecOffen(false)} ersetzen={paletteLaden}
        anhaengen={farben => aendern(() => { const q = pRef.current; q.palette.push(...farben.filter(c => !q.palette.includes(c)).slice(0, MAX_FARBEN - q.palette.length)); })} />}
      {boxHilfe && <HitboxHilfe schliessen={() => setBoxHilfe(false)} />}
      {demoOffen && <WieGehtDas start="gelenke" schliessen={() => setDemoOffen(false)} />}
      {zeitraffer && <ZeitrafferFenster daten={zeitraffer} name={name} schliessen={() => setZeitraffer(null)} />}
      <input ref={referenzEingabe} type="file" accept="image/*" hidden aria-label={tr("Referenzbild laden")} onChange={e => {
        const f = e.target.files?.[0]; e.target.value = "";
        if (!f) return;
        const img = new Image();
        img.onload = () => setReferenz({ bild: img, deckkraft: 40, oben: false, skala: 100, dx: 0, dy: 0, sichtbar: true });
        img.onerror = () => setFehler(tr("Dieses Bild ließ sich nicht laden."));
        img.src = URL.createObjectURL(f);
      }} />
      {hilfe && <Fenster titel={tr("⌨️ Tasten und Maus")} breite="max-w-xl" schliessen={() => setHilfe(false)}>
        <ul className="text-sm flex flex-col gap-1 list-disc pl-5 select-text">
          {TASTEN_HILFE.map(t => <li key={t}>{t}</li>)}
          <li>{tr("Werkzeuge:")}{" "}{WERKZEUGE.map(w => `${w.label} (${w.taste})`).join(", ")}</li>
        </ul>
      </Fenster>}
      {musterEdit && <MusterEditor start={musterEdit === "neu" ? null : musterEdit}
        farbeA={p.palette[farbe[0] - 1] ?? "#000000"} farbeB={p.palette[farbe[1] - 1] ?? "#9ca3af"}
        schliessen={() => setMusterEdit(null)}
        speichern={m => { setEigeneMuster(alt => alt.some(x => x.id === m.id) ? alt.map(x => (x.id === m.id ? m : x)) : [...alt, m]); setOpt(o => ({ ...o, form: "muster", muster: m.id })); setMusterEdit(null); }}
        loeschen={musterEdit === "neu" ? undefined : () => { const id = musterEdit.id; setEigeneMuster(alt => alt.filter(x => x.id !== id)); setOpt(o => ({ ...o, muster: MUSTER[0].id })); setMusterEdit(null); }} />}
      {importDatei && <ImportDialog datei={importDatei} projektPalette={p.palette} passend={[p.breite, p.hoehe]} schliessen={() => setImportDatei(null)} fertig={q => importUebernehmen(q)} />}
      <input ref={bildEingabe} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) setImportDatei(f); e.target.value = ""; }} />
    </div>
  );
}

const TASTEN_HILFE = [
  tr("Linke Maustaste malt mit der linken, rechte mit der rechten Farbe; X tauscht sie"),
  tr("Mausrad (auf dem Touchpad: zwei Finger schieben oder spreizen) oder + und −: Zoom · 0: einpassen"),
  tr("Ziffern 1–9, Alt+Mausrad oder [ und ]: Pinselgröße · Alt+Shift+Mausrad: Pinselform"),
  tr("Alt+Klick mit Stift, Radierer, Füllen oder einer Form: Farbe aufnehmen"),
  tr("Leertaste oder mittlere Maustaste + Ziehen: Ansicht verschieben"),
  tr("Tablet: zwei Finger verschieben und zoomen · mit zwei Fingern tippen: rückgängig · mit drei: wiederholen · Farbe lange drücken: rechte Farbe"),
  tr("Shift: gerade Linien und Quadrate"),
  tr("Strg+Z / Strg+Y: rückgängig / wiederholen"),
  tr("Strg+C / X / V: kopieren, ausschneiden, einfügen · Strg+A: alles · Esc oder Klick daneben: Auswahl aufheben · Entf: leeren"),
  tr("Bilderreihe: Shift+Klick: Bereich · Strg+Klick oder Rechtsklick: einzelne Bilder · 🗑 löscht alle gewählten"),
  tr("Alt+Pfeiltasten: Auswahl (oder Bild) um 1 Pixel schieben"),
  tr(", und .: vorheriges und nächstes Bild"),
  tr("Enter / Esc: Drehen oder Verformen anwenden / zurücksetzen"),
  tr("S: Spiegeln (Klick links ⇆, rechts ⇅) · X: Transformieren (Skalieren, 90°-Drehen) — beides auf Auswahl oder Ebene"),
  tr("Tab: Felder rechts ein- und ausblenden"),
];

// ---- Hilfen

/** Werkzeugoptionen Hitbox: Art (Körper, Treffer, Anker, benannte Anker), Übernehmen aus dem vorigen Bild, auf alle Bilder */
function BoxFeld({ p, bild, art, punkt, setArt, aendern, dlg }: {
  p: Projekt; bild: number; art: BoxArt | "anker" | "punkt"; punkt: string; setArt: (a: BoxArt | "anker" | "punkt", name?: string) => void; aendern: (f: () => void) => void; dlg: Dlg;
}) {
  const b = p.bilder[bild];
  // auch der gerade angelegte Name, der noch in keinem Bild gesetzt ist
  const namen = punktNamen(p);
  if (art === "punkt" && !namen.includes(punkt)) namen.push(punkt);
  const neuerPunkt = async () => {
    const n = (await dlg.eingabe(tr("Benannter Anker"), tr("Name"), "", tr("Punkt, an den das Spiel etwas ansetzt, z. B. head, hand, wings")))?.slice(0, MAX_PUNKTNAME).trim();
    if (n) setArt("punkt", n);
  };
  const [hilfe, setHilfe] = useState(false);
  return <>
    <div className="flex flex-wrap gap-0.5" role="group" aria-label={tr("Art")}>
      {BOX_ARTEN.map(a => <button key={a.id} title={a.text} aria-pressed={art === a.id} className={`chip py-0 ${art === a.id ? "chip-on" : ""}`} onClick={() => setArt(a.id)}>
        <span className="inline-block w-2.5 h-2.5 rounded-sm mr-1" style={{ background: a.farbe }} />{a.label}</button>)}
      <button title={tr("Ankerpunkt: wo das Spiel die Figur hinstellt, meist zwischen den Füßen")} aria-pressed={art === "anker"} className={`chip py-0 ${art === "anker" ? "chip-on" : ""}`} onClick={() => setArt("anker")}>{tr("✛ Anker")}</button>
      {namen.map(n => { const an = art === "punkt" && punkt === n; return <button key={n} title={tr("Benannter Anker")} aria-pressed={an} className={`chip py-0 ${an ? "chip-on" : ""}`} onClick={() => setArt("punkt", n)}>
        <span className="inline-block w-2.5 h-2.5 rounded-sm mr-1" style={{ background: "#22d3ee" }} />{n}</button>; })}
      <button className="chip py-0" disabled={namen.length >= MAX_PUNKTE} title={tr("Benannten Anker anlegen: ein Punkt, an den das Spiel etwas ansetzt, z. B. head, hand, wings")} onClick={() => void neuerPunkt()}>{tr("＋ Name")}</button>
    </div>
    <span className="text-xs text-muted">{art === "punkt" ? tr("Klick setzt »{0}« · Alt+Klick löscht ihn in diesem Bild", punkt) : tr("{0} · Alt+Klick löscht eine Box · {1} Boxen", art === "anker" ? tr("Klick setzt den Anker") : tr("Ziehen legt eine Box an"), b.boxen?.length ?? 0)}</span>
    <button className="chip py-0" disabled={bild === 0} title={tr("Boxen und Anker des vorigen Bildes übernehmen")} onClick={() => aendern(() => { const z = bildZusatz(p.bilder[bild - 1]); delete b.boxen; delete b.anker; delete b.punkte; Object.assign(b, z); })}>{tr("⇢ vom vorigen")}</button>
    <button className="chip py-0" title={tr("Boxen und Anker dieses Bildes in alle Bilder kopieren")} onClick={() => aendern(() => { for (const x of p.bilder) if (x !== b) { delete x.boxen; delete x.anker; delete x.punkte; Object.assign(x, bildZusatz(b)); } })}>{tr("⇉ auf alle Bilder")}</button>
    <button className="chip py-0" disabled={!b.boxen && !b.anker && !b.punkte} title={tr("Boxen und Anker dieses Bildes löschen")} onClick={() => aendern(() => { delete b.boxen; delete b.anker; delete b.punkte; })}>🗑</button>
    <button className="chip py-0" title={tr("Was sind Hitboxen, wie liest ein Spiel sie, wie kommen sie nach Scratch?")} onClick={() => setHilfe(true)}>{tr("❓ Wie geht das?")}</button>
    {hilfe && <HitboxHilfe schliessen={() => setHilfe(false)} />}
  </>;
}

interface Referenz { bild: HTMLImageElement; deckkraft: number; oben: boolean; skala: number; dx: number; dy: number; sichtbar: boolean }

/** Einstellungen des Referenzbilds unten links über der Leinwand */
function ReferenzLeiste({ r, setze }: { r: Referenz; setze: (f: (r: Referenz | null) => Referenz | null) => void }) {
  const regler = (label: string, feld: "deckkraft" | "skala" | "dx" | "dy", min: number, max: number, titel: string) => (
    <label className="flex items-center gap-1" title={titel}>{label}
      <input type="range" className="w-16" min={min} max={max} value={r[feld]} onChange={e => { const v = +e.target.value; setze(x => x && { ...x, [feld]: v }); }} /></label>
  );
  return (
    <div className="absolute bottom-2 left-2 card px-2 py-1 shadow-lg text-xs flex flex-wrap items-center gap-x-2 gap-y-1 max-w-[calc(100%-1rem)]" aria-label={tr("Referenzbild")}>
      <b>📷</b>
      <button className="chip py-0" title={tr("ein- und ausblenden")} onClick={() => setze(x => x && { ...x, sichtbar: !x.sichtbar })}>{r.sichtbar ? "👁" : "🙈"}</button>
      {regler(tr("Deckkraft"), "deckkraft", 5, 100, tr("wie stark das Referenzbild durchscheint"))}
      {regler(tr("Größe"), "skala", 20, 300, tr("Größe gegenüber der Leinwand"))}
      {regler("↔", "dx", -60, 60, "nach links oder rechts schieben")}
      {regler("↕", "dy", -60, 60, "nach oben oder unten schieben")}
      <label className="flex items-center gap-1" title={tr("über statt unter den Pixeln")}><input type="checkbox" checked={r.oben} onChange={e => { const v = e.target.checked; setze(x => x && { ...x, oben: v }); }} />{tr("oben")}</label>
      <button className="px-1 text-muted hover:text-bad" title={tr("Referenzbild entfernen")} onClick={() => setze(() => null)}>✕</button>
    </div>
  );
}

/** Wiedergabe des Zeitraffers mit Regler, Tempo und GIF-Export */
function ZeitrafferFenster({ daten, name, schliessen }: { daten: ReturnType<typeof zeitrafferBilder>; name: string; schliessen: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [k, setK] = useState(0);
  const [laeuft, setLaeuft] = useState(true);
  const [tempo, setTempo] = useState(12);
  const n = daten.bilder.length, s = Math.max(1, Math.floor(360 / Math.max(daten.w, daten.h)));
  useEffect(() => {
    if (!laeuft) return;
    const t = setTimeout(() => setK(x => (x >= n - 1 ? (x === n - 1 ? x + 1 : 0) : x + 1)), k >= n - 1 ? 1500 : 1000 / tempo);
    return () => clearTimeout(t);
  }, [laeuft, k, n, tempo]);
  const zeige = Math.min(k, n - 1);
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    c.width = daten.w; c.height = daten.h;
    const pal = daten.palette.map(hexZuRgb), img = ctx.createImageData(daten.w, daten.h);
    daten.bilder[zeige].forEach((v, i) => { if (v) { const [r, g, b] = pal[v - 1] ?? [255, 0, 255]; img.data.set([r, g, b, 255], i * 4); } });
    ctx.putImageData(img, 0, 0);
  }, [daten, zeige]);
  return (
    <Fenster titel={tr("⏱️ Zeitraffer")} breite="max-w-xl" schliessen={schliessen}>
      {n < 2 ? <p className="text-sm text-muted">{tr("Noch nichts aufgezeichnet. Der Zeitraffer zeichnet jede Änderung seit dem Öffnen des Projekts auf.")}</p> : <>
        <div className="flex justify-center rounded p-2" style={SCHACH}>
          <canvas ref={ref} style={{ imageRendering: "pixelated", width: daten.w * s, height: daten.h * s, maxWidth: "100%" }} />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button className="btn-secondary py-1" onClick={() => { if (k >= n - 1) setK(0); setLaeuft(!laeuft); }}>{laeuft ? "⏸" : "▶"}</button>
          <input type="range" className="flex-1" min={0} max={n - 1} value={zeige} aria-label={tr("Schritt")} onChange={e => { setLaeuft(false); setK(+e.target.value); }} />
          <span className="text-xs text-muted w-16 text-right">{zeige + 1}/{n}</span>
          <select className="input text-xs py-0.5" value={tempo} aria-label={tr("Tempo")} onChange={e => setTempo(+e.target.value)}>
            {[4, 8, 12, 24, 48].map(t => <option key={t} value={t}>{tr("{0} Schritte/s", t)}</option>)}
          </select>
        </div>
        <div className="flex justify-between items-center gap-2">
          <span className="text-xs text-muted">{tr("Seit dem Öffnen des Projekts; nach dem Schließen ist der Zeitraffer weg.")}</span>
          <button className="btn-primary py-1" onClick={() => herunterladen(`${dateiname(name)}-zeitraffer.gif`,
            new Blob([gif(zeitrafferProjekt(daten, Math.round(1000 / tempo)), Math.max(1, Math.min(4, Math.floor(256 / Math.max(daten.w, daten.h))))) as BlobPart], { type: "image/gif" }))}>{tr("⬇️ GIF")}</button>
        </div>
      </>}
    </Fenster>
  );
}

/** Ergebnis der Pixel-Prüfung über der Leinwand: Klick auf einen Befund markiert seine Pixel */
function PruefFeld({ befunde, marke, setMarke, neu, zu }: { befunde: Befund[]; marke: number; setMarke: (k: number) => void; neu: () => void; zu: () => void }) {
  const b = befunde[marke];
  return (
    <div className="absolute top-2 right-2 w-72 max-h-[calc(100%-1rem)] overflow-y-auto card p-2 shadow-xl text-sm flex flex-col gap-1.5 select-text" aria-label={tr("Pixel-Prüfung")}>
      <div className="flex items-center gap-1">
        <b className="flex-1">{tr("🔍 Pixel-Prüfung")}</b>
        <button className="chip py-0" title={tr("nach Änderungen neu prüfen")} onClick={neu}>↻</button>
        <button className="px-1 text-muted hover:text-fg" title={tr("schließen")} onClick={zu}>✕</button>
      </div>
      {!befunde.length && <p className="text-ok">{tr("Keine typischen Fehler gefunden 👍")}</p>}
      {befunde.map((x, k) => (
        <button key={x.art} onClick={() => setMarke(k)} className={`text-left rounded px-2 py-1 border ${k === marke ? "border-accent bg-accent/10" : "border-line hover:bg-surface-hover"}`}>
          {x.titel} <span className="text-xs text-muted">{tr("({0} Pixel)", x.pixel.length)}</span>
        </button>
      ))}
      {b && <p className="text-xs text-muted">{b.text} {" "}{tr("Die Pixel sind")}{" "}<span style={{ color: "#ff00d4" }}>{tr("pink")}</span> {" "}{tr("umrandet.")}</p>}
      {befunde.length > 0 && <p className="text-[11px] text-muted">{tr("Faustregeln, keine Fehler im strengen Sinn — du entscheidest.")}</p>}
    </div>
  );
}

function formPunkte(z: { start: Punkt; ende: Punkt }, art: Werkzeug, gefuellt: boolean): Punkt[] {
  const [x0, y0] = z.start, [x1, y1] = z.ende;
  if (art === "rechteck") return rechteck(x0, y0, x1, y1, gefuellt);
  if (art === "ellipse") return ellipse(x0, y0, x1, y1, gefuellt);
  return linie(x0, y0, x1, y1);
}

function gerade(a: Punkt, b: Punkt, linieArt: boolean): Punkt {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (!linieArt) { const m = Math.max(Math.abs(dx), Math.abs(dy)); return [a[0] + Math.sign(dx || 1) * m, a[1] + Math.sign(dy || 1) * m]; }
  const w = Math.atan2(dy, dx), s = Math.round(w / (Math.PI / 4)) * (Math.PI / 4), l = Math.hypot(dx, dy);
  return [a[0] + Math.round(Math.cos(s) * l), a[1] + Math.round(Math.sin(s) * l)];
}
const auswahlModus = (e: { shiftKey: boolean; altKey: boolean }): AuswahlModus => (e.altKey ? "weg" : e.shiftKey ? "dazu" : "neu");
/** Auswahl auf die Leinwand zuschneiden (null, wenn nichts übrig bleibt) */
const innerhalb = (a: Auswahl, q: Projekt) => ausMaske(zuMaske(a, q.breite, q.hoehe), q.breite, q.hoehe);
const rahmenAus = (a: Punkt, b: Punkt): Rahmen => ({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]) + 1, h: Math.abs(a[1] - b[1]) + 1 });
function schneide(r: Rahmen, q: Projekt): Rahmen | null {
  const x = Math.max(0, r.x), y = Math.max(0, r.y), x2 = Math.min(q.breite, r.x + r.w), y2 = Math.min(q.hoehe, r.y + r.h);
  return x2 > x && y2 > y ? { x, y, w: x2 - x, h: y2 - y } : null;
}

/** Werkzeuge mit Einstellungen (die übrigen öffnen kein Feld) */
/** Werkzeuge, die Pixel malen: sie brauchen eine Ebene ohne Vektorformen */
const MAL_WERKZEUGE: Werkzeug[] = ["stift", "radierer", "abtoenen", "fuellen", "linie", "rechteck", "ellipse", "vieleck", "koerper"];
const MIT_OPTIONEN = new Set<Werkzeug>(["stift", "radierer", "abtoenen", "fuellen", "rechteck", "ellipse", "vieleck", "koerper", "auswahl", "lasso", "zauberstab", "box", "drehen", "verformen", "vektor", "spiegeln", "transformieren"]);

function Haken({ an, setze, titel, children }: { an: boolean; setze: (v: boolean) => void; titel?: string; children: ReactNode }) {
  return <label className="flex items-center gap-1 cursor-pointer" title={titel}><input type="checkbox" checked={an} onChange={e => setze(e.target.checked)} />{children}</label>;
}

/** Symbol »Farbe ändern«: Farbkreis mit der gewählten Farbe in der Mitte */
function FarbRad({ farbe }: { farbe?: string }) {
  return (
    <span aria-hidden className="inline-flex items-center justify-center w-4 h-4 rounded-full align-middle"
      style={{ background: "conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #d946ef, #ef4444)" }}>
      <span className="w-2 h-2 rounded-full border border-white" style={{ background: farbe ?? "#ffffff" }} />
    </span>
  );
}

function Feld({ wert, p, titel }: { wert: number; p: Projekt; titel: string }) {
  return <span title={titel} className="w-6 h-6 rounded border border-line inline-block" style={wert ? { background: p.palette[wert - 1] } : SCHACH} />;
}

/** kleines Canvas-Bild (Zeitleiste, Ebenen) */
function MiniBild({ zeichne, ver, groesse = 32 }: { zeichne: () => HTMLCanvasElement; ver: unknown; groesse?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const quelle = zeichne(), f = groesse / Math.max(quelle.width, quelle.height);
    c.width = Math.max(1, Math.round(quelle.width * f)); c.height = Math.max(1, Math.round(quelle.height * f));
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(quelle, 0, 0, c.width, c.height);
  }, [zeichne, ver, groesse]);
  return <canvas ref={ref} style={{ imageRendering: "pixelated", ...SCHACH, backgroundSize: "8px 8px" }} className="rounded" />;
}

function EbenenBild({ p, ver, ebene, bild }: { p: Projekt; ver: number; ebene: string; bild: number }) {
  const z = useCallback(() => rgbaCanvas(zusammensetzen(p, bild, ebene), p.breite, p.hoehe), [p, bild, ebene]);
  return <MiniBild zeichne={z} ver={ver} groesse={24} />;
}

/** Tags der Zeitleiste: als Chips, solange sie in die Zeile passen, sonst als Ausklappliste */
function TagLeiste({ p, waehle, loeschen }: { p: Projekt; waehle: (t: Tag) => void; loeschen?: (i: number) => void }) {
  const platz = useRef<HTMLDivElement>(null), mass = useRef<HTMLDivElement>(null);
  const [eng, setEng] = useState(false);
  const [offen, setOffen] = useState(false);
  useEffect(() => {
    const pruefe = () => { if (platz.current && mass.current) setEng(mass.current.scrollWidth > platz.current.clientWidth); };
    pruefe();
    const ro = new ResizeObserver(pruefe);
    if (platz.current) ro.observe(platz.current);
    return () => ro.disconnect();
  }, [p.tags.length, p.tags.map(t => `${t.name}${t.von}${t.bis}`).join()]);
  useEffect(() => {
    if (!offen) return;
    const zu = (e: PointerEvent) => { if (!platz.current?.contains(e.target as Node)) setOffen(false); };
    window.addEventListener("pointerdown", zu, true);
    return () => window.removeEventListener("pointerdown", zu, true);
  }, [offen]);
  const chip = (t: Tag, i: number) => (
    <span key={i} className="chip flex items-center gap-1 py-0 shrink-0 whitespace-nowrap">
      <button onClick={() => { waehle(t); setOffen(false); }}>🏷️ {t.name} ({t.von + 1}–{t.bis + 1})</button>
      {loeschen && <button className="text-muted hover:text-bad" title={tr("Tag löschen (die Bilder bleiben)")} onClick={() => loeschen(i)}>×</button>}
    </span>
  );
  return (
    <div ref={platz} className="relative flex-1 min-w-[9.5rem] flex items-center gap-1">
      <span className="text-muted shrink-0">{tr("Tags:")}</span>
      {/* unsichtbare Messzeile: passen alle Chips nebeneinander? */}
      <div ref={mass} aria-hidden className="absolute invisible pointer-events-none flex gap-1 whitespace-nowrap left-0 top-0">
        <span className="text-muted">{tr("Tags:")}</span>{p.tags.map((t, i) => <span key={i} className="chip py-0">🏷️ {t.name} ({t.von + 1}–{t.bis + 1}) ×</span>)}
      </div>
      {!eng ? p.tags.map(chip) : <>
        <button className="chip py-0 shrink-0 whitespace-nowrap" aria-expanded={offen} onClick={() => setOffen(!offen)}>{tr("🏷️ {0} Tags ▾", p.tags.length)}</button>
        {offen && <div role="menu" className="absolute bottom-full left-0 mb-1 z-30 card p-1 shadow-xl flex flex-col gap-0.5 max-h-60 overflow-y-auto min-w-48">
          {p.tags.map(chip)}
        </div>}
      </>}
    </div>
  );
}

function Zeitleiste({ zu, setZu, dlg, p, ver, bild, setBild, bereich, setBereich, gewaehlt, umschalten, loeschen, nurLesen, aendern, bewegungOeffnen, gelenkeOeffnen }: {
  zu: boolean; setZu: (z: boolean) => void; dlg: Dlg; p: Projekt; ver: number; bild: number; setBild: (k: number) => void; bereich: [number, number]; setBereich: (b: [number, number]) => void;
  gewaehlt: number[]; umschalten: (k: number) => void; loeschen: () => void;
  nurLesen: boolean; aendern: (f: () => void) => void; bewegungOeffnen: () => void; gelenkeOeffnen: () => void;
}) {
  const [a, b] = [Math.min(...bereich), Math.max(...bereich)];
  return (
    <section className="border-t border-line bg-surface px-2 py-1 flex flex-col gap-1 shrink-0" aria-label={tr("Zeitleiste")}>
      <div className="flex flex-wrap items-center gap-1 text-xs">
        <button className="font-bold mr-1 flex items-center gap-1 hover:text-accent" aria-expanded={!zu} title={zu ? tr("Bilderreihe zeigen") : tr("Bilderreihe einklappen (mehr Platz für die Leinwand)")} onClick={() => setZu(!zu)}>
          <span className="w-3 text-muted">{zu ? "▸" : "▾"}</span>{tr("🎞️ Bilder")}{zu && <span className="font-normal text-muted">{bild + 1}/{p.bilder.length}</span>}
        </button>
        {!nurLesen && <>
          <button className="chip" disabled={p.bilder.length >= MAX_BILDER} title={tr("leeres Bild dahinter")} onClick={() => { aendern(() => bildEinfuegen(p, bild, false)); setBild(bild + 1); setBereich([bild + 1, bild + 1]); }}>{tr("＋ leer")}</button>
          <button className="chip" disabled={p.bilder.length >= MAX_BILDER} title={tr("Bild verdoppeln")} onClick={() => { aendern(() => bildEinfuegen(p, bild, true)); setBild(bild + 1); setBereich([bild + 1, bild + 1]); }}>{tr("⧉ Kopie")}</button>
          <button className="chip" disabled={p.bilder.length <= 1} title={gewaehlt.length > 1 ? tr("{0} gewählte Bilder löschen (eines bleibt immer)", gewaehlt.length) : tr("Bild löschen")} onClick={loeschen}>🗑{gewaehlt.length > 1 && ` ${gewaehlt.length}`}</button>
          <button className="chip" disabled={bild === 0} title={tr("nach links")} onClick={() => { aendern(() => bildVerschieben(p, bild, bild - 1)); setBild(bild - 1); }}>◀</button>
          <button className="chip" disabled={bild >= p.bilder.length - 1} title={tr("nach rechts")} onClick={() => { aendern(() => bildVerschieben(p, bild, bild + 1)); setBild(bild + 1); }}>▶</button>
          <label className="flex items-center gap-1 ml-2">{tr("Dauer")}<input type="number" className="input w-16 py-0 text-xs" min={20} max={5000} step={10} value={p.bilder[bild].dauer}
              onChange={e => { const v = Math.max(20, Math.min(5000, +e.target.value || 100)); aendern(() => { p.bilder[bild].dauer = v; }); }} /> ms</label>
        </>}
        {!nurLesen && <button className="chip" title={tr("aus diesem Bild eine Animation erzeugen")} onClick={bewegungOeffnen}>{tr("🎬 Effekte …")}</button>}
        {!nurLesen && <button className="chip" title={tr("Figur mit Gelenken bewegen: gehen, winken, nicken, knien, hinlegen")} onClick={gelenkeOeffnen}>{tr("🦴 Gelenke …")}</button>}
        <span className="w-px self-stretch bg-line mx-1" />
        <TagLeiste p={p} waehle={t => { setBereich([t.von, t.bis]); setBild(t.von); }} loeschen={nurLesen ? undefined : i => aendern(() => { p.tags.splice(i, 1); })} />
        {!nurLesen && <button className="chip py-0" title={tr("Bereich mit Shift+Klick wählen, dann benennen (z. B. »laufen«)")} onClick={async () => {
          const n = await dlg.eingabe(tr("Tag anlegen"), tr("Name für die Bilder {0}–{1}", a + 1, b + 1), "", tr("z. B. laufen, springen, angreifen"));
          if (n) aendern(() => { p.tags.push({ name: n.slice(0, 30), von: a, bis: b }); });
        }}>{tr("＋ Tag {0}–{1}", a + 1, b + 1)}</button>}
      </div>
      {!zu && <div className="flex gap-1 overflow-x-auto pb-0.5">
        {p.bilder.map((_, k) => (
          <button key={k} onClick={e => { if (e.ctrlKey || e.metaKey) return umschalten(k); setBild(k); setBereich(e.shiftKey ? [bild, k] : [k, k]); }}
            onContextMenu={e => { e.preventDefault(); umschalten(k); }}
            title={tr("Klick: Bild wählen · Shift+Klick: Bereich · Strg+Klick oder Rechtsklick: einzeln dazu oder weg")}
            aria-pressed={gewaehlt.includes(k)}
            className={`shrink-0 rounded p-0.5 flex flex-col items-center gap-0.5 border ${k === bild ? "border-accent bg-accent/10" : gewaehlt.length > 1 && gewaehlt.includes(k) ? "border-accent bg-accent/25" : k >= a && k <= b && a !== b ? "border-line-active" : "border-line"}`}>
            <MiniBild zeichne={() => bildCanvas(p, k)} ver={`${ver}-${k}`} groesse={32} />
            <span className="text-[10px] text-muted">{k + 1}</span>
          </button>
        ))}
      </div>}
    </section>
  );
}

function Vorschau({ p, ver, bild, bereich, abspielen, setAbspielen, kachel3 }: {
  p: Projekt; ver: number; bild: number; bereich: [number, number]; abspielen: boolean; setAbspielen: (v: boolean) => void; kachel3: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [k, setK] = useState(0);
  // -1 = gewählter Bereich der Zeitleiste (sonst alle Bilder), sonst Nummer des Tags
  const [tagWahl, setTagWahl] = useState(-1);
  const [a, b] = [Math.min(...bereich), Math.max(...bereich)];
  const tag = p.tags[tagWahl];
  const von = tag ? Math.min(tag.von, p.bilder.length - 1) : a !== b ? a : 0;
  const bis = tag ? Math.min(tag.bis, p.bilder.length - 1) : a !== b ? b : p.bilder.length - 1;
  const zeige = abspielen ? Math.min(Math.max(k, von), bis) : bild;
  useEffect(() => {
    if (!abspielen) return;
    const t = setTimeout(() => setK(x => (x < von || x >= bis ? von : x + 1)), p.bilder[Math.min(zeige, p.bilder.length - 1)]?.dauer ?? 120);
    return () => clearTimeout(t);
  }, [abspielen, k, von, bis, zeige, p.bilder]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const n = kachel3 ? 3 : 1, s = Math.max(1, Math.floor(200 / (Math.max(p.breite, p.hoehe) * n)));
    c.width = p.breite * s * n; c.height = p.hoehe * s * n;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    const quelle = bildCanvas(p, Math.min(zeige, p.bilder.length - 1));
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) ctx.drawImage(quelle, x * p.breite * s, y * p.hoehe * s, p.breite * s, p.hoehe * s);
  }, [p, ver, zeige, kachel3]);
  return (
    <>
      {p.bilder.length > 1 && (
        <select className="input text-xs py-0.5" aria-label={tr("Was abgespielt wird")} value={tag ? tagWahl : -1}
          onChange={e => { const t = +e.target.value; setTagWahl(t); setK(p.tags[t]?.von ?? 0); setAbspielen(true); }}>
          <option value={-1}>{a !== b ? tr("Bereich {0}–{1}", a + 1, b + 1) : tr("alle Bilder")}</option>
          {p.tags.map((t, i) => <option key={i} value={i}>🏷️ {t.name} ({t.von + 1}–{t.bis + 1})</option>)}
        </select>
      )}
      <div className="rounded flex items-center justify-center p-1 max-h-48" style={SCHACH}>
        <canvas ref={ref} style={{ imageRendering: "pixelated", maxWidth: "100%", maxHeight: "11rem" }} />
      </div>
    </>
  );
}

/** Menü »Bild«: Befehle für die gewählten Bilder (sonst das aktuelle), alle Bilder der Ebene und das ganze Projekt */
function bildEintraege({ dlg, p, farbe, aendern, zelle, ebene, bild, von, bis, einpassen, meldung: melde, neuesProjekt, name, format, farbenAnpassen, rampe }: {
  dlg: Dlg; p: Projekt; farbe: [number, number]; aendern: (f: () => void) => void; zelle: () => Uint8Array; ebene: string; bild: number;
  /** gewählte Bilder der Zeitleiste (von…bis, einschließlich): die Befehle für »dieses Bild« wirken auf alle */ von: number; bis: number;
  einpassen: () => void; meldung: (t: string) => void; neuesProjekt: (name: string, q: Projekt) => void; name: string; format: () => void; farbenAnpassen: () => void; rampe: () => void;
}): Eintrag[] {
  const zellen = (alle: boolean, f: (z: Uint8Array) => Uint8Array, formen?: (v: number) => number) => aendern(() => {
    if (formen) formFarben(p, formen, ebene);
    if (alle) p.zellen[ebene] = p.zellen[ebene].map(f);
    else aufGewaehlteBilder(p, ebene, von, bis, bild, f);
  });
  return [
    { text: tr("🎨 Farben anpassen …"), titel: tr("Helligkeit, Kontrast, Gamma, Sättigung, Farbton, Farbbalance R/G/B, Graustufen, Negativ — mit Vorschau auf der Leinwand"), tun: farbenAnpassen },
    { kopf: von < bis ? tr("Aktive Ebene, gewählte Bilder {0}–{1}", von + 1, bis + 1) : tr("Aktive Ebene, dieses Bild") },
    { text: tr("⇆ Spiegeln (links/rechts)"), tun: () => zellen(false, z => spiegelnH(z, p.breite, p.hoehe)) },
    { text: tr("⇅ Spiegeln (oben/unten)"), tun: () => zellen(false, z => spiegelnV(z, p.breite, p.hoehe)) },
    { text: tr("◻ Umriss in linker Farbe"), aus: !farbe[0], tun: () => zellen(false, z => umriss(z, p.breite, p.hoehe, farbe[0])), titel: tr("durchsichtige Pixel neben belegten bekommen die linke Farbe") },
    { text: tr("◼ Umriss mit Ecken"), aus: !farbe[0], tun: () => zellen(false, z => umriss(z, p.breite, p.hoehe, farbe[0], true)) },
    { text: tr("◻ Farbiger Umriss (dunkler als die Figur)"), tun: () => zellen(false, z => farbUmriss(z, p.breite, p.hoehe, p.palette)), titel: tr("»Selout«: jedes Umrisspixel bekommt die Farbe seines Nachbarn, zwei Stufen dunkler — statt überall Schwarz") },
    { text: tr("▣ Rand innen abdunkeln"), tun: () => zellen(false, z => randAbdunkeln(z, p.breite, p.hoehe, p.palette)), titel: tr("die äußersten Pixel der Figur werden eine Stufe dunkler") },
    { text: tr("◢ Schatten in linker Farbe"), aus: !farbe[0], tun: () => zellen(false, z => schatten(z, p.breite, p.hoehe, farbe[0])), titel: tr("eine Kopie 1 Pixel nach rechts unten, hinter die Figur") },
    { text: tr("↔ Um halbe Größe verschieben"), tun: () => zellen(false, z => verschieben(z, p.breite, p.hoehe, Math.floor(p.breite / 2), Math.floor(p.hoehe / 2))), titel: tr("zeigt bei Kacheln die Naht in der Mitte") },
    { kopf: tr("Aktive Ebene, alle Bilder") },
    { text: tr("🎨 Linke Farbe → rechte Farbe"), tun: () => zellen(true, z => umfaerben(z, farbe[0], farbe[1]), v => (v === farbe[0] ? farbe[1] : v)) },
    { text: tr("⇆ Alle Bilder spiegeln"), tun: () => zellen(true, z => spiegelnH(z, p.breite, p.hoehe)), titel: tr("z. B. eine Laufanimation nach links aus der nach rechts") },
    { kopf: tr("Befehle") },
    { text: tr("🧩 Inseln ordnen"), titel: tr("jedes zusammenhängende Pixelstück kommt in ein eigenes Rasterfeld, von oben links"), tun: () => {
      const n = inselnOrdnen(zelle(), p.breite, p.hoehe, 1);
      if (!n) return melde(tr("Die Inseln passen geordnet nicht auf die Leinwand — erst die Leinwand vergrößern."));
      aendern(() => { p.zellen[ebene][bild] = n; });
    } },
    { text: tr("🎞️ Inseln → Bilder (neues Projekt)"), titel: tr("jedes Pixelstück wird ein Bild einer Animation, unten mittig ausgerichtet"), tun: () => {
      const q = inselnZuBildern(p, ebene, bild);
      if (!q) return melde(tr("Auf dieser Ebene ist nichts gezeichnet."));
      neuesProjekt(tr("{0} (Bilder)", name), q);
    } },
    { text: tr("✂️ Sprite-Sheet zerschneiden …"), titel: tr("zeilenweise Felder fester Größe werden Bilder eines neuen Projekts, leere fallen weg"), tun: async () => {
      const m = await dlg.groesse(tr("Sprite-Sheet zerschneiden"), 16, 16, tr("Größe eines Bildes im Sheet. Felder werden zeilenweise zu Bildern, leere fallen weg."));
      if (!m) return;
      const q = sheetZuBildern(zelle(), p.breite, p.hoehe, p.palette, m[0], m[1]);
      if (!q) return melde(tr("Keine belegten Felder in dieser Größe gefunden."));
      neuesProjekt(tr("{0} (Sheet)", name), q);
    } },
    { text: tr("🌈 Farbrampe aus linker Farbe …"), aus: !farbe[0], titel: tr("dunklere Töne Richtung Blau, hellere Richtung Gelb; Stufen und Stärke wählbar"), tun: rampe },
    { kopf: tr("Ganzes Projekt") },
    { text: tr("↻ Um 90° drehen"), tun: () => { aendern(() => drehenProjekt(p)); setTimeout(einpassen, 0); } },
    { text: tr("📐 Leinwandgröße / Format …"), tun: format, titel: tr("frei oder mit Seitenverhältnis, dazu übliche Formate (Konsolen, Bildschirm, Kacheln)") },
    { text: tr("✖2 Skalieren (doppelt)"), tun: () => { if (p.breite * 2 > MAX_SEITE || p.hoehe * 2 > MAX_SEITE) return melde(tr("Höchstens {0} Pixel je Seite.", MAX_SEITE)); aendern(() => skalieren(p, p.breite * 2, p.hoehe * 2)); setTimeout(einpassen, 0); } },
    { text: tr("½ Skalieren (halb)"), aus: p.breite < 2 || p.hoehe < 2, tun: () => { aendern(() => skalieren(p, Math.floor(p.breite / 2), Math.floor(p.hoehe / 2))); setTimeout(einpassen, 0); } },
  ];
}

/** Einträge »Exportieren« im Menü Datei */
function exportEintraege(p: Projekt, name: string, bild: number, melde?: (text: string) => void): Eintrag[] {
  const n = dateiname(name);
  const e = (text: string, f: () => void): Eintrag => ({ text, tun: () => { f(); melde?.(`»${name}« exportiert: ${text}`); } });
  return [
    e(tr("PNG – dieses Bild"), () => herunterladen(`${n}.png`, pngVon(p, bild))),
    e(tr("PNG – dieses Bild, 8× groß"), () => herunterladen(`${n}-x8.png`, pngVon(p, bild, 8))),
    e(tr("GIF – Animation"), () => herunterladen(`${n}.gif`, new Blob([gif(p, 1) as BlobPart], { type: "image/gif" }))),
    e(tr("GIF – Animation, 4× groß"), () => herunterladen(`${n}-x4.gif`, new Blob([gif(p, 4) as BlobPart], { type: "image/gif" }))),
    e(tr("Sprite-Sheet (PNG + JSON)"), () => {
      const s = sheetPng(p, p.bilder.length);
      herunterladen(`${n}-sheet.png`, s.png);
      herunterladen(`${n}-sheet.json`, new Blob([s.json], { type: "application/json" }));
    }),
    e(tr("Projektdatei (.json)"), () => herunterladen(`${n}.ttpixel.json`, new Blob([JSON.stringify(zuDaten(p))], { type: "application/json" }))),
  ];
}

/** Bewegung aus dem aktuellen Bild: Art, Bilderzahl, Werte, Ebenen */
function BewegungsFeld({ p, bild, ebene, auswahl: auswahlWahl, form, bereich, waffeEbene, frei, los, koerperLos }: {
  p: Projekt; bild: number; waffeEbene?: () => void; frei: number;
  /** aktive Ebene und Auswahl (sonst wirkt die Bewegung auf das ganze Bild) */
  ebene: string; auswahl: Auswahl | null;
  /** die gewählte Vektorform dieser Zelle mit ihren Pixeln als Auswahl; sie kann die Auswahl ersetzen, 3D-Körper haben eigene Effekte */
  form: { form: Form; auswahl: Auswahl } | null;
  /** Effekt eines 3D-Körpers erzeugen */
  koerperLos: (art: KoerperEffekt, o: KoerperOptionen, dauer: number) => void;
  /** gewählte Bilder der Zeitleiste (Shift+Klick), von…bis */
  bereich: [number, number];
  /** `auf`: Effekt über die gewählten Bilder legen, mit so vielen Zwischenbildern je Lücke */
  los: (o: BewegungsOptionen, alleEbenen: boolean, dauer: number, auf?: { zwischen: number }, neueEbene?: boolean, innen?: boolean, mitForm?: boolean) => void;
}) {
  const [formWahlAn, setFormWahlAn] = useState<boolean | null>(null);
  const mitForm = !!form && (formWahlAn ?? true);
  const auswahl = mitForm ? form!.auswahl : auswahlWahl;
  const [ke, setKe] = useState<KoerperEffekt | null>(null);
  const [ko, setKo] = useState<KoerperOptionen>(STANDARD_KOERPER);
  const [neueEbene, setNeueEbene] = useState(true);
  const [o, setO] = useState<BewegungsOptionen>({ ...STANDARD_BEWEGUNG, farbBis: Math.min(4, p.palette.length) });
  const [alle, setAlle] = useState(false);
  const [dauer, setDauer] = useState(100);
  const [aufBereich, setAufBereich] = useState(true);
  const [zwischen, setZwischen] = useState(0);
  const [von, bis] = bereich, mehrere = bis > von;
  const art = BEWEGUNGEN.find(b => b.id === o.art)!;
  const effekt = ke ? undefined : EFFEKTE.find(e => e.id === o.art);
  const phasen = effekt ? PHASEN[effekt.gruppe] : [];
  const abschnitte = effekt && phasen.length > 1 && (o.phasen ?? "beide") === "beide" ? 2 : 1;
  // füllt die Figur (alle sichtbaren Ebenen) die Leinwand fast aus, ist für Licht und Ringe kein Platz
  const held = effekt ? heldIn(p.ebenen.filter(e => e.sichtbar).map(e => p.zellen[e.id][bild]), p.breite, p.hoehe) : null;
  const eng = !!held && !held.leer && (held.b > p.breite * 0.6 || held.h > p.hoehe * 0.6);
  const auf = !!effekt && mehrere && aufBereich;
  // Bewegung (kein Effekt) auf mehrere gewählte Bilder: sie wirkt in den Bildern selbst, mit Auswahl nur auf deren Teil
  const innenMoeglich = !effekt && mehrere && !(o.art === "kreiseln" && o.koerper === "ansichten");
  const [innenWahl, setInnenWahl] = useState<boolean | null>(null);
  const innen = innenMoeglich && (innenWahl ?? !!auswahl);
  const zuWenig = auf ? (bis - von + 1) + zwischen * (bis - von) < 2 * abschnitte : innen ? false : frei < 2 * abschnitte;
  // Platzbedarf in der Auswahl: ragt die Bewegung hinaus, wird sie abgeschnitten
  const platz = useMemo(() => {
    if (!auswahl || effekt) return null;
    let l = 0, r = 0, ob = 0, u = 0, mehr = false;
    for (const e of alle ? p.ebenen : p.ebenen.filter(x => x.id === ebene)) {
      const z = p.zellen[e.id][bild], s = o.art === "kreiseln" && o.koerper === "ansichten" ? p.zellen[e.id][o.seitenBild] : undefined;
      const q = bewegungsPlatz(ausschnittAuswahl(z, p.breite, auswahl), auswahl.w, auswahl.h, o, s && ausschnittAuswahl(s, p.breite, auswahl));
      l = Math.max(l, q.links); r = Math.max(r, q.rechts); ob = Math.max(ob, q.oben); u = Math.max(u, q.unten); mehr ||= q.mehr;
    }
    return { b: auswahl.w + l + r, h: auswahl.h + ob + u, mehr, zuKlein: l + r + ob + u > 0 };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- p ist veränderlich, der Dialog sperrt die Leinwand
  }, [auswahl, effekt, alle, ebene, bild, o]);
  const keDef = ke ? KOERPER_EFFEKTE.find(x => x.id === ke)! : null;
  const waehle = (id: BewegungsOptionen["art"]) => {
    setKe(null);
    const e = EFFEKTE.find(x => x.id === id);
    if (e) { setO({ ...o, art: id, bilder: e.bilder, farbe: e.farbe, phasen: "beide" }); setDauer(e.dauer); }
    else setO({ ...o, ...WAFFEN_START[id], art: id });
  };
  const zahl = (label: string, wert: number, setze: (v: number) => void, min: number, max: number, schritt = 1) => (
    <label className="flex items-center gap-1">{label}
      <input type="number" className="input w-16 py-0.5" min={min} max={max} step={schritt} value={wert} onChange={e => setze(Math.max(min, Math.min(max, +e.target.value || 0)))} /></label>
  );
  return (
    <div className="rounded-lg border border-line p-2 flex flex-col gap-2 text-sm bg-surface-hover/40">
      <div className="flex justify-end"><DemoKnopf id="auswahl" text={tr("🎬 Nur ein Teil bewegen – zeig mir")} /></div>
      <div className="flex flex-col gap-1">
        {BEWEGUNGS_GRUPPEN.map(g => (
          <div key={g.id} className="flex flex-wrap items-center gap-1">
            <span className="text-xs text-muted w-20 shrink-0">{g.label}</span>
            {BEWEGUNGEN.filter(b => (b.gruppe ?? "bewegung") === g.id).map(b => <button key={b.id} className={`chip ${!ke && o.art === b.id ? "chip-on" : ""}`} title={b.text} onClick={() => waehle(b.id)}>{b.icon} {b.label}</button>)}
          </div>
        ))}
        {form && <div className="flex flex-wrap items-center gap-1 text-xs">
          <Haken an={mitForm} setze={setFormWahlAn} titel={tr("statt einer Auswahl: Bewegungen wirken nur auf die Pixel der gewählten Vektorform")}>{tr("Nur die gewählte Form ({0} × {1} px)", form.auswahl.w, form.auswahl.h)}</Haken>
        </div>}
        {form?.form.koerper && <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-muted w-20 shrink-0">{tr("Körper")}</span>
          {koerperEffekteFuer(form.form.koerper.art).map(d => <button key={d.id} className={`chip ${ke === d.id ? "chip-on" : ""}`} title={d.text}
            onClick={() => { setKe(d.id); setKo({ ...ko, bilder: d.bilder }); setDauer(d.dauer); }}>{d.icon} {d.label}</button>)}
          <DemoKnopf id="koerper" />
        </div>}
        {keDef && <div className="flex flex-wrap items-center gap-3 text-xs">
          {zahl(tr("Bilder"), ko.bilder, v => setKo({ ...ko, bilder: v }), 4, 48)}
          {keDef.id === "seiten" && zahl(tr("Farbe Nr."), ko.farbVon, v => setKo({ ...ko, farbVon: v }), 1, p.palette.length)}
          {keDef.id === "linse" && <label className="flex items-center gap-1" title={tr("wie stark die Linse vergrößert")}>{tr("Stärke")}<input type="range" min={0.1} max={0.9} step={0.05} value={ko.staerke} onChange={e => setKo({ ...ko, staerke: +e.target.value })} /></label>}
        </div>}
      </div>
      <p className="text-xs text-muted">{keDef
        ? tr("{0} Bild 1 bleibt die Form, dahinter kommen die neuen Bilder; ein Tag markiert sie.", keDef.text)
        : tr("{0} Das aktuelle Bild wird Bild 1, dahinter kommen die neuen Bilder; {1}", art.text, effekt && phasen.length > 1 ? tr("jeder Abschnitt bekommt einen eigenen Tag.") : tr("ein Tag markiert sie."))}</p>
      {effekt && <div className="text-xs rounded border border-line px-2 py-1 text-muted flex flex-col gap-0.5">
        {effekt.gruppe === "teleport" && <span>{tr("Teleport verändert die Figur auf der aktiven Ebene (mit »alle Ebenen« auf allen). »weg« endet mit leerem Bild, »an« mit der Figur – im Spiel: »weg« abspielen, Figur versetzen, »an« abspielen.")}</span>}
        {effekt.gruppe === "heilen" && <span>{tr("Zeichen, Ringe und Licht kommen auf die aktive Ebene, ausgerichtet an der Figur auf allen sichtbaren Ebenen. Tipp: erst eine leere Ebene »Effekt« über der Figur anlegen, dann bleibt die Figur unberührt.")}</span>}
        {effekt.gruppe === "zauberkreis" && <span>{tr("Der Kreis liegt um die Füße der Figur auf allen sichtbaren Ebenen und kommt auf die aktive Ebene (am besten eine eigene). »kreisen« wiederholt sich nahtlos – im Spiel als Schleife abspielen.")}</span>}
        <span>{tr("Fehlende Farben (hell, dunkel, Weiß) kommen in die Palette.")}</span>
        {eng && <span className="text-bad">{tr("Die Figur füllt die Leinwand fast aus. Licht, Ringe und Pluszeichen brauchen Platz drumherum: erst Bild → Leinwandgröße vergrößern (etwa aufs Doppelte), sonst werden sie abgeschnitten.")}</span>}
      </div>}
      {auswahl && !ke && (effekt
        ? <p className="text-xs text-muted rounded border border-line px-2 py-1">{tr("Es ist etwas ausgewählt, aber Teleport, Heilen, Zauberkreis und Elemente wirken auf das ganze Bild. Nur Bewegungen, Waffen und Körper-Effekte bleiben in der Auswahl.")}</p>
        : <p className={`text-xs rounded border px-2 py-1 ${platz?.zuKlein ? "border-bad text-bad" : "border-line text-muted"}`}>
          {tr("Wirkt nur auf die Auswahl (")}{auswahl.w} × {auswahl.h} {" "}{tr("px), alles andere bleibt stehen.")}{" "}
          {platz?.zuKlein
            ? <>{tr("Die Bewegung braucht mindestens {0}{1} × {2} px; was darüber hinausragt, wird abgeschnitten. Wähle ein größeres Stück aus.", platz.mehr ? "mehr als " : "", platz.b, platz.h)}</>
            : <>{tr("Die Bewegung bleibt in der Auswahl.")}</>}
        </p>)}
      {!ke && WAFFEN.includes(o.art) && <div className="flex flex-wrap items-center gap-2 text-xs rounded border border-line px-2 py-1">
        <span className="text-muted flex-1">{tr("Die Waffe bewegt die ganze aktive Ebene. Wähl sie mit dem Zauberstab (W) oder Lasso und leg sie auf eine eigene Ebene — dann bleibt die Figur stehen.")}</span>
        <button className="chip" disabled={!waffeEbene} title={waffeEbene ? tr("die Auswahl aus diesem Bild auf eine neue Ebene »Waffe« legen") : tr("erst die Waffe auswählen")} onClick={waffeEbene}>{tr("✂️ Auswahl → Ebene »Waffe«")}</button>
      </div>}
      <div className="flex flex-wrap gap-3 items-center">
        {!ke && !auf && !innen && zahl(abschnitte > 1 ? tr("Bilder je Abschnitt") : tr("Bilder"), o.bilder, v => setO({ ...o, bilder: v }), 2, Math.max(2, Math.min(32, Math.floor(frei / abschnitte))))}
        {!innen && zahl(tr("Dauer (ms)"), dauer, setDauer, 20, 2000, 10)}
        {!ke && o.art === "verschieben" && <>{zahl("dx", o.dx, v => setO({ ...o, dx: v }), -256, 256)}{zahl("dy", o.dy, v => setO({ ...o, dy: v }), -256, 256)}
          <Haken an={o.umlauf} setze={v => setO({ ...o, umlauf: v })} titel={tr("was hinausgleitet, kommt gegenüber wieder herein")}>{tr("Umlauf")}</Haken></>}
        {!ke && (o.art === "huepfen" || o.art === "wackeln" || o.art === "portal" || o.art === "wiegen") && zahl(o.art === "huepfen" ? tr("Höhe (px)") : o.art === "portal" ? tr("Ausschlag (px)") : tr("Weite (px)"), o.weite, v => setO({ ...o, weite: v }), 1, 64)}
        {!ke && (o.art === "stich" || o.art === "piek") && zahl(tr("Weite (px)"), o.weite, v => setO({ ...o, weite: v }), 1, 64)}
        {!ke && (o.art === "hieb" || o.art === "ueberkopf" || o.art === "wirbeln") && zahl(tr("Winkel (°, minus = andersherum)"), o.winkel, v => setO({ ...o, winkel: v }), -720, 720, 10)}
        {!ke && WAFFEN.includes(o.art) && o.art !== "wirbeln" && <Haken an={o.griffTauschen} setze={v => setO({ ...o, griffTauschen: v })} titel={tr("sonst ist das untere (bei waagrechter Waffe das linke) Ende der Griff")}>{tr("Griff am anderen Ende")}</Haken>}
        {!ke && WAFFEN.includes(o.art) && <Haken an={o.spur} setze={v => setO({ ...o, spur: v })} titel={tr("gerasterte Zwischenlagen bei schnellen Bewegungen")}>{tr("Wischspur")}</Haken>}
        {o.art === "portal" && zahl(tr("Wellen"), o.wellen, v => setO({ ...o, wellen: v }), 0.5, 8, 0.5)}
        {o.art === "kreiseln" && <KoerperWahl wert={o.koerper} setze={k => setO({ ...o, koerper: k })}
          bilder={p.bilder.length} bild={bild} seite={o.seitenBild} setzeSeite={s => setO({ ...o, seitenBild: s })}
          links={!!o.seiteLinks} setzeLinks={l => setO({ ...o, seiteLinks: l })} />}
        {(o.art === "drehen" || o.art === "kreiseln") && zahl(tr("Winkel (°)"), o.winkel, v => setO({ ...o, winkel: v }), -720, 720, 15)}
        {(o.art === "pulsieren" || o.art === "atmen") && zahl(tr("Stärke (%)"), Math.round(o.staerke * 100), v => setO({ ...o, staerke: v / 100 }), 1, 80)}
        {o.art === "farbzyklus" && <>{zahl(tr("Farbe von"), o.farbVon, v => setO({ ...o, farbVon: v }), 1, p.palette.length)}{zahl("bis", o.farbBis, v => setO({ ...o, farbBis: v }), 1, p.palette.length)}</>}
        {effekt && phasen.length > 1 && <label className="flex items-center gap-1">{tr("Abschnitte")}<select className="input py-0.5 text-xs" value={o.phasen ?? "beide"} onChange={e => setO({ ...o, phasen: e.target.value as PhasenWahl })}>
            <option value="beide">{phasen[0].name} + {phasen[1].name}</option>
            <option value="erste">{tr("nur")}{" "}{phasen[0].name}</option>
            <option value="zweite">{tr("nur")}{" "}{phasen[1].name}</option>
          </select></label>}
        {effekt && <label className="flex items-center gap-1" title={tr("Hauptfarbe; hellere und dunklere Töne entstehen daraus")}>{tr("Farbe")}<input type="color" value={o.farbe ?? effekt.farbe} onChange={e => setO({ ...o, farbe: e.target.value })} />
          <select className="input text-xs py-0.5 w-20" value="" onChange={e => { if (e.target.value) setO({ ...o, farbe: e.target.value }); }}>
            <option value="">{tr("Palette …")}</option>
            {p.palette.map((c, i) => <option key={i} value={c} style={{ background: c }}>{i + 1}: {c}</option>)}
          </select></label>}
        {o.art === "heilzahl" && zahl(tr("Zahl"), o.zahl ?? 30, v => setO({ ...o, zahl: v }), 0, 9999)}
        {effekt?.richtung && <Haken an={!!o.links} setze={v => setO({ ...o, links: v })} titel={tr("sonst nach rechts")}>{tr("nach links")}</Haken>}
        {!ke && <Haken an={alle} setze={setAlle} titel={tr("sonst bewegt sich nur die aktive Ebene, die anderen bleiben stehen")}>{tr("alle Ebenen")}</Haken>}
        {effekt && effekt.gruppe !== "teleport" && <Haken an={neueEbene} setze={setNeueEbene} titel={tr("legt eine leere Ebene »Effekt« über der aktiven an und malt den Effekt dorthin; sonst wird auf die aktive Ebene gemalt")}>{tr("Effekt auf neue Ebene")}</Haken>}
        <button className="btn-primary py-1" disabled={ke ? frei < 3 : zuWenig}
          onClick={() => (ke ? koerperLos(ke, ko, dauer) : los(o, alle, dauer, auf ? { zwischen } : undefined, effekt && effekt.gruppe !== "teleport" ? neueEbene : undefined, innen, mitForm))}>{!ke && (auf || innen) ? tr("Auf Bilder {0}–{1} anwenden", von + 1, bis + 1) : tr("Erzeugen")}</button>
      </div>
      {innenMoeglich && <div className="flex flex-wrap items-center gap-3 text-xs rounded border border-line px-2 py-1">
        <Haken an={innen} setze={setInnenWahl} titel={tr("sonst entstehen neue Bilder hinter dem aktuellen Bild")}>{tr("In den gewählten Bildern {0}–{1} anwenden{2}", von + 1, bis + 1, auswahl ? tr(" (nur die Auswahl)") : "")}</Haken>
        {innen && <span className="text-muted">{tr("Es entstehen keine neuen Bilder: Bild {0} wird der Anfang der Bewegung, Bild {1} das Ende; jedes Bild behält seinen eigenen Inhalt.", von + 1, bis + 1)}</span>}
      </div>}
      {effekt && mehrere && <div className="flex flex-wrap items-center gap-3 text-xs rounded border border-line px-2 py-1">
        <Haken an={aufBereich} setze={setAufBereich} titel={tr("sonst entstehen neue Bilder hinter dem aktuellen Bild")}>{tr("Auf die gewählten Bilder {0}–{1} anwenden", von + 1, bis + 1)}</Haken>
        {aufBereich && <>
          {zahl(tr("Zwischenbilder je Lücke"), zwischen, setZwischen, 0, Math.max(0, Math.min(4, Math.floor(frei / Math.max(1, bis - von)))))}
          <span className="text-muted flex-1">{tr("Die gemalten Bilder bleiben, der Effekt läuft darüber auf einer neuen Ebene »Effekt« und folgt der Figur. Zwischenbilder sind Kopien des Bilds davor – du kannst sie danach übermalen. Die Dauer oben gilt dann für alle Bilder der Strecke.")}</span>
        </>}
      </div>}
      {zuWenig && <p className="text-xs text-bad">{auf ? tr("Für diesen Effekt reichen die gewählten Bilder nicht (je Abschnitt mindestens zwei, ggf. Zwischenbilder einfügen).") : tr("Es passen keine weiteren Bilder hinein (höchstens {0}).", MAX_BILDER)}</p>}
    </div>
  );
}

/** Modifier der aktiven Ebene: Farbe und Umriss, nicht-destruktiv; »Anwenden« backt sie ein */
function ModifierListe({ ebene, p, merke, aendern, neu }: { ebene: Ebene; p: Projekt; merke: () => void; aendern: (f: () => void) => void; neu: () => void }) {
  const [offen, setOffen] = useState<string | null>(null);
  const mods = ebene.mods ?? [];
  const regler = (m: Modifier, feld: string, label: string, min: number, max: number, einheit = "") => {
    const wert = (m as unknown as Record<string, number>)[feld];
    return (
      <label className="flex items-center gap-2 text-xs">{label}
        <input type="range" min={min} max={max} value={wert} className="flex-1" onPointerDown={merke}
          onChange={e => { (m as unknown as Record<string, number>)[feld] = +e.target.value; neu(); }} />
        <span className="w-10 text-right">{wert}{einheit}</span></label>
    );
  };
  return (
    <div className="border-t border-line pt-2 flex flex-col gap-1">
      <div className="flex items-center gap-1 text-xs">
        <span className="font-semibold flex-1">{tr("✨ Modifier")}</span>
        <button className="chip" title={tr("Farbton, Sättigung, Helligkeit, Kontrast")} onClick={() => { const m = neuerModifier("farbe", neueId()); aendern(() => { ebene.mods = [...mods, m]; }); setOffen(m.id); }}>{tr("＋ Farbe")}</button>
        <button className="chip" title={tr("Umriss außen oder innen")} onClick={() => { const m = neuerModifier("umriss", neueId()); aendern(() => { ebene.mods = [...mods, m]; }); setOffen(m.id); }}>{tr("＋ Umriss")}</button>
      </div>
      {mods.map((m, k) => (
        <div key={m.id} className="rounded-lg border border-line p-1.5 flex flex-col gap-1">
          <div className="flex items-center gap-1 text-xs">
            <input type="checkbox" checked={m.an} title={tr("ein/aus")} onChange={() => aendern(() => { m.an = !m.an; })} />
            <button className="flex-1 text-left font-semibold" onClick={() => setOffen(offen === m.id ? null : m.id)}>{m.art === "farbe" ? tr("🎨 Farbe") : tr("◻ Umriss")} {offen === m.id ? "▾" : "▸"}</button>
            <button className="text-muted" disabled={k === 0} title={tr("früher anwenden")} onClick={() => aendern(() => { const l = [...mods]; [l[k - 1], l[k]] = [l[k], l[k - 1]]; ebene.mods = l; })}>▲</button>
            <button className="text-muted hover:text-bad" title={tr("entfernen")} onClick={() => aendern(() => { ebene.mods = mods.filter(x => x !== m); })}>×</button>
          </div>
          {offen === m.id && (m.art === "farbe" ? <>
            {regler(m, "farbton", tr("Farbton"), -180, 180, "°")}
            {regler(m, "saettigung", tr("Sättigung"), -100, 100)}
            {regler(m, "helligkeit", tr("Helligkeit"), -100, 100)}
            {regler(m, "kontrast", tr("Kontrast"), -100, 100)}
            {regler(m, "deckkraft", tr("Deckkraft"), 0, 100, " %")}
          </> : <>
            <div className="flex items-center gap-2 text-xs">
              <select className="input text-xs py-0.5" value={m.lage} onChange={e => aendern(() => { m.lage = e.target.value as "aussen" | "innen"; })}>
                <option value="aussen">{tr("außen")}</option><option value="innen">{tr("innen")}</option>
              </select>
              <input type="color" value={m.farbe} onFocus={merke} onChange={e => { m.farbe = e.target.value; neu(); }} />
              <span className="text-muted">{tr("oder")}</span>
              <select className="input text-xs py-0.5 w-20" value="" onChange={e => { const c = e.target.value; if (c) aendern(() => { m.farbe = c; }); }}>
                <option value="">{tr("Palette …")}</option>
                {p.palette.map((c, i) => <option key={i} value={c} style={{ background: c }}>{i + 1}: {c}</option>)}
              </select>
            </div>
            {regler(m, "breite", tr("Breite"), 1, 8, " px")}
            {regler(m, "deckkraft", tr("Deckkraft"), 0, 100, " %")}
          </>)}
        </div>
      ))}
      {mods.length > 0 && <button className="chip self-start" title={tr("Effekte fest in die Pixel aller Bilder schreiben; neue Farben kommen in die Palette")}
        onClick={() => aendern(() => einbacken(p, ebene.id))}>{tr("✔ Anwenden (einbacken)")}</button>}
      {!mods.length && <p className="text-xs text-muted">{tr("Effekte, die die Pixel nicht verändern und in allen Bildern wirken.")}</p>}
    </div>
  );
}

/** »3D annehmen«: welcher Körper hinter dem Bild steckt, wenn es in 3D gedreht wird */
function KoerperWahl({ wert, setze, bilder, bild, seite, setzeSeite, links, setzeLinks }: {
  wert: Koerper; setze: (k: Koerper) => void; bilder: number; bild: number; seite: number; setzeSeite: (s: number) => void;
  /** das Seitenbild schaut nach links (sonst nach rechts) */
  links: boolean; setzeLinks: (l: boolean) => void;
}) {
  // ohne gewählte Seitenansicht: das nächste Bild (oder das vorige, wenn es das letzte ist)
  const vorschlag = bild + 1 < bilder ? bild + 1 : Math.max(0, bild - 1);
  const s = seite >= 0 && seite < bilder ? seite : vorschlag;
  return (
    <div className="flex flex-col gap-1 text-xs">
      <label className="flex items-center gap-1" title={tr("Kreis → Kugel, Quadrat → Würfel: das Bild bekommt Tiefe, beim Drehen sieht man Seiten")}>{tr("3D annehmen")}<select className="input text-xs py-0.5" value={wert} onChange={e => { const k = e.target.value as Koerper; setze(k); if (k === "ansichten") setzeSeite(s); }}>
          {KOERPER.map(k => <option key={k.id} value={k.id} title={k.text}>{k.label}</option>)}
        </select>
      </label>
      {wert === "ansichten" && <>
        <label className="flex items-center gap-1" title={tr("Bei +90° um y zeigt der Körper genau dieses Bild; dazwischen entstehen die Übergänge")}>{tr("Seitenbild")}<select className="input text-xs py-0.5" value={s} onChange={e => setzeSeite(+e.target.value)}>
            {Array.from({ length: bilder }, (_, i) => <option key={i} value={i} disabled={i === bild}>{tr("Bild {0}{1}", i + 1, i === bild ? " (vorn)" : "")}</option>)}
          </select>
        </label>
        {(bilder < 2 || s === bild) && <span className="text-bad">{tr("Leg die Seitenansicht in ein zweites Bild.")}</span>}
        <label className="flex items-center gap-1" title={tr("wohin die Figur im Seitenbild schaut — danach richtet sich, wo beim Drehen das Gesicht ist")}>
          <input type="checkbox" checked={links} onChange={e => setzeLinks(e.target.checked)} /> {" "}{tr("Seitenbild schaut nach links (sonst rechts)")}</label>
        <span className="text-muted">{tr("Vorn ist das aktuelle Bild (Bild {0}). Bei +90° um y zeigt der Körper genau das Seitenbild, bei −90° gespiegelt, bei 180° die Rückseite ohne Gesicht. Für fertige Blickrichtungen: Animation → Rundum-Ansichten.", bild + 1)}</span>
      </>}
    </div>
  );
}

/** Regler für Drehen und Verformen; die Vorschau zeigt die Leinwand, »Anwenden« (Enter) schreibt es fest */
function TrafoFeld({ wz, t, setze, an, anwenden, auswahl, bilder, bild }: {
  wz: "drehen" | "verformen"; t: Trafo; setze: (f: (t: Trafo) => Trafo) => void; an: boolean; anwenden: () => void; auswahl: boolean; bilder: number; bild: number;
}) {
  const v = t.v, kippen = v.art === "kippen", grenze = kippen ? 80 : 64;
  // je Regler eine Zeile im Raster: Beschriftung | Regler | Zahl mit Einheit
  const zahl = (wert: number, min: number, max: number, neu: (x: number) => void, einheit: string, label = "", titel?: string) => (
    <label className="contents text-xs" title={titel}>
      <span className="whitespace-nowrap">{label}</span>
      <input type="range" className="w-full min-w-0" min={min} max={max} value={wert} onChange={e => neu(+e.target.value)} />
      <span className="flex items-center gap-0.5 whitespace-nowrap">
        <input type="number" className="input w-14 py-0 text-xs" min={min} max={max} value={wert}
          onChange={e => neu(Math.max(min, Math.min(max, Math.round(+e.target.value) || 0)))} />{einheit}</span>
    </label>
  );
  const raster = "grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1 w-full";
  return (
    <div className="flex flex-col gap-1.5 text-xs w-full">
      <span className="text-muted" title={kippen ? tr("Ziehen: waagrecht um y, senkrecht um x. Art oder Achse wechseln übernimmt das Bisherige.") : tr("Ziehen ändert die Stärke; Shift beim Drehen: 15°-Schritte")}>{auswahl ? tr("auf die Auswahl") : tr("auf die ganze Ebene")} ⓘ</span>
      {wz === "drehen" ? <>
        <div className={raster}>{zahl(t.winkel, -180, 180, w => setze(x => ({ ...x, winkel: w })), "°", tr("Winkel"))}</div>
        <div className="flex flex-wrap gap-0.5">
          {[-90, -45, -15, 15, 45, 90].map(d => <button key={d} className="chip px-1" onClick={() => setze(x => ({ ...x, winkel: ((x.winkel + d + 540) % 360) - 180 }))}>{d > 0 ? "+" : ""}{d}</button>)}
        </div>
        <Haken an={t.glatt} setze={g => setze(x => ({ ...x, glatt: g }))} titel={tr("RotSprite: erst 8-fach mit Scale2x vergrößern, dann drehen — Kanten bleiben sauber")}>{tr("glatt")}</Haken>
      </> : <>
        {/* Art oder Achse wechseln schreibt die offene Verformung erst fest, die nächste wirkt auf das Ergebnis */}
        <select className="input text-xs py-0.5 w-full" aria-label={tr("Art der Verformung")} value={v.art}
          onChange={e => { const art = e.target.value as VerformOptionen["art"]; if (an) anwenden(); setze(x => ({ ...x, v: { ...verformNull(x.v), art } })); }}>
          <option value="kippen">{tr("3D drehen (Perspektive)")}</option>
          <option value="bogen">{tr("Bogen")}</option>
          <option value="welle">{tr("Welle")}</option>
        </select>
        {kippen ? <>
          <div className={raster}>
            {zahl(v.wert, -grenze, grenze, w => setze(x => ({ ...x, v: { ...x.v, wert: w } })), "°", "↕ um y", tr("um die senkrechte Achse (wie eine Tür)"))}
            {zahl(v.kippX, -grenze, grenze, w => setze(x => ({ ...x, v: { ...x.v, kippX: w } })), "°", "↔ um x", tr("um die waagrechte Achse (nach vorn/hinten kippen)"))}
            {zahl(v.kippZ, -180, 180, w => setze(x => ({ ...x, v: { ...x.v, kippZ: w } })), "°", tr("⟳ Ebene"), tr("in der Bildebene, vor dem Kippen"))}
          </div>
          <KoerperWahl wert={v.koerper} setze={k => setze(x => ({ ...x, v: { ...x.v, koerper: k } }))}
            bilder={bilder} bild={bild} seite={t.seite} setzeSeite={s => setze(x => ({ ...x, seite: s }))}
            links={!!v.seiteLinks} setzeLinks={l => setze(x => ({ ...x, v: { ...x.v, seiteLinks: l } }))} />
        </> : <>
          <div className="flex gap-0.5" role="group" aria-label={tr("Achse")}>
            {(["y", "x"] as const).map(a => <button key={a} aria-pressed={v.achse === a} className={`chip px-1 ${v.achse === a ? "chip-on" : ""}`}
              title={a === "y" ? tr("die senkrechte Achse biegen (Zeilen wandern seitlich)") : tr("die waagrechte Achse biegen (Spalten wandern auf und ab)")}
              onClick={() => { if (a === v.achse) return; if (an) anwenden(); setze(x => ({ ...x, v: { ...verformNull(x.v), achse: a } })); }}>{a === "y" ? "↕ y" : "↔ x"}</button>)}
          </div>
          <div className={raster}>{zahl(v.wert, -grenze, grenze, w => setze(x => ({ ...x, v: { ...x.v, wert: w } })), "px", tr("Stärke"))}</div>
        </>}
        {v.art === "welle" && <label className="flex items-center gap-1">{tr("Wellen")}<input type="number" className="input w-12 py-0 text-xs" min={0.5} max={8} step={0.5} value={v.wellen}
            onChange={e => setze(x => ({ ...x, v: { ...x.v, wellen: Math.max(0.5, Math.min(8, +e.target.value || 1)) } }))} /></label>}
      </>}
      <div className="flex items-center gap-2 pt-1 border-t border-line">
        <Haken an={t.alleBilder} setze={g => setze(x => ({ ...x, alleBilder: g }))} titel={tr("dieselbe Änderung in jedem Bild der aktiven Ebene")}>{tr("alle Bilder")}</Haken>
        <span className="flex-1" />
        <button className="chip" disabled={!an} title={tr("zurücksetzen (Esc)")} onClick={() => setze(x => ({ ...x, winkel: 0, v: verformNull(x.v) }))}>↺</button>
        <button className="btn-primary py-0.5 px-2 text-xs" disabled={!an} onClick={anwenden} title="Enter">{tr("✔ Anwenden")}</button>
      </div>
    </div>
  );
}
