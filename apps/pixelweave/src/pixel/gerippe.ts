/**
 * Pixel-Studio: Gelenke. Eine gezeichnete Figur bekommt Gelenkpunkte, jeder Pixel gehört zum nächsten Glied,
 * und die Bewegungen drehen die Glieder um die Gelenke. Die Zeichnung selbst bleibt unverändert.
 *
 * Winkel: Richtung eines Glieds von seinem Gelenk aus, 0° = nach unten, 90° = nach rechts, 180° = nach oben.
 * Bewegungen geben Zielrichtungen an, so ist es egal, wie die Figur gezeichnet wurde.
 * »L« und »R« meinen links und rechts im Bild.
 *
 * Zwei Baupläne: der Zweibeiner (Standard) und der Vierbeiner (Seitenansicht: Pferd, Wolf, Hase …). Gespeicherte
 * Figuren ohne `art` sind Zweibeiner; die Listen GELENKE und TEILE gelten nur für ihn.
 */
import { scale2x, type Teil } from "./verformen";
import { ausschnitt } from "./werkzeuge";
import { tr } from "@/i18n";

export type Seite = "L" | "R";
export const GELENKE = [
  "kopf", "hals", "becken",
  "schulterL", "ellbogenL", "handL", "schulterR", "ellbogenR", "handR",
  "huefteL", "knieL", "fussL", "huefteR", "knieR", "fussR",
] as const;
export type GelenkId = (typeof GELENKE)[number];
/** Zweibeiner: alle Gelenke aus GELENKE; Vierbeiner: die aus VIER_GELENKE */
export type Gelenke = Record<string, [number, number]>;
export type Art = "zweibein" | "vierbein";

export const TEILE = [
  "rumpf", "kopf", "oberarmL", "unterarmL", "handL", "oberarmR", "unterarmR", "handR",
  "oberschenkelL", "unterschenkelL", "oberschenkelR", "unterschenkelR",
] as const;
export type TeilId = (typeof TEILE)[number];

/** Vierbeiner von der Seite: Kopf (Nase, Genick), Hals bis zum Widerrist, Rumpf bis zur Kruppe, Schwanz, je zwei Vorder- und Hinterbeine */
export const VIER_GELENKE = [
  "nase", "genick", "widerrist", "kruppe", "schwanz",
  "bugL", "vknieL", "vfussL", "bugR", "vknieR", "vfussR",
  "huefteL", "sprungL", "hfussL", "huefteR", "sprungR", "hfussR",
  // Schwanz mit bis zu vier Gliedern: »schwanz« ist das Ende des ersten, die weiteren hängen hinten an (alte Dateien bleiben gültig)
  "schwanz2", "schwanz3", "schwanz4",
] as const;
export const VIER_TEILE = [
  "rumpf", "hals", "kopf", "schwanz",
  "oberVL", "unterVL", "oberVR", "unterVR", "oberHL", "unterHL", "oberHR", "unterHR",
  "schwanz2", "schwanz3", "schwanz4",
] as const;
/** Schwanzglieder in der Reihenfolge von der Kruppe zur Spitze; ihre Endgelenke heißen genauso */
export const SCHWANZ_GLIEDER = ["schwanz", "schwanz2", "schwanz3", "schwanz4"] as const;

interface Bauteil { a: string; b: string | null; eltern: string | null; dick: number }
/** Ein Bauplan: Gelenke, Glieder (Eltern vor Kindern), wo sich Glieder beugen, Ansatz-Glieder, übernehmbare Beinpaare */
export interface Bauplan {
  art: Art; gelenke: readonly string[]; teile: readonly string[]; bau: Record<string, Bauteil>;
  /** Glieder, deren Anfangsgelenk eine runde Kappe bekommt (Ellbogen, Knie, Hals …) */
  beugen: string[];
  /** Glieder, die hinter ihrem Ansatz nur halb so weit reichen */
  ansatz: (t: string) => boolean;
  /** Gliederpaare für »von der anderen Seite übernehmen« */
  paare: { feld: "arm" | "bein"; label: string; teile: (s: Seite) => string[] }[];
  /** Gruppen zum Ausblenden und Anzeigen */
  glieder: { id: string; label: string; teile: string[]; farbe: string }[];
  /** Zeichenreihenfolge, hinten zuerst */
  reihe: (r: Gerippe) => string[];
}

const VIER_BAU: Record<string, Bauteil> = {
  rumpf: { a: "kruppe", b: "widerrist", eltern: null, dick: 0.17 },
  hals: { a: "widerrist", b: "genick", eltern: "rumpf", dick: 0.09 },
  kopf: { a: "genick", b: "nase", eltern: "hals", dick: 0.09 },
  schwanz: { a: "kruppe", b: "schwanz", eltern: "rumpf", dick: 0.05 },
  schwanz2: { a: "schwanz", b: "schwanz2", eltern: "schwanz", dick: 0.045 },
  schwanz3: { a: "schwanz2", b: "schwanz3", eltern: "schwanz2", dick: 0.04 },
  schwanz4: { a: "schwanz3", b: "schwanz4", eltern: "schwanz3", dick: 0.035 },
  ...Object.fromEntries((["L", "R"] as const).flatMap(s => [
    [`oberV${s}`, { a: `bug${s}`, b: `vknie${s}`, eltern: "rumpf", dick: 0.07 }],
    [`unterV${s}`, { a: `vknie${s}`, b: `vfuss${s}`, eltern: `oberV${s}`, dick: 0.05 }],
    [`oberH${s}`, { a: `huefte${s}`, b: `sprung${s}`, eltern: "rumpf", dick: 0.08 }],
    [`unterH${s}`, { a: `sprung${s}`, b: `hfuss${s}`, eltern: `oberH${s}`, dick: 0.05 }],
  ])),
};
const vorder = (s: Seite) => [`oberV${s}`, `unterV${s}`], hinter = (s: Seite) => [`oberH${s}`, `unterH${s}`];
const VIERBEINER: Bauplan = {
  art: "vierbein", gelenke: VIER_GELENKE, teile: VIER_TEILE, bau: VIER_BAU,
  beugen: ["hals", "kopf", "unterVL", "unterVR", "unterHL", "unterHR", "schwanz2", "schwanz3", "schwanz4"],
  ansatz: t => t === "hals" || t === "kopf" || t === "schwanz" || t.startsWith("ober"),
  paare: [{ feld: "arm", label: tr("Vorderbein"), teile: vorder }, { feld: "bein", label: tr("Hinterbein"), teile: hinter }],
  glieder: [
    { id: "kopf", label: tr("Kopf"), teile: ["kopf"], farbe: "#f59e0b" },
    { id: "hals", label: tr("Hals"), teile: ["hals"], farbe: "#eab308" },
    { id: "rumpf", label: tr("Rumpf"), teile: ["rumpf"], farbe: "#64748b" },
    { id: "schwanz", label: tr("Schwanz"), teile: [...SCHWANZ_GLIEDER], farbe: "#a855f7" },
    { id: "vL", label: tr("Vorderbein links"), teile: vorder("L"), farbe: "#ef4444" },
    { id: "vR", label: tr("Vorderbein rechts"), teile: vorder("R"), farbe: "#3b82f6" },
    { id: "hL", label: tr("Hinterbein links"), teile: hinter("L"), farbe: "#d946ef" },
    { id: "hR", label: tr("Hinterbein rechts"), teile: hinter("R"), farbe: "#22c55e" },
  ],
  // Seitenansicht: die Beine der hinteren Seite zuerst, dann Schwanz, Rumpf, Hals, Kopf, vorn die Beine der vorderen Seite
  reihe: r => { const h = r.hinten, v: Seite = h === "L" ? "R" : "L"; return [...vorder(h), ...hinter(h), ...SCHWANZ_GLIEDER, "rumpf", "hals", "kopf", ...hinter(v), ...vorder(v)]; },
};

/** Gelenk am Anfang, Ende, Eltern-Glied und Dicke (Anteil der Figurenhöhe) */
const BAU: Record<TeilId, { a: GelenkId; b: GelenkId | null; eltern: TeilId | null; dick: number }> = {
  rumpf: { a: "becken", b: "hals", eltern: null, dick: 0.13 },
  kopf: { a: "hals", b: "kopf", eltern: "rumpf", dick: 0.16 },
  oberarmL: { a: "schulterL", b: "ellbogenL", eltern: "rumpf", dick: 0.05 },
  unterarmL: { a: "ellbogenL", b: "handL", eltern: "oberarmL", dick: 0.05 },
  handL: { a: "handL", b: null, eltern: "unterarmL", dick: 0.05 },
  oberarmR: { a: "schulterR", b: "ellbogenR", eltern: "rumpf", dick: 0.05 },
  unterarmR: { a: "ellbogenR", b: "handR", eltern: "oberarmR", dick: 0.05 },
  handR: { a: "handR", b: null, eltern: "unterarmR", dick: 0.05 },
  oberschenkelL: { a: "huefteL", b: "knieL", eltern: null, dick: 0.07 },
  unterschenkelL: { a: "knieL", b: "fussL", eltern: "oberschenkelL", dick: 0.065 },
  oberschenkelR: { a: "huefteR", b: "knieR", eltern: null, dick: 0.07 },
  unterschenkelR: { a: "knieR", b: "fussR", eltern: "oberschenkelR", dick: 0.065 },
};

const arm = (s: Seite): TeilId[] => [`oberarm${s}`, `unterarm${s}`, `hand${s}`];
const bein = (s: Seite): TeilId[] => [`oberschenkel${s}`, `unterschenkel${s}`];
/** Gruppen zum Ausblenden und Anzeigen */
export const GLIEDER: { id: string; label: string; teile: TeilId[]; farbe: string }[] = [
  { id: "kopf", label: tr("Kopf"), teile: ["kopf"], farbe: "#f59e0b" },
  { id: "rumpf", label: tr("Rumpf"), teile: ["rumpf"], farbe: "#64748b" },
  { id: "armL", label: tr("Arm links"), teile: arm("L"), farbe: "#ef4444" },
  { id: "armR", label: tr("Arm rechts"), teile: arm("R"), farbe: "#3b82f6" },
  { id: "beinL", label: tr("Bein links"), teile: bein("L"), farbe: "#d946ef" },
  { id: "beinR", label: tr("Bein rechts"), teile: bein("R"), farbe: "#22c55e" },
];

/** `ZWEIBEINER` steht unten bei der Zeichenreihenfolge; er braucht `reihenfolge` */
export const bauplan = (art?: Art): Bauplan => (art === "vierbein" ? VIERBEINER : ZWEIBEINER);

export interface Gerippe {
  /** Bauplan; fehlt = Zweibeiner */
  art?: Art;
  /** Vierbeiner: Vorlage, mit der die Gelenke begonnen haben (VIER_VORLAGEN) */
  vorlage?: string;
  gelenke: Gelenke;
  /** von Hand zugeordnete Pixel: je Pixel 0 (automatisch) oder Teil-Nummer + 1, lauflängenkodiert */
  manuell: string;
  ansicht: "vorn" | "seite";
  /** Seitenansicht: die Figur schaut nach links */
  links: boolean;
  /** Seitenansicht: welcher Arm und welches Bein hinter dem Körper liegen */
  hinten: Seite;
  aus: string[];
  /** Arm bzw. Bein der anderen Seite vom angegebenen übernehmen */
  arm?: Seite;
  bein?: Seite;
  /** das übernommene Glied eine Stufe dunkler */
  dunkel: boolean;
}

interface Kasten { x0: number; y0: number; x1: number; y1: number }
export function umfang(z: Uint8Array, w: number): Kasten | null {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let i = 0; i < z.length; i++) if (z[i]) {
    const x = i % w, y = (i - x) / w;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/**
 * Vorlagen für die Gelenke eines Vierbeiners: Brüche des Umrisses (Tier schaut nach rechts), nur die Gelenke der linken
 * Seite; die rechten liegen um `fern` (vorn, hinten) weiter rechts.
 */
export const VIER_VORLAGEN: { id: string; label: string; fern: [number, number]; gelenke: Record<string, [number, number]> }[] = [
  { id: "pferd", label: tr("Pferd, Hund, Wolf (stehend)"), fern: [0.07, 0.07], gelenke: {
    nase: [0.98, 0.2], genick: [0.8, 0.06], widerrist: [0.66, 0.3], kruppe: [0.24, 0.32], schwanz: [0.02, 0.62],
    bugL: [0.6, 0.5], vknieL: [0.62, 0.76], vfussL: [0.62, 1], huefteL: [0.26, 0.5], sprungL: [0.19, 0.74], hfussL: [0.21, 1],
  } },
  { id: "pony", label: tr("Pony, Einhorn (gedrungen)"), fern: [0.16, 0.06], gelenke: {
    nase: [0.94, 0.22], genick: [0.72, 0.13], widerrist: [0.58, 0.47], kruppe: [0.28, 0.53], schwanz: [0.06, 0.76],
    bugL: [0.56, 0.56], vknieL: [0.56, 0.78], vfussL: [0.56, 1], huefteL: [0.34, 0.58], sprungL: [0.3, 0.82], hfussL: [0.32, 1],
  } },
  { id: "hase", label: tr("Hase, Wolpertinger (geduckt)"), fern: [0.06, 0.06], gelenke: {
    nase: [0.98, 0.69], genick: [0.78, 0.5], widerrist: [0.58, 0.4], kruppe: [0.13, 0.55], schwanz: [0.02, 0.71],
    bugL: [0.6, 0.74], vknieL: [0.67, 0.9], vfussL: [0.73, 1], huefteL: [0.24, 0.79], sprungL: [0.18, 0.95], hfussL: [0.42, 1],
  } },
];

/**
 * Schaut ein Vierbeiner nach links? Kopf und Hals ragen oben nach vorn: dort liegt der Schwerpunkt der oberen Pixel
 * deutlich weiter vorn als der Schwerpunkt der ganzen Figur. Unsicher heißt rechts.
 */
export function schautNachLinks(z: Uint8Array, w: number): boolean {
  const k = umfang(z, w);
  if (!k) return false;
  const b = k.x1 - k.x0 + 1, grenze = k.y0 + Math.ceil((k.y1 - k.y0 + 1) * 0.4);
  let sa = 0, na = 0, so = 0, no = 0;
  for (let y = k.y0; y <= k.y1; y++) for (let x = k.x0; x <= k.x1; x++) if (z[y * w + x]) { sa += x; na++; if (y < grenze) { so += x; no++; } }
  return no > 0 && so / no - sa / na < -0.05 * b;
}

interface Beine { x: number; fuss: number }
/**
 * Die vier Beine einer stehenden Figur aus dem Umriss. Je Spalte zählt die Unterkante: Spalten, deren Unterkante deutlich
 * über dem Boden liegt, sind Lücken, was dazwischen bleibt, sind Läufe (Beine). Beine enden oft in verschiedener Höhe und
 * Hufe berühren sich; darum wird die Schwelle von streng zu locker probiert und die mit den meisten Läufen genommen.
 * Die Bauchlinie ist die höchste Lückenkante zwischen zwei Läufen. Ergebnis von hinten nach vorn in Blickrichtung,
 * `fuss` = unterstes Pixel; null, wenn der Umriss keine Beine hergibt.
 */
function beineErkennen(z: Uint8Array, w: number, k: Kasten, links: boolean): { beine: Beine[]; bauch: number } | null {
  const hh = k.y1 - k.y0 + 1, voll = (x: number, y: number) => z[y * w + x] !== 0;
  const unten = (x: number) => { for (let y = k.y1; y >= k.y0; y--) if (voll(x, y)) return y; return -1; };
  const ub: number[] = [];
  for (let x = k.x0; x <= k.x1; x++) ub.push(unten(x));
  let rs: { a: number; b: number }[] = [];
  for (const schwelle of [1, 2, 3, 5]) {
    const lauf: { a: number; b: number }[] = [];
    let a = -1;
    for (let i = 0; i <= ub.length; i++) {
      const bein = i < ub.length && k.y1 - ub[i] <= schwelle;
      if (bein && a < 0) a = i;
      if (!bein && a >= 0) { lauf.push({ a: k.x0 + a, b: k.x0 + i - 1 }); a = -1; }
    }
    if (lauf.length > rs.length) rs = lauf;
    if (rs.length >= 4) break;
  }
  if (rs.length < 2) return null;
  // Bauchlinie: in den Lückenspalten zwischen den Läufen die oberste leere Stelle unter der Körpermitte, mindestens zwei Zeilen lang (Hufe oder
  // Bänder am Fuß dürfen die Lücke unten schließen); die höchste gilt
  let bauch = Infinity;
  for (let i = 0; i + 1 < rs.length; i++) for (let x = rs[i].b + 1; x < rs[i + 1].a; x++) {
    let gefuellt = false;
    for (let y = k.y0; y <= k.y1; y++) {
      if (voll(x, y)) gefuellt = true;
      else if (gefuellt && y >= k.y0 + hh * 0.5 && (y === k.y1 || !voll(x, y + 1))) { bauch = Math.min(bauch, y); break; }
    }
  }
  if (!isFinite(bauch)) return null;
  // auf vier Beine bringen: das breiteste Stück teilen (zwei Beine dicht beieinander), überzählige Läufe fallen weg
  if (rs.length > 4) rs = [...rs].sort((p, q) => (q.b - q.a) - (p.b - p.a)).slice(0, 4).sort((p, q) => p.a - q.a);
  while (rs.length < 4) {
    let i = 0;
    rs.forEach((r, j) => { if (r.b - r.a > rs[i].b - rs[i].a) i = j; });
    const { a, b } = rs[i], m = a + Math.floor((b - a + 1) / 2);
    if (b - a >= 1) rs.splice(i, 1, { a, b: m - 1 }, { a: m, b }); else rs.splice(i, 0, { a, b });
  }
  const beine = rs.map(({ a, b }) => {
    let f = -1;
    for (let x = a; x <= b; x++) f = Math.max(f, ub[x - k.x0]);
    return { x: Math.round((a + b) / 2), fuss: f };
  });
  if (links) beine.reverse();
  return { beine, bauch };
}

/**
 * Anfangsstellung: eine stehende Figur von vorn (Vierbeiner: von der Seite), in den Umriss des Gezeichneten gelegt.
 * `links`: ein Vierbeiner, der nach links schaut. Bei Pferd und Pony sitzen die Beine an den Beinen des Umrisses.
 */
export function standardGelenke(z: Uint8Array, w: number, h: number, art?: Art, vorlage = "pferd", links = false): Gelenke {
  const k = umfang(z, w) ?? { x0: 0, y0: 0, x1: w - 1, y1: h - 1 };
  const b = k.x1 - k.x0 + 1, hh = k.y1 - k.y0 + 1;
  const p = (fx: number, fy: number): [number, number] => [Math.round(k.x0 + fx * (b - 1)), Math.round(k.y0 + fy * (hh - 1))];
  if (art === "vierbein") {
    const vl = VIER_VORLAGEN.find(x => x.id === vorlage) ?? VIER_VORLAGEN[0], v = vl.gelenke, aus = {} as Gelenke;
    for (const g of VIER_GELENKE) {
      if (/^schwanz\d$/.test(g)) { aus[g] = aus.schwanz; continue; } // weitere Schwanzgelenke warten an der Spitze
      const fern = g.endsWith("R"), q = v[fern ? g.slice(0, -1) + "L" : g];
      aus[g] = p(q[0] + (fern ? vl.fern[/^(bug|vknie|vfuss)/.test(g) ? 0 : 1] : 0), q[1]);
    }
    const bein = vorlage === "hase" ? null : beineErkennen(z, w, k, links);
    // schaut die Figur nach links, werden die Vorlagen-Punkte gespiegelt; die Beine kommen aus dem Umriss
    const g = links ? gelenkeSpiegeln(aus, z, w) : aus;
    if (bein) {
      const oben = bein.bauch - Math.max(1, Math.round(hh * 0.1)), [h1, h2, v1, v2] = bein.beine;
      const setze = (seite: "L" | "R", paar: "h" | "v", b: Beine) => {
        const l = b.fuss - oben, y = (t: number) => Math.round(oben + l * t);
        if (paar === "v") { g["bug" + seite] = [b.x, oben]; g["vknie" + seite] = [b.x, y(0.5)]; g["vfuss" + seite] = [b.x, b.fuss]; }
        else { g["huefte" + seite] = [b.x, oben]; g["sprung" + seite] = [b.x, y(0.55)]; g["hfuss" + seite] = [b.x, b.fuss]; }
      };
      setze("L", "h", h1); setze("R", "h", h2); setze("L", "v", v1); setze("R", "v", v2);
    }
    return g;
  }
  return {
    kopf: p(0.5, 0), hals: p(0.5, 0.3), becken: p(0.5, 0.62),
    schulterL: p(0.28, 0.36), ellbogenL: p(0.18, 0.48), handL: p(0.06, 0.6),
    schulterR: p(0.72, 0.36), ellbogenR: p(0.82, 0.48), handR: p(0.94, 0.6),
    huefteL: p(0.4, 0.66), knieL: p(0.38, 0.82), fussL: p(0.36, 1),
    huefteR: p(0.6, 0.66), knieR: p(0.62, 0.82), fussR: p(0.64, 1),
  };
}

/** Gelenke an der senkrechten Mitte des Umrisses spiegeln (Tier schaut nach links statt nach rechts) */
export function gelenkeSpiegeln(g: Gelenke, z: Uint8Array, w: number): Gelenke {
  const k = umfang(z, w);
  if (!k) return g;
  return Object.fromEntries(Object.entries(g).map(([id, [x, y]]) => [id, [k.x0 + k.x1 - x, y]])) as Gelenke;
}

/** wie viele Schwanzglieder (Haken) eingeschaltet sind: 0 bis 4 (nur Vierbeiner) */
export function schwanzHaken(r: Pick<Gerippe, "art" | "aus">): number {
  if (r.art !== "vierbein") return 0;
  let n = 0;
  while (n < SCHWANZ_GLIEDER.length && !r.aus.includes(SCHWANZ_GLIEDER[n])) n++;
  return n;
}

/**
 * Schwanz auf `n` Haken (0–4) stellen. Die Spitze bleibt, wo sie ist; die Haken dazwischen kommen gleichmäßig auf die
 * Linie von der Kruppe zur Spitze. Die ungenutzten Gelenke warten an der Spitze.
 */
export function schwanzSetzen(r: Gerippe, n: number): Gerippe {
  if (r.art !== "vierbein") return r;
  n = Math.max(0, Math.min(SCHWANZ_GLIEDER.length, Math.round(n)));
  const n0 = schwanzHaken(r), aus = [...r.aus.filter(t => !SCHWANZ_GLIEDER.includes(t as never)), ...SCHWANZ_GLIEDER.slice(n)];
  if (n === n0 && aus.length === r.aus.length && aus.every(t => r.aus.includes(t))) return r;
  if (n === n0 || n === 0 || n0 === 0) return { ...r, aus };
  const g = { ...r.gelenke }, tip = g[SCHWANZ_GLIEDER[n0 - 1]], von = g.kruppe;
  SCHWANZ_GLIEDER.forEach((id, i) => {
    g[id] = i < n ? [Math.round(von[0] + (tip[0] - von[0]) * (i + 1) / n), Math.round(von[1] + (tip[1] - von[1]) * (i + 1) / n)] : [...tip];
  });
  return { ...r, gelenke: g, aus };
}

export const neuesGerippe = (z: Uint8Array, w: number, h: number, art?: Art, vorlage?: string): Gerippe =>
  art === "vierbein"
    ? { art, vorlage: VIER_VORLAGEN.some(v => v.id === vorlage) ? vorlage : VIER_VORLAGEN[0].id, gelenke: standardGelenke(z, w, h, art, vorlage, schautNachLinks(z, w)), manuell: "", ansicht: "seite", links: schautNachLinks(z, w), hinten: "L", aus: SCHWANZ_GLIEDER.slice(1), dunkel: true }
    : { gelenke: standardGelenke(z, w, h), manuell: "", ansicht: "vorn", links: false, hinten: "L", aus: [], dunkel: false };

/** gespeichertes Gerippe tolerant einlesen */
export function gerippeLesen(roh: unknown): Gerippe | undefined {
  const o = roh as Partial<Gerippe> | undefined;
  if (!o || typeof o !== "object" || !o.gelenke) return undefined;
  const art: Art | undefined = o.art === "vierbein" ? "vierbein" : undefined, plan = bauplan(art);
  const gelenke = {} as Gelenke;
  // ältere Vierbeiner kennen nur einen Schwanz mit einem Glied: die weiteren Gelenke liegen an der Spitze und sind abgewählt
  const neuAus: string[] = [];
  if (art && o.gelenke.schwanz) for (const g of SCHWANZ_GLIEDER.slice(1)) if (!o.gelenke[g]) { o.gelenke[g] = o.gelenke.schwanz; neuAus.push(g); }
  for (const g of plan.gelenke) {
    const v = o.gelenke[g];
    if (!Array.isArray(v) || !v.every(n => Number.isFinite(n))) return undefined;
    gelenke[g] = [Math.round(v[0]), Math.round(v[1])];
  }
  const seite = (s: unknown) => (s === "L" || s === "R" ? s : undefined);
  return {
    ...(art ? { art, ...(VIER_VORLAGEN.some(v => v.id === o.vorlage) ? { vorlage: o.vorlage } : {}) } : {}),
    gelenke, manuell: typeof o.manuell === "string" ? o.manuell : "", ansicht: o.ansicht === "seite" ? "seite" : "vorn", links: !!o.links,
    hinten: seite(o.hinten) ?? "L", aus: [...(Array.isArray(o.aus) ? o.aus.filter(t => plan.teile.includes(t)) : []), ...neuAus.filter(t => !o.aus?.includes(t))],
    ...(seite(o.arm) ? { arm: seite(o.arm) } : {}), ...(seite(o.bein) ? { bein: seite(o.bein) } : {}), dunkel: !!o.dunkel,
  };
}

/** Anfang und Ende eines Glieds; die Hand reicht ein Stück über das Handgelenk hinaus */
function strecke(g: Gelenke, t: string, plan: Bauplan): [[number, number], [number, number]] {
  const { a, b } = plan.bau[t], von = g[a];
  if (b) return [von, g[b]];
  const vor = g[`ellbogen${t.slice(-1) as Seite}`];
  return [von, [von[0] + (von[0] - vor[0]) * 0.35, von[1] + (von[1] - vor[1]) * 0.35]];
}

const abstand = (x: number, y: number, [ax, ay]: [number, number], [bx, by]: [number, number]) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};

/**
 * Gelenke, die zu mindestens einem eingeschalteten Glied gehören. Abgewählte Glieder (`Gerippe.aus`) haben keine
 * Gelenke mehr: ihre Pixel gehören zum nächsten eingeschalteten Glied und bleiben im Bild.
 */
export function aktiveGelenke(r: Pick<Gerippe, "art" | "aus">): Set<string> {
  const plan = bauplan(r.art), an = plan.teile.filter(t => !r.aus.includes(t));
  return new Set((an.length ? an : plan.teile).flatMap(t => [plan.bau[t].a, plan.bau[t].b].filter((x): x is string => !!x)));
}

/**
 * je Pixel die Teil-Nummer + 1: von Hand gesetzt, sonst das Glied, dessen »Schlauch« (Strecke mit Dicke) am nächsten liegt.
 * Abgewählte Glieder (`aus`) bekommen keine Pixel; sind alle abgewählt, zählt die Wahl nicht.
 */
export function zuordnen(z: Uint8Array, w: number, g: Gelenke, manuell?: Uint8Array, art?: Art, aus: readonly string[] = []): Uint8Array {
  const plan = bauplan(art), k = umfang(z, w), hoehe = k ? k.y1 - k.y0 + 1 : 1;
  const frei = plan.teile.some(t => !aus.includes(t)) ? (t: string) => !aus.includes(t) : () => true;
  // Kopf, Oberarme und Oberschenkel: hinter ihrem Ansatz (unter dem Hals, über Schulter und Hüfte) reichen sie nur halb so weit
  const glieder = plan.teile.map(t => ({ s: strecke(g, t, plan), r: Math.max(0.7, plan.bau[t].dick * hoehe), ansatz: plan.ansatz(t) }));
  const erg = new Uint8Array(z.length);
  for (let i = 0; i < z.length; i++) {
    if (!z[i]) continue;
    if (manuell?.[i] && frei(plan.teile[manuell[i] - 1])) { erg[i] = manuell[i]; continue; }
    const x = i % w, y = (i - x) / w;
    let best = 0, bd = Infinity;
    glieder.forEach(({ s, r, ansatz }, n) => {
      if (!frei(plan.teile[n])) return;
      const [[ax, ay], [bx, by]] = s, hinter = ansatz && (x - ax) * (bx - ax) + (y - ay) * (by - ay) <= 0;
      const d = abstand(x, y, s[0], s[1]) - (hinter ? r / 2 : r);
      if (d < bd) { bd = d; best = n; }
    });
    erg[i] = best + 1;
  }
  return erg;
}

export interface Glied { bild: Uint8Array; a: [number, number]; b: [number, number] }
export type Puppe = Record<string, Glied>;

/** Ellbogen, Handgelenke und Knie: hier bekommen beide Glieder eine runde Kappe, damit beim Beugen keine Lücke klafft */
const BEUGEN: TeilId[] = ["unterarmL", "handL", "unterarmR", "handR", "unterschenkelL", "unterschenkelR"];
const ZWEIBEINER: Bauplan = {
  art: "zweibein", gelenke: GELENKE, teile: TEILE, bau: BAU, beugen: BEUGEN,
  ansatz: t => t === "kopf" || t.startsWith("ober"),
  paare: [{ feld: "arm", label: tr("Arm"), teile: arm }, { feld: "bein", label: tr("Bein"), teile: bein }],
  glieder: GLIEDER,
  reihe: r => reihenfolge(r),
};

function kappen(aus: Puppe, z: Uint8Array, w: number, h: number, plan: Bauplan) {
  const BAU = plan.bau, beugen = plan.beugen;
  const roh = Object.fromEntries(beugen.flatMap(t => [t, BAU[t].eltern!]).map(t => [t, aus[t].bild.slice()])) as Record<string, Uint8Array>;
  const k = umfang(z, w), maass = k ? Math.max(k.x1 - k.x0, k.y1 - k.y0) + 1 : 1;
  for (const t of beugen) {
    const eltern = BAU[t].eltern!, [gx, gy] = aus[t].a;
    // halbe Dicke an dieser Stelle: bis zum nächsten durchsichtigen Pixel
    let r = Math.max(1, BAU[t].dick * maass * 1.5);
    for (let y = Math.floor(gy - r); y <= gy + r; y++) for (let x = Math.floor(gx - r); x <= gx + r; x++)
      if (x < 0 || y < 0 || x >= w || y >= h || !z[y * w + x]) r = Math.min(r, Math.max(1, Math.hypot(x - gx, y - gy) - 0.25));
    for (let y = Math.max(0, Math.floor(gy - r)); y <= Math.min(h - 1, gy + r); y++) for (let x = Math.max(0, Math.floor(gx - r)); x <= Math.min(w - 1, gx + r); x++) {
      const i = y * w + x;
      if (Math.hypot(x - gx, y - gy) > r) continue;
      if (roh[eltern][i]) aus[t].bild[i] = roh[eltern][i];
      if (roh[t][i]) aus[eltern].bild[i] = roh[t][i];
    }
  }
}

/** die Figur in ihre Glieder zerlegen, mit Ausblenden und Übernehmen von der anderen Seite */
export function puppe(z: Uint8Array, w: number, h: number, r: Gerippe, manuell: Uint8Array | undefined, dunkler?: Uint8Array): Puppe {
  const plan = bauplan(r.art), teil = zuordnen(z, w, r.gelenke, manuell, r.art, r.aus);
  const aus = {} as Puppe;
  plan.teile.forEach((t, n) => {
    const [a, b] = strecke(r.gelenke, t, plan);
    aus[t] = { bild: z.map((v, i) => (teil[i] === n + 1 ? v : 0)), a, b };
  });
  kappen(aus, z, w, h, plan);
  for (const { feld, teile } of plan.paare) {
    const quelle = r[feld];
    if (!quelle) continue;
    const ziel: Seite = quelle === "L" ? "R" : "L", von = teile(quelle), nach = teile(ziel);
    const q0 = aus[von[0]].a, z0 = strecke(r.gelenke, nach[0], plan)[0];
    // von vorn spiegelbildlich, von der Seite nur versetzt
    const sx = r.ansicht === "vorn" && plan.art === "zweibein" ? -1 : 1;
    const hin = ([x, y]: [number, number]): [number, number] => [z0[0] + (x - q0[0]) * sx, z0[1] + (y - q0[1])];
    von.forEach((t, i) => {
      const g = aus[t], bild = new Uint8Array(w * h);
      g.bild.forEach((v, k) => {
        if (!v) return;
        const [x, y] = hin([k % w, Math.floor(k / w)]).map(Math.round);
        if (x >= 0 && y >= 0 && x < w && y < h) bild[y * w + x] = r.dunkel && dunkler ? dunkler[v] : v;
      });
      aus[nach[i]] = { bild, a: hin(g.a), b: hin(g.b) };
    });
  }
  // abgewählte Glieder zeigen nichts, auch nichts Übernommenes (ihre eigenen Pixel hat zuordnen schon verteilt)
  if (plan.teile.some(t => !r.aus.includes(t))) for (const t of r.aus) aus[t] = { ...aus[t], bild: new Uint8Array(w * h) };
  return aus;
}

export interface Pose {
  /** Zielrichtung je Glied; ohne Angabe folgt es seinem Eltern-Glied */
  richtung?: Partial<Record<string, number>>;
  /** zusätzliche Drehung in Grad, im Uhrzeigersinn */
  dreh?: Partial<Record<string, number>>;
  /** Verschiebung eines Glieds samt allem, was daran hängt */
  versatz?: Partial<Record<string, [number, number]>>;
  /** ganze Figur drehen (um die Füße), im Uhrzeigersinn */
  wurzel?: number;
  /** unterstes Pixel auf die alte Bodenlinie setzen */
  boden?: boolean;
  /** waagrecht auf die alte Mitte setzen */
  mitte?: boolean;
}

const dreh = (x: number, y: number, grad: number): [number, number] => {
  const a = grad * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
};
const reihenfolge = (r: Gerippe): TeilId[] => {
  if (r.ansicht === "vorn") return ["oberschenkelL", "oberschenkelR", "unterschenkelL", "unterschenkelR", "rumpf", "kopf", ...arm("L"), ...arm("R")];
  const h = r.hinten, v: Seite = h === "L" ? "R" : "L";
  return [...arm(h), ...bein(h), ...bein(v), "rumpf", "kopf", ...arm(v)];
};

/** die Puppe in einer Stellung zeichnen */
export function stellen(p: Puppe, w: number, h: number, r: Gerippe, pose: Pose): Uint8Array {
  const plan = bauplan(r.art), BAU = plan.bau;
  const winkel = {} as Record<string, number>, gelenk = {} as Record<string, [number, number]>;
  for (const t of plan.teile) {
    const e = BAU[t].eltern, g = p[t], ziel = pose.richtung?.[t];
    const ruhe = Math.atan2(g.b[0] - g.a[0], g.b[1] - g.a[1]) * 180 / Math.PI;
    let a = ziel === undefined ? (e ? winkel[e] : 0) : ruhe - ziel;
    a += pose.dreh?.[t] ?? 0;
    winkel[t] = a;
    let pos: [number, number] = g.a;
    if (e) { const [dx, dy] = dreh(g.a[0] - p[e].a[0], g.a[1] - p[e].a[1], winkel[e]); pos = [gelenk[e][0] + dx, gelenk[e][1] + dy]; }
    const v = pose.versatz?.[t];
    gelenk[t] = v ? [pos[0] + v[0], pos[1] + v[1]] : pos;
  }
  const rand = Math.max(w, h), bw = w + 2 * rand, bh = h + 2 * rand, weit = new Uint8Array(bw * bh);
  const alle = new Uint8Array(w * h);
  for (const t of plan.teile) p[t].bild.forEach((v, i) => { if (v) alle[i] = v; });
  const k = umfang(alle, w) ?? { x0: 0, y0: 0, x1: w - 1, y1: h - 1 };
  const fuss: [number, number] = [(k.x0 + k.x1) / 2, k.y1];
  // von unten nach oben; je Glied nur den Bereich, in dem es nach dem Drehen liegen kann
  for (const t of plan.reihe(r)) {
    const e = umfang(p[t].bild, w);
    if (!e) continue;
    // Ausschnitt des Glieds; gedreht aus einer 8-fach vergrößerten Vorlage abgetastet (RotSprite): saubere Kanten
    let tl: Teil = { teil: ausschnitt(p[t].bild, w, e.x0, e.y0, e.x1 - e.x0 + 1, e.y1 - e.y0 + 1), w: e.x1 - e.x0 + 1, h: e.y1 - e.y0 + 1 }, f = 1;
    if (Math.abs(winkel[t] % 90) > 0.5 && tl.w <= 128 && tl.h <= 128) { tl = scale2x(scale2x(scale2x(tl))); f = 8; }
    const ecken = [[e.x0, e.y0], [e.x1, e.y0], [e.x0, e.y1], [e.x1, e.y1]].map(([x, y]) => {
      const [dx, dy] = dreh(x - p[t].a[0], y - p[t].a[1], winkel[t]);
      let q: [number, number] = [gelenk[t][0] + dx, gelenk[t][1] + dy];
      if (pose.wurzel) { const [u, v] = dreh(q[0] - fuss[0], q[1] - fuss[1], pose.wurzel); q = [fuss[0] + u, fuss[1] + v]; }
      return q;
    });
    const xs = ecken.map(q => q[0] + rand), ys = ecken.map(q => q[1] + rand);
    for (let y = Math.max(0, Math.floor(Math.min(...ys)) - 1); y <= Math.min(bh - 1, Math.ceil(Math.max(...ys)) + 1); y++)
      for (let x = Math.max(0, Math.floor(Math.min(...xs)) - 1); x <= Math.min(bw - 1, Math.ceil(Math.max(...xs)) + 1); x++) {
        let qx = x - rand, qy = y - rand;
        if (pose.wurzel) { const [dx, dy] = dreh(qx - fuss[0], qy - fuss[1], -pose.wurzel); qx = fuss[0] + dx; qy = fuss[1] + dy; }
        const [dx, dy] = dreh(qx - gelenk[t][0], qy - gelenk[t][1], -winkel[t]);
        const u = Math.floor((p[t].a[0] + dx - e.x0 + 0.5) * f), v = Math.floor((p[t].a[1] + dy - e.y0 + 0.5) * f);
        if (u < 0 || v < 0 || u >= tl.w || v >= tl.h) continue;
        const farbe = tl.teil[v * tl.w + u];
        if (farbe) weit[y * bw + x] = farbe;
      }
  }
  const neu = umfang(weit, bw);
  let ox = rand, oy = rand;
  if (neu && pose.boden) oy = neu.y1 - k.y1;
  if (neu && pose.mitte) ox = Math.round((neu.x0 + neu.x1) / 2 - fuss[0]);
  const aus = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = x + ox, b = y + oy;
    if (a >= 0 && b >= 0 && a < bw && b < bh) aus[y * w + x] = weit[b * bw + a];
  }
  return aus;
}

export type ZweibeinBewegung = "gehen" | "winken" | "nicken" | "knien" | "hinlegen";
export type VierbeinBewegung = "schritt" | "trab" | "galopp" | "huepfen" | "grasen" | "wedeln" | "scharren";
export type Bewegung = ZweibeinBewegung | VierbeinBewegung;
interface BewegungInfo { id: Bewegung; label: string; icon: string; bilder: number; dauer: number; schleife: boolean }
export const BEWEGUNGEN_GELENK: BewegungInfo[] = [
  { id: "gehen", label: tr("Gehen"), icon: "🚶", bilder: 8, dauer: 100, schleife: true },
  { id: "winken", label: tr("Winken"), icon: "👋", bilder: 6, dauer: 120, schleife: true },
  { id: "nicken", label: tr("Nicken"), icon: "🙂", bilder: 6, dauer: 110, schleife: true },
  { id: "knien", label: tr("Hinknien"), icon: "🧎", bilder: 5, dauer: 130, schleife: false },
  { id: "hinlegen", label: tr("Hinlegen"), icon: "🛌", bilder: 6, dauer: 130, schleife: false },
];

/** Bewegungen des Vierbeiners (Seitenansicht) */
export const BEWEGUNGEN_VIERBEIN: BewegungInfo[] = [
  { id: "schritt", label: tr("Schritt"), icon: "🐴", bilder: 8, dauer: 110, schleife: true },
  { id: "trab", label: tr("Trab"), icon: "🐕", bilder: 6, dauer: 90, schleife: true },
  { id: "galopp", label: tr("Galopp"), icon: "🏇", bilder: 8, dauer: 70, schleife: true },
  { id: "huepfen", label: tr("Hoppeln"), icon: "🐇", bilder: 8, dauer: 90, schleife: true },
  { id: "grasen", label: tr("Grasen"), icon: "🌿", bilder: 8, dauer: 130, schleife: true },
  { id: "wedeln", label: tr("Schwanz wedeln"), icon: "🐕", bilder: 6, dauer: 100, schleife: true },
  { id: "scharren", label: tr("Scharren"), icon: "🥾", bilder: 6, dauer: 120, schleife: true },
];
/** Bewegungen, die zum Bauplan passen */
export const bewegungenFuer = (art?: Art) => (art === "vierbein" ? BEWEGUNGEN_VIERBEIN : BEWEGUNGEN_GELENK);
export const bewegungInfo = (b: Bewegung): BewegungInfo => [...BEWEGUNGEN_GELENK, ...BEWEGUNGEN_VIERBEIN].find(x => x.id === b)!;

const SCHWING = 2 * Math.PI;
/**
 * Stellung Nr. k einer Vierbeiner-Bewegung (Seitenansicht). Richtungen: 0° = nach unten, nach vorn = zur Blickrichtung hin.
 * Gangarten sind Phasen je Bein: Schritt HL, VL, HR, VR im Viertakt; Trab diagonal (HL + VR, HR + VL); Galopp Hinterbeine
 * dicht hintereinander, dann die Vorderbeine; Hoppeln beide Hinterbeine zusammen.
 */
function vierPose(b: VierbeinBewegung, k: number, r: Gerippe, hoehe: number): Pose {
  const n = bewegungInfo(b).bilder, t = k / n, m = r.links ? -1 : 1;
  const richtung: Record<string, number> = {}, dreh: Record<string, number> = {}, versatz: Record<string, [number, number]> = {};
  const nah: Seite = r.hinten === "L" ? "R" : "L";
  // ein Beinpaar-Glied: Ruhewinkel + Schwung; beim Vorholen (Schwung wächst) knickt das untere Gelenk ein
  const bein = (v: boolean, s: Seite, phase: number, schwung: number, knick: number, ruheO: number, ruheU: number) => {
    const a = SCHWING * (t - phase), o = ruheO + schwung * Math.sin(a), beuge = knick * Math.max(0, Math.cos(a));
    const ober = v ? `oberV${s}` : `oberH${s}`, unter = v ? `unterV${s}` : `unterH${s}`;
    richtung[ober] = m * o;
    richtung[unter] = m * (v ? o - beuge : ruheU + 0.4 * (o - ruheO) - beuge);
  };
  // Schwanz: mit einem Haken wie bisher, mit mehreren verteilt sich der Ausschlag, die Spitze hinkt etwas nach (Peitschenwelle)
  const nSchwanz = Math.max(1, schwanzHaken(r));
  const schwanz = (amp: number, f: (lag: number) => number) => {
    if (nSchwanz === 1) { dreh.schwanz = m * amp * f(0); return; }
    SCHWANZ_GLIEDER.slice(0, nSchwanz).forEach((id, i) => { dreh[id] = m * (amp * 1.3 / nSchwanz) * f(0.08 * i); });
  };
  const alle = (phasen: { HL: number; VL: number; HR: number; VR: number }, sv: number, sh: number, kv: number, kh: number) => {
    bein(false, "L", phasen.HL, sh, kh, -14, 8); bein(true, "L", phasen.VL, sv, kv, 0, 0);
    bein(false, "R", phasen.HR, sh, kh, -14, 8); bein(true, "R", phasen.VR, sv, kv, 0, 0);
  };
  switch (b) {
    case "schritt":
      alle({ HL: 0, VL: 0.25, HR: 0.5, VR: 0.75 }, 24, 22, 38, 30);
      dreh.rumpf = m * 1.5 * Math.sin(SCHWING * t * 2);
      dreh.kopf = m * 4 * Math.sin(SCHWING * (t - 0.1) * 2);
      return { richtung, dreh, boden: true };
    case "trab": {
      alle({ HL: 0, VR: 0, HR: 0.5, VL: 0.5 }, 28, 26, 48, 36);
      const hub = Math.abs(Math.sin(SCHWING * t * 2));
      versatz.rumpf = [0, -Math.round(hoehe * 0.04 * hub)];
      dreh.kopf = m * 3 * Math.sin(SCHWING * t * 2);
      schwanz(-8, () => hub);
      return { richtung, dreh, versatz, boden: true };
    }
    case "galopp": {
      alle({ HL: 0, HR: 0.08, VL: 0.3, VR: 0.22 }, 42, 38, 60, 38);
      // Ausgreifen: der Körper steigt, wenn die Beine gestreckt sind, und nickt mit
      const hub = 0.5 + 0.5 * Math.cos(SCHWING * (t - 0.55));
      versatz.rumpf = [0, -Math.round(hoehe * 0.09 * hub)];
      dreh.rumpf = m * 3.5 * Math.sin(SCHWING * (t - 0.15));
      dreh.hals = m * 5 * Math.sin(SCHWING * (t - 0.1));
      schwanz(-14, () => hub);
      return { richtung, dreh, versatz };
    }
    case "huepfen": {
      // Schlüsselstellungen je Bild: Höhe (Anteil der Figurenhöhe), Neigung (+ = Nase nach unten), Vorderbein oben/unten, Hinterbein oben/unten
      const S: [number, number, number, number, number, number][] = [
        [0, 0, 0, 5, -8, 72], [0, 5, 4, 10, 18, 90], [0.09, -4, 18, 26, -36, -8], [0.22, -8, 48, 60, -50, -42],
        [0.28, 0, 58, 70, -56, -48], [0.19, 8, 40, 36, -44, -34], [0.03, 6, 6, 0, 0, 55], [0, 2, 0, 4, -6, 68],
      ];
      const [hub, neig, vo, vu, ho, hu] = S[k % S.length];
      richtung.oberVL = richtung.oberVR = m * vo; richtung.unterVL = richtung.unterVR = m * vu;
      richtung.oberHL = richtung.oberHR = m * ho; richtung.unterHL = richtung.unterHR = m * hu;
      versatz.rumpf = [0, -Math.round(hoehe * hub)];
      dreh.rumpf = m * neig;
      return hub < 0.01 ? { richtung, dreh, versatz, boden: true } : { richtung, dreh, versatz };
    }
    case "grasen": {
      const e = 0.5 - 0.5 * Math.cos(SCHWING * t);
      dreh.hals = m * 58 * e; dreh.kopf = m * 14 * e;
      schwanz(9, l => Math.sin(SCHWING * (t - l) * 2));
      return { dreh, boden: true };
    }
    case "wedeln":
      schwanz(28, l => Math.sin(SCHWING * (t - l)));
      dreh.kopf = m * 3 * Math.sin(SCHWING * (t - 0.2));
      return { dreh };
    case "scharren": {
      const a = SCHWING * t, o = 22 + 24 * Math.sin(a), beuge = 70 * Math.max(0, Math.cos(a));
      richtung[`oberV${nah}`] = m * o; richtung[`unterV${nah}`] = m * (o - beuge);
      dreh.kopf = m * 6 * Math.sin(a - 0.6); dreh.hals = m * 8 * Math.max(0, Math.sin(a));
      return { richtung, dreh, boden: true };
    }
  }
}

/** Stellung Nr. k einer Bewegung. `hoehe` = Höhe der Figur in Pixeln, `winkArm` = welcher Arm winkt */
export function bewegungsPose(b: Bewegung, k: number, r: Gerippe, hoehe: number, winkArm: Seite = "R"): Pose {
  if (r.art === "vierbein") return vierPose(b as VierbeinBewegung, k, r, hoehe);
  const n = BEWEGUNGEN_GELENK.find(x => x.id === b)!.bilder;
  const p = 2 * Math.PI * k / n, t = k / (n - 1), sanft = t * t * (3 - 2 * t);
  const seitlich = r.ansicht === "seite", vorn: Seite = r.hinten === "L" ? "R" : "L";
  // nach links schauend ist alles gespiegelt
  const m = seitlich && r.links ? -1 : 1;
  const richtung: Partial<Record<TeilId, number>> = {}, versatz: Partial<Record<TeilId, [number, number]>> = {};
  const sg = (s: Seite) => (s === "L" ? -1 : 1);
  switch (b as ZweibeinBewegung) {
    case "gehen":
      for (const s of ["L", "R"] as const) {
        const phase = p + (s === vorn ? 0 : Math.PI);
        if (seitlich) {
          const schenkel = 26 * Math.sin(phase), knie = 45 * Math.max(0, Math.cos(phase)), a = -22 * Math.sin(phase);
          richtung[`oberschenkel${s}`] = m * schenkel;
          richtung[`unterschenkel${s}`] = m * (schenkel - knie);
          richtung[`oberarm${s}`] = m * a;
          richtung[`unterarm${s}`] = m * (a + 25);
        } else {
          // von vorn: die Beine heben sich abwechselnd, die Arme schwingen ein wenig
          versatz[`oberschenkel${s}`] = [0, -Math.round(hoehe * 0.04 * Math.max(0, Math.sin(phase)))];
          richtung[`oberarm${s}`] = sg(s) * (14 + 7 * Math.sin(phase));
          richtung[`unterarm${s}`] = sg(s) * (8 + 7 * Math.sin(phase));
        }
      }
      return seitlich ? { richtung, boden: true } : { richtung, versatz };
    case "winken": {
      const s = seitlich ? vorn : winkArm, x = seitlich ? m : sg(s);
      richtung[`oberarm${s}`] = x * 105;
      richtung[`unterarm${s}`] = x * (165 + 22 * Math.sin(p));
      return { richtung };
    }
    case "nicken": {
      const a = Math.max(0, Math.sin(p));
      return { versatz: { kopf: [0, Math.round(hoehe * 0.04 * a)] }, ...(seitlich ? { dreh: { kopf: m * 18 * a } } : {}) };
    }
    case "knien":
      for (const s of ["L", "R"] as const) {
        richtung[`oberschenkel${s}`] = seitlich ? m * (s === vorn ? 90 * sanft : 0) : sg(s) * 22 * sanft;
        richtung[`unterschenkel${s}`] = seitlich ? m * (s === vorn ? 0 : -90 * sanft) : -sg(s) * 85 * sanft;
      }
      return { richtung, boden: true };
    case "hinlegen":
      return { wurzel: -90 * sanft * m, boden: true, mitte: true };
  }
}
