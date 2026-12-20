import { describe, expect, it } from "vitest";
import { bewegungsPose, neuesGerippe, puppe, schautNachLinks, stellen, umfang } from "@/pixel/gerippe";

/** Silhouette des ersten Bilds der Kreatur »Einhorn« (Pony-Vorlage), Zeilen 16 bis 61 eines 64 × 64-Bilds: kurze Beine, die am Huf zusammenstoßen */
const EINHORN = [
  "................................................##.",
  "...............................................####",
  "..............................................#####",
  ".....................................######..######",
  ".....................................######.######.",
  "..............................####################.",
  ".............................####################..",
  "............................####################...",
  "..........................######################...",
  ".........................#######################...",
  "........................###########################",
  "........................###########################",
  ".......................############################",
  ".......................############################",
  ".......................##########################..",
  "....................############################...",
  "....................###########################....",
  "....................############################...",
  ".....................############################..",
  "......................###########################..",
  ".........#####.........##########################..",
  "........########......###########################..",
  ".......#########....#############################..",
  "......###########...############################...",
  ".....#############..############################...",
  "....##########################################.....",
  "...####################################............",
  "...####################################............",
  "...####################################............",
  "...####################################............",
  "...####################################............",
  "#..####################################............",
  "##.####################################............",
  "######################################.............",
  "##############.######################..............",
  "##############.######################..............",
  ".###########..########################.............",
  "..##########.##########################............",
  "..##########.#############.############............",
  "..########...#############.############............",
  "....#####....#############.############............",
  ".............###########################...........",
  ".............###########################...........",
  ".............#######.#####.#############...........",
  ".............#######.#####.#############...........",
  "..............######.......######.######...........",
];

const S = 64;
function einhorn(links: boolean) {
  const z = new Uint8Array(S * S);
  EINHORN.forEach((zeile, j) => [...zeile].forEach((c, x) => { if (c === "#") z[(16 + j) * S + (links ? 50 - x : x)] = 1; }));
  return z;
}
function teile(z: Uint8Array) {
  const seen = new Uint8Array(z.length); let n = 0;
  for (let i = 0; i < z.length; i++) if (z[i] && !seen[i]) {
    n++; const st = [i]; seen[i] = 1;
    while (st.length) {
      const c = st.pop()!, x = c % S, y = (c - x) / S;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const a = x + dx, b = y + dy;
        if (a >= 0 && a < S && b >= 0 && b < S && z[b * S + a] && !seen[b * S + a]) { seen[b * S + a] = 1; st.push(b * S + a); }
      }
    }
  }
  return n;
}
const anzahl = (z: Uint8Array) => z.filter(v => v).length;

describe("Einhorn (Pony-Vorlage): Beine aus dem Umriss", () => {
  for (const links of [false, true]) {
    const lage = (x: number) => (links ? 50 - x : x);
    it(`Gelenke sitzen in den vier Beinen (schaut nach ${links ? "links" : "rechts"})`, () => {
      const z = einhorn(links);
      expect(schautNachLinks(z, S)).toBe(links);
      const g = neuesGerippe(z, S, S, "vierbein", "pony").gelenke;
      // Beine im Bild: hinten 13–19 und 21–25, vorn 27–32 und 33–39 (nach rechts schauend); gespiegelt entsprechend
      const bein = (x: number) => [[13, 19], [21, 25], [27, 32], [33, 39]].findIndex(([a, b]) => x >= Math.min(lage(a), lage(b)) && x <= Math.max(lage(a), lage(b)));
      const hinten = new Set<number>(), vorn = new Set<number>();
      for (const s of ["L", "R"]) {
        for (const t of ["huefte", "sprung", "hfuss"]) expect([0, 1], `${t}${s}: hinteres Bein`).toContain(bein(g[t + s][0]));
        for (const t of ["bug", "vknie", "vfuss"]) expect([2, 3], `${t}${s}: vorderes Bein`).toContain(bein(g[t + s][0]));
        hinten.add(bein(g["huefte" + s][0])); vorn.add(bein(g["bug" + s][0]));
        // das ganze Bein steht senkrecht in seinem Lauf
        expect(g["sprung" + s][0]).toBe(g["huefte" + s][0]);
        expect(g["vknie" + s][0]).toBe(g["bug" + s][0]);
      }
      expect(hinten.size, "die zwei Hinterbeine sind verschieden").toBe(2);
      expect(vorn.size, "die zwei Vorderbeine sind verschieden").toBe(2);
      for (const id of ["huefteL", "huefteR", "bugL", "bugR"]) { expect(g[id][1], id).toBeGreaterThanOrEqual(44); expect(g[id][1], id).toBeLessThanOrEqual(52); }
      for (const id of ["hfussL", "hfussR", "vfussL", "vfussR"]) expect(g[id][1], id).toBeGreaterThanOrEqual(60);
    });
    it(`Schritt, Trab und Galopp reißen die Figur nicht auseinander (schaut nach ${links ? "links" : "rechts"})`, () => {
      const z = einhorn(links), r = neuesGerippe(z, S, S, "vierbein", "pony"), p = puppe(z, S, S, r, undefined);
      const k = umfang(z, S)!, hoehe = k.y1 - k.y0 + 1;
      for (const b of ["schritt", "trab", "galopp"] as const) for (let i = 0; i < 6; i++) {
        const out = stellen(p, S, S, r, bewegungsPose(b, i, r, hoehe));
        expect(teile(out), `${b} Bild ${i}: Teile`).toBeLessThanOrEqual(2);
        expect(anzahl(out), `${b} Bild ${i}: Pixel`).toBeGreaterThan(anzahl(z) * 0.8);
      }
    });
  }
});
