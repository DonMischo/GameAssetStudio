import { describe, it, expect } from "vitest";
import { neuesProjekt, zuDaten } from "@/pixel/dokument";
import { projektDateiLesen, projektZuText } from "@/shared/store";

const p = () => { const q = neuesProjekt(4, 4); q.zellen[q.ebenen[0].id][0][5] = 3; q.tags = [{ name: "walk", von: 0, bis: 0 }]; return zuDaten(q); };

describe("project files", () => {
  it("reads back what »Project file (.json)« exports", () => {
    const d = p();
    expect(projektDateiLesen(JSON.stringify(d))).toEqual({ daten: d, name: undefined });
  });
  it("reads a .pixelweave file from the projects folder, with its name", () => {
    const d = p();
    expect(projektDateiLesen(projektZuText({ id: 7, name: "Held", vorschau: null, aktualisiert_am: null, daten: d }))).toEqual({ daten: d, name: "Held" });
  });
  it("refuses other files and repairs damaged ones", () => {
    for (const t of ["", "kein json", "null", "[]", "{}", '{"breite":4}', '{"format":"pixelweave"}', '{"breite":4,"hoehe":4,"palette":"rot","ebenen":[],"bilder":[],"zellen":{}}']) expect(projektDateiLesen(t), t).toBeNull();
    const huge = { ...p(), breite: 99999 };
    expect(projektDateiLesen(JSON.stringify(huge))!.daten.breite).toBeLessThanOrEqual(512);
  });
});
