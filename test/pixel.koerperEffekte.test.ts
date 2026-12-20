import { describe, expect, it } from "vitest";
import { neueId, neuesProjekt, type Projekt } from "@/pixel/dokument";
import { FORM_EINST } from "@/pixel/formen";
import { koerperEffekteFuer, koerperEffektBilder, koerperEffektEinfuegen, STANDARD_KOERPER } from "@/pixel/koerperEffekte";
import { formAusRahmen, zelleZeichnen } from "@/pixel/vektor";
import type { Koerper } from "@/pixel/formen";

const PAL = ["#ffffff", "#cfe3ff", "#7fa6e6", "#3f67b8", "#1d2f66", "#e04b4b", "#3f9d4d", "#f2c94c", "#9b59b6", "#111111"];
const N = 64;

/** Hintergrund-Ebene mit Streifen, darüber die Formen-Ebene mit einem Körper */
function szene(art: Koerper, rahmen: [number, number, number, number] = [14, 14, 45, 45]) {
  const p = neuesProjekt(N, N, PAL), bg = p.ebenen[0].id, fid = neueId();
  p.ebenen.push({ id: fid, name: "Formen", sichtbar: true, deckkraft: 1 });
  p.zellen[fid] = [new Uint8Array(N * N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) p.zellen[bg][0][y * N + x] = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? 7 : 0;
  const form = formAusRahmen("koerper", [rahmen[0], rahmen[1]], [rahmen[2], rahmen[3]], { id: "k", rand: 5, fuell: 3, palette: PAL, form2d: "stern", koerper: art, einst: FORM_EINST })!;
  p.bilder[0].formen = { [fid]: [form] };
  zelleZeichnen(p, fid, 0);
  return { p, bg, fid, form };
}
const gleich = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

describe("Körper-Effekte", () => {
  it("jeder Körper hat Effekte, die Kugel die Linse, nur das Prisma den Farbfächer", () => {
    expect(koerperEffekteFuer("quader").map(e => e.id)).toEqual(["drehen", "kippen", "seiten"]);
    expect(koerperEffekteFuer("kugel").map(e => e.id)).toEqual(["linse"]);
    expect(koerperEffekteFuer("prisma").map(e => e.id)).toContain("prisma");
    expect(koerperEffekteFuer("quader").map(e => e.id)).not.toContain("prisma");
  });

  it("Drehen und Kippen liefern n − 1 verschiedene Bilder in den Formen-Farben", () => {
    for (const art of ["drehen", "kippen"] as const) {
      const { p, fid, form } = szene("quader");
      const fr = koerperEffektBilder(p, fid, 0, form, art, { ...STANDARD_KOERPER, bilder: 12 });
      expect(fr).toHaveLength(11);
      // ein Würfel sieht sich alle 90° gleich, trotzdem sind die Zwischenstellungen verschieden
      expect(new Set(fr.map(z => z.join())).size).toBeGreaterThan(3);
      for (const z of fr) for (const v of new Set(z)) expect([0, form.rand, ...form.koerper!.toene]).toContain(v);
    }
  });

  it("Seiten färbt die Seiten in verschiedenen Palettenfarben", () => {
    const { p, fid, form } = szene("quader");
    const fr = koerperEffektBilder(p, fid, 0, form, "seiten", { ...STANDARD_KOERPER, bilder: 16, farbVon: 6 });
    const farben = new Set<number>();
    for (const z of fr) for (const v of z) if (v) farben.add(v);
    // Farben, die die Form selbst nicht hat: die Seiten kommen aus anderen Palettenfarben
    const fremd = [...farben].filter(v => v !== form.rand && !form.koerper!.toene.includes(v));
    expect(fremd.length).toBeGreaterThanOrEqual(3);
  });

  it("Linse: in der Kugel erscheint der vergrößerte Hintergrund, außerhalb bleibt alles gleich", () => {
    const { p, fid, form } = szene("kugel", [16, 16, 47, 47]);
    const hg = new Uint8Array(N * N); // Hintergrund: ein roter Punkt in der Mitte der Kugel, 2 px groß
    for (const [x, y] of [[31, 31], [32, 31], [31, 32], [32, 32]]) hg[y * N + x] = 6;
    p.zellen[p.ebenen[0].id][0] = hg;
    const fr = koerperEffektBilder(p, fid, 0, form, "linse", { ...STANDARD_KOERPER, bilder: 8, staerke: 0.9 });
    const rot = fr[2].reduce((s, v) => s + (v === 6 ? 1 : 0), 0);
    expect(rot).toBeGreaterThan(4); // vergrößert: mehr als die 4 Pixel des Originals
    expect(fr[2][0]).toBe(0);       // außerhalb nichts
  });

  it("Prisma: Strahl von links, Farbfächer rechts mit mehreren Spektralfarben", () => {
    const { p, fid, form } = szene("prisma", [10, 14, 38, 44]);
    const fr = koerperEffektBilder(p, fid, 0, form, "prisma", { ...STANDARD_KOERPER, bilder: 16 });
    const spaet = fr[fr.length - 1];
    const rechts = new Set<number>();
    for (let y = 0; y < N; y++) for (let x = 40; x < N; x++) if (spaet[y * N + x]) rechts.add(spaet[y * N + x]);
    expect(rechts.size).toBeGreaterThanOrEqual(4);
    // links vom Prisma nur der weiße Strahl
    let links = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < 10; x++) if (spaet[y * N + x]) links++;
    expect(links).toBeGreaterThan(0);
    // das erste Bild des Effekts hat noch keinen Fächer
    const frueh = fr[0];
    let f = 0;
    for (let y = 0; y < N; y++) for (let x = 40; x < N; x++) if (frueh[y * N + x]) f++;
    expect(f).toBe(0);
  });

  it("einfügen: Bild 1 bleibt die Form, neue Bilder dahinter, andere Ebenen kopiert, Tags verschoben", () => {
    const { p, bg, fid, form } = szene("quader");
    p.bilder.push({ dauer: 120 }); p.zellen[bg].push(new Uint8Array(N * N)); p.zellen[fid].push(new Uint8Array(N * N));
    p.tags.push({ name: "später", von: 1, bis: 1 });
    const bgAlt = p.zellen[bg][0].slice(), formAlt = p.zellen[fid][0].slice();
    const n = koerperEffektEinfuegen(p, 0, fid, form, "drehen", { ...STANDARD_KOERPER, bilder: 8 }, 70);
    expect(n).toBe(8);
    expect(p.bilder).toHaveLength(9);
    expect(p.zellen[bg]).toHaveLength(9);
    expect(p.zellen[fid]).toHaveLength(9);
    expect(gleich(p.zellen[fid][0], formAlt)).toBe(true);
    expect(p.bilder[0].formen).toBeDefined();
    for (let k = 1; k < 8; k++) { expect(gleich(p.zellen[bg][k], bgAlt)).toBe(true); expect(p.bilder[k].formen).toBeUndefined(); }
    expect(gleich(p.zellen[fid][1], formAlt)).toBe(false);
    expect(p.tags.find(t => t.name === "drehen")).toEqual({ name: "drehen", von: 0, bis: 7 });
    expect(p.tags.find(t => t.name === "später")).toEqual({ name: "später", von: 8, bis: 8 });
    expect(p.bilder.slice(0, 8).every(b => b.dauer === 70)).toBe(true);
  });

  it("ohne Körper-Form entsteht nichts", () => {
    const { p, fid, form } = szene("quader");
    const roh = { ...form, koerper: undefined };
    expect(koerperEffektEinfuegen(p as Projekt, 0, fid, roh, "drehen", STANDARD_KOERPER, 80)).toBe(0);
    expect(p.bilder).toHaveLength(1);
  });
});
