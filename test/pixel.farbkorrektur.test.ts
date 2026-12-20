import { describe, expect, it } from "vitest";
import { istNeutral, korrigiere, NEUTRAL } from "@/pixel/farbkorrektur";

const k = (o: Partial<typeof NEUTRAL>) => ({ ...NEUTRAL, ...o });

describe("Farbkorrektur", () => {
  it("neutral lässt jede Farbe, wie sie ist", () => {
    for (const c of ["#000000", "#ffffff", "#3b5dc9", "#a7f070"]) expect(korrigiere(c, NEUTRAL)).toBe(c);
    expect(istNeutral(NEUTRAL)).toBe(true);
    expect(istNeutral(k({ gamma: 1.2 }))).toBe(false);
  });
  it("Helligkeit und Farbbalance addieren und kappen", () => {
    expect(korrigiere("#102030", k({ helligkeit: 16 }))).toBe("#203040");
    expect(korrigiere("#f0f0f0", k({ rot: 100, blau: -255 }))).toBe("#fff000");
  });
  it("Kontrast −100 macht alles mittelgrau, Gamma hellt Mitteltöne auf", () => {
    expect(korrigiere("#ff0010", k({ kontrast: -100 }))).toBe("#808080");
    expect(parseInt(korrigiere("#808080", k({ gamma: 2 })).slice(1, 3), 16)).toBeGreaterThan(0xb0);
    expect(korrigiere("#000000", k({ gamma: 2 }))).toBe("#000000");
  });
  it("Sättigung −100 und Graustufen machen grau, Farbton dreht", () => {
    const g = korrigiere("#ff0000", k({ saettigung: -100 }));
    expect(g.slice(1, 3)).toBe(g.slice(3, 5));
    expect(korrigiere("#ff0000", k({ graustufen: true }))).toBe("#4c4c4c");
    expect(korrigiere("#ff0000", k({ farbton: 120 }))).toBe("#00ff00");
  });
  it("Negativ kehrt um", () => {
    expect(korrigiere("#102030", k({ negativ: true }))).toBe("#efdfcf");
  });
});
