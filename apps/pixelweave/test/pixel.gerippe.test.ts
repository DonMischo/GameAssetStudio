import { ausDaten, klonen, neuesProjekt, schnappschuss, zuDaten } from "@/pixel/dokument";
import { describe, expect, it } from "vitest";
import { aktiveGelenke, BEWEGUNGEN_GELENK, bewegungsPose, neuesGerippe, puppe, stellen, umfang, zuordnen, TEILE, type Gerippe } from "@/pixel/gerippe";
import { linie } from "@/pixel/werkzeuge";

const W = 32, H = 32;
/** Strichfigur: Arme schräg nach unten, je Glied eine eigene Farbe links/rechts */
function figur() {
  const z = new Uint8Array(W * H);
  const strich = (a: [number, number], b: [number, number], v: number) => { for (const [x, y] of linie(a[0], a[1], b[0], b[1])) z[y * W + x] = v; };
  strich([16, 4], [16, 9], 1); strich([16, 10], [16, 19], 2);
  strich([14, 12], [8, 18], 3); strich([18, 12], [24, 18], 4);
  strich([15, 20], [13, 29], 3); strich([17, 20], [19, 29], 4);
  const r: Gerippe = { ...neuesGerippe(z, W, H), gelenke: {
    kopf: [16, 4], hals: [16, 10], becken: [16, 19],
    schulterL: [14, 12], ellbogenL: [11, 15], handL: [8, 18], schulterR: [18, 12], ellbogenR: [21, 15], handR: [24, 18],
    huefteL: [15, 20], knieL: [14, 24], fussL: [13, 29], huefteR: [17, 20], knieR: [18, 24], fussR: [19, 29],
  } };
  return { z, r };
}
const anzahl = (z: Uint8Array) => z.filter(v => v).length;
const zeichne = (r: Gerippe, z: Uint8Array, pose = {}) => stellen(puppe(z, W, H, r, undefined), W, H, r, pose);

describe("Gelenke", () => {
  it("ordnet Arme und Beine dem nächsten Glied zu", () => {
    const { z, r } = figur(), t = zuordnen(z, W, r.gelenke);
    const teil = (x: number, y: number) => TEILE[t[y * W + x] - 1];
    expect(teil(9, 17)).toBe("unterarmL");
    expect(teil(23, 17)).toBe("unterarmR");
    expect(teil(13, 28)).toBe("unterschenkelL");
    expect(teil(16, 15)).toBe("rumpf");
  });
  it("ohne Stellung kommt die Figur unverändert heraus", () => {
    const { z, r } = figur();
    expect([...zeichne(r, z)]).toEqual([...z]);
  });
  it("Winken hebt den rechten Arm über die Schulter, der linke bleibt", () => {
    const { z, r } = figur(), bild = zeichne(r, z, bewegungsPose("winken", 0, r, 26));
    const oben = [...bild].flatMap((v, i) => (v === 4 && Math.floor(i / W) < 10 ? [i] : []));
    expect(oben.length).toBeGreaterThan(0);
    expect(bild[18 * W + 8]).toBe(3);
  });
  it("Hinlegen macht aus hoch breit und bleibt auf dem Boden", () => {
    const { z, r } = figur(), k = umfang(zeichne(r, z, bewegungsPose("hinlegen", 5, r, 26)), W)!;
    expect(k.x1 - k.x0).toBeGreaterThan(k.y1 - k.y0);
    expect(k.y1).toBe(29);
  });
  it("jede Bewegung liefert in jedem Bild eine Figur", () => {
    for (const ansicht of ["vorn", "seite"] as const) {
      const { z, r } = figur();
      r.ansicht = ansicht;
      for (const b of BEWEGUNGEN_GELENK) for (let k = 0; k < b.bilder; k++) expect(anzahl(zeichne(r, z, bewegungsPose(b.id, k, r, 26)))).toBeGreaterThan(anzahl(z) / 2);
    }
  });
  it("Übernehmen spiegelt ein Glied auf die andere Seite", () => {
    const { z, r } = figur();
    expect(zeichne({ ...r, arm: "L" }, z)[18 * W + 24]).toBe(3);
  });
  it("ein abgewähltes Glied verliert seine Gelenke, seine Pixel bleiben im Bild", () => {
    const { z, r } = figur(), arm = ["oberarmL", "unterarmL", "handL"];
    const ohne = { ...r, aus: arm };
    expect([...zeichne(ohne, z)]).toEqual([...z]); // nichts geht verloren
    expect(TEILE.filter((_, n) => zuordnen(z, W, r.gelenke, undefined, undefined, arm).includes(n + 1))).not.toContain("unterarmL");
    const g = aktiveGelenke(ohne);
    for (const j of ["schulterL", "ellbogenL", "handL"]) expect(g.has(j)).toBe(false);
    for (const j of ["schulterR", "hals", "becken", "huefteL", "kopf"]) expect(g.has(j)).toBe(true);
  });
  it("schwebende Figur: Beine ab, Arme winken, das Kleid unten bleibt stehen", () => {
    const { z, r } = figur();
    const ohneBeine = { ...r, aus: ["oberschenkelL", "unterschenkelL", "oberschenkelR", "unterschenkelR"] };
    const bild = zeichne(ohneBeine, z, bewegungsPose("winken", 0, ohneBeine, 26));
    for (const [x, y] of [[13, 28], [19, 28], [15, 21]]) expect(bild[y * W + x], `${x},${y}`).toBeGreaterThan(0);
    // fast alles ist noch da (nur das Stück, das der Arm vorher bedeckt hat, ist mitgewandert)
    expect(anzahl(bild)).toBeGreaterThan(anzahl(z) * 0.8);
  });
  it("sind alle Glieder abgewählt, zählt die Wahl nicht", () => {
    const { z, r } = figur();
    expect([...zeichne({ ...r, aus: [...TEILE] }, z)]).toEqual([...z]);
  });
  it("ein gebeugter Ellbogen bleibt ohne Kerbe", () => {
    // waagrechter, 5 Pixel dicker Arm nach rechts; der Unterarm klappt nach oben
    const z = new Uint8Array(W * H);
    for (let y = 14; y <= 18; y++) for (let x = 4; x <= 27; x++) z[y * W + x] = 1;
    const r = neuesGerippe(z, W, H);
    r.gelenke = { ...r.gelenke, schulterR: [6, 16], ellbogenR: [16, 16], handR: [25, 16] };
    const manuell = z.map((v, i) => (!v ? 0 : TEILE.indexOf(i % W < 16 ? "oberarmR" : i % W <= 25 ? "unterarmR" : "handR") + 1));
    const bild = stellen(puppe(z, W, H, r, manuell), W, H, r, { richtung: { unterarmR: 180 } });
    // außen am Knick (rechts unten vom Ellbogen) ist es rund gefüllt
    expect(bild[17 * W + 17]).toBe(1);
    expect(bild[8 * W + 16]).toBe(1);
  });
  it("wird mit dem Projekt gespeichert", () => {
    const p = neuesProjekt(W, H);
    p.gerippe = { ...figur().r, arm: "R", aus: ["kopf"] };
    expect(ausDaten(zuDaten(p)).gerippe).toEqual(p.gerippe);
  });
});

describe("Gerippe im Projekt", () => {
  it("übersteht Speichern, Laden und den Rückgängig-Stand", () => {
    const p = neuesProjekt(16, 16);
    p.gerippe = { ...neuesGerippe(p.zellen[p.ebenen[0].id][0], 16, 16), arm: "R", aus: ["kopf"] };
    expect(ausDaten(JSON.parse(JSON.stringify(zuDaten(p)))).gerippe).toEqual(p.gerippe);
    expect(klonen(p).gerippe).toEqual(p.gerippe);
    expect(schnappschuss(p).gerippe).toEqual(p.gerippe);
  });
});

