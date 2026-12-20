// src/pixel/karte.ts
var MAX_KARTE = 64;
function karteLesen(roh, bilder) {
  const o = roh;
  if (!o || typeof o.w !== "number" || typeof o.h !== "number") return void 0;
  const w = Math.max(1, Math.min(MAX_KARTE, o.w | 0)), h = Math.max(1, Math.min(MAX_KARTE, o.h | 0)), n = w * h;
  const felder = Array.from({ length: n }, (_, i) => {
    const v = o.felder?.[i];
    return typeof v === "number" && v >= 0 && v < bilder ? v | 0 : -1;
  });
  const gelaende = Array.from({ length: n }, (_, i) => {
    const v = o.gelaende?.[i];
    return typeof v === "string" ? v.slice(0, 31) : null;
  });
  const dreh = Array.from({ length: n }, (_, i) => {
    const v = o.dreh?.[i];
    return typeof v === "number" ? v & 7 : 0;
  });
  return { w, h, felder, gelaende, ...dreh.some((v) => v) ? { dreh } : {} };
}

// src/pixel/formdaten.ts
var KOERPER_IDS = ["quader", "pyramide", "kugel", "zylinder", "kegel", "prisma"];
var MAX_FORMEN = 64;
var MAX_KNOTEN = 200;
var formKopie = (f) => ({ ...f, punkte: f.punkte.map((k) => ({ ...k })), ...f.koerper ? { koerper: { art: f.koerper.art, toene: [...f.koerper.toene] } } : {} });
var formenKopie = (f) => Object.fromEntries(Object.entries(f).map(([e, l]) => [e, l.map(formKopie)]));
var zahl = (v) => typeof v === "number" && Number.isFinite(v) ? Math.max(-2048, Math.min(2048, Math.round(v))) : null;
function formenLesen(roh, farben) {
  if (!roh || typeof roh !== "object") return void 0;
  const farbe = (v) => typeof v === "number" && v >= 0 && v <= farben ? v | 0 : 0;
  const aus = {};
  for (const [ebene, liste] of Object.entries(roh)) {
    if (!Array.isArray(liste)) continue;
    const gut = [];
    for (const f of liste.slice(0, MAX_FORMEN)) {
      const punkte = (Array.isArray(f?.punkte) ? f.punkte : []).slice(0, MAX_KNOTEN).flatMap((k2) => {
        const x = zahl(k2?.x), y = zahl(k2?.y);
        return x === null || y === null ? [] : [{ x, y, ...k2.ecke ? { ecke: true } : {} }];
      });
      const k = f.koerper, toene = Array.isArray(k?.toene) ? k.toene.slice(0, 5).map(farbe) : [];
      const koerper = k && KOERPER_IDS.includes(k.art) && toene.length === 5 && punkte.length >= 2 ? { koerper: { art: k.art, toene } } : {};
      if (punkte.length) gut.push({ id: String(f.id ?? "").slice(0, 24), punkte, zu: !!f.zu, rund: !!f.rund, rand: farbe(f.rand), fuell: farbe(f.fuell), ...koerper });
    }
    if (gut.length) aus[ebene] = gut;
  }
  return Object.keys(aus).length ? aus : void 0;
}

// src/pixel/boxen.ts
var MAX_BOXEN = 16;
function boxenLesen(roh, w, h) {
  if (!Array.isArray(roh)) return void 0;
  const aus = [];
  for (const b of roh.slice(0, MAX_BOXEN)) {
    const o = b;
    if (o?.art !== "koerper" && o?.art !== "treffer") continue;
    const box = kappen({ art: o.art, x: o.x ?? 0, y: o.y ?? 0, w: o.w ?? 0, h: o.h ?? 0 }, w, h);
    if (box) aus.push(box);
  }
  return aus.length ? aus : void 0;
}
function ankerLesen(roh, w, h) {
  if (!Array.isArray(roh) || roh.length !== 2 || !roh.every((v) => typeof v === "number" && Number.isFinite(v))) return void 0;
  return [Math.max(0, Math.min(w - 1, Math.round(roh[0]))), Math.max(0, Math.min(h - 1, Math.round(roh[1])))];
}
function kappen(b, w, h) {
  const x0 = Math.max(0, Math.round(b.x)), y0 = Math.max(0, Math.round(b.y));
  const x1 = Math.min(w, Math.round(b.x + b.w)), y1 = Math.min(h, Math.round(b.y + b.h));
  return x1 > x0 && y1 > y0 ? { art: b.art, x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
var bildZusatz = (b) => ({
  ...b.boxen ? { boxen: b.boxen.map((x) => ({ ...x })) } : {},
  ...b.anker ? { anker: [b.anker[0], b.anker[1]] } : {},
  ...b.formen ? { formen: formenKopie(b.formen) } : {}
});

// src/pixel/modifier.ts
function rgbZuHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslZuRgb(h, s, l) {
  h = (h % 360 + 360) % 360 / 360;
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => {
    t = (t % 1 + 1) % 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}
var hex = (h) => {
  const v = parseInt(h.replace("#", "").slice(0, 6), 16);
  return [v >> 16 & 255, v >> 8 & 255, v & 255];
};
function farbeAendern(r, g, b, m) {
  let [h, s, l] = rgbZuHsl(r, g, b);
  h += m.farbton;
  s = Math.max(0, Math.min(1, s * (1 + m.saettigung / 100)));
  l = Math.max(0, Math.min(1, m.helligkeit >= 0 ? l + (1 - l) * m.helligkeit / 100 : l * (1 + m.helligkeit / 100)));
  let [nr, ng, nb] = hslZuRgb(h, s, l);
  if (m.kontrast) {
    const c = m.kontrast * 2.55, f = 259 * (c + 255) / (255 * (259 - c));
    [nr, ng, nb] = [nr, ng, nb].map((v) => (v - 128) * f + 128);
  }
  return [nr, ng, nb].map((v) => Math.max(0, Math.min(255, Math.round(v))));
}
function umrissMaske(belegt, w, h, breite, innen) {
  const quelle = innen ? belegt.map((v) => v ? 0 : 1) : belegt.slice();
  let front = quelle.slice();
  const ring = new Uint8Array(belegt.length);
  for (let s = 0; s < breite; s++) {
    const neu = front.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (front[i]) continue;
      let nah = false;
      for (let dy = -1; dy <= 1 && !nah; dy++) for (let dx = -1; dx <= 1; dx++) {
        const a = x + dx, b = y + dy;
        if (a < 0 || b < 0 || a >= w || b >= h) {
          if (innen) {
            nah = true;
            break;
          }
          continue;
        }
        if (front[b * w + a]) {
          nah = true;
          break;
        }
      }
      if (nah) {
        neu[i] = 1;
        ring[i] = 1;
      }
    }
    front = neu;
  }
  return ring;
}
function modifierAnwenden(rgba, w, h, mods) {
  for (const m of mods) {
    if (!m.an) continue;
    if (m.art === "farbe") {
      for (let i = 0; i < w * h; i++) {
        const o = i * 4;
        if (!rgba[o + 3]) continue;
        const [r, g, b] = farbeAendern(rgba[o], rgba[o + 1], rgba[o + 2], m);
        rgba[o] = r;
        rgba[o + 1] = g;
        rgba[o + 2] = b;
        rgba[o + 3] = Math.round(rgba[o + 3] * m.deckkraft / 100);
      }
    } else {
      const belegt = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) belegt[i] = rgba[i * 4 + 3] >= 128 ? 1 : 0;
      const ring = umrissMaske(belegt, w, h, Math.max(1, Math.min(8, m.breite)), m.lage === "innen");
      const [r, g, b] = hex(m.farbe), a = m.deckkraft / 100;
      for (let i = 0; i < w * h; i++) {
        if (!ring[i]) continue;
        const o = i * 4, da = rgba[o + 3] / 255, na = a + da * (1 - a);
        rgba[o] = (r * a + rgba[o] * da * (1 - a)) / (na || 1);
        rgba[o + 1] = (g * a + rgba[o + 1] * da * (1 - a)) / (na || 1);
        rgba[o + 2] = (b * a + rgba[o + 2] * da * (1 - a)) / (na || 1);
        rgba[o + 3] = na * 255;
      }
    }
  }
}

// src/pixel/formen.ts
var LICHT = (() => {
  const v = [-0.45, -0.55, 0.7], l = Math.hypot(...v);
  return v.map((x) => x / l);
})();

// src/pixel/gerippe.ts
var GELENKE = [
  "kopf",
  "hals",
  "becken",
  "schulterL",
  "ellbogenL",
  "handL",
  "schulterR",
  "ellbogenR",
  "handR",
  "huefteL",
  "knieL",
  "fussL",
  "huefteR",
  "knieR",
  "fussR"
];
var TEILE = [
  "rumpf",
  "kopf",
  "oberarmL",
  "unterarmL",
  "handL",
  "oberarmR",
  "unterarmR",
  "handR",
  "oberschenkelL",
  "unterschenkelL",
  "oberschenkelR",
  "unterschenkelR"
];
var VIER_GELENKE = [
  "nase",
  "genick",
  "widerrist",
  "kruppe",
  "schwanz",
  "bugL",
  "vknieL",
  "vfussL",
  "bugR",
  "vknieR",
  "vfussR",
  "huefteL",
  "sprungL",
  "hfussL",
  "huefteR",
  "sprungR",
  "hfussR",
  // Schwanz mit bis zu vier Gliedern: »schwanz« ist das Ende des ersten, die weiteren hängen hinten an (alte Dateien bleiben gültig)
  "schwanz2",
  "schwanz3",
  "schwanz4"
];
var VIER_TEILE = [
  "rumpf",
  "hals",
  "kopf",
  "schwanz",
  "oberVL",
  "unterVL",
  "oberVR",
  "unterVR",
  "oberHL",
  "unterHL",
  "oberHR",
  "unterHR",
  "schwanz2",
  "schwanz3",
  "schwanz4"
];
var SCHWANZ_GLIEDER = ["schwanz", "schwanz2", "schwanz3", "schwanz4"];
var VIER_BAU = {
  rumpf: { a: "kruppe", b: "widerrist", eltern: null, dick: 0.17 },
  hals: { a: "widerrist", b: "genick", eltern: "rumpf", dick: 0.09 },
  kopf: { a: "genick", b: "nase", eltern: "hals", dick: 0.09 },
  schwanz: { a: "kruppe", b: "schwanz", eltern: "rumpf", dick: 0.05 },
  schwanz2: { a: "schwanz", b: "schwanz2", eltern: "schwanz", dick: 0.045 },
  schwanz3: { a: "schwanz2", b: "schwanz3", eltern: "schwanz2", dick: 0.04 },
  schwanz4: { a: "schwanz3", b: "schwanz4", eltern: "schwanz3", dick: 0.035 },
  ...Object.fromEntries(["L", "R"].flatMap((s) => [
    [`oberV${s}`, { a: `bug${s}`, b: `vknie${s}`, eltern: "rumpf", dick: 0.07 }],
    [`unterV${s}`, { a: `vknie${s}`, b: `vfuss${s}`, eltern: `oberV${s}`, dick: 0.05 }],
    [`oberH${s}`, { a: `huefte${s}`, b: `sprung${s}`, eltern: "rumpf", dick: 0.08 }],
    [`unterH${s}`, { a: `sprung${s}`, b: `hfuss${s}`, eltern: `oberH${s}`, dick: 0.05 }]
  ]))
};
var vorder = (s) => [`oberV${s}`, `unterV${s}`];
var hinter = (s) => [`oberH${s}`, `unterH${s}`];
var VIERBEINER = {
  art: "vierbein",
  gelenke: VIER_GELENKE,
  teile: VIER_TEILE,
  bau: VIER_BAU,
  beugen: ["hals", "kopf", "unterVL", "unterVR", "unterHL", "unterHR", "schwanz2", "schwanz3", "schwanz4"],
  ansatz: (t) => t === "hals" || t === "kopf" || t === "schwanz" || t.startsWith("ober"),
  paare: [{ feld: "arm", label: "Vorderbein", teile: vorder }, { feld: "bein", label: "Hinterbein", teile: hinter }],
  glieder: [
    { id: "kopf", label: "Kopf", teile: ["kopf"], farbe: "#f59e0b" },
    { id: "hals", label: "Hals", teile: ["hals"], farbe: "#eab308" },
    { id: "rumpf", label: "Rumpf", teile: ["rumpf"], farbe: "#64748b" },
    { id: "schwanz", label: "Schwanz", teile: [...SCHWANZ_GLIEDER], farbe: "#a855f7" },
    { id: "vL", label: "Vorderbein links", teile: vorder("L"), farbe: "#ef4444" },
    { id: "vR", label: "Vorderbein rechts", teile: vorder("R"), farbe: "#3b82f6" },
    { id: "hL", label: "Hinterbein links", teile: hinter("L"), farbe: "#d946ef" },
    { id: "hR", label: "Hinterbein rechts", teile: hinter("R"), farbe: "#22c55e" }
  ],
  // Seitenansicht: die Beine der hinteren Seite zuerst, dann Schwanz, Rumpf, Hals, Kopf, vorn die Beine der vorderen Seite
  reihe: (r) => {
    const h = r.hinten, v = h === "L" ? "R" : "L";
    return [...vorder(h), ...hinter(h), ...SCHWANZ_GLIEDER, "rumpf", "hals", "kopf", ...hinter(v), ...vorder(v)];
  }
};
var BAU = {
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
  unterschenkelR: { a: "knieR", b: "fussR", eltern: "oberschenkelR", dick: 0.065 }
};
var arm = (s) => [`oberarm${s}`, `unterarm${s}`, `hand${s}`];
var bein = (s) => [`oberschenkel${s}`, `unterschenkel${s}`];
var GLIEDER = [
  { id: "kopf", label: "Kopf", teile: ["kopf"], farbe: "#f59e0b" },
  { id: "rumpf", label: "Rumpf", teile: ["rumpf"], farbe: "#64748b" },
  { id: "armL", label: "Arm links", teile: arm("L"), farbe: "#ef4444" },
  { id: "armR", label: "Arm rechts", teile: arm("R"), farbe: "#3b82f6" },
  { id: "beinL", label: "Bein links", teile: bein("L"), farbe: "#d946ef" },
  { id: "beinR", label: "Bein rechts", teile: bein("R"), farbe: "#22c55e" }
];
var bauplan = (art) => art === "vierbein" ? VIERBEINER : ZWEIBEINER;
var VIER_VORLAGEN = [
  { id: "pferd", label: "Pferd, Hund, Wolf (stehend)", fern: [0.07, 0.07], gelenke: {
    nase: [0.98, 0.2],
    genick: [0.8, 0.06],
    widerrist: [0.66, 0.3],
    kruppe: [0.24, 0.32],
    schwanz: [0.02, 0.62],
    bugL: [0.6, 0.5],
    vknieL: [0.62, 0.76],
    vfussL: [0.62, 1],
    huefteL: [0.26, 0.5],
    sprungL: [0.19, 0.74],
    hfussL: [0.21, 1]
  } },
  { id: "pony", label: "Pony, Einhorn (gedrungen)", fern: [0.16, 0.06], gelenke: {
    nase: [0.94, 0.22],
    genick: [0.72, 0.13],
    widerrist: [0.58, 0.47],
    kruppe: [0.28, 0.53],
    schwanz: [0.06, 0.76],
    bugL: [0.56, 0.56],
    vknieL: [0.56, 0.78],
    vfussL: [0.56, 1],
    huefteL: [0.34, 0.58],
    sprungL: [0.3, 0.82],
    hfussL: [0.32, 1]
  } },
  { id: "hase", label: "Hase, Wolpertinger (geduckt)", fern: [0.06, 0.06], gelenke: {
    nase: [0.98, 0.69],
    genick: [0.78, 0.5],
    widerrist: [0.58, 0.4],
    kruppe: [0.13, 0.55],
    schwanz: [0.02, 0.71],
    bugL: [0.6, 0.74],
    vknieL: [0.67, 0.9],
    vfussL: [0.73, 1],
    huefteL: [0.24, 0.79],
    sprungL: [0.18, 0.95],
    hfussL: [0.42, 1]
  } }
];
function gerippeLesen(roh) {
  const o = roh;
  if (!o || typeof o !== "object" || !o.gelenke) return void 0;
  const art = o.art === "vierbein" ? "vierbein" : void 0, plan = bauplan(art);
  const gelenke = {};
  const neuAus = [];
  if (art && o.gelenke.schwanz) {
    for (const g of SCHWANZ_GLIEDER.slice(1)) if (!o.gelenke[g]) {
      o.gelenke[g] = o.gelenke.schwanz;
      neuAus.push(g);
    }
  }
  for (const g of plan.gelenke) {
    const v = o.gelenke[g];
    if (!Array.isArray(v) || !v.every((n) => Number.isFinite(n))) return void 0;
    gelenke[g] = [Math.round(v[0]), Math.round(v[1])];
  }
  const seite = (s) => s === "L" || s === "R" ? s : void 0;
  return {
    ...art ? { art, ...VIER_VORLAGEN.some((v) => v.id === o.vorlage) ? { vorlage: o.vorlage } : {} } : {},
    gelenke,
    manuell: typeof o.manuell === "string" ? o.manuell : "",
    ansicht: o.ansicht === "seite" ? "seite" : "vorn",
    links: !!o.links,
    hinten: seite(o.hinten) ?? "L",
    aus: [...Array.isArray(o.aus) ? o.aus.filter((t) => plan.teile.includes(t)) : [], ...neuAus.filter((t) => !o.aus?.includes(t))],
    ...seite(o.arm) ? { arm: seite(o.arm) } : {},
    ...seite(o.bein) ? { bein: seite(o.bein) } : {},
    dunkel: !!o.dunkel
  };
}
var BEUGEN = ["unterarmL", "handL", "unterarmR", "handR", "unterschenkelL", "unterschenkelR"];
var ZWEIBEINER = {
  art: "zweibein",
  gelenke: GELENKE,
  teile: TEILE,
  bau: BAU,
  beugen: BEUGEN,
  ansatz: (t) => t === "kopf" || t.startsWith("ober"),
  paare: [{ feld: "arm", label: "Arm", teile: arm }, { feld: "bein", label: "Bein", teile: bein }],
  glieder: GLIEDER,
  reihe: (r) => reihenfolge(r)
};
var reihenfolge = (r) => {
  if (r.ansicht === "vorn") return ["oberschenkelL", "oberschenkelR", "unterschenkelL", "unterschenkelR", "rumpf", "kopf", ...arm("L"), ...arm("R")];
  const h = r.hinten, v = h === "L" ? "R" : "L";
  return [...arm(h), ...bein(h), ...bein(v), "rumpf", "kopf", ...arm(v)];
};
var SCHWING = 2 * Math.PI;

// src/pixel/dokument.ts
var MAX_SEITE = 512;
var MAX_BILDER = 64;
var MAX_EBENEN = 16;
var MAX_FARBEN = 255;
var PALETTEN = [
  { id: "tt16", name: "TT 16", farben: ["#1a1c2c", "#5d275d", "#b13e53", "#ef7d57", "#ffcd75", "#a7f070", "#38b764", "#257179", "#29366f", "#3b5dc9", "#41a6f6", "#73eff7", "#f4f4f4", "#94b0c2", "#566c86", "#333c57"] },
  { id: "retro4", name: "Retro-Gr\xFCn (4)", farben: ["#0f380f", "#306230", "#8bac0f", "#9bbc0f"] },
  { id: "grau8", name: "Graustufen (8)", farben: ["#000000", "#242424", "#494949", "#6d6d6d", "#929292", "#b6b6b6", "#dbdbdb", "#ffffff"] },
  { id: "figur", name: "Figuren (16)", farben: ["#2b1d14", "#5a3a26", "#8d5a3b", "#c58c62", "#f1c39b", "#ffe3c8", "#3a2a1e", "#6b4423", "#d9a441", "#b52e2e", "#e86a5a", "#2e5fa3", "#6fa8dc", "#3f7d3a", "#ffffff", "#141414"] },
  { id: "natur", name: "Natur (16)", farben: ["#1b2a1f", "#2f4a2a", "#4f7a36", "#86b04a", "#c7d77a", "#6b4b2e", "#9c6d43", "#d1a26a", "#5b5f66", "#8f949b", "#c9ccd1", "#2d5f8a", "#4f97c9", "#a7d7f0", "#f2e6c9", "#fffaf0"] }
];
var zaehler = 0;
var neueId = () => `e${Date.now().toString(36)}${(zaehler++).toString(36)}`;
function leereZelle(p) {
  return new Uint8Array(p.breite * p.hoehe);
}
function neuesProjekt(breite, hoehe, palette = PALETTEN[0].farben) {
  const id = neueId();
  const p = {
    v: 1,
    breite,
    hoehe,
    palette: [...palette],
    ebenen: [{ id, name: "Ebene 1", sichtbar: true, deckkraft: 1 }],
    bilder: [{ dauer: 120 }],
    zellen: {},
    tags: [],
    kachel: 0
  };
  p.zellen[id] = [leereZelle(p)];
  return p;
}
function kodiere(z) {
  if (!z.some((v) => v)) return "";
  const aus = [];
  for (let i = 0; i < z.length; ) {
    const v = z[i];
    let n = 1;
    while (i + n < z.length && z[i + n] === v && n < 255) n++;
    aus.push(n, v);
    i += n;
  }
  let s = "";
  for (let i = 0; i < aus.length; i += 32768) s += String.fromCharCode(...aus.slice(i, i + 32768));
  return btoa(s);
}
function dekodiere(s, laenge) {
  const z = new Uint8Array(laenge);
  if (!s) return z;
  const b = atob(s);
  let k = 0;
  for (let i = 0; i + 1 < b.length && k < laenge; i += 2) {
    const n = b.charCodeAt(i), v = b.charCodeAt(i + 1);
    z.fill(v, k, Math.min(laenge, k + n));
    k += n;
  }
  return z;
}
function zuDaten(p) {
  return { ...p, zellen: Object.fromEntries(Object.entries(p.zellen).map(([k, z]) => [k, z.map(kodiere)])) };
}
function ausDaten(d) {
  const breite = Math.max(1, Math.min(MAX_SEITE, d.breite | 0)), hoehe = Math.max(1, Math.min(MAX_SEITE, d.hoehe | 0));
  const bilder = (d.bilder?.length ? d.bilder : [{ dauer: 120 }]).slice(0, MAX_BILDER).map((b) => {
    const boxen = boxenLesen(b.boxen, breite, hoehe), anker = ankerLesen(b.anker, breite, hoehe);
    const formen = formenLesen(b.formen, Math.min(MAX_FARBEN, d.palette?.length ?? 0));
    return { dauer: Math.max(20, b.dauer | 0 || 120), ...boxen ? { boxen } : {}, ...anker ? { anker } : {}, ...formen ? { formen } : {} };
  });
  const ebenen = (d.ebenen?.length ? d.ebenen : [{ id: neueId(), name: "Ebene 1", sichtbar: true, deckkraft: 1 }]).slice(0, MAX_EBENEN);
  const palette = (d.palette ?? []).slice(0, MAX_FARBEN);
  const p = { v: 1, breite, hoehe, palette, ebenen, bilder, tags: d.tags ?? [], kachel: d.kachel ?? 0, zellen: {} };
  const karte = karteLesen(d.karte, bilder.length);
  if (karte) p.karte = karte;
  const gerippe = gerippeLesen(d.gerippe);
  if (gerippe) p.gerippe = gerippe;
  for (const e of ebenen) {
    p.zellen[e.id] = bilder.map((_, k) => {
      const z = dekodiere(d.zellen?.[e.id]?.[k] ?? "", breite * hoehe);
      for (let i = 0; i < z.length; i++) if (z[i] > palette.length) z[i] = 0;
      return z;
    });
  }
  return p;
}
function hexZuRgb(h) {
  const s = h.replace("#", "");
  const v = parseInt(s.length === 3 ? s.split("").map((c) => c + c).join("") : s.slice(0, 6), 16);
  return [v >> 16 & 255, v >> 8 & 255, v & 255];
}
function naechsteFarbe(palette, r, g, b) {
  let best = 1, bd = Infinity;
  for (let k = 0; k < palette.length; k++) {
    const [pr, pg, pb] = palette[k];
    const d = 0.3 * (pr - r) ** 2 + 0.59 * (pg - g) ** 2 + 0.11 * (pb - b) ** 2;
    if (d < bd) {
      bd = d;
      best = k + 1;
    }
  }
  return best;
}
function zusammensetzen(p, bild, nurEbene, ohneMods = false) {
  const n = p.breite * p.hoehe, rgba = new Uint8ClampedArray(n * 4);
  const pal = p.palette.map(hexZuRgb);
  for (const e of p.ebenen) {
    if (nurEbene ? e.id !== nurEbene : !e.sichtbar) continue;
    const z = p.zellen[e.id]?.[bild];
    if (!z) continue;
    const a = nurEbene ? 1 : e.deckkraft;
    const mods = ohneMods ? void 0 : e.mods?.filter((m) => m.an);
    if (mods?.length) {
      const eb = ebenenBild(p, e.id, bild, pal);
      modifierAnwenden(eb, p.breite, p.hoehe, mods);
      for (let i = 0; i < n; i++) mische(rgba, i * 4, eb[i * 4], eb[i * 4 + 1], eb[i * 4 + 2], a * eb[i * 4 + 3] / 255);
      continue;
    }
    for (let i = 0; i < n; i++) {
      const v = z[i];
      if (!v) continue;
      const [r, g, b] = pal[v - 1] ?? [255, 0, 255];
      mische(rgba, i * 4, r, g, b, a);
    }
  }
  return rgba;
}
function ebenenBild(p, ebene, bild, pal = p.palette.map(hexZuRgb)) {
  const z = p.zellen[ebene][bild], eb = new Uint8ClampedArray(z.length * 4);
  for (let i = 0; i < z.length; i++) {
    const v = z[i];
    if (!v) continue;
    const [r, g, b] = pal[v - 1] ?? [255, 0, 255];
    eb[i * 4] = r;
    eb[i * 4 + 1] = g;
    eb[i * 4 + 2] = b;
    eb[i * 4 + 3] = 255;
  }
  return eb;
}
function mische(rgba, o, r, g, b, a) {
  if (a <= 0) return;
  if (a >= 1) {
    rgba[o] = r;
    rgba[o + 1] = g;
    rgba[o + 2] = b;
    rgba[o + 3] = 255;
    return;
  }
  const da = rgba[o + 3] / 255, na = a + da * (1 - a);
  rgba[o] = (r * a + rgba[o] * da * (1 - a)) / na;
  rgba[o + 1] = (g * a + rgba[o + 1] * da * (1 - a)) / na;
  rgba[o + 2] = (b * a + rgba[o + 2] * da * (1 - a)) / na;
  rgba[o + 3] = na * 255;
}
function zusammensetzenIndex(p, bild) {
  const rgba = zusammensetzen(p, bild), pal = p.palette.map(hexZuRgb), z = new Uint8Array(p.breite * p.hoehe);
  for (let i = 0; i < z.length; i++) {
    if (rgba[i * 4 + 3] < 128) continue;
    z[i] = naechsteFarbe(pal, rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  }
  return z;
}

// src/shared/lzw.ts
function lzw(pixel, minBits) {
  const clear = 1 << minBits, ende = clear + 1;
  let breite = minBits + 1, naechster = ende + 1;
  let tabelle = /* @__PURE__ */ new Map();
  const bytes = [];
  let puffer = 0, bits = 0;
  const schreib = (code) => {
    puffer |= code << bits;
    bits += breite;
    while (bits >= 8) {
      bytes.push(puffer & 255);
      puffer >>= 8;
      bits -= 8;
    }
  };
  schreib(clear);
  let w = String(pixel[0]);
  for (let i = 1; i < pixel.length; i++) {
    const k = pixel[i], wk = w + "," + k;
    if (tabelle.has(wk)) {
      w = wk;
      continue;
    }
    schreib(w.includes(",") ? tabelle.get(w) : Number(w));
    if (naechster < 4096) {
      tabelle.set(wk, naechster++);
      if (naechster > 1 << breite && breite < 12) breite++;
    } else {
      schreib(clear);
      tabelle = /* @__PURE__ */ new Map();
      breite = minBits + 1;
      naechster = ende + 1;
    }
    w = String(k);
  }
  schreib(w.includes(",") ? tabelle.get(w) : Number(w));
  schreib(ende);
  if (bits > 0) bytes.push(puffer & 255);
  const aus = [];
  for (let i = 0; i < bytes.length; i += 255) {
    const teil = bytes.slice(i, i + 255);
    aus.push(teil.length, ...teil);
  }
  aus.push(0);
  return aus;
}

// src/pixel/export.ts
function gif(p, zoom = 1, von = 0, bis = p.bilder.length - 1) {
  const w = p.breite * zoom, h = p.hoehe * zoom;
  let tiefe = 1;
  while (1 << tiefe < p.palette.length + 1) tiefe++;
  const groesse = 1 << tiefe, minBits = Math.max(2, tiefe);
  const out = [];
  const wort = (v) => out.push(v & 255, v >> 8 & 255);
  out.push(..."GIF89a".split("").map((c) => c.charCodeAt(0)));
  wort(w);
  wort(h);
  out.push(128 | tiefe - 1 << 4 | tiefe - 1, 0, 0);
  for (let k = 0; k < groesse; k++) {
    const [r, g, b] = k === 0 ? [0, 0, 0] : hexZuRgb(p.palette[k - 1] ?? "#000000");
    out.push(r, g, b);
  }
  out.push(33, 255, 11, ..."NETSCAPE2.0".split("").map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);
  for (let k = von; k <= bis; k++) {
    const z = zusammensetzenIndex(p, k);
    const gross = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) gross[y * w + x] = z[Math.floor(y / zoom) * p.breite + Math.floor(x / zoom)];
    out.push(33, 249, 4, 2 << 2 | 1);
    wort(Math.max(2, Math.round(p.bilder[k].dauer / 10)));
    out.push(0, 0);
    out.push(44);
    wort(0);
    wort(0);
    wort(w);
    wort(h);
    out.push(0);
    out.push(minBits, ...lzw(gross, minBits));
  }
  out.push(59);
  return new Uint8Array(out);
}
function spriteSheet(p, spalten = p.bilder.length) {
  const s = Math.max(1, Math.min(spalten, p.bilder.length)), zeilen = Math.ceil(p.bilder.length / s);
  const bilder = p.bilder.map((b, k) => ({ x: k % s * p.breite, y: Math.floor(k / s) * p.hoehe, w: p.breite, h: p.hoehe, dauer: b.dauer, ...bildZusatz(b) }));
  return { breite: s * p.breite, hoehe: zeilen * p.hoehe, bilder, tags: p.tags.map((t) => ({ ...t })) };
}

// src/mcp/core.ts
var HEX = /^#[0-9a-fA-F]{6}$/;
var int = (v, name) => {
  if (typeof v !== "number" || !Number.isInteger(v)) throw new Error(`${name} must be an integer`);
  return v;
};
function createProject(width, height, palette) {
  int(width, "width");
  int(height, "height");
  if (width < 1 || height < 1 || width > MAX_SEITE || height > MAX_SEITE) throw new Error(`width and height must be 1..${MAX_SEITE}`);
  let farben = PALETTEN[0].farben;
  if (typeof palette === "string") {
    const p = PALETTEN.find((x) => x.id === palette);
    if (!p) throw new Error(`unknown palette "${palette}" (known: ${PALETTEN.map((x) => x.id).join(", ")})`);
    farben = p.farben;
  } else if (Array.isArray(palette)) {
    if (!palette.length || palette.length > MAX_FARBEN || !palette.every((c) => HEX.test(c))) throw new Error(`palette must be 1..${MAX_FARBEN} colors like "#rrggbb"`);
    farben = palette.map((c) => c.toLowerCase());
  }
  return zuDaten(neuesProjekt(width, height, farben));
}
function summarize(d) {
  return {
    width: d.breite,
    height: d.hoehe,
    frames: d.bilder.length,
    durations_ms: d.bilder.map((b) => b.dauer),
    layers: d.ebenen.map((e, i) => ({ index: i, id: e.id, name: e.name, visible: e.sichtbar, opacity: e.deckkraft })),
    palette: d.palette,
    tags: d.tags.map((t) => ({ name: t.name, from: t.von, to: t.bis }))
  };
}
function open(d) {
  return ausDaten(d);
}
function layer(p, ref) {
  const i = ref === void 0 ? 0 : typeof ref === "number" ? ref : p.ebenen.findIndex((e2) => e2.id === ref || e2.name === ref);
  const e = p.ebenen[i];
  if (!e) throw new Error(`no such layer: ${String(ref)}`);
  return e.id;
}
function frameIdx(p, f) {
  const k = f === void 0 ? 0 : int(f, "frame");
  if (k < 0 || k >= p.bilder.length) throw new Error(`frame ${k} out of range 0..${p.bilder.length - 1}`);
  return k;
}
function colorValue(p, c) {
  if (c === "transparent" || c === null) return 0;
  if (typeof c !== "string" || !HEX.test(c)) throw new Error(`color must be "#rrggbb" or "transparent", got ${JSON.stringify(c)}`);
  const hex2 = c.toLowerCase();
  let k = p.palette.findIndex((x) => x.toLowerCase() === hex2);
  if (k < 0) {
    if (p.palette.length >= MAX_FARBEN) throw new Error(`palette is full (${MAX_FARBEN} colors)`);
    p.palette.push(hex2);
    k = p.palette.length - 1;
  }
  return k + 1;
}
function setPixels(d, a) {
  if (!Array.isArray(a.pixels) || a.pixels.length > 5e4) throw new Error("pixels must be a list of at most 50000 {x,y,color}");
  const p = open(d), id = layer(p, a.layer), z = p.zellen[id][frameIdx(p, a.frame)];
  for (const px of a.pixels) {
    int(px.x, "x");
    int(px.y, "y");
    if (px.x < 0 || px.y < 0 || px.x >= p.breite || px.y >= p.hoehe) throw new Error(`pixel (${px.x},${px.y}) is outside ${p.breite}x${p.hoehe}`);
    z[px.y * p.breite + px.x] = colorValue(p, px.color);
  }
  return zuDaten(p);
}
function fillRect(d, a) {
  const p = open(d), id = layer(p, a.layer), z = p.zellen[id][frameIdx(p, a.frame)], v = colorValue(p, a.color);
  for (const n of ["x", "y", "w", "h"]) int(a[n], n);
  for (let y = Math.max(0, a.y); y < Math.min(p.hoehe, a.y + a.h); y++) for (let x = Math.max(0, a.x); x < Math.min(p.breite, a.x + a.w); x++) z[y * p.breite + x] = v;
  return zuDaten(p);
}
function drawLine(d, a) {
  const p = open(d), id = layer(p, a.layer), z = p.zellen[id][frameIdx(p, a.frame)], v = colorValue(p, a.color);
  let { x0, y0 } = a;
  const { x1, y1 } = a;
  for (const n of [x0, y0, x1, y1]) int(n, "coordinate");
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 4 * (MAX_SEITE + 1); guard++) {
    if (x0 >= 0 && y0 >= 0 && x0 < p.breite && y0 < p.hoehe) z[y0 * p.breite + x0] = v;
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
  return zuDaten(p);
}
function addFrame(d, a) {
  const p = open(d);
  if (p.bilder.length >= MAX_BILDER) throw new Error(`at most ${MAX_BILDER} frames`);
  const von = a.copy_of === void 0 ? void 0 : frameIdx(p, a.copy_of);
  p.bilder.push({ dauer: Math.max(10, Math.min(5e3, a.duration_ms ?? (von !== void 0 ? p.bilder[von].dauer : 120))) });
  for (const e of p.ebenen) p.zellen[e.id].push(von === void 0 ? leereZelle(p) : new Uint8Array(p.zellen[e.id][von]));
  return zuDaten(p);
}
function addLayer(d, a) {
  const p = open(d);
  if (p.ebenen.length >= MAX_EBENEN) throw new Error(`at most ${MAX_EBENEN} layers`);
  const id = neueId();
  p.ebenen.push({ id, name: (a.name ?? `Layer ${p.ebenen.length + 1}`).slice(0, 40), sichtbar: true, deckkraft: 1 });
  p.zellen[id] = p.bilder.map(() => leereZelle(p));
  return zuDaten(p);
}
function addTag(d, a) {
  const p = open(d);
  int(a.from, "from");
  int(a.to, "to");
  if (a.from < 0 || a.to < a.from || a.to >= p.bilder.length) throw new Error(`tag range must satisfy 0 <= from <= to < ${p.bilder.length}`);
  p.tags.push({ name: String(a.name).slice(0, 40), von: a.from, bis: a.to });
  return zuDaten(p);
}
function renderRgba(d, frame = 0, zoom = 1) {
  const p = open(d), k = frameIdx(p, frame), z = Math.max(1, Math.min(32, Math.floor(zoom)));
  if (p.breite * z > 4096 || p.hoehe * z > 4096) throw new Error("zoomed image would exceed 4096 px");
  const src = zusammensetzen(p, k), w = p.breite * z, h = p.hoehe * z, out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (Math.floor(y / z) * p.breite + Math.floor(x / z)) * 4, o = (y * w + x) * 4;
    out[o] = src[s];
    out[o + 1] = src[s + 1];
    out[o + 2] = src[s + 2];
    out[o + 3] = src[s + 3];
  }
  return { width: w, height: h, rgba: out };
}
function renderGif(d, zoom = 1) {
  return gif(open(d), Math.max(1, Math.min(16, Math.floor(zoom))));
}
function sheetLayout(d, columns) {
  return spriteSheet(open(d), columns);
}
function sheetRgba(d, columns, zoom = 1) {
  const p = open(d), lay = spriteSheet(p, columns), z = Math.max(1, Math.min(16, Math.floor(zoom)));
  const w = lay.breite * z, h = lay.hoehe * z, out = new Uint8Array(w * h * 4);
  lay.bilder.forEach((b, k) => {
    const f = renderRgba(d, k, z);
    for (let y = 0; y < f.height; y++) out.set(f.rgba.subarray(y * f.width * 4, (y + 1) * f.width * 4), ((b.y * z + y) * w + b.x * z) * 4);
  });
  return { width: w, height: h, rgba: out, layout: lay };
}
var colorToRgb = hexZuRgb;
export {
  MAX_BILDER,
  MAX_EBENEN,
  MAX_FARBEN,
  MAX_SEITE,
  PALETTEN,
  addFrame,
  addLayer,
  addTag,
  colorToRgb,
  createProject,
  drawLine,
  fillRect,
  renderGif,
  renderRgba,
  setPixels,
  sheetLayout,
  sheetRgba,
  summarize
};
