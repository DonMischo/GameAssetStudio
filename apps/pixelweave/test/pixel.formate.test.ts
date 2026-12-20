import { describe, expect, it } from "vitest";
import { FORMAT_GRUPPEN, mitVerhaeltnis, verhaeltnis } from "@/pixel/formate";
import { ausDaten, MAX_SEITE, neuesProjekt, zuDaten } from "@/pixel/dokument";

describe("Leinwand-Formate", () => {
  it("Verhältnis wird gekürzt", () => {
    expect(verhaeltnis(320, 180)).toBe("16:9");
    expect(verhaeltnis(160, 144)).toBe("10:9");
    expect(verhaeltnis(32, 32)).toBe("1:1");
  });
  it("frei: nur auf 1 … max begrenzt", () => {
    expect(mitVerhaeltnis(0, 900, "w", null, 512)).toEqual([1, 512]);
  });
  it("festes Verhältnis zieht die andere Seite mit", () => {
    expect(mitVerhaeltnis(320, 10, "w", 16 / 9, 512)).toEqual([320, 180]);
    expect(mitVerhaeltnis(10, 240, "h", 4 / 3, 512)).toEqual([320, 240]);
  });
  it("festes Verhältnis bleibt auch an der Grenze erhalten", () => {
    const [w, h] = mitVerhaeltnis(10, 512, "h", 16 / 9, 512);
    expect(w).toBeLessThanOrEqual(512);
    expect(verhaeltnis(w, h)).toBe("16:9");
  });
  it("alle Vorschläge passen in die Grenze", () => {
    for (const g of FORMAT_GRUPPEN) for (const f of g.formate) expect(Math.max(f.w, f.h)).toBeLessThanOrEqual(MAX_SEITE);
  });
  it("512×512 übersteht Speichern und Laden", () => {
    const p = ausDaten(zuDaten(neuesProjekt(512, 288, ["#000000"])));
    expect([p.breite, p.hoehe]).toEqual([512, 288]);
  });
});
