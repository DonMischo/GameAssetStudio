import { describe, expect, it } from "vitest";
import { aufGewaehlteBilder } from "@/pixel/befehle";
import { neuesProjekt } from "@/pixel/dokument";
import { spiegelnH } from "@/pixel/werkzeuge";

function projekt() {
  const p = neuesProjekt(4, 2), id = p.ebenen[0].id;
  for (let k = 1; k < 4; k++) { p.bilder.push({ dauer: 100 }); p.zellen[id].push(new Uint8Array(8)); }
  p.zellen[id].forEach(z => { z[0] = 1; });
  return { p, id };
}

describe("Bild-Menü: gewählte Bilder", () => {
  it("wirkt auf alle gewählten Bilder und lässt die anderen stehen", () => {
    const { p, id } = projekt();
    aufGewaehlteBilder(p, id, 1, 2, 1, z => spiegelnH(z, 4, 2));
    expect(p.zellen[id].map(z => z[0])).toEqual([1, 0, 0, 1]);
    expect(p.zellen[id].map(z => z[3])).toEqual([0, 1, 1, 0]);
  });
  it("mit einem gewählten Bild wirkt es nur auf dieses", () => {
    const { p, id } = projekt();
    aufGewaehlteBilder(p, id, 2, 2, 2, z => spiegelnH(z, 4, 2));
    expect(p.zellen[id].map(z => z[0])).toEqual([1, 1, 0, 1]);
  });
});
