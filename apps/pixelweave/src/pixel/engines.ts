/**
 * Game-engine export: turns one or more PixelWeave projects into an atlas PNG plus the data file(s) an engine
 * reads (Aseprite-style JSON for Phaser/Unity packages/Defold tools, PixiJS, Godot 4, libGDX) and a rich JSON with
 * everything PixelWeave knows (durations, anchors, hitboxes). Pure functions, no DOM.
 */
import { strToU8, zipSync } from "fflate";
import { zusammensetzen, type Projekt } from "./dokument";
import { packAtlas, type Atlas, type AtlasOptions } from "./atlas";
import { encodePng } from "./png";

export type EngineFormat = "aseprite" | "phaser" | "pixi" | "godot" | "libgdx" | "json";
export const ENGINE_FORMATS: { id: EngineFormat; label: string; files: string; usage: string }[] = [
  { id: "phaser", label: "Phaser 3", files: ".png + .json", usage: "this.load.aseprite('key', 'name.png', 'name.json'); this.anims.createFromAseprite('key');" },
  { id: "pixi", label: "PixiJS", files: ".png + .json", usage: "const sheet = await Assets.load('name.json'); new AnimatedSprite(sheet.animations['walk']);" },
  { id: "godot", label: "Godot 4", files: ".png + .tres", usage: "Copy both files into the project; set an AnimatedSprite2D's Sprite Frames to name.tres." },
  { id: "libgdx", label: "libGDX", files: ".png + .atlas", usage: "new TextureAtlas('name.atlas').findRegions('walk') → new Animation<>(0.1f, regions)." },
  { id: "aseprite", label: "Aseprite JSON", files: ".png + .json", usage: "Aseprite 'array' sheet format with frame tags and slices; many engines and tools read it." },
  { id: "json", label: "PixelWeave JSON", files: ".png + .json", usage: "Everything: frames, trims, durations, animations, anchors, hitboxes." },
];

export interface FrameMeta { duration: number; anchor?: [number, number]; anchors?: Record<string, [number, number]>; boxes?: { kind: "body" | "hit"; x: number; y: number; w: number; h: number }[]; project: string }
export interface AnimDef { name: string; frames: number[]; loop: boolean }
export interface AtlasDoc { atlas: Atlas; meta: FrameMeta[]; anims: AnimDef[] }
export interface ExportFile { name: string; data: Uint8Array | string }
export interface ExportResult { files: ExportFile[]; summary: { width: number; height: number; frames: number; uniqueFrames: number; animations: number } }
export interface ExportOptions extends AtlasOptions { name?: string }

export const slug = (s: string) => (s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "sprite").slice(0, 60);

/** Packs the projects into one atlas; every tag becomes an animation (no tags: all frames form one). */
export function buildAtlas(projects: { name: string; p: Projekt }[], o: ExportOptions = {}): AtlasDoc {
  if (!projects.length) throw new Error("nothing to export");
  const multi = projects.length > 1, inputs = [] as { name: string; w: number; h: number; rgba: Uint8ClampedArray }[], meta: FrameMeta[] = [], anims: AnimDef[] = [];
  const used = new Set<string>();
  for (const { name, p } of projects) {
    const base = slug(name); let b = base, n = 2; while (used.has(b)) b = `${base}_${n++}`; used.add(b);
    const first = inputs.length;
    p.bilder.forEach((bild, k) => {
      inputs.push({ name: `${b}_${k}`, w: p.breite, h: p.hoehe, rgba: zusammensetzen(p, k) });
      meta.push({
        duration: bild.dauer, project: b,
        ...(bild.anker ? { anchor: [bild.anker[0], bild.anker[1]] as [number, number] } : {}),
        ...(bild.punkte?.length ? { anchors: Object.fromEntries(bild.punkte.map(q => [q.name, [q.x, q.y] as [number, number]])) } : {}),
        ...(bild.boxen?.length ? { boxes: bild.boxen.map(x => ({ kind: x.art === "treffer" ? "hit" as const : "body" as const, x: x.x, y: x.y, w: x.w, h: x.h })) } : {}),
      });
    });
    const prefix = multi ? `${b}_` : "";
    if (p.tags.length) for (const t of p.tags) {
      const von = Math.max(0, Math.min(t.von, p.bilder.length - 1)), bis = Math.max(von, Math.min(t.bis, p.bilder.length - 1));
      anims.push({ name: prefix + t.name, frames: Array.from({ length: bis - von + 1 }, (_, i) => first + von + i), loop: true });
    } else anims.push({ name: multi ? b : "all", frames: p.bilder.map((_, k) => first + k), loop: true });
  }
  return { atlas: packAtlas(inputs, o), meta, anims };
}

const r = (f: { x: number; y: number; w: number; h: number }) => ({ x: f.x, y: f.y, w: f.w, h: f.h });

function richJson(d: AtlasDoc, image: string) {
  return {
    image, size: { w: d.atlas.width, h: d.atlas.height },
    frames: d.atlas.frames.map((f, i) => ({
      name: f.name, ...r(f), offsetX: f.offsetX, offsetY: f.offsetY, sourceW: f.sourceW, sourceH: f.sourceH, trimmed: f.trimmed,
      duration: d.meta[i].duration, ...(d.meta[i].anchor ? { anchor: d.meta[i].anchor } : {}), ...(d.meta[i].anchors ? { anchors: d.meta[i].anchors } : {}), ...(d.meta[i].boxes ? { boxes: d.meta[i].boxes } : {}),
    })),
    animations: d.anims.map(a => ({ name: a.name, frames: a.frames, loop: a.loop })),
    note: "x/y/w/h are pixels in the atlas; offsetX/offsetY locate them inside the sourceW×sourceH frame; anchor, anchors (by name) and boxes are in source-frame pixels.",
  };
}

/** `byIndex`: frames are called "0", "1", ... instead of "hero_0": Phaser's createFromAseprite finds a tag's frames by that number. */
function asepriteJson(d: AtlasDoc, image: string, byIndex = false) {
  const sliceKeys = new Map<string, { frame: number; bounds: { x: number; y: number; w: number; h: number } }[]>();
  d.meta.forEach((m, i) => {
    for (const b of m.boxes ?? []) { const k = `${m.project}_${b.kind === "hit" ? "hitbox" : "hurtbox"}`; (sliceKeys.get(k) ?? sliceKeys.set(k, []).get(k)!).push({ frame: i, bounds: { x: b.x, y: b.y, w: b.w, h: b.h } }); }
    const punkte = [...(m.anchor ? [["", m.anchor] as const] : []), ...Object.entries(m.anchors ?? {}).map(([n, a]) => [`_${n}`, a] as const)];
    for (const [n, a] of punkte) { const k = `${m.project}_anchor${n}`; (sliceKeys.get(k) ?? sliceKeys.set(k, []).get(k)!).push({ frame: i, bounds: { x: a[0], y: a[1], w: 1, h: 1 } }); }
  });
  return {
    frames: d.atlas.frames.map((f, i) => ({
      filename: byIndex ? String(i) : f.name, frame: r(f), rotated: false, trimmed: f.trimmed,
      spriteSourceSize: { x: f.offsetX, y: f.offsetY, w: f.w, h: f.h }, sourceSize: { w: f.sourceW, h: f.sourceH }, duration: d.meta[i].duration,
    })),
    meta: {
      app: "https://github.com/DonMischo/pixelweave", version: "1.0", image, format: "RGBA8888", size: { w: d.atlas.width, h: d.atlas.height }, scale: "1",
      frameTags: d.anims.map(a => ({ name: a.name, from: Math.min(...a.frames), to: Math.max(...a.frames), direction: "forward" })),
      slices: [...sliceKeys].map(([name, keys]) => ({ name, color: "#0000ffff", keys })),
    },
  };
}

function pixiJson(d: AtlasDoc, image: string) {
  const frames: Record<string, unknown> = {};
  d.atlas.frames.forEach((f, i) => {
    const m = d.meta[i];
    frames[f.name] = {
      frame: r(f), rotated: false, trimmed: f.trimmed, spriteSourceSize: { x: f.offsetX, y: f.offsetY, w: f.w, h: f.h }, sourceSize: { w: f.sourceW, h: f.sourceH },
      ...(m.anchor ? { anchor: { x: (m.anchor[0] + 0.5) / f.sourceW, y: (m.anchor[1] + 0.5) / f.sourceH } } : {}),
    };
  });
  return { frames, animations: Object.fromEntries(d.anims.map(a => [a.name, a.frames.map(i => d.atlas.frames[i].name)])), meta: { app: "PixelWeave", image, format: "RGBA8888", size: { w: d.atlas.width, h: d.atlas.height }, scale: "1" } };
}

const gdq = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
function godotTres(d: AtlasDoc, image: string): string {
  const fps = 10, L: string[] = [];
  L.push(`[gd_resource type="SpriteFrames" load_steps=${d.atlas.frames.length + 2} format=3]`, "", `[ext_resource type="Texture2D" path="res://${gdq(image)}" id="1_atlas"]`, "");
  d.atlas.frames.forEach((f, i) => {
    L.push(`[sub_resource type="AtlasTexture" id="AtlasTexture_${i}"]`, `atlas = ExtResource("1_atlas")`, `region = Rect2(${f.x}, ${f.y}, ${f.w}, ${f.h})`);
    if (f.trimmed) L.push(`margin = Rect2(${f.offsetX}, ${f.offsetY}, ${f.sourceW - f.w}, ${f.sourceH - f.h})`);
    L.push("filter_clip = true", "");
  });
  const num = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(+x.toFixed(4)));
  const anims = d.anims.map(a => `{\n"frames": [${a.frames.map(i => `{\n"duration": ${num(d.meta[i].duration / (1000 / fps))},\n"texture": SubResource("AtlasTexture_${i}")\n}`).join(", ")}],\n"loop": ${a.loop},\n"name": &"${gdq(a.name)}",\n"speed": ${num(fps)}\n}`);
  L.push("[resource]", `animations = [${anims.join(", ")}]`, "");
  return L.join("\n");
}

function libgdxAtlas(d: AtlasDoc, image: string): string {
  const L = ["", image, `size: ${d.atlas.width}, ${d.atlas.height}`, "format: RGBA8888", "filter: Nearest, Nearest", "repeat: none"];
  const region = (name: string, i: number, index: number) => {
    const f = d.atlas.frames[i];
    L.push(name, "  rotate: false", `  xy: ${f.x}, ${f.y}`, `  size: ${f.w}, ${f.h}`, `  orig: ${f.sourceW}, ${f.sourceH}`, `  offset: ${f.offsetX}, ${f.sourceH - f.offsetY - f.h}`, `  index: ${index}`);
  };
  const inAnim = new Set<number>();
  for (const a of d.anims) a.frames.forEach((i, k) => { inAnim.add(i); region(a.name, i, k); });
  d.atlas.frames.forEach((f, i) => { if (!inAnim.has(i)) region(f.name, i, -1); });
  return L.join("\n") + "\n";
}

/** Renders the data files for one format (without the PNG). */
export function renderFormat(d: AtlasDoc, format: EngineFormat, base: string): ExportFile[] {
  const image = `${base}.png`, js = (o: unknown) => JSON.stringify(o, null, 1) + "\n";
  switch (format) {
    case "aseprite": case "phaser": return [{ name: `${base}.json`, data: js(asepriteJson(d, image, format === "phaser")) }];
    case "pixi": return [{ name: `${base}.json`, data: js(pixiJson(d, image)) }];
    case "godot": return [{ name: `${base}.tres`, data: godotTres(d, image) }, { name: `${base}.meta.json`, data: js(richJson(d, image)) }];
    case "libgdx": return [{ name: `${base}.atlas`, data: libgdxAtlas(d, image) }, { name: `${base}.meta.json`, data: js(richJson(d, image)) }];
    case "json": return [{ name: `${base}.json`, data: js(richJson(d, image)) }];
  }
}

export function exportAtlas(projects: { name: string; p: Projekt }[], format: EngineFormat, o: ExportOptions = {}): ExportResult {
  const d = buildAtlas(projects, o), base = slug(o.name ?? (projects.length === 1 ? projects[0].name : "atlas"));
  return {
    files: [{ name: `${base}.png`, data: encodePng(d.atlas.width, d.atlas.height, d.atlas.rgba) }, ...renderFormat(d, format, base)],
    summary: { width: d.atlas.width, height: d.atlas.height, frames: d.atlas.frames.length, uniqueFrames: d.atlas.unique, animations: d.anims.length },
  };
}

export function zipFiles(files: ExportFile[]): Uint8Array {
  return zipSync(Object.fromEntries(files.map(f => [f.name, typeof f.data === "string" ? strToU8(f.data) : f.data])), { level: 6 });
}
