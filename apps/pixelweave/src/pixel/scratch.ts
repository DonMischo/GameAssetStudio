/**
 * Pixel-Studio → Scratch 3: Figuren als .sprite3 (ZIP mit sprite.json und den Kostümen als PNG).
 *
 * - Die Figur bekommt je Bild ein Kostüm; der Drehpunkt ist der Ankerpunkt des Bildes (sonst die Mitte).
 * - Je Boxart (Körper, Treffer) entsteht eine eigene Hitbox-Figur mit gleich vielen, gleich großen Kostümen, in
 *   denen die Boxen ausgefüllt sind. Ihr Skript macht sie unsichtbar (Geist-Effekt 100 — »wird berührt« klappt
 *   trotzdem) und lässt sie der Figur folgen: Position, Richtung, Größe und Kostümnummer.
 * - Im Spiel fragt man dann z. B. »wird [Drache Treffer] berührt?« in der Gegner-Figur.
 */
import { strToU8, zipSync } from "fflate";
import { md5 } from "@/shared/md5";
import { tr } from "@/i18n";

export interface Kostuem { name: string; png: Uint8Array; mitteX: number; mitteY: number }

/** Bildpunkte je Scratch-Schritt: Kostüme werden doppelt aufgelöst gespeichert (schärfer beim Vergrößern) */
export const SCRATCH_AUFLOESUNG = 2;

/** Kostümnamen aus den Tags (»laufen1«, »laufen2« …), sonst »Bild 1«; immer eindeutig */
export function kostuemNamen(bilder: number, tags: { name: string; von: number; bis: number }[]): string[] {
  const vergeben = new Set<string>();
  return Array.from({ length: bilder }, (_, k) => {
    const t = tags.find(x => k >= x.von && k <= x.bis);
    let n = t ? `${t.name}${k - t.von + 1}` : tr("Bild {0}", k + 1);
    for (let i = 2; vergeben.has(n); i++) n = `${t ? t.name : tr("Bild")}${k + 1}-${i}`;
    vergeben.add(n);
    return n;
  });
}

/** Skript der Hitbox-Figur: unsichtbar machen und fortlaufend der Figur folgen */
export function folgeSkript(figur: string): Record<string, object> {
  const block = (opcode: string, parent: string | null, next: string | null, inputs: object = {}, fields: object = {}, extra: object = {}) =>
    ({ opcode, next, parent, inputs, fields, shadow: false, topLevel: false, ...extra });
  const menue = (opcode: string, parent: string, feld: string) => ({ opcode, next: null, parent, inputs: {}, fields: { [feld]: [figur, null] }, shadow: true, topLevel: false });
  const von = (parent: string, eigenschaft: string, menueId: string) =>
    block("sensing_of", parent, null, { OBJECT: [1, menueId] }, { PROPERTY: [eigenschaft, null] });
  return {
    start: block("event_whenflagclicked", null, "geist", {}, {}, { topLevel: true, x: 40, y: 40 }),
    geist: block("looks_seteffectto", "start", "immer", { VALUE: [1, [4, "100"]] }, { EFFECT: ["GHOST", null] }),
    immer: block("control_forever", "geist", null, { SUBSTACK: [2, "gehe"] }),
    gehe: block("motion_goto", "immer", "richtung", { TO: [1, "geheZu"] }),
    geheZu: menue("motion_goto_menu", "gehe", "TO"),
    richtung: block("motion_pointindirection", "gehe", "groesse", { DIRECTION: [3, "richtungVon", [8, "90"]] }),
    richtungVon: von("richtung", "direction", "richtungFigur"),
    richtungFigur: menue("sensing_of_object_menu", "richtungVon", "OBJECT"),
    groesse: block("looks_setsizeto", "richtung", "kostuem", { SIZE: [3, "groesseVon", [4, "100"]] }),
    groesseVon: von("groesse", "size", "groesseFigur"),
    groesseFigur: menue("sensing_of_object_menu", "groesseVon", "OBJECT"),
    kostuem: block("looks_switchcostumeto", "groesse", null, { COSTUME: [3, "kostuemVon", "kostuemMenue"] }),
    kostuemVon: von("kostuem", "costume #", "kostuemFigur"),
    kostuemFigur: menue("sensing_of_object_menu", "kostuemVon", "OBJECT"),
    kostuemMenue: { opcode: "looks_costume", next: null, parent: "kostuem", inputs: {}, fields: { COSTUME: ["1", null] }, shadow: true, topLevel: false },
  };
}

/** eine Figur als .sprite3-Datei */
export function sprite3(name: string, kostueme: Kostuem[], blocks: Record<string, object> = {}, kommentar?: string): Uint8Array {
  const dateien: Record<string, Uint8Array> = {};
  const costumes = kostueme.map(k => {
    const assetId = md5(k.png);
    dateien[`${assetId}.png`] = k.png;
    return { name: k.name, bitmapResolution: SCRATCH_AUFLOESUNG, dataFormat: "png", assetId, md5ext: `${assetId}.png`, rotationCenterX: k.mitteX, rotationCenterY: k.mitteY };
  });
  const comments = kommentar ? { hinweis: { blockId: null, x: 360, y: 40, width: 320, height: 200, minimized: false, text: kommentar } } : {};
  const sprite = {
    isStage: false, name, variables: {}, lists: {}, broadcasts: {}, blocks, comments,
    currentCostume: 0, costumes, sounds: [], volume: 100, layerOrder: 1, visible: true,
    x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: "left-right",
  };
  dateien["sprite.json"] = strToU8(JSON.stringify(sprite));
  return zipSync(dateien, { level: 6 });
}
