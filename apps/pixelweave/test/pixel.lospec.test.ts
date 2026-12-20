import { describe, expect, it } from "vitest";
import { lospecFarben, lospecKennung } from "@/ui/LospecFenster";
import { LOSPEC_PALETTEN } from "@/pixel/lospecPaletten";

describe("Lospec", () => {
  it("Name oder Link → Kennung", () => {
    expect(lospecKennung(" Endesga 32 ")).toBe("endesga-32");
    expect(lospecKennung("PICO-8")).toBe("pico-8");
    expect(lospecKennung("https://lospec.com/palette-list/sweetie-16")).toBe("sweetie-16");
    expect(lospecKennung("../../x")).toBe("x");
  });
  it("nur echte Hex-Farben aus der Antwort", () => {
    expect(lospecFarben({ name: "Test", colors: ["1A1C2C", "zzz", 5, "ffcd75"] })).toEqual({ name: "Test", farben: ["#1a1c2c", "#ffcd75"] });
    expect(lospecFarben({ colors: [] })).toBeNull();
    expect(lospecFarben(null)).toBeNull();
  });
  it("eingebaute Paletten: eindeutige Kennungen, nur Hex-Farben", () => {
    expect(new Set(LOSPEC_PALETTEN.map(p => p.id)).size).toBe(LOSPEC_PALETTEN.length);
    for (const p of LOSPEC_PALETTEN) {
      expect(lospecKennung(p.id)).toBe(p.id);
      expect(p.farben.length).toBeGreaterThan(1);
      expect(p.farben.every(c => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
    }
  });
});
