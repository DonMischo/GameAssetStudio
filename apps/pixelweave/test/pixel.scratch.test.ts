import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { folgeSkript, kostuemNamen, sprite3 } from "@/pixel/scratch";
import { md5 } from "@/shared/md5";

describe("Scratch-Export", () => {
  it("Kostümnamen aus Tags, sonst »Bild n«, immer eindeutig", () => {
    expect(kostuemNamen(5, [{ name: "laufen", von: 1, bis: 2 }])).toEqual(["Bild 1", "laufen1", "laufen2", "Bild 4", "Bild 5"]);
    expect(new Set(kostuemNamen(4, [{ name: "a", von: 0, bis: 1 }, { name: "a", von: 2, bis: 3 }])).size).toBe(4);
  });

  it(".sprite3 enthält sprite.json und die Kostüme unter ihrer MD5-Summe", () => {
    const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const zip = unzipSync(sprite3("Drache", [{ name: "Bild 1", png, mitteX: 16, mitteY: 30 }], folgeSkript("Drache")));
    const id = md5(png);
    expect(zip[`${id}.png`]).toEqual(png);
    const s = JSON.parse(strFromU8(zip["sprite.json"]));
    expect(s).toMatchObject({ isStage: false, name: "Drache", rotationStyle: "left-right" });
    expect(s.costumes[0]).toMatchObject({ assetId: id, md5ext: `${id}.png`, bitmapResolution: 2, rotationCenterX: 16, rotationCenterY: 30 });
  });

  it("Folge-Skript: jeder Block zeigt auf vorhandene Blöcke, Menüs nennen die Figur", () => {
    const b = folgeSkript("Drache") as Record<string, { parent: string | null; next: string | null; inputs: Record<string, unknown[]>; fields: Record<string, unknown[]>; topLevel: boolean; opcode: string }>;
    expect(Object.values(b).filter(x => x.topLevel).map(x => x.opcode)).toEqual(["event_whenflagclicked"]);
    for (const [id, x] of Object.entries(b)) {
      if (x.parent) expect(b[x.parent], id).toBeDefined();
      if (x.next) expect(b[x.next].parent).toBe(id);
      for (const e of Object.values(x.inputs)) for (const r of e.slice(1)) if (typeof r === "string") expect(b[r].parent).toBe(id);
    }
    const menues = Object.values(b).filter(x => x.opcode.endsWith("_menu"));
    expect(menues).toHaveLength(4);
    expect(menues.every(m => Object.values(m.fields)[0][0] === "Drache")).toBe(true);
    expect(Object.values(b).filter(x => x.opcode === "sensing_of").map(x => x.fields.PROPERTY[0])).toEqual(["direction", "size", "costume #"]);
  });
});
