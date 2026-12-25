import { describe, it, expect } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { neuesProjekt, type Projekt } from "@/pixel/dokument";
import { buildAtlas, exportAtlas, renderFormat, zipFiles, slug, ENGINE_FORMATS } from "@/pixel/engines";

/** 3 frames (16×16): a red block that moves, tags "walk" = 0..1 and "idle" = 2..2, hitbox + anchor on frame 0 */
function hero(): Projekt {
  const p = neuesProjekt(16, 16);
  const id = p.ebenen[0].id;
  p.bilder = [{ dauer: 100 }, { dauer: 150 }, { dauer: 120 }];
  p.zellen[id] = p.bilder.map((_, k) => { const z = new Uint8Array(256); for (let y = 4; y < 8; y++) for (let x = 3 + k * 2; x < 7 + k * 2; x++) z[y * 16 + x] = 3 + k; return z; });
  p.tags = [{ name: "walk", von: 0, bis: 1 }, { name: "idle", von: 2, bis: 2 }];
  p.bilder[0].boxen = [{ art: "koerper", x: 3, y: 4, w: 4, h: 4 }, { art: "treffer", x: 8, y: 4, w: 3, h: 4 }];
  p.bilder[0].anker = [5, 7];
  return p;
}

describe("engine export", () => {
  it("names frames, builds one animation per tag and trims", () => {
    const d = buildAtlas([{ name: "Hero Man", p: hero() }]);
    expect(d.atlas.frames.map(f => f.name)).toEqual(["Hero_Man_0", "Hero_Man_1", "Hero_Man_2"]);
    expect(d.anims).toEqual([{ name: "walk", frames: [0, 1], loop: true }, { name: "idle", frames: [2], loop: true }]);
    expect(d.atlas.frames[0]).toMatchObject({ w: 4, h: 4, offsetX: 3, offsetY: 4, sourceW: 16, trimmed: true });
  });
  it("without tags all frames form one animation; several projects get prefixed names", () => {
    const p = hero(); p.tags = [];
    expect(buildAtlas([{ name: "a", p }]).anims).toEqual([{ name: "all", frames: [0, 1, 2], loop: true }]);
    const d = buildAtlas([{ name: "a", p: hero() }, { name: "a", p: hero() }]);
    expect(d.atlas.frames.map(f => f.name)[3]).toBe("a_2_0");
    expect(d.anims.map(x => x.name)).toEqual(["a_walk", "a_idle", "a_2_walk", "a_2_idle"]);
    expect(d.anims[2].frames).toEqual([3, 4]);
  });

  it("aseprite JSON has frames, tags, durations and slices", () => {
    const j = JSON.parse(renderFormat(buildAtlas([{ name: "hero", p: hero() }]), "aseprite", "hero")[0].data as string);
    expect(j.frames).toHaveLength(3);
    expect(j.frames[1]).toMatchObject({ filename: "hero_1", duration: 150, sourceSize: { w: 16, h: 16 }, trimmed: true });
    expect(j.meta).toMatchObject({ image: "hero.png", format: "RGBA8888", scale: "1" });
    expect(j.meta.frameTags).toEqual([{ name: "walk", from: 0, to: 1, direction: "forward" }, { name: "idle", from: 2, to: 2, direction: "forward" }]);
    const names = j.meta.slices.map((s: { name: string }) => s.name).sort();
    expect(names).toEqual(["hero_anchor", "hero_hitbox", "hero_hurtbox"]);
  });
  it("phaser JSON names every frame by its index: createFromAseprite looks up tag frames as \"0\", \"1\", ...", () => {
    const j = JSON.parse(renderFormat(buildAtlas([{ name: "a", p: hero() }, { name: "b", p: hero() }]), "phaser", "atlas")[0].data as string);
    const names = new Set(j.frames.map((f: { filename: string }) => f.filename));
    expect(j.meta.frameTags).toHaveLength(4);
    for (const t of j.meta.frameTags) for (let i = t.from; i <= t.to; i++) expect(names.has(String(i)), `${t.name} frame ${i}`).toBe(true);
    expect(j.frames[4]).toMatchObject({ filename: "4", duration: 150, trimmed: true });
  });
  it("pixi JSON maps animations to frame names and normalizes anchors", () => {
    const j = JSON.parse(renderFormat(buildAtlas([{ name: "hero", p: hero() }]), "pixi", "hero")[0].data as string);
    expect(j.animations.walk).toEqual(["hero_0", "hero_1"]);
    expect(j.frames.hero_0.anchor).toEqual({ x: 5.5 / 16, y: 7.5 / 16 });
    expect(j.frames.hero_1.anchor).toBeUndefined();
  });
  it("godot .tres references every frame once, with margins for trims and per-frame durations", () => {
    const files = renderFormat(buildAtlas([{ name: "hero", p: hero() }]), "godot", "hero");
    const t = files[0].data as string;
    expect(t.startsWith('[gd_resource type="SpriteFrames" load_steps=5 format=3]')).toBe(true);
    expect(t).toContain('path="res://hero.png"');
    expect(t.match(/\[sub_resource type="AtlasTexture"/g)).toHaveLength(3);
    expect(t).toMatch(/margin = Rect2\(3, 4, 12, 12\)/);
    expect(t).toContain('"name": &"walk"');
    expect(t).toContain('"duration": 1.0,');
    expect(t).toContain('"duration": 1.5,');
    expect(t).toContain('"speed": 10.0');
    expect(t.match(/SubResource\("AtlasTexture_\d"\)\n\}/g)).toHaveLength(3);
    expect(files[1].name).toBe("hero.meta.json");
  });
  it("libgdx atlas flips the y offset and numbers frames per animation", () => {
    const t = renderFormat(buildAtlas([{ name: "hero", p: hero() }]), "libgdx", "hero")[0].data as string;
    expect(t).toMatch(/^\nhero\.png\nsize: \d+, \d+\nformat: RGBA8888\nfilter: Nearest, Nearest\nrepeat: none\nwalk\n/);
    expect(t).toContain("  orig: 16, 16");
    expect(t).toContain("  offset: 3, 8"); // 16 - 4 (top offset) - 4 (height)
    expect(t.match(/  index: 1\n/g)).toHaveLength(1);
    expect(t.match(/^idle$/gm)).toHaveLength(1);
  });
  it("rich JSON carries anchors and hitboxes in source-frame pixels", () => {
    const j = JSON.parse(renderFormat(buildAtlas([{ name: "hero", p: hero() }]), "json", "hero")[0].data as string);
    expect(j.frames[0].anchor).toEqual([5, 7]);
    expect(j.frames[0].boxes).toEqual([{ kind: "body", x: 3, y: 4, w: 4, h: 4 }, { kind: "hit", x: 8, y: 4, w: 3, h: 4 }]);
    expect(j.animations[0]).toEqual({ name: "walk", frames: [0, 1], loop: true });
  });

  describe("named anchors", () => {
    const withPoints = () => { const p = hero(); p.bilder[0].punkte = [{ name: "head", x: 5, y: 2 }, { name: "tail", x: 1, y: 6 }]; p.bilder[2].punkte = [{ name: "head", x: 9, y: 2 }]; return p; };
    const file = (p: Projekt, f: "json" | "godot" | "libgdx" | "aseprite" | "phaser", nr = 0) => JSON.parse(renderFormat(buildAtlas([{ name: "hero", p }]), f, "hero")[nr].data as string);
    it("rich JSON has them per frame as name -> [x, y], next to the unnamed anchor", () => {
      for (const j of [file(withPoints(), "json"), file(withPoints(), "godot", 1), file(withPoints(), "libgdx", 1)]) {
        expect(j.frames[0]).toMatchObject({ anchor: [5, 7], anchors: { head: [5, 2], tail: [1, 6] } });
        expect(j.frames[1].anchors).toBeUndefined();
        expect(j.frames[2].anchors).toEqual({ head: [9, 2] });
      }
    });
    it("aseprite and phaser get one slice per name with a key for each frame that has it", () => {
      for (const f of ["aseprite", "phaser"] as const) {
        const slices = file(withPoints(), f).meta.slices as { name: string; keys: unknown[] }[];
        expect(slices.find(s => s.name === "hero_anchor_head")?.keys).toEqual([{ frame: 0, bounds: { x: 5, y: 2, w: 1, h: 1 } }, { frame: 2, bounds: { x: 9, y: 2, w: 1, h: 1 } }]);
        expect(slices.find(s => s.name === "hero_anchor")?.keys).toHaveLength(1);
      }
    });
    it("a project without them exports no named anchors or slices", () => {
      for (const f of ENGINE_FORMATS) for (const x of renderFormat(buildAtlas([{ name: "hero", p: hero() }]), f.id, "hero")) expect(x.data).not.toMatch(/"anchors":|anchor_/);
    });
  });

  it("exportAtlas returns the PNG plus data files, and zips them", () => {
    for (const f of ENGINE_FORMATS) {
      const r = exportAtlas([{ name: "hero", p: hero() }], f.id, { padding: 2 });
      expect(r.files[0].name).toBe("hero.png");
      expect([...(r.files[0].data as Uint8Array).slice(1, 4)]).toEqual([80, 78, 71]);
      expect(r.files.length).toBeGreaterThan(1);
      expect(r.summary).toMatchObject({ frames: 3, animations: 2 });
    }
    const z = unzipSync(zipFiles(exportAtlas([{ name: "hero", p: hero() }], "godot").files));
    expect(Object.keys(z).sort()).toEqual(["hero.meta.json", "hero.png", "hero.tres"]);
    expect(strFromU8(z["hero.tres"])).toContain("SpriteFrames");
  });
  it("slug makes safe file names", () => {
    expect(slug("Müller & Söhne!")).toBe("Muller_Sohne");
    expect(slug("///")).toBe("sprite");
  });
  it("rejects an empty export", () => { expect(() => buildAtlas([])).toThrow(/nothing/); });
});
