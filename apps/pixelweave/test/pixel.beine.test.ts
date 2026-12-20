import { describe, it, expect } from "vitest";
import { neuesGerippe, schautNachLinks, standardGelenke } from "@/pixel/gerippe";

/** erfundenes Tier von der Seite, schaut nach rechts: Rumpf, vier Beine à 3 px, Hals und Kopf oben vorn */
function tier(links: boolean) {
  const w = 48, h = 34, z = new Uint8Array(w * h);
  const s = (x: number, y: number) => { if (x >= 0 && x < w && y >= 0 && y < h) z[y * w + (links ? w - 1 - x : x)] = 1; };
  for (let y = 12; y <= 18; y++) for (let x = 9; x <= 35; x++) s(x, y);
  for (const x0 of [10, 16, 29, 34]) for (let y = 19; y <= 31; y++) for (let x = x0; x <= x0 + 2; x++) s(x, y);
  for (let i = 0; i <= 6; i++) for (let d = 0; d < 4; d++) s(31 + i, 11 - i + d); // Hals
  for (let y = 2; y <= 6; y++) for (let x = 36; x <= 44; x++) s(x, y); // Kopf
  return { z, w, h };
}

describe("Vierbeiner: Beine aus dem Umriss", () => {
  for (const links of [false, true]) {
    it(`Beine sitzen in den Beinen (schaut nach ${links ? "links" : "rechts"})`, () => {
      const { z, w, h } = tier(links);
      expect(schautNachLinks(z, w)).toBe(links);
      const g = neuesGerippe(z, w, h, "vierbein", "pferd").gelenke;
      const xs = (ids: string[]) => ids.map(i => g[i][0]);
      const inBein = (x: number) => [[10, 12], [16, 18], [29, 31], [34, 36]].some(([a, b]) => { const [p, q] = links ? [w - 1 - b, w - 1 - a] : [a, b]; return x >= p && x <= q; });
      for (const id of ["huefteL", "huefteR", "sprungL", "sprungR", "hfussL", "hfussR", "bugL", "bugR", "vknieL", "vknieR", "vfussL", "vfussR"]) {
        expect(inBein(g[id][0]), id).toBe(true);
        expect(g[id][1], id).toBeGreaterThanOrEqual(12);
        expect(g[id][1], id).toBeLessThanOrEqual(31);
      }
      expect(new Set(xs(["huefteL", "huefteR", "bugL", "bugR"])).size).toBe(4);
      expect(g.hfussL[1]).toBe(31);
      expect(g.vfussR[1]).toBe(31);
      expect(g.huefteL[1]).toBeLessThan(g.sprungL[1]);
      expect(g.sprungL[1]).toBeLessThan(g.hfussL[1]);
    });
  }
  it("ohne erkennbare Beine bleibt die Vorlage", () => {
    const w = 20, h = 20, z = new Uint8Array(w * h).fill(1);
    expect(() => standardGelenke(z, w, h, "vierbein", "pferd")).not.toThrow();
  });
});

import { bewegungsPose, puppe, stellen } from "@/pixel/gerippe";
function teile(z: Uint8Array, w: number, h: number) {
  const seen = new Uint8Array(z.length); let n = 0;
  for (let i = 0; i < z.length; i++) if (z[i] && !seen[i]) {
    n++; const st = [i]; seen[i] = 1;
    while (st.length) { const c = st.pop()!, x = c % w, y = (c - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const a = x + dx, b = y + dy; if (a >= 0 && a < w && b >= 0 && b < h && z[b * w + a] && !seen[b * w + a]) { seen[b * w + a] = 1; st.push(b * w + a); } } }
  }
  return n;
}
describe("Vierbeiner: Beine bleiben beim Gehen ganz", () => {
  for (const links of [false, true]) it(`Gang, schaut nach ${links ? "links" : "rechts"}`, () => {
    const { z, w, h } = tier(links), r = neuesGerippe(z, w, h, "vierbein", "pferd"), p = puppe(z, w, h, r, undefined);
    for (const b of ["schritt", "trab", "galopp"] as const) for (let k = 0; k < 8; k++) {
      const out = stellen(p, w, h, r, bewegungsPose(b, k, r, 4));
      expect(teile(out, w, h), `${b} Bild ${k}`).toBeLessThanOrEqual(2);
    }
  });
});
