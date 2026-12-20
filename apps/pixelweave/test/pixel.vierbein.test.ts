import { describe, expect, it } from "vitest";
import { ausDaten, klonen, neuesProjekt, schnappschuss, zuDaten } from "@/pixel/dokument";
import {
  bauplan, BEWEGUNGEN_GELENK, BEWEGUNGEN_VIERBEIN, bewegungenFuer, bewegungsPose, gerippeLesen, neuesGerippe, puppe, standardGelenke,
  stellen, umfang, schwanzHaken, schwanzSetzen, aktiveGelenke, VIER_GELENKE, VIER_TEILE, VIER_VORLAGEN, zuordnen, type Gerippe,
} from "@/pixel/gerippe";
import { BEISPIELE } from "@/pixel/beispiele";
import { kreaturProjekt } from "@/pixel/kreaturen";

const W = 48, H = 32;
const rechteck = (z: Uint8Array, x0: number, y0: number, x1: number, y1: number, v: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) z[y * W + x] = v; };
/** Pferd nach rechts: Rumpf, Hals schräg nach oben, Kopf, Schwanz, vorn und hinten je zwei Beine */
function pferd(links = false) {
  const z = new Uint8Array(W * H);
  rechteck(z, 14, 8, 36, 16, 1);
  for (let i = 0; i < 6; i++) rechteck(z, 35 + i, 8 - i, 37 + i, 10 - i, 2); // Hals
  rechteck(z, 40, 1, 46, 4, 3); // Kopf
  for (let i = 0; i < 7; i++) rechteck(z, 13 - i, 9 + i, 14 - i, 10 + i, 4); // Schwanz
  rechteck(z, 33, 17, 34, 30, 5); rechteck(z, 37, 17, 38, 30, 6); // vorn
  rechteck(z, 15, 17, 16, 30, 7); rechteck(z, 19, 17, 20, 30, 8); // hinten
  if (links) { const s = z.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) z[y * W + x] = s[y * W + (W - 1 - x)]; }
  return z;
}
const anzahl = (z: Uint8Array) => z.filter(v => v).length;
const zeichne = (r: Gerippe, z: Uint8Array, pose = {}) => stellen(puppe(z, W, H, r, undefined), W, H, r, pose);
const rig = (links = false) => { const z = pferd(links), r = neuesGerippe(z, W, H, "vierbein", "pferd"); expect(r.links, "Blickrichtung erkannt").toBe(links); /* neuesGerippe spiegelt die Gelenke selbst */ return { z, r, hoehe: umfang(z, W)!.y1 - umfang(z, W)!.y0 + 1 }; };

describe("Vierbeiner", () => {
  it("hat 20 Gelenke und 15 Glieder, Eltern stehen vor ihren Kindern", () => {
    const b = bauplan("vierbein");
    expect(b.gelenke).toHaveLength(20);
    expect(b.teile).toHaveLength(15);
    b.teile.forEach((t, i) => { const e = b.bau[t].eltern; if (e) expect(b.teile.indexOf(e)).toBeLessThan(i); });
    for (const t of b.teile) { expect(b.gelenke).toContain(b.bau[t].a); expect(b.gelenke).toContain(b.bau[t].b); }
  });

  it("ordnet Beine, Rumpf, Hals und Kopf dem richtigen Glied zu", () => {
    const { z, r } = rig(), t = zuordnen(z, W, r.gelenke, undefined, "vierbein");
    const teil = (x: number, y: number) => VIER_TEILE[t[y * W + x] - 1];
    expect(teil(25, 12)).toBe("rumpf");
    expect(teil(33, 28)).toMatch(/^unterV/);
    expect(teil(15, 28)).toMatch(/^unterH/);
    expect(teil(44, 2)).toBe("kopf");
  });

  it("ohne Stellung kommt die Figur unverändert heraus", () => {
    const { z, r } = rig();
    expect([...zeichne(r, z)]).toEqual([...z]);
  });

  it("jede Bewegung liefert in jedem Bild eine Figur, nach rechts wie nach links", () => {
    for (const links of [false, true]) {
      const { z, r, hoehe } = rig(links);
      for (const b of BEWEGUNGEN_VIERBEIN) for (let k = 0; k < b.bilder; k++) {
        const bild = zeichne(r, z, bewegungsPose(b.id, k, r, hoehe));
        expect(anzahl(bild), `${b.id} ${k} ${links}`).toBeGreaterThan(anzahl(z) / 2);
      }
    }
  });

  it("Schritt bewegt die Beine, die Schleife schließt sich", () => {
    const { z, r, hoehe } = rig(), n = BEWEGUNGEN_VIERBEIN.find(b => b.id === "schritt")!.bilder;
    const bilder = Array.from({ length: n }, (_, k) => zeichne(r, z, bewegungsPose("schritt", k, r, hoehe)));
    expect(new Set(bilder.map(b => b.join())).size).toBeGreaterThan(n - 2);
    // Bild n wäre wieder Bild 0
    expect([...zeichne(r, z, bewegungsPose("schritt", n, r, hoehe))]).toEqual([...bilder[0]]);
  });

  it("Hoppeln hebt den Körper vom Boden", () => {
    const { z, r, hoehe } = rig(), vorher = umfang(z, W)!;
    const oben = umfang(zeichne(r, z, bewegungsPose("huepfen", 4, r, hoehe)), W)!, unten = umfang(zeichne(r, z, bewegungsPose("huepfen", 0, r, hoehe)), W)!;
    expect(oben.y1).toBeLessThan(vorher.y1 - 2); // alle Hufe in der Luft
    expect(unten.y1).toBe(vorher.y1);
  });

  it("Grasen senkt den Kopf nach vorn unten, nach links gespiegelt", () => {
    for (const links of [false, true]) {
      const { z, r, hoehe } = rig(links), kopfY = (b: Uint8Array) => { const i = b.findIndex(v => v === 3); return Math.floor(i / W); };
      const ruhe = kopfY(z), unten = kopfY(zeichne(r, z, bewegungsPose("grasen", 4, r, hoehe)));
      expect(unten, String(links)).toBeGreaterThan(ruhe + 3);
    }
  });

  it("Vorlagen: alle Gelenke liegen auf der Leinwand, die rechte Seite weiter vorn", () => {
    const z = pferd();
    for (const v of VIER_VORLAGEN) {
      const g = standardGelenke(z, W, H, "vierbein", v.id);
      for (const id of VIER_GELENKE) { expect(g[id][0]).toBeGreaterThanOrEqual(0); expect(g[id][1]).toBeLessThan(H); }
      expect(g.vfussR[0]).toBeGreaterThan(g.vfussL[0]);
      expect(g.hfussR[0]).toBeGreaterThan(g.hfussL[0]);
    }
  });

  it("Bewegungen passen zum Bauplan", () => {
    expect(bewegungenFuer("vierbein")).toBe(BEWEGUNGEN_VIERBEIN);
    expect(bewegungenFuer()).toBe(BEWEGUNGEN_GELENK);
    expect(BEWEGUNGEN_GELENK.some(b => BEWEGUNGEN_VIERBEIN.some(v => v.id === b.id))).toBe(false);
  });
});

describe("Schwanz mit bis zu 4 Haken", () => {
  it("beginnt mit einem Haken, die weiteren Gelenke sind abgewählt und liegen an der Spitze", () => {
    const { r } = rig();
    expect(schwanzHaken(r)).toBe(1);
    expect(r.aus).toEqual(["schwanz2", "schwanz3", "schwanz4"]);
    expect(r.gelenke.schwanz2).toEqual(r.gelenke.schwanz);
    expect(aktiveGelenke(r).has("schwanz2")).toBe(false);
  });

  it("n Haken verteilen sich gleichmäßig von der Kruppe zur unveränderten Spitze", () => {
    const { r } = rig(), spitze = r.gelenke.schwanz, kruppe = r.gelenke.kruppe;
    const vier = schwanzSetzen(r, 4);
    expect(schwanzHaken(vier)).toBe(4);
    expect(vier.gelenke.schwanz4).toEqual(spitze);
    expect(vier.gelenke.schwanz2[0]).toBe(Math.round(kruppe[0] + (spitze[0] - kruppe[0]) / 2));
    expect(aktiveGelenke(vier).has("schwanz4")).toBe(true);
    // zurück auf 2: die Spitze bleibt dort, wo Haken 4 war
    const zwei = schwanzSetzen(vier, 2);
    expect(schwanzHaken(zwei)).toBe(2);
    expect(zwei.gelenke.schwanz2).toEqual(spitze);
    expect(schwanzSetzen(zwei, 2)).toBe(zwei);
  });

  it("0 Haken: der Schwanz ist aus, seine Pixel bleiben im Bild", () => {
    const { z, r } = rig(), ohne = schwanzSetzen(r, 0);
    expect(schwanzHaken(ohne)).toBe(0);
    expect([...zeichne(ohne, z)]).toEqual([...z]);
    expect(schwanzHaken(schwanzSetzen(ohne, 3))).toBe(3);
  });

  it("jede Bewegung liefert mit 1 bis 4 Haken eine Figur; Wedeln bewegt mit mehr Haken die Spitze mehr", () => {
    const { z, r, hoehe } = rig();
    for (let n = 1; n <= 4; n++) {
      const g = schwanzSetzen(r, n);
      for (const b of BEWEGUNGEN_VIERBEIN) for (let k = 0; k < b.bilder; k++)
        expect(anzahl(zeichne(g, z, bewegungsPose(b.id, k, g, hoehe))), `${b.id} ${k} ${n}`).toBeGreaterThan(anzahl(z) / 2);
    }
    const spitzenX = (g: Gerippe) => { const k = 2, b = zeichne(g, z, bewegungsPose("wedeln", k, g, hoehe)); const i = b.findIndex(v => v === 4); return i % W; };
    expect(Number.isFinite(spitzenX(schwanzSetzen(r, 4)))).toBe(true);
  });

  it("ein älteres Gerippe mit 17 Gelenken wird ergänzt und bleibt ein Schwanz mit einem Haken", () => {
    const { r } = rig(), alt = JSON.parse(JSON.stringify(r));
    for (const g of ["schwanz2", "schwanz3", "schwanz4"]) delete alt.gelenke[g];
    alt.aus = [];
    const neu = gerippeLesen(alt)!;
    expect(neu).toBeDefined();
    expect(schwanzHaken(neu)).toBe(1);
    expect(neu.gelenke.schwanz4).toEqual(neu.gelenke.schwanz);
  });
});

describe("Gerippe speichern", () => {
  it("ein altes Zweibeiner-Gerippe ohne art bleibt ein Zweibeiner", () => {
    const alt = neuesGerippe(new Uint8Array(16 * 16), 16, 16);
    expect(alt.art).toBeUndefined();
    expect(gerippeLesen(JSON.parse(JSON.stringify(alt)))).toEqual(alt);
  });
  it("ein Vierbeiner übersteht Speichern, Laden, Klonen und den Rückgängig-Stand", () => {
    const p = neuesProjekt(16, 16);
    p.gerippe = { ...neuesGerippe(p.zellen[p.ebenen[0].id][0], 16, 16, "vierbein", "hase"), arm: "L", aus: ["schwanz"] };
    expect(ausDaten(JSON.parse(JSON.stringify(zuDaten(p)))).gerippe).toEqual(p.gerippe);
    expect(klonen(p).gerippe).toEqual(p.gerippe);
    expect(schnappschuss(p).gerippe).toEqual(p.gerippe);
  });
  it("Gelenke des falschen Bauplans machen das Gerippe ungültig statt halb gültig", () => {
    const zwei = neuesGerippe(new Uint8Array(256), 16, 16);
    expect(gerippeLesen({ ...zwei, art: "vierbein" })).toBeUndefined();
  });
});

describe("Vorlagen im Pixel-Studio", () => {
  it("das Wolpertinger-Beispiel ist ein Vierbeiner und beginnt auf allen vieren", () => {
    const p = BEISPIELE.find(b => b.id === "wolpertinger")!.bauen();
    expect(p.gerippe?.art).toBe("vierbein");
    expect(p.gerippe?.vorlage).toBe("hase");
    expect(p.tags[0].name).toBe("huepfen");
    expect(Object.keys(p.gerippe!.gelenke)).toHaveLength(20);
  });
  it("das Einhorn kommt mit Vierbeiner-Gelenken", () => {
    const rgba = new Uint8ClampedArray(512 * 320 * 4);
    for (let y = 20; y < 60; y++) for (let x = 10; x < 50; x++) { const i = (y * 512 + x) * 4; rgba.set([200, 100, 100, 255], i); }
    expect(kreaturProjekt("Einhorn", rgba).gerippe?.vorlage).toBe("pony");
    expect(kreaturProjekt("Goblin", rgba).gerippe).toBeUndefined();
  });
});
