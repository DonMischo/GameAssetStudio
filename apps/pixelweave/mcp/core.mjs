// src/pixel/karte.ts
var MAX_KARTE = 64;
function karteLesen(roh, bilder) {
  const o = roh;
  if (!o || typeof o.w !== "number" || typeof o.h !== "number") return void 0;
  const w = Math.max(1, Math.min(MAX_KARTE, o.w | 0)), h = Math.max(1, Math.min(MAX_KARTE, o.h | 0)), n = w * h;
  const felder = Array.from({ length: n }, (_, i2) => {
    const v = o.felder?.[i2];
    return typeof v === "number" && v >= 0 && v < bilder ? v | 0 : -1;
  });
  const gelaende = Array.from({ length: n }, (_, i2) => {
    const v = o.gelaende?.[i2];
    return typeof v === "string" ? v.slice(0, 31) : null;
  });
  const dreh = Array.from({ length: n }, (_, i2) => {
    const v = o.dreh?.[i2];
    return typeof v === "number" ? v & 7 : 0;
  });
  return { w, h, felder, gelaende, ...dreh.some((v) => v) ? { dreh } : {} };
}

// src/pixel/formdaten.ts
var KOERPER_IDS = ["quader", "pyramide", "kugel", "zylinder", "kegel", "prisma"];
var MAX_FORMEN = 64;
var MAX_KNOTEN = 200;
var formKopie = (f) => ({ ...f, punkte: f.punkte.map((k) => ({ ...k })), ...f.koerper ? { koerper: { art: f.koerper.art, toene: [...f.koerper.toene] } } : {} });
var formenKopie = (f) => Object.fromEntries(Object.entries(f).map(([e, l]) => [e, l.map(formKopie)]));
var zahl = (v) => typeof v === "number" && Number.isFinite(v) ? Math.max(-2048, Math.min(2048, Math.round(v))) : null;
function formenLesen(roh, farben) {
  if (!roh || typeof roh !== "object") return void 0;
  const farbe = (v) => typeof v === "number" && v >= 0 && v <= farben ? v | 0 : 0;
  const aus = {};
  for (const [ebene, liste] of Object.entries(roh)) {
    if (!Array.isArray(liste)) continue;
    const gut = [];
    for (const f of liste.slice(0, MAX_FORMEN)) {
      const punkte = (Array.isArray(f?.punkte) ? f.punkte : []).slice(0, MAX_KNOTEN).flatMap((k2) => {
        const x2 = zahl(k2?.x), y = zahl(k2?.y);
        return x2 === null || y === null ? [] : [{ x: x2, y, ...k2.ecke ? { ecke: true } : {} }];
      });
      const k = f.koerper, toene = Array.isArray(k?.toene) ? k.toene.slice(0, 5).map(farbe) : [];
      const koerper = k && KOERPER_IDS.includes(k.art) && toene.length === 5 && punkte.length >= 2 ? { koerper: { art: k.art, toene } } : {};
      if (punkte.length) gut.push({ id: String(f.id ?? "").slice(0, 24), punkte, zu: !!f.zu, rund: !!f.rund, rand: farbe(f.rand), fuell: farbe(f.fuell), ...koerper });
    }
    if (gut.length) aus[ebene] = gut;
  }
  return Object.keys(aus).length ? aus : void 0;
}

// src/i18n/locales/en.json
var en_default = {
  " (nur die Auswahl)": "(selection only)",
  " \xB7 Standard (Esc)": " \xB7 Default (Esc)",
  " \xB7 Strg+Klick: als Standard f\xFCr Esc": "\xB7 Ctrl+click: as default for Esc",
  " \xB7 gro\xDF: eher Szene oder Hintergrund": " \xB7 large: more a scene or background",
  " \xB7 {0} Bilder": " \xB7 {0} frames",
  " \xB7 {0} leere Felder weggelassen": " \xB7 {0} empty cells omitted",
  " \xB7 {0}: Dreieck, Rechtsklick oder lange dr\xFCcken f\xFCr die anderen": " \xB7 {0}: triangle, right-click or long press for the others",
  "(die gestrichelten Linien zeigen Kopf und F\xFC\xDFe von vorn).": "(the dashed lines show head and feet from the front).",
  "(unsichtbar \u2013 \xBBwird ber\xFChrt?\xAB funktioniert trotzdem, anders als bei \xBBverstecke dich\xAB) und l\xE4sst sie der Figur folgen: Ort, Richtung, Gr\xF6\xDFe und Kost\xFCmnummer.": "(invisible \u2013 \u201Cis touched?\u201D still works, unlike with \u201Chide\u201D) and lets it follow the sprite: position, direction, size and costume number.",
  "({0} Pixel)": "({0} pixels)",
  "(\xBBHitbox\xAB): Hier macht ein Angriff Schaden, z. B. die Schwertklinge im Schlag-Bild.": "(\u201CHitbox\u201D): Here an attack deals damage, e.g. the sword blade in the strike frame.",
  "(\xBBHurtbox\xAB): Hier kann die Figur getroffen werden.": "(\u201CHurtbox\u201D): this is where the figure can be hit.",
  "(\xBBName K\xF6rper\xAB, \xBBName Treffer\xAB): gleich viele Kost\xFCme, die Boxen sind ausgef\xFCllt. Ihr Skript setzt den": "(\u201CName Body\u201D, \u201CName Hit\u201D): same number of costumes, the boxes are filled. Your script sets the",
  ", die zum Bild geh\xF6ren: Art, x, y, Breite, H\xF6he. Die Leinwand zeigt sie nur als farbige Rahmen (Ansicht \u2192 \xBBHitboxen und Anker zeigen\xAB). In PNG und GIF sind sie nicht enthalten \u2013 dein Bild bleibt sauber.": ", which belong to the image: type, x, y, width, height. The canvas only shows them as colored frames (View \u2192 \u201CShow hitboxes and anchors\u201D). They are not included in PNG and GIF \u2013 your image stays clean.",
  ", und .: vorheriges und n\xE4chstes Bild": ", and .: previous and next frame",
  ", z. B. \xBBEndesga 32\xAB.": ", e.g. \u201CEndesga 32\u201D.",
  ". Du bekommst": ". You get",
  "1 Bild": "1 frame",
  "1 Haken": "1 hook",
  "16:9 \xB7 \xD74 = Full HD": "16:9 \xB7 \xD74 = Full HD",
  "16:9 \xB7 \xD75 = Full HD": "16:9 \xB7 \xD75 = Full HD",
  "16:9 \xB7 \xD76 = Full HD": "16:9 \xB7 \xD76 = Full HD",
  "19 Sechsecke leuchten von der Mitte nach au\xDFen auf, Ring f\xFCr Ring; beim Kreisen l\xE4uft eine Welle nach au\xDFen (Hex Grid).": "19 hexagons light up from the center outward, ring by ring; while rotating, a wave runs outward (Hex Grid).",
  "1:2 \xB7 schlanke Figur": "1:2 \xB7 slim figure",
  "2 Haken": "2 hooks",
  "2:1 \xB7 isometrischer Boden": "2:1 \xB7 isometric ground",
  "2:3 \xB7 gro\xDFe Figur": "2:3 \xB7 large figure",
  "2:3 \xB7 kleine Spielfigur": "2:3 \xB7 small game sprite",
  "3 Haken": "3 hooks",
  "36 Funken drehen sich in drei Spiralarmen zu einem Ring auf, der weiterkreist (Particle Spiral).": "36 sparks spin up in three spiral arms into a ring that keeps circling (Particle Spiral).",
  "3D annehmen": "Adopt 3D",
  "3D drehen (Perspektive)": "Rotate 3D (perspective)",
  "3D-Drehen": "3D rotate",
  "3D-K\xF6rper (W\xFCrfel, Kugel \u2026)": "3D body (cube, sphere \u2026)",
  "4 Haken": "4 hooks",
  "4:1 \xB7 Schriftzug, Leiste": "4:1 \xB7 lettering, banner",
  "4:3 \xB7 klassische PC-Spiele": "4:3 \xB7 classic PC games",
  "4\xD74-Sheet": "4\xD74 sheet",
  "9:16 \xB7 Handy hochkant": "9:16 \xB7 phone portrait",
  ": Du bekommst ein PNG mit allen Bildern und ein JSON. Darin steht je Bild z. B.": ": You get a PNG with all frames and a JSON. It contains, per frame, e.g.:",
  ": der Punkt, an dem das Spiel die Figur hinstellt und um den es sie dreht \u2013 meist zwischen den F\xFC\xDFen. So wackelt eine Figur nicht, wenn die Bilder unterschiedlich breit gezeichnet sind.": ": the point where the game places the figure and around which it rotates it \u2013 usually between the feet. This keeps a figure from wobbling when the frames are drawn with different widths.",
  Abaddon: "Abaddon",
  "Abaddon ist in alten Schriften der Name eines Engels des Abgrunds.": "Abaddon is, in ancient writings, the name of an angel of the abyss.",
  Abbrechen: "Cancel",
  "Abgerundetes Rechteck": "Rounded rectangle",
  "Abgew\xE4hlte Glieder verlieren ihre Gelenke, ihre Pixel bleiben im Bild und bewegen sich mit dem n\xE4chsten Glied (z. B. Beine ab bei einer schwebenden Figur).": "Deselected limbs lose their joints; their pixels stay in the image and move with the next limb (e.g. legs off for a floating figure).",
  "Abgew\xE4hlte Glieder verlieren ihre Gelenke. Ihre Pixel geh\xF6ren dann zum n\xE4chsten Glied und bleiben im Bild.": "Deselected limbs lose their joints. Their pixels then belong to the next limb and stay in the image.",
  "Abgew\xE4hlte Glieder verschwinden nicht aus dem Bild. Ihre Pixel geh\xF6ren zum n\xE4chsten Glied und bleiben, wo sie sind.": "Deselected limbs don't disappear from the image. Their pixels belong to the next limb and stay where they are.",
  "Ablage leer": "Tray empty",
  Abschnitte: "Sections",
  Abspielen: "Play",
  Abstand: "Spacing",
  "Abstand der Farben zum Mittelgrau": "distance of the colors from middle gray",
  Abt\u00F6nen: "Tint",
  Achse: "Axis",
  "Acht Pluszeichen steigen um die Figur auf und verblassen (Rising Pluses).": "Eight plus signs rise around the figure and fade (Rising Pluses).",
  "Adigun A. Polack": "Adigun A. Polack",
  Airavata: "Airavata",
  "Aktive Ebene, alle Bilder": "Active layer, all frames",
  "Aktive Ebene, dieses Bild": "Active layer, this frame",
  "Aktive Ebene, gew\xE4hlte Bilder {0}\u2013{1}": "Active layer, selected frames {0}\u2013{1}",
  Alle: "All",
  "Alle Bilder dieser Ebene gehen verloren (R\xFCckg\xE4ngig geht).": "All frames on this layer will be lost (Undo works).",
  "Alle Farben sind schon in der Palette.": "All colors are already in the palette.",
  "Alles ausw\xE4hlen": "Select all",
  "Alles zur\xFCcksetzen": "Reset everything",
  Alraune: "Mandrake",
  "Als Kopie bearbeiten": "Edit as copy",
  "Als ZIP speichern": "Save as ZIP",
  "Alt+Klick mit Stift, Radierer, F\xFCllen oder einer Form: Farbe aufnehmen": "Alt+click with pencil, eraser, fill or a shape: pick up color",
  "Alt+Pfeiltasten: Auswahl (oder Bild) um 1 Pixel schieben": "Alt+arrow keys: move selection (or frame) by 1 pixel",
  "Am Schwanz tr\xE4gt er eine scharfe Klinge \u2013 wie ein Skalpell.": "He carries a sharp blade on his tail \u2013 like a scalpel.",
  Animation: "Animation",
  "Animation \xBB{0}\xAB: das Feld spielt die Bilder {1}\u2013{2} ab": "Animation \u201C{0}\u201D: the field plays frames {1}\u2013{2}",
  "Animiert (Tags)": "Animated (tags)",
  "Animierte Fabelwesen, je 16 Bilder mit den Tags \xBBruhig\xAB, \xBBbewegen\xAB, \xBBaktion\xAB und \xBBausruhen\xAB. Sie laufen auch in der Ruhe-Safari. \xBBAls Kopie bearbeiten\xAB legt eins in deine Projekte.": "Animated mythical creatures, 16 frames each with the tags \u201Ccalm\u201D, \u201Cmove\u201D, \u201Caction\u201D and \u201Crest\u201D. They also run in the Rest Safari. \u201CEdit as copy\u201D adds one to your projects.",
  "Ankerpunkt: wo das Spiel die Figur hinstellt, meist zwischen den F\xFC\xDFen": "Anchor point: where the game places the figure, usually between the feet",
  Ankylosaurus: "Ankylosaurus",
  Anlegen: "Create",
  Ansicht: "View",
  "Anzahl Zwischenbilder": "Number of in-between frames",
  "Anzahl der Ecken": "Number of corners",
  "Anzahl der Zacken": "Number of spikes",
  Apollo: "Apollo",
  Ara: "Macaw",
  "Aras k\xF6nnen \xFCber 60 Jahre alt werden.": "Macaws can live over 60 years.",
  Archaeopteryx: "Archaeopteryx",
  Arktis: "Arctic",
  Arm: "Arm",
  "Arm links": "Left arm",
  "Arm rechts": "Right arm",
  Art: "Kind",
  "Art der Verformung": "Type of deformation",
  Asrai: "Asrai",
  "Atlas {0} \xD7 {1} px \xB7 {2} Bilder ({3} verschiedene) \xB7 {4} Animationen": "Atlas {0} \xD7 {1} px \xB7 {2} frames ({3} unique) \xB7 {4} animations",
  "Atlas-Bild plus Daten f\xFCr Phaser, PixiJS, Godot, libGDX u. a.: Animationen aus den Tags, zugeschnitten und mit Rand, als ZIP": "Atlas image plus data for Phaser, PixiJS, Godot, libGDX and more: animations from the tags, trimmed and padded, as a ZIP",
  Atmen: "Breathe",
  "Auf Bilder {0}\u2013{1} anwenden": "Apply to frames {0}\u2013{1}",
  "Auf der aktiven Ebene ist in diesem Bild nichts gezeichnet. Erst eine Figur zeichnen (am besten stehend, Arme etwas vom K\xF6rper weg).": "Nothing is drawn on the active layer in this frame. First draw a figure (ideally standing, arms slightly away from the body).",
  "Auf die gew\xE4hlten Bilder {0}\u2013{1} anwenden": "Apply to the selected frames {0}\u2013{1}",
  "Auf dieser Ebene ist nichts gezeichnet.": "Nothing is drawn on this layer.",
  "Aus der Ansicht von vorn (dieses Bild) und einer von der Seite entsteht die Figur in jeder Blickrichtung \u2014 als neue Bilder hinter diesem, jede mit eigenem Tag. So kann eine Spielfigur in alle Richtungen laufen.": "From the front view (this frame) and one from the side, the sprite is created in every viewing direction \u2014 as new frames behind this one, each with its own tag. This way a game character can walk in all directions.",
  "Aus einem 4\xD74-Tilesheet aufbereitet: Tags \xBBhuepfen\xAB, \xBBsitzen\xAB, \xBBfliegen\xAB, \xBBruhen\xAB mit eigener Dauer je Bild und Sprungbogen. Bild 1 steht auf allen vieren: \u{1F9B4} Gelenke hat daf\xFCr schon den Vierbeiner (Vorlage Hase) eingestellt \u2014 Hoppeln, Grasen und Schwanz wedeln erzeugen neue Bilder. L\xE4uft auch in der Ruhe-Safari (Fantasie, Pixel-Stil).": "Made from a 4\xD74 tilesheet: tags \u201Chop\u201D, \u201Csit\u201D, \u201Cfly\u201D, \u201Crest\u201D each with their own duration per frame and a jump arc. Frame 1 stands on all fours: \u{1F9B4} Joints has already set up the quadruped (template Hare) for this \u2014 hopping, grazing and tail wagging create new frames. Also works in the Rest Safari (fantasy, pixel style).",
  Ausblenden: "Hide",
  "Ausgedacht nach alten Drachensagen: Sein Atem friert alles ein.": "Invented after old dragon legends: its breath freezes everything.",
  "Ausgedacht: Auf seinem Geweih wachsen Moos und Zweige.": "Made up: moss and branches grow on its antlers.",
  "Ausgedacht: Ein Keimling w\xE4chst nur dort, wo es lange still ist.": "Invented: a seedling grows only where it has been still for a long time.",
  "Ausgedacht: Ein Moosling sieht aus wie ein Moosh\xFCgel \u2013 bis er blinzelt.": "Invented: a Mossling looks like a moss hill \u2013 until it blinks.",
  "Ausgedacht: Er duftet nach Kardamom \u2013 Kaffee kam einst \xFCber Arabien in die Welt.": "Invented: It smells of cardamom \u2013 coffee once reached the world via Arabia.",
  "Ausgedacht: Er schwimmt durch die Wolken und singt so tief, dass man es nur im Bauch sp\xFCrt.": "Fictional: It swims through the clouds and sings so deeply that you only feel it in your belly.",
  "Ausgedacht: Er sieht aus wie ein Laubhaufen, bis er sich bewegt.": "Fictional: It looks like a pile of leaves until it moves.",
  "Ausgedacht: Ihr Haus w\xE4chst aus Kristall und leuchtet, wenn es ruhig ist.": "Fictional: Its house grows from crystal and glows when it is calm.",
  "Ausgedacht: Pilzwichtel wohnen unter ihrem eigenen Hut und kommen nur bei Stille heraus.": "Invented: Mushroom Brownies live under their own hat and only come out in silence.",
  "Ausgedacht: Sein Fell ist so leicht, dass es \xFCber die Wiese schwebt.": "Invented: its fur is so light that it floats over the meadow.",
  "Ausgedacht: Sein Fell tr\xE4gt ein Sternbild, und das Geweih glitzert wie Eis.": "Invented: its fur bears a constellation, and the antlers sparkle like ice.",
  "Ausgedacht: Seine Kehle leuchtet wie eine Laterne, wenn er leise quakt.": "Fictional: Its throat glows like a lantern when it croaks softly.",
  "Ausgedacht: Sie ist so langsam, dass auf ihrem Panzer ein kleiner Garten w\xE4chst.": "Invented: it is so slow that a small garden grows on its shell.",
  "Ausgedacht: ein Drachenjunges, das noch Milch statt Feuer spuckt.": "Made up: a baby dragon that still spits milk instead of fire.",
  "Ausgedacht: halb Reh, halb Baumgeist, mit Bl\xFCten im Geweih.": "Invented: half deer, half tree spirit, with blossoms in its antlers.",
  "Ausgedacht: so klein wie eine Libelle und harmlos \u2013 er pustet nur Funken statt Feuer.": "Made up: as small as a dragonfly and harmless \u2013 it only puffs sparks instead of fire.",
  "Ausgedacht: so leicht wie eine Wolke und am liebsten im Halbschlaf.": "Invented: as light as a cloud and most at home half asleep.",
  "Ausschlag (px)": "Amplitude (px)",
  Ausschneiden: "Cut",
  Auswahl: "Selection",
  "Auswahl (oder ganzes Bild) dieser Ebene wird der Stempel": "selection (or whole image) of this layer becomes the stamp",
  "Auswahl aufheben": "Clear selection",
  "Auswahl leeren": "Clear selection",
  Ausw\u00E4hlen: "Select",
  Aziza: "Aziza",
  "Aziza sind hilfreiche Waldgeister aus Westafrika, die J\xE4gern Wissen schenken.": "Aziza are helpful forest spirits from West Africa who give hunters knowledge.",
  Baal: "Baal",
  "Baal war ein Gott im alten Syrien; sp\xE4tere Sagen machten einen D\xE4monenf\xFCrsten daraus.": "Baal was a god in ancient Syria; later legends turned him into a demon prince.",
  "Banner 128\xD732": "Banner 128\xD732",
  Banshee: "Banshee",
  Basilisk: "Basilisk",
  Baumriese: "Tree giant",
  Bauplan: "Blueprint",
  Bearbeiten: "Edit",
  Becken: "Pelvis",
  Befehle: "Commands",
  "Bei +90\xB0 um y zeigt der K\xF6rper genau dieses Bild; dazwischen entstehen die \xDCberg\xE4nge": "At +90\xB0 around y the body shows exactly this frame; the transitions are created in between",
  "Bei Gefahr rollt es sich zu einer Kugel aus Schuppen zusammen.": "When in danger, it rolls up into a ball of scales.",
  "Bei Rentieren tragen auch die Weibchen ein Geweih.": "Reindeer: the females also bear antlers.",
  "Bei Seepferdchen tr\xE4gt der Vater die Jungen aus.": "In seahorses, the father carries the young.",
  "Bei vielen indigenen V\xF6lkern Nordamerikas macht der Donnervogel mit seinen Fl\xFCgeln das Gewitter.": "In many Indigenous cultures of North America, the Thunderbird makes the thunderstorm with its wings.",
  "Beim Fressen kniet das Warzenschwein oft auf seinen Vorderbeinen.": "When eating, the warthog often kneels on its front legs.",
  Bein: "Leg",
  "Bein links": "Leg left",
  "Bein rechts": "Right leg",
  "Bereich mit Shift+Klick w\xE4hlen, dann benennen (z. B. \xBBlaufen\xAB)": "Select an area with Shift+click, then name it (e.g. \u201Cwalk\u201D)",
  "Bereich {0}\u2013{1}": "Range {0}\u2013{1}",
  Bewegung: "Motion",
  "Biegt sich hin und her, unten bleibt fest (Gras, Baum, Fahne, Flamme).": "Bends back and forth, bottom stays fixed (grass, tree, flag, flame).",
  Bigfoot: "Bigfoot",
  Bild: "Frame",
  "Bild als Stempel laden": "Load image as stamp",
  "Bild kopieren (\u29C9), dort Punkte verschieben, zur\xFCck aufs erste Bild: f\xFCgt die \xDCberg\xE4nge dazwischen ein": "Copy image (\u29C9), move points there, back to the first image: inserts the in-betweens",
  "Bild leeren": "Clear frame",
  "Bild l\xF6schen": "Delete frame",
  "Bild nicht lesbar": "Image not readable",
  "Bild verdoppeln": "Duplicate frame",
  "Bild {0}": "Frame {0}",
  "Bild {0} ist {1} leer \u2014 dort geh\xF6rt die Seitenansicht hin.": "Frame {0} is {1} empty \u2014 the side view belongs there.",
  "Bild {0}{1}": "Frame {0}{1}",
  Bilder: "Frames",
  "Bilder erzeugen": "Generate frames",
  "Bilder je Abschnitt": "Frames per section",
  "Bilderreihe eingeklappt": "Frame strip collapsed",
  "Bilderreihe einklappen (mehr Platz f\xFCr die Leinwand)": "collapse the frame strip (more room for the canvas)",
  "Bilderreihe zeigen": "Show frame row",
  "Bilderreihe: Shift+Klick: Bereich \xB7 Strg+Klick oder Rechtsklick: einzelne Bilder \xB7 \u{1F5D1} l\xF6scht alle gew\xE4hlten": "Frame strip: Shift+click: range \xB7 Ctrl+click or right-click: single frames \xB7 \u{1F5D1} deletes all selected",
  Bildgr\u00F6\u00DFe: "Frame size",
  "Bildschirm / Szene": "Screen / scene",
  "Blasen schweben wackelnd nach oben, dazwischen springen Tropfen; nahtlose Schleife (unter Wasser, Regen, Brunnen).": "Bubbles wobble upward, with droplets jumping in between; seamless loop (underwater, rain, fountain).",
  Blau: "Blue",
  "Blauer Mann von Minch": "Blue Man of Minch",
  "Blick schr\xE4g von oben (f\xFCr Spiele mit Draufsicht); 0 = genau von der Seite. Die F\xFC\xDFe bleiben stehen.": "View from an angle above (for top-down games); 0 = straight from the side. The feet stay in place.",
  "Blickrichtung im Seitenbild": "Facing direction in the side view",
  Blickrichtungen: "Viewing directions",
  Blickwinkel: "Viewing angle",
  Blinken: "Blink",
  Blitz: "Lightning",
  Block: "Block",
  Bl\u00E4tterwicht: "Leaf Wight",
  Boa: "Boa",
  "Boas sind nicht giftig \u2013 sie halten ihre Beute mit ihren Windungen fest.": "Boas are not venomous \u2013 they hold their prey in their coils.",
  Bodenkreis: "Ground circle",
  Bogen: "Arc",
  "Boxen und Anker des vorigen Bildes \xFCbernehmen": "Take over boxes and anchor from the previous frame",
  "Boxen und Anker dieses Bildes in alle Bilder kopieren": "copy the boxes and anchor of this frame to all frames",
  "Boxen und Anker dieses Bildes l\xF6schen": "Delete boxes and anchor of this frame",
  Brachiosaurus: "Brachiosaurus",
  "Brauchen sie eine eigene Ebene? Sind sie Farbe im Bild?": "Do they need their own layer? Are they color in the image?",
  Breite: "Width",
  "Breite und H\xF6he als Zweierpotenz (n\xF6tig f\xFCr manche Mobilger\xE4te und Kompression)": "Width and height as a power of two (needed for some mobile devices and compression)",
  "Breite und H\xF6he \xE4ndern sich im gleichen Verh\xE4ltnis": "Width and height change in the same proportion",
  Brownie: "Brownie",
  "Bubblegum 16": "Bubblegum 16",
  "Bug links (Schulter)": "Left shoulder",
  "Bug rechts (Schulter)": "Bug right (shoulder)",
  "CGA Palette 1 (High)": "CGA Palette 1 (High)",
  "Chinesische Meerleute, deren Tr\xE4nen zu Perlen werden.": "Chinese merfolk whose tears turn into pearls.",
  Clownfisch: "Clownfish",
  "Clownfische wohnen in Seeanemonen, deren Nesseln ihnen nichts tun.": "Clownfish live in sea anemones, whose stings don\u2019t harm them.",
  "Commodore 64": "Commodore 64",
  Compsognathus: "Compsognathus",
  "Dabei rechnet das Spiel die Boxen vorher an die Stelle der Figur in der Welt um (Position minus Anker).": "The game first converts the boxes to the figure's position in the world (position minus anchor).",
  Dachs: "Badger",
  "Dachse graben riesige Baue mit vielen G\xE4ngen, die oft \xFCber Generationen bewohnt werden.": "Badgers dig huge burrows with many tunnels, often inhabited for generations.",
  "Daf\xFCr braucht es {0} freie Bilder (h\xF6chstens {1}).": "This requires {0} free frames (at most {1}).",
  "Daf\xFCr sind nicht genug Bilder frei (h\xF6chstens {0}).": "There are not enough free frames for this (at most {0}).",
  "Daf\xFCr sind nicht mehr genug Bilder frei (h\xF6chstens {0}).": "Not enough frames are free for this (at most {0}).",
  "Das Bild wird in Originalgr\xF6\xDFe gelesen. Im Dialog stellst du Raster (gro\xDFe quadratische Bilder: 4\xD74-Sprite-Sheet mit Tags je Zeile), Bildgr\xF6\xDFe, Hintergrund und Farbanzahl ein. Animierte GIFs werden direkt mit allen Bildern \xFCbernommen.": "The image is read at its original size. In the dialog you set the grid (large square images: 4\xD74 sprite sheet with tags per row), frame size, background and number of colors. Animated GIFs are imported directly with all their frames.",
  "Das Einhorn ist das Wappentier Schottlands.": "The unicorn is the national animal of Scotland.",
  "Das Fenster zeigt, wie gro\xDF die Auswahl mindestens sein muss. Ragt die Bewegung dar\xFCber hinaus, wird sie abgeschnitten.": "The window shows how large the selection must be at minimum. If the motion extends beyond it, it gets cut off.",
  "Das Gehirn des Stegosaurus war nur etwa so gro\xDF wie eine Walnuss.": "The brain of the stegosaurus was only about the size of a walnut.",
  "Das Horn des Nashorns besteht aus Keratin \u2013 wie unsere Fingern\xE4gel.": "Rhino horn is made of keratin \u2013 like our fingernails.",
  "Das Prisma bricht einen wei\xDFen Strahl: links f\xE4llt er ein, rechts f\xE4chert er sich in Spektralfarben auf.": "The prism splits a white beam: it enters on the left, and on the right fans out into spectral colors.",
  "Das Projekt ist danach weg.": "The project is gone afterward.",
  "Das Seitenbild sitzt": "The side view sits",
  "Das Ungeheuer von Loch Ness: oft gesucht, nie gefunden.": "The Loch Ness Monster: often searched for, never found.",
  "Das aktuelle Bild ist leer \u2014 hier geh\xF6rt die Ansicht von vorn hin.": "The current frame is empty \u2014 this is where the front view belongs.",
  "Das chinesische Gl\xFCckstier zeigt sich nur in friedlichen Zeiten.": "The Chinese lucky beast appears only in peaceful times.",
  "Das gefl\xFCgelte Pferd Pegasus ist auch ein Sternbild am Herbsthimmel.": "The winged horse Pegasus is also a constellation in the autumn sky.",
  "Das importierte Bild ({0}\xD7{1}) ist gr\xF6\xDFer als die Leinwand und wurde oben links abgeschnitten.": "The imported image ({0}\xD7{1}) is larger than the canvas and was cropped at the top left.",
  "Das ist keine PixelWeave-Projektdatei.": "That is not a PixelWeave project file.",
  "Das schottische Wasserpferd lockt Reiter ins Wasser.": "The Scottish water horse lures riders into the water.",
  Datei: "File",
  Dauer: "Duration",
  "Dauer (ms)": "Duration (ms)",
  "DawnBringer 16": "DawnBringer 16",
  "DawnBringer 32": "DawnBringer 32",
  "Dazu kommt je Boxart eine eigene Figur (\xBB{0} K\xF6rper\xAB, \xBB\u2026 Treffer\xAB). Ihr Skript macht sie unsichtbar und l\xE4sst sie der Figur folgen \u2014 abfragen mit \xBBwird [\u2026 Treffer] ber\xFChrt?\xAB. Alle Dateien zusammen hochladen und die Figur nicht umbenennen.": "In addition, each box art gets its own sprite (\u201C{0} Body\u201D, \u201C\u2026 Hits\u201D). Your script makes it invisible and lets it follow the sprite \u2014 query with \u201Cis [\u2026 Hits] touched?\u201D. Upload all files together and do not rename the sprite.",
  Deckkraft: "Opacity",
  "Deckkraft-Schwelle": "Opacity threshold",
  "Demo: {0}": "Demo: {0}",
  "Der Basilisk, \xBBkleiner K\xF6nig\xAB der Schlangen, sollte mit seinem Blick versteinern.": "The basilisk, \u201Clittle king\u201D of serpents, was said to petrify with its gaze.",
  "Der Effekt braucht mindestens zwei Bilder je Abschnitt. W\xE4hle mehr Bilder oder f\xFCge Zwischenbilder ein.": "The effect needs at least two frames per section. Choose more frames or insert in-between frames.",
  "Der Effekt lie\xDF sich nicht erzeugen: f\xFCr die Form fehlt ein K\xF6rper oder es ist kein Platz f\xFCr neue Bilder.": "The effect could not be created: the shape lacks a body or there is no room for new frames.",
  "Der Faun mit Bocksbeinen ist ein Waldgeist aus der r\xF6mischen Sage.": "The faun with goat legs is a forest spirit from Roman legend.",
  "Der Hintergrund wird aus dem Rand gesch\xE4tzt (auch Verlauf oder Schachbrett). An Kanten h\xE4lt das Entfernen an; Kantenpixel bekommen die reine Farbe der Figur statt eines hellen Saums.": "The background is estimated from the edge (also gradient or checkerboard). Removal stops at edges; edge pixels get the pure color of the figure instead of a light fringe.",
  "Der Hobgoblin ist der gr\xF6\xDFere, meist gutm\xFCtige Vetter des Goblins.": "The hobgoblin is the larger, mostly good-natured cousin of the goblin.",
  "Der Inhalt bleibt mittig; was \xFCber den Rand ragt, wird abgeschnitten.": "The content stays centered; what extends beyond the edge is cut off.",
  "Der Kreis liegt um die F\xFC\xDFe der Figur auf allen sichtbaren Ebenen und kommt auf die aktive Ebene (am besten eine eigene). \xBBkreisen\xAB wiederholt sich nahtlos \u2013 im Spiel als Schleife abspielen.": "The circle lies around the character's feet on all visible layers and goes onto the active layer (ideally its own). \u201Corbit\u201D repeats seamlessly \u2013 play it as a loop in the game.",
  "Der Kreis l\xE4dt sich auf, dann schie\xDFt eine S\xE4ule aus Licht hoch und wird schmaler (Pillar of Light).": "The circle charges up, then a pillar of light shoots up and gets narrower (Pillar of Light).",
  "Der K\xF6rper dreht sich einmal um die senkrechte Achse, wirklich in 3D: Kanten und Fl\xE4chen wandern, das Licht bleibt oben links.": "The body rotates once around the vertical axis, truly in 3D: edges and faces move, the light stays top left.",
  "Der K\xF6rper dreht sich in Viertelschritten und zeigt jede Seite in einer eigenen Palettenfarbe (ab \xBBFarbe Nr.\xAB).": "The body rotates in quarter steps and shows each side in its own palette color (starting at \u201CColor No.\u201D).",
  "Der K\xF6rper schl\xE4gt einmal nach vorn \xFCber \u2013 Boden und Deckel kommen nacheinander ins Bild.": "The body swings once forward \u2013 floor and lid come into view one after another.",
  "Der Ph\xF6nix verbrennt am Ende seines Lebens und steigt aus der Asche neu empor.": "The phoenix burns at the end of its life and rises anew from the ashes.",
  "Der Schwanz kann bis zu vier Haken haben. Die Spitze bleibt, wo sie ist; die Haken verteilen sich gleichm\xE4\xDFig.": "The tail can have up to four hooks. The tip stays where it is; the hooks are spaced evenly.",
  "Der Stamm bleibt stehen, nur die Krone wiegt sich im Wind: Eine Auswahl sagt der Bewegung, wo sie wirken soll.": "The trunk stays put, only the crown sways in the wind: a selection tells the movement where it should act.",
  "Der Stiermensch lebte im Labyrinth von Kreta, bis Theseus ihn besiegte.": "The Minotaur lived in the Labyrinth of Crete until Theseus defeated it.",
  "Der T. rex hatte winzige Arme, aber Z\xE4hne so lang wie Bananen.": "T. rex had tiny arms, but teeth as long as bananas.",
  "Der Teufel aus Goethes \xBBFaust\xAB \u2013 der Gelehrte Faust schlie\xDFt mit ihm eine Wette ab.": "The devil from Goethe's \u201CFaust\u201D \u2013 the scholar Faust makes a wager with him.",
  "Der Waldmensch Nordamerikas \u2013 angebliche Fu\xDFspuren gibt es viele, Beweise keine.": "North America's Bigfoot \u2014 there are many alleged footprints, but no proof.",
  "Der chinesische Gl\xFCcksvogel steht f\xFCr Harmonie \u2013 oft zusammen mit dem Drachen.": "The Chinese lucky bird stands for harmony \u2013 often together with the dragon.",
  "Der dreik\xF6pfige Hund bewachte in der griechischen Sage den Eingang zur Unterwelt.": "The three-headed dog guarded the entrance to the underworld in Greek myth.",
  "Der ein\xE4ugige Riese Polyphem sperrte in der Odyssee Odysseus in seine H\xF6hle.": "In the Odyssey, the one-eyed giant Polyphemus trapped Odysseus in his cave.",
  "Der gr\xF6\xDFte Vogel der Welt kann nicht fliegen, aber schneller laufen als ein Pferd.": "The world's largest bird cannot fly, but can run faster than a horse.",
  "Der irische Schuster-Kobold versteckt seinen Goldtopf am Ende des Regenbogens.": "The Irish shoemaker goblin hides his pot of gold at the end of the rainbow.",
  "Der irische kopflose Reiter tr\xE4gt seinen Kopf unter dem Arm.": "The Irish headless rider carries his head under his arm.",
  "Der japanische Enenra besteht aus Rauch und zeigt sich nur reinen Herzen.": "The Japanese Enenra is made of smoke and reveals itself only to pure hearts.",
  "Der lange Zahn des Narwals wird bis zu drei Meter lang.": "The narwhal's long tusk grows up to three meters long.",
  "Der riesige Schnabel des Tukans ist innen hohl und daher ganz leicht.": "The toucan's huge beak is hollow inside and therefore very light.",
  "Der wei\xDFe Elefant tr\xE4gt in indischen Sagen den Gewittergott Indra.": "In Indian legends, the white elephant carries the storm god Indra.",
  "Der \xBBSchneemensch\xAB des Himalaya; vermutete Spuren stammten meist von B\xE4ren.": "The Himalayan \u201CSnowman\u201D; suspected tracks mostly came from bears.",
  Design: "Theme",
  Dichte: "Density",
  "Die Alraune ist eine echte Pflanze; ihre Wurzel sieht aus wie ein kleiner Mensch.": "The mandrake is a real plant; its root looks like a little human.",
  "Die Begleiterin unten rechts: 64\xD764, Tags von \xBBidle\xAB \xFCber \xBBhallo\xAB und \xBBumschauen\xAB bis \xBBschlafen\xAB. Als Kopie bearbeiten und ihr ein neues Outfit malen!": "The companion at the bottom right: 64\xD764, tags from \u201Cidle\u201D through \u201Chello\u201D and \u201Clook around\u201D to \u201Csleep\u201D. Edit as a copy and paint her a new outfit!",
  "Die Bewegung bleibt in der Auswahl.": "The motion stays within the selection.",
  "Die Bewegung braucht mindestens {0}{1} \xD7 {2} px; was dar\xFCber hinausragt, wird abgeschnitten. W\xE4hle ein gr\xF6\xDFeres St\xFCck aus.": "The movement needs at least {0}{1} \xD7 {2} px; anything beyond that is cut off. Select a larger piece.",
  "Die Figur blitzt kurz wei\xDF auf, dann klingt ein gr\xFCner Schimmer ab (Mint Glow).": "The figure briefly flashes white, then a green shimmer fades out (Mint Glow).",
  "Die Figur friert mit Reif an, Eissplitter platzen nach au\xDFen und fallen, am Boden bildet sich Frost (Frost Burst).": "The sprite freezes over with frost, ice shards burst outward and fall, frost forms on the ground (Frost Burst).",
  "Die Figur f\xFCllt die Leinwand fast aus. Licht, Ringe und Pluszeichen brauchen Platz drumherum: erst Bild \u2192 Leinwandgr\xF6\xDFe vergr\xF6\xDFern (etwa aufs Doppelte), sonst werden sie abgeschnitten.": "The sprite nearly fills the canvas. Light, rings and plus signs need space around them: first Frame \u2192 Canvas size, enlarge it (about double), otherwise they get cut off.",
  "Die Figur im Seitenbild schaut nach": "The figure in the side image looks toward",
  "Die Figur zerf\xE4llt in sechs Streifen, die immer weiter auseinanderzittern; beim Erscheinen schnappen sie zur\xFCck (Glitch Slices).": "The figure breaks into six strips that jitter further and further apart; when appearing, they snap back (Glitch Slices).",
  "Die Haarpinsel an den Ohren helfen ihm vielleicht beim H\xF6ren.": "The ear tufts may help it hear.",
  "Die Harpyie ist einer der st\xE4rksten Greifv\xF6gel der Welt.": "The harpy is one of the strongest birds of prey in the world.",
  "Die Inseln passen geordnet nicht auf die Leinwand \u2014 erst die Leinwand vergr\xF6\xDFern.": "The islands don\u2019t fit on the canvas in order \u2014 enlarge the canvas first.",
  "Die Kugel wird zur Glaslinse: Sie vergr\xF6\xDFert, was auf den anderen Ebenen dahinter liegt, atmet und l\xE4sst einen Lichtfleck um den Rand wandern.": "The ball becomes a glass lens: it magnifies what's behind it on the other layers, breathes, and lets a light spot travel around the edge.",
  "Die Kugel wird zur Linse: Sie vergr\xF6\xDFert, was auf den Ebenen dahinter liegt, und ein Lichtfleck wandert \xFCber das Glas.": "The sphere becomes a lens: it magnifies what lies on the layers behind it, and a light spot moves across the glass.",
  "Die K\xF6lner Heinzelm\xE4nnchen erledigten nachts heimlich die Arbeit der Leute.": "The Heinzelm\xE4nnchen of Cologne secretly did people's work at night.",
  "Die Mur\xE4ne \xF6ffnet st\xE4ndig ihr Maul \u2013 nicht zum Drohen, sondern zum Atmen.": "The moray constantly opens its mouth \u2013 not to threaten, but to breathe.",
  "Die Palette ist voll.": "The palette is full.",
  "Die Palettenfarben von \u2026 bis rotieren (Wasserfall, Lava, Neon).": "The palette colors from \u2026 to rotate (waterfall, lava, neon).",
  "Die Pixel sind": "The pixels are",
  "Die Riesen der nordischen Sage wohnen in J\xF6tunheim.": "The giants of Norse legend live in J\xF6tunheim.",
  "Die Rundum-Ansichten lie\xDFen sich nicht erzeugen (Seitenbild fehlt oder kein Platz f\xFCr neue Bilder).": "The turnaround views could not be generated (side view missing or no room for new frames).",
  "Die Schattierung folgt dem Umriss: hell in der Mitte, zu allen R\xE4ndern dunkler. So wirkt die Figur aufgeblasen. Besser eine Lichtquelle w\xE4hlen (z. B. oben links) und nur die abgewandte Seite abdunkeln.": "The shading follows the outline: light in the middle, darker toward all edges. That makes the figure look inflated. Better to choose a light source (e.g. top left) and only darken the side facing away.",
  "Die Sphinx von Gizeh ist \xFCber 4500 Jahre alt; die griechische Sphinx stellte R\xE4tsel.": "The Sphinx of Giza is over 4500 years old; the Greek Sphinx posed riddles.",
  "Die Spiel-Engine (Godot, Unity, Phaser, eigenes Spiel \u2026) zeichnet nur das PNG. Die Boxen liest sie aus dem JSON und rechnet damit \u2013 gezeichnet werden sie nie, darum sind sie unsichtbar. Getroffen ist, wenn sich zwei Rechtecke \xFCberschneiden:": "The game engine (Godot, Unity, Phaser, your own game \u2026) only draws the PNG. It reads the boxes from the JSON and calculates with them \u2013 they are never drawn, so they're invisible. A hit happens when two rectangles overlap:",
  "Die Stufen einer Linie wechseln ihre L\xE4nge sprunghaft (z. B. 1-2-1-3). Gerade Linien haben gleich lange Stufen (2-2-2 oder 2-1-2-1), Kurven werden gleichm\xE4\xDFig l\xE4nger oder k\xFCrzer (3-2-1).": "The steps of a line change length abruptly (e.g. 1-2-1-3). Straight lines have equal-length steps (2-2-2 or 2-1-2-1), curves grow or shrink evenly (3-2-1).",
  "Die Waffe bewegt die ganze aktive Ebene. W\xE4hl sie mit dem Zauberstab (W) oder Lasso und leg sie auf eine eigene Ebene \u2014 dann bleibt die Figur stehen.": "The weapon moves the entire active layer. Select it with the Magic Wand (W) or Lasso and put it on its own layer \u2013 then the figure stays still.",
  "Die Zauberin Kirke verwandelte in der Odyssee die Gef\xE4hrten des Odysseus in Schweine.": "In the Odyssey, the sorceress Circe turned Odysseus' companions into pigs.",
  "Die gemalten Bilder bleiben, der Effekt l\xE4uft dar\xFCber auf einer neuen Ebene \xBBEffekt\xAB und folgt der Figur. Zwischenbilder sind Kopien des Bilds davor \u2013 du kannst sie danach \xFCbermalen. Die Dauer oben gilt dann f\xFCr alle Bilder der Strecke.": "The painted frames stay; the effect runs over them on a new \u201CEffect\u201D layer and follows the figure. In-between frames are copies of the frame before \u2013 you can paint over them afterward. The duration above then applies to all frames of the span.",
  "Die irische Banshee klagt laut \u2013 eine Ruhe-Safari ist nichts f\xFCr sie.": "The Irish Banshee wails loudly \u2013 a quiet safari is not for her.",
  "Die japanische Schneefrau erscheint in Schneest\xFCrmen.": "The Japanese snow woman appears in snowstorms.",
  "Die nordische Sage kennt Licht- und Dunkelelfen, die unter der Erde wohnen.": "Norse lore knows light and dark elves who live underground.",
  "Diese Datei konnte nicht als Bild gelesen werden.": "This file could not be read as an image.",
  "Diese Ebene ist ausgeblendet \u2014 erst einblenden (\u{1F441}), dann zeichnen.": "This layer is hidden \u2014 show it first (\u{1F441}), then draw.",
  "Diese Farbe wird benutzt. Entfernen macht diese Pixel durchsichtig.": "This color is in use. Removing it makes these pixels transparent.",
  "Diese Palette gibt es bei Lospec nicht, oder Lospec ist von hier aus nicht erreichbar. Die eingebauten Paletten oben gehen immer.": "This palette does not exist at Lospec, or Lospec is unreachable from here. The built-in palettes above always work.",
  "Dieses Bild leeren, alle Ebenen (Strg+Z holt es zur\xFCck)": "Clear this frame, all layers (Ctrl+Z brings it back)",
  "Dieses Bild lie\xDF sich nicht laden.": "This image could not be loaded.",
  "Dither: nur jedes zweite Pixel (Schachbrett) \u2013 f\xFCr Verl\xE4ufe": "Dither: only every second pixel (checkerboard) \u2013 for gradients",
  Dithering: "Dithering",
  Doktorfisch: "Surgeonfish",
  Donnervogel: "Thunderbird",
  "Doppelklick: umbenennen": "Double-click: rename",
  Doppelring: "Double ring",
  "Doppelte teilen": "share duplicates",
  Drachenberge: "Dragon mountains",
  Draugr: "Draugr",
  Drehen: "Rotate",
  "Drehen um": "Rotate by",
  "Dreht sich in 3D mit Perspektive um die senkrechte Achse (M\xFCnze, Schild, Portal-Tor); \xFCber 90\xB0 sieht man die R\xFCckseite.": "Rotates in 3D with perspective around the vertical axis (coin, shield, portal gate); beyond 90\xB0 you see the back.",
  "Dreht sich um die Mitte (M\xFCnze, Rad, Stern).": "Rotates around the center (coin, wheel, star).",
  "Drehung (Doppelklick: 0\xB0)": "Rotation (double-click: 0\xB0)",
  "Drehwinkel in Grad": "Rotation angle in degrees",
  "Drehwinkel von \u2212360\xB0 bis 360\xB0: plus = im Uhrzeigersinn. Der Ausschnitt wird gr\xF6\xDFer, damit alles hineinpasst. Ohne Gl\xE4tten, die Mitte bleibt. Was \xFCber die Leinwand hinausragt, wird abgeschnitten.": "Rotation angle from \u2212360\xB0 to 360\xB0: plus = clockwise. The crop grows so everything fits. Without smoothing, the center stays. Anything extending beyond the canvas is cut off.",
  Dreieck: "Triangle",
  Dryade: "Dryad",
  Dschinn: "Djinn",
  "Dschinn sind Geister aus arabischen Sagen \u2013 der Flaschengeist aus Aladin ist einer.": "Djinn are spirits from Arabic legends \u2013 the genie from a bottle in Aladdin is one.",
  Dschungel: "Jungle",
  "Du zeichnest die Figur nur einmal. Mit Gelenken bewegt sie das Studio f\xFCr dich und macht daraus eine Animation.": "You draw the figure only once. With joints the studio moves it for you and turns it into an animation.",
  Dullahan: "Dullahan",
  Dunkelelf: "Dark elf",
  "Dupliziere das Bild und w\xE4hle mehrere Bilder mit Shift+Klick in der Zeitleiste.": "Duplicate the frame and select several frames with Shift+click in the timeline.",
  "Durch seinen hohlen Kopfkamm konnte er tiefe T\xF6ne blasen wie eine Posaune.": "Through his hollow head crest he could blow deep tones like a trombone.",
  "EGE (hell)": "EGE (light)",
  "Ebene 1": "Layer 1",
  "Ebene l\xF6schen": "Delete layer",
  "Ebene umbenennen": "Rename layer",
  "Ebene verdoppeln": "Duplicate layer",
  "Ebene {0}": "Layer {0}",
  "Ebene \xBB{0}\xAB l\xF6schen?": "Delete layer \u201C{0}\u201D?",
  Ecken: "Corners",
  Effekt: "Effect",
  "Effekt auf neue Ebene": "Effect on new layer",
  "Effekte fest in die Pixel aller Bilder schreiben; neue Farben kommen in die Palette": "Bake effects permanently into the pixels of all frames; new colors go into the palette",
  "Effekte, die die Pixel nicht ver\xE4ndern und in allen Bildern wirken.": "Effects that don't change the pixels and apply in all frames.",
  Eichh\u00F6rnchen: "Squirrel",
  Eigene: "Custom",
  "Eigenes Muster": "Custom pattern",
  "Ein 3D-K\xF6rper als Vektorform kennt seine Seiten. Darum dreht er sich wirklich, statt nur sein Bild zu drehen.": "A 3D body as a vector shape knows its sides. That\u2019s why it truly rotates instead of just rotating its image.",
  "Ein Eiselementar aus Splittern und Schneeflocken.": "An ice elemental made of splinters and snowflakes.",
  "Ein Erdelementar aus Fels und Moos.": "An earth elemental made of rock and moss.",
  "Ein Fabelvogel aus der Pfalz: halb Huhn, halb Ente, mit Geweih \u2013 man f\xE4ngt ihn nur nachts mit Sack und Laterne.": "A mythical bird from the Palatinate: half chicken, half duck, with antlers \u2013 you can only catch it at night with a sack and lantern.",
  "Ein Feuerelementar; Paracelsus nannte Feuergeister \xBBSalamander\xAB.": "A fire elemental; Paracelsus called fire spirits \u201CSalamanders\u201D.",
  "Ein Geist hat keine Beine, nur ein langes Kleid. W\xE4hle die Beine ab: Dann gibt es dort keine Gelenke mehr, und das Kleid bleibt ganz.": "A ghost has no legs, only a long robe. Deselect the legs: then there are no joints there anymore, and the robe stays intact.",
  "Ein Haken macht den Schwanz steif wie einen Stab. Mit mehr Haken schwingt er weich, die Spitze folgt etwas sp\xE4ter.": "One hook makes the tail stiff like a rod. With more hooks it swings softly, the tip follows slightly later.",
  "Ein Igel hat etwa 6000 bis 8000 Stacheln.": "A hedgehog has about 6000 to 8000 spines.",
  "Ein Lichtstrahl f\xE4llt von oben auf die Figur und wird schmaler, bis er weg ist (Light Pillar).": "A beam of light falls from above onto the figure and narrows until it is gone (Light Pillar).",
  "Ein Luftelementar: Die Antike z\xE4hlte Luft zu den vier Elementen.": "An air elemental: antiquity counted air among the four elements.",
  "Ein Oktopus hat drei Herzen und kann in Sekunden seine Farbe \xE4ndern.": "An octopus has three hearts and can change its color in seconds.",
  "Ein Ring zeichnet sich selbst, acht Runen springen auf, wo die Linie vorbeikommt; beim Kreisen l\xE4uft ein Licht herum (Rune Ring).": "A ring draws itself, eight runes pop up where the line passes; while circling, a light runs around (Rune Ring).",
  "Ein Schemen ist ein Schattenbild \u2013 man sieht ihn nur aus dem Augenwinkel.": "A shade is a shadowy figure \u2013 you only see it out of the corner of your eye.",
  "Ein Siegel aus 13 \xD7 13 Pixeln f\xE4llt von oben und stempelt sich platt auf den Boden, 1,7-fach breit gequetscht (Sigil Stamp).": "A 13 \xD7 13 pixel seal falls from above and stamps itself flat onto the ground, squashed 1.7\xD7 wide (Sigil Stamp).",
  "Ein Ungeheuer aus einem Unsinnsgedicht von Lewis Carroll (\xBBAlice hinter den Spiegeln\xAB).": "A monster from a nonsense poem by Lewis Carroll (\u201CThrough the Looking-Glass\u201D).",
  "Ein Wasserelementar; Paracelsus nannte Wassergeister \xBBUndinen\xAB.": "A water elemental; Paracelsus called water spirits \u201CUndines\u201D.",
  "Ein Wiederg\xE4nger aus isl\xE4ndischen Sagas, der Grabh\xFCgel bewacht.": "An undead revenant from Icelandic sagas that guards burial mounds.",
  "Ein Wintergeist aus Sagen der Algonkin-V\xF6lker Nordamerikas, Sinnbild f\xFCr Hunger und K\xE4lte.": "A winter spirit from the legends of the Algonquian peoples of North America, a symbol of hunger and cold.",
  "Ein bayerisches Fabeltier aus Hase, Ente und Reh \u2013 mit Geweih und Fl\xFCgeln.": "A Bavarian mythical creature made of hare, duck and deer \u2014 with antlers and wings.",
  "Ein besonders m\xE4chtiger Feuer-Dschinn aus \xBBTausendundeine Nacht\xAB.": "A particularly powerful fire djinn from \u201COne Thousand and One Nights.\u201D",
  "Ein roter Drache ist das Wappentier von Wales.": "A red dragon is the national emblem of Wales.",
  "Ein schottischer Bachgeist, dessen Muschelmantel bei jedem Schritt klappert.": "A Scottish stream spirit whose shell cloak clatters with every step.",
  "Ein schottischer Hausgeist, der nachts putzt \u2013 Lohn: eine Schale Milch.": "A Scottish household spirit that cleans at night \u2013 payment: a bowl of milk.",
  "Ein untoter Zauberer aus Fantasy-Spielen.": "An undead wizard from fantasy games.",
  "Ein wei\xDFer Strahl f\xE4llt von links auf das Prisma und f\xE4chert sich rechts in die Spektralfarben auf; die Strahlen flimmern.": "A white beam falls from the left onto the prism and fans out on the right into the spectral colors; the rays shimmer.",
  "Ein zackiger Blitz schl\xE4gt von oben in die Figur, sie blitzt wei\xDF auf, Funken spr\xFChen (Lightning Strike). Jedes Bild zuckt anders.": "A jagged bolt strikes the sprite from above, it flashes white, sparks fly (Lightning Strike). Each frame twitches differently.",
  Einblenden: "Show",
  "Eine Farbe liegt als 1 Pixel breites Band genau zwischen zwei anderen und folgt deren Kante. Das betont die Pixelstufen; die \xDCberg\xE4nge versetzen oder das Band unterbrechen.": "A color sits as a 1-pixel-wide band exactly between two others and follows their edge. This emphasizes the pixel steps; offset the transitions or break up the band.",
  "Eine Linie, ein Rechteck oder ein W\xFCrfel bleibt eine Form, die du sp\xE4ter noch ziehen kannst. Erst \xBBRastern\xAB macht daraus Pixel.": "A line, a rectangle or a cube stays a shape you can still drag later. Only \u201CRasterize\u201D turns it into pixels.",
  "Eine Zahl wie \xBB+30\xAB springt neben der Figur auf, steigt und verblasst (Heal Number).": "A number like \u201C+30\u201D pops up next to the figure, rises and fades (Heal Number).",
  "Eine dieser Ebenen ist ausgeblendet \u2014 erst einblenden (\u{1F441}).": "One of these layers is hidden \u2014 show it first (\u{1F441}).",
  "Eine goldene Linie l\xF6scht die Figur von oben nach unten und druckt sie beim Erscheinen Zeile f\xFCr Zeile wieder hin (Scan Beam).": "A golden line erases the figure from top to bottom and prints it back line by line as it appears (Scan Beam).",
  "Einer der kleinsten Dinosaurier: kaum gr\xF6\xDFer als ein Huhn und sehr flink.": "One of the smallest dinosaurs: hardly bigger than a chicken and very nimble.",
  Einf\u00FCgen: "Paste",
  Einhorn: "Unicorn",
  Einpassen: "Fit",
  "Eins h\xE4lt immer Wache, w\xE4hrend die anderen nach Futter graben.": "One always keeps watch while the others dig for food.",
  Einsiedlerkrebs: "Hermit crab",
  "Einstellungen schlie\xDFen": "Close settings",
  "Einstellungen schlie\xDFen (das Werkzeug bleibt gew\xE4hlt; Klick auf das Werkzeug \xF6ffnet sie wieder)": "Close settings (the tool stays selected; clicking the tool opens them again)",
  "Einstellungen: {0}": "Settings: {0}",
  "Einzelne Pixel": "Single pixels",
  Eis: "Ice",
  Eisb\u00E4r: "Polar bear",
  Eisdrache: "Ice Dragon",
  Eisgeist: "Ice Ghost",
  Elefant: "Elephant",
  "Elefanten h\xF6ren \xFCber die F\xFC\xDFe: Sie sp\xFCren tiefe T\xF6ne im Boden.": "Elephants hear through their feet: they sense deep tones in the ground.",
  Elf: "Elf",
  "Elfen stammen aus nordischen und englischen Sagen; heute kennt man sie aus Fantasy-B\xFCchern.": "Elves come from Norse and English legends; today they are known from fantasy books.",
  "Ellbogen links": "Left elbow",
  "Ellbogen rechts": "Right elbow",
  Ellipse: "Ellipse",
  Elwedritsche: "Elwedritsche",
  "Endesga 32": "Endesga 32",
  "Endesga 64": "Endesga 64",
  Engel: "Angel",
  "Engel sind in vielen Religionen Boten zwischen Himmel und Erde.": "Angels are in many religions messengers between heaven and earth.",
  "Englische Wasserfeen, die im Sonnenlicht zu Wasser zerflie\xDFen.": "English water fairies that melt into water in sunlight.",
  "Enter / Esc: Drehen oder Verformen anwenden / zur\xFCcksetzen": "Enter / Esc: apply / reset rotating or warping",
  Entf: "Del",
  Entfernen: "Remove",
  "Er war so hoch wie ein vierst\xF6ckiges Haus und fra\xDF Bl\xE4tter aus den Baumkronen.": "It was as tall as a four-story house and ate leaves from the treetops.",
  Erdgeist: "Earth spirit",
  Erdm\u00E4nnchen: "Meerkat",
  Ergebnis: "Result",
  "Ergebnis: {0} \xD7 {1} Pixel.": "Result: {0} \xD7 {1} pixels.",
  Erlk\u00F6nig: "Erlking",
  "Erst auf {0} Farben reduziert, dann jede auf die \xE4hnlichste der Palette.": "First reduced to {0} colors, then each one to the most similar palette color.",
  "Erst links eine Randfarbe w\xE4hlen (nicht durchsichtig).": "First choose an outline color on the left (not transparent).",
  Erzeugen: "Generate",
  "Es entstehen keine neuen Bilder: Bild {0} wird der Anfang der Bewegung, Bild {1} das Ende; jedes Bild beh\xE4lt seinen eigenen Inhalt.": "No new frames are created: frame {0} becomes the start of the motion, frame {1} the end; each frame keeps its own content.",
  "Es ist etwas ausgew\xE4hlt, aber Teleport, Heilen, Zauberkreis und Elemente wirken auf das ganze Bild. Nur Bewegungen, Waffen und K\xF6rper-Effekte bleiben in der Auswahl.": "Something is selected, but Teleport, Heal, Magic circle and Elements act on the whole frame. Only movements, weapons and body effects stay within the selection.",
  "Es passen keine weiteren Bilder hinein (h\xF6chstens {0}).": "No more frames fit in (at most {0}).",
  "Es vergr\xE4bt im Herbst Tausende N\xFCsse \u2013 und vergisst viele davon. So wachsen neue B\xE4ume.": "In autumn it buries thousands of nuts \u2013 and forgets many of them. That is how new trees grow.",
  Esc: "Esc",
  "Eulen fliegen fast lautlos \u2013 ihre Federn haben weiche, gezackte R\xE4nder.": "Owls fly almost silently \u2013 their feathers have soft, serrated edges.",
  Eulenb\u00E4r: "Owlbear",
  "Europ\xE4ische Drachen speien Feuer und h\xFCten Sch\xE4tze.": "European dragons breathe fire and guard treasure.",
  "Exportiere ein": "Export a",
  Exportieren: "Export",
  Extras: "Extras",
  Fantasie: "Fantasy",
  "Fantasy 24": "Fantasy 24",
  "Farbbalance: Blau-Kanal": "Color balance: Blue channel",
  "Farbbalance: Gr\xFCn-Kanal": "Color balance: green channel",
  "Farbbalance: Rot-Kanal": "Color balance: Red channel",
  "Farbb\xE4nder (Banding)": "Color banding",
  Farbe: "Color",
  "Farbe Nr.": "Color no.",
  "Farbe aufnehmen": "Pick color",
  "Farbe entfernen": "Remove color",
  "Farbe entfernen?": "Remove color?",
  "Farbe von": "Color from",
  "Farbe \xE4ndern": "Change color",
  "Farben anh\xE4ngen": "Append colors",
  "Farben anpassen": "Adjust colors",
  "Farben tauschen (X)": "Swap colors (X)",
  Farbrampe: "Color ramp",
  "Farbrampe aus der linken Farbe (hellere und dunklere T\xF6ne)": "Color ramp from the left color (lighter and darker tones)",
  "Farbrampe: {0}": "Color ramp: {0}",
  Farbton: "Hue",
  "Farbton, S\xE4ttigung, Helligkeit, Kontrast": "Hue, saturation, brightness, contrast",
  Farbzyklus: "Color cycle",
  "Farbzyklus: Rot, Orange und Gelb wandern im Kreis \u2014 die Flamme flackert, ohne dass ein Pixel sich bewegt.": "Color cycle: red, orange and yellow move in a circle \u2014 the flame flickers without a single pixel moving.",
  Faultier: "Sloth",
  "Faultiere sind so langsam, dass in ihrem Fell Algen wachsen.": "Sloths are so slow that algae grow in their fur.",
  Faun: "Faun",
  "Faustregeln, keine Fehler im strengen Sinn \u2014 du entscheidest.": "Rules of thumb, not errors in the strict sense \u2014 you decide.",
  Fee: "Fairy",
  "Feen kommen in M\xE4rchen aus ganz Europa vor \u2013 mal hilfsbereit, mal frech.": "Fairies appear in fairy tales from all over Europe \u2013 sometimes helpful, sometimes cheeky.",
  Feendrache: "Fairy dragon",
  "Fehlende Farben (hell, dunkel, Wei\xDF) kommen in die Palette.": "Missing colors (light, dark, white) go into the palette.",
  Fehler: "Error",
  Feld: "Field",
  "Feld {0}, {1}: {2}": "Cell {0}, {1}: {2}",
  Felder: "Cells",
  "Felder leeren": "Clear cells",
  "Felder rechts": "Fields right",
  "Felder rechts: Vorschau, Farben, Ebenen (Tab)": "Panels on the right: preview, colors, layers (Tab)",
  Feldhase: "Brown hare",
  "Feldhasen schlagen Haken: Sie wechseln im vollen Lauf blitzschnell die Richtung.": "Hares zigzag: they change direction in a flash at full speed.",
  Fenghuang: "Fenghuang",
  Feuer: "Fire",
  Feuerdrache: "Fire dragon",
  Feuergeist: "Fire Spirit",
  Figur: "Figure",
  "Figur 16\xD724": "Sprite 16\xD724",
  "Figur 16\xD732": "Figure 16\xD732",
  "Figur 32\xD748": "Figure 32\xD748",
  "Figur mit Gelenken bewegen: gehen, winken, nicken, knien, hinlegen": "Move the figure with joints: walk, wave, nod, kneel, lie down",
  "Figur, Icon, Kachel": "Sprite, icon, tile",
  Figuren: "Figures",
  "Figuren (16)": "Figures (16)",
  Flamme: "Flame",
  "Flammenzungen steigen um die Figur auf, werden kleiner und dunkler; nahtlose Schleife (Fackel, Lagerfeuer, brennende Figur).": "Flame tongues rise around the figure, getting smaller and darker; seamless loop (torch, campfire, burning figure).",
  Flauschling: "Fluffling",
  "Floyd-Steinberg (Verl\xE4ufe, f\xFCr Einzelbilder)": "Floyd-Steinberg (gradients, for single images)",
  Flusspferd: "Hippopotamus",
  "Flusspferde verbringen den Tag im Wasser und gehen erst nachts an Land zum Fressen.": "Hippos spend the day in the water and only come ashore at night to feed.",
  Fl\u00E4che: "Area",
  Form: "Shape",
  "Form auf Ebene \xBB{0}\xAB, die schon Vektorformen enth\xE4lt.": "Shape on layer \u201C{0}\u201D, which already contains vector shapes.",
  Formen: "Shapes",
  "Formen (Stern, Vieleck, Herz \u2026)": "Shapes (star, polygon, heart \u2026)",
  "Formen sind dabei zu Pixeln geworden (Strg+Z holt sie zur\xFCck).": "Shapes have become pixels in the process (Ctrl+Z brings them back).",
  "Formen-Feder (Vektor)": "Shape pen (vector)",
  "Frischlinge tragen helle L\xE4ngsstreifen \u2013 wie ein Tarnmuster im Laub.": "Wild boar piglets have light longitudinal stripes \u2013 like camouflage in the leaves.",
  Fuchs: "Fox",
  Funkenspirale: "Spark spiral",
  "Fu\xDF links": "Left foot",
  "Fu\xDF rechts": "Right foot",
  "F\xFCchse h\xF6ren eine Maus unter der Schneedecke quieken.": "Foxes can hear a mouse squeaking under the snow cover.",
  F\u00FCllen: "Fill",
  "F\xFCr Formen braucht es eine leere Ebene, aber mehr Ebenen gehen nicht.": "Shapes need an empty layer, but no more layers are possible.",
  "F\xFCr Spiele": "For games",
  "F\xFCr Vektorformen braucht es eine freie Ebene, aber mehr Ebenen gehen nicht.": "Vector shapes need a free layer, but no more layers are possible.",
  "F\xFCr den Stempel erst etwas ausw\xE4hlen und kopieren (Strg+C) \u2014 oder \xBB\u{1F4CB} aus Auswahl\xAB dr\xFCcken.": "For the stamp, first select something and copy it (Ctrl+C) \u2014 or press \u201C\u{1F4CB} from selection\u201D.",
  "F\xFCr die Linse zeichne erst etwas auf einer Ebene dahinter, zum Beispiel ein Muster oder Text: Das sieht man dann vergr\xF6\xDFert.": "For the lens, first draw something on a layer behind it, for example a pattern or text: you will then see it magnified.",
  "F\xFCr diesen Effekt reichen die gew\xE4hlten Bilder nicht (je Abschnitt mindestens zwei, ggf. Zwischenbilder einf\xFCgen).": "The selected frames are not enough for this effect (at least two per section, insert in-between frames if needed).",
  "F\xFCr {0} Richtungen fehlen freie Bilder (noch {1} von {2}).": "Free frames are missing for {0} directions (still {1} of {2}).",
  "GIF \u2013 Animation": "GIF \u2013 animation",
  "GIF \u2013 Animation, 4\xD7 gro\xDF": "GIF \u2013 animation, 4\xD7 large",
  Galopp: "Gallop",
  "Game Boy": "Game Boy",
  Gamma: "Gamma",
  "Ganzes Projekt": "Whole project",
  Gartenschildkr\u00F6te: "Garden tortoise",
  Gehen: "Walk",
  "Geist-Effekt auf 100": "Ghost effect to 100",
  Geisterburg: "Ghost castle",
  "Gelenke auf die Figur setzen; Arme und Beine bewegen sich um Ellbogen, Knie und Schultern": "Place joints on the figure; arms and legs move around elbows, knees and shoulders",
  "Gelenke und Zuordnung auf den Anfang": "joints and assignment back to the start",
  "Gelenke-Fenster, Bauplan \xBBVierbeiner\xAB, Feld \xBBSchwanz\xAB.": "Joints window, blueprint \u201CQuadruped\u201D, field \u201CTail\u201D.",
  "Gelenke-Fenster, Feld \xBBGlieder mit Gelenken\xAB.": "Joints window, field \u201CLimbs with joints\u201D.",
  "Gelenke: eine Figur laufen lassen": "Joints: make a figure walk",
  "Gel\xE4nde (Auto-Tiling)": "Terrain (auto-tiling)",
  "Gel\xE4nde \xBB{0}\xAB: Randkacheln suchen sich je Feld selbst aus": "Terrain \u201C{0}\u201D: edge tiles pick themselves per cell",
  Genick: "Nape",
  "Geordnet, 4\xD74 (flimmert in Animationen nicht)": "Ordered, 4\xD74 (doesn't shimmer in animations)",
  Gepard: "Cheetah",
  "Geparden ruhen sich nach einem Sprint lange im Schatten aus.": "Cheetahs rest for a long time in the shade after a sprint.",
  Ghul: "Ghoul",
  "Ghule stammen aus arabischen Sagen und treiben sich auf Friedh\xF6fen herum.": "Ghouls come from Arabic legends and roam around graveyards.",
  Giraffe: "Giraffe",
  "Giraffen schlafen oft nur ein paar Minuten am St\xFCck \u2013 und meist im Stehen.": "Giraffes often sleep only a few minutes at a time \u2013 and mostly standing up.",
  Gitter: "Grid",
  Glanz: "Shine",
  "Gleitet um dx/dy; mit \xBBUmlauf\xAB kommt es auf der anderen Seite wieder herein (Wasser, Wolken, F\xF6rderband).": "Scrolls by dx/dy; with \u201CWrap\u201D it re-enters on the other side (water, clouds, conveyor belt).",
  "Glied zum Malen": "Limb to paint",
  "Glieder abw\xE4hlen: nur die Arme winken": "Deselect limbs: only the arms wave",
  "Glieder mit Gelenken": "Limbs with joints",
  Glitch: "Glitch",
  Goblin: "Goblin",
  "Goblins sind freche Unholde aus englischen Volksm\xE4rchen.": "Goblins are cheeky fiends from English folk tales.",
  "Goethes Ballade \xBBErlk\xF6nig\xAB erz\xE4hlt von einem unheimlichen Herrscher des Waldes.": "Goethe\u2019s ballad \u201CErlk\xF6nig\u201D tells of an eerie ruler of the forest.",
  Gras: "Grass",
  Grasen: "Grazing",
  Graustufen: "Grayscale",
  "Graustufen (8)": "Grayscale (8)",
  Greif: "Griffin",
  "Griff am anderen Ende": "Handle at the other end",
  Grundfarbe: "Base color",
  Gr\u00F6\u00DFe: "Size",
  "Gr\xF6\xDFe eines Bildes im Sheet. Felder werden zeilenweise zu Bildern, leere fallen weg.": "Size of one frame in the sheet. Cells become frames row by row; empty ones are dropped.",
  "Gr\xF6\xDFe gegen\xFCber der Leinwand": "Size relative to the canvas",
  "Gr\xF6\xDFe in Pixeln eintippen oder \xD72 und \xD7\xBD: Die Mitte bleibt, was \xFCber die Leinwand hinausragt, wird abgeschnitten.": "Type the size in pixels or \xD72 and \xD7\xBD: the center stays, what extends beyond the canvas gets cut off.",
  Gr\u00FCn: "Green",
  "Gr\xFCne Leguane sonnen sich hoch oben im Ge\xE4st und springen bei Gefahr ins Wasser.": "Green iguanas bask high up in the branches and jump into the water when in danger.",
  "Haken bei \xBBalle Bilder\xAB und \xBBalle Ebenen\xAB: Dieselbe Umformung gilt dann \xFCberall, zum Beispiel f\xFCr eine ganze Lauf-Animation.": "Checkbox at \u201Call frames\u201D and \u201Call layers\u201D: the same transformation then applies everywhere, for example to a whole walk animation.",
  "Haken \xBB\u25C7 Vektor\xAB bei Linie, Rechteck, Ellipse, Formen und 3D-K\xF6rper; danach die Formen-Feder.": "Check \u201C\u25C7 Vector\u201D for line, rectangle, ellipse, shapes and 3D bodies; then use the shape pen.",
  "Haken \xBB\u25C7 Vektor\xAB setzen und die Form auf der Leinwand aufziehen, hier ein W\xFCrfel.": "Check \u201C\u25C7 Vector\u201D and drag out the shape on the canvas, here a cube.",
  "Halb Adler, halb L\xF6we: Der Greif bewacht in Sagen Gold und Sch\xE4tze.": "Half eagle, half lion: in legends the griffin guards gold and treasure.",
  "Halb Dinosaurier, halb Vogel: mit Federn, Z\xE4hnen und Krallen an den Fl\xFCgeln.": "Half dinosaur, half bird: with feathers, teeth and claws on the wings.",
  "Halb Eule, halb B\xE4r: ein Wesen aus Fantasy-Rollenspielen.": "Half owl, half bear: a creature from fantasy role-playing games.",
  "Halb Hahn, halb Drache: Nach mittelalterlichen Sagen schl\xFCpft sie aus einem Hahnenei.": "Half rooster, half dragon: according to medieval legends it hatches from a rooster's egg.",
  "Halb Mensch, halb Pferd: Der Zentaur Chiron war in der griechischen Sage ein weiser Lehrer.": "Half human, half horse: the centaur Chiron was a wise teacher in Greek myth.",
  Hals: "Neck",
  Hand: "Hand",
  "Hand (Ansicht verschieben)": "Hand (pan view)",
  "Handgelenk links": "Left wrist",
  "Handgelenk rechts": "Wrist right",
  Harpyie: "Harpy",
  "Hase, Wolpertinger (geduckt)": "Hare, Wolpertinger (crouched)",
  "Hauptfarbe; hellere und dunklere T\xF6ne entstehen daraus": "Main color; lighter and darker tones are created from it",
  "Hebt und senkt sich leicht von unten (Figur im Stand).": "Gently rises and falls from below (figure standing).",
  Heilen: "Heal",
  Heilzahl: "Heal amount",
  Heinzelm\u00E4nnchen: "Heinzelm\xE4nnchen",
  Helligkeit: "Brightness",
  "Helligkeit, Kontrast, Gamma, S\xE4ttigung, Farbton, Farbbalance R/G/B, Graustufen, Negativ \u2014 mit Vorschau auf der Leinwand": "Brightness, contrast, gamma, saturation, hue, color balance R/G/B, grayscale, negative \u2014 with preview on the canvas",
  "Helligkeitsabstand von Stufe zu Stufe": "brightness step from level to level",
  Herz: "Heart",
  Hieb: "Slash",
  "Hier liegen Vektorformen. Mit der Formen-Feder (F) \xE4ndern, dort \xBB\u25A6 Rastern\xAB w\xE4hlen oder auf einer anderen Ebene malen.": "Vector shapes are here. Change them with the Shape pen (F), choose \u201C\u25A6 Rasterize\u201D there, or paint on another layer.",
  Hilfe: "Help",
  Himmelssprung: "Sky jump",
  Himmelswal: "Sky whale",
  Hinknien: "Kneel",
  Hinlegen: "Lay down",
  Hinterbein: "Hind leg",
  "Hinterbein links": "Hind leg left",
  "Hinterbein oben": "Hind leg top",
  "Hinterbein rechts": "Right hind leg",
  "Hinterbein unten": "Lower hind leg",
  "Hintergrund, den Fl\xFCgel oder Beine nur in einem Bild einschlie\xDFen: ist die Stelle im Bild davor oder danach (gleiche Zeile) offen, f\xE4llt sie auch hier weg. Augen und Lichter bleiben, weil sie in jedem Bild in der Figur liegen.": "Background enclosed by the wing or legs only in one frame: if the spot is open in the frame before or after (same row), it is dropped here too. Eyes and highlights stay, because they lie within the figure in every frame.",
  "Hintergrund, gro\xDF": "Background, large",
  "Hinterhuf links": "Left hind hoof",
  "Hinterhuf rechts": "Hind hoof right",
  Hippogreif: "Hippogriff",
  Hirschdryade: "Deer dryad",
  "Hitbox und Anker": "Hitbox and anchor",
  Hobgoblin: "Hobgoblin",
  Holz: "Wood",
  Hoppeln: "Hop",
  "H\xE4ufigste Farbe (scharf, f\xFCr KI-Pixelart)": "Most frequent color (sharp, for AI pixel art)",
  "H\xF6chstens {0} Pixel je Seite.": "At most {0} pixels per side.",
  H\u00F6he: "Height",
  "H\xF6he (px)": "Height (px)",
  "H\xFCfte links": "Left hip",
  "H\xFCfte rechts": "Right hip",
  H\u00FCpfen: "Hop",
  Ifrit: "Ifrit",
  Igel: "Hedgehog",
  "Im Sommer ist sein Fell braun, im Winter schneewei\xDF.": "In summer its fur is brown, in winter snow-white.",
  "Im alten \xC4gypten wurden Tote einbalsamiert und in Leinenbinden gewickelt.": "In ancient Egypt the dead were embalmed and wrapped in linen bandages.",
  Imp: "Imp",
  Import: "Import",
  Importieren: "Import",
  "Imps sind kleine, l\xE4stige Kobolde aus englischen Sagen.": "Imps are small, pesky goblins from English legends.",
  "In Japan bekommt ein Fuchs alle hundert Jahre einen weiteren Schwanz \u2013 bis zu neun.": "In Japan a fox gains another tail every hundred years \u2013 up to nine.",
  "In Ostasien erz\xE4hlt man, im Mondgesicht sei ein Hase zu sehen, der Reiskuchen stampft.": "In East Asia it is told that a hare can be seen in the face of the moon, pounding rice cakes.",
  "In Scratch: Figur w\xE4hlen \u2192 \xBBFigur hochladen\xAB und die Datei(en) ausw\xE4hlen. Jedes Bild wird ein Kost\xFCm (Tags geben die Namen, z. B. \xBBlaufen1\xAB), der Ankerpunkt ist der Drehpunkt.": "In Scratch: select sprite \u2192 \u201CUpload Sprite\u201D and choose the file(s). Each frame becomes a costume (tags give the names, e.g. \u201Cwalk1\u201D), the anchor point is the pivot.",
  "In Scratch: {0} \xD7 {1} Schritte (1 Pixel = {2} Schritte), gespeichert doppelt so fein.": "In Scratch: {0} \xD7 {1} steps (1 pixel = {2} steps), saved twice as fine.",
  "In Scratch: \xBBFigur hochladen\xAB, alle Dateien zusammen ausw\xE4hlen, die Figur nicht umbenennen. Im Gegner fragst du dann z. B.:": "In Scratch: \u201CUpload Sprite\u201D, select all files together, don\u2019t rename the sprite. In the opponent you then ask e.g.:",
  "In den gew\xE4hlten Bildern {0}\u2013{1} anwenden{2}": "Apply to the selected frames {0}\u2013{1}{2}",
  "In die Palette": "Into palette",
  "In griechischen Sagen lebt in jedem Baum eine Dryade.": "In Greek legends, a dryad lives in every tree.",
  "In mindestens einer Richtung ragt die Figur \xFCber die Leinwand und wird abgeschnitten \u2014 Bild \u2192 Leinwandgr\xF6\xDFe macht Platz.": "In at least one direction the figure extends beyond the canvas and gets cut off \u2014 Image \u2192 Canvas size makes room.",
  "In \xBBTausendundeine Nacht\xAB tr\xE4gt der Riesenvogel Roch Elefanten durch die Luft.": "In \u201COne Thousand and One Nights\u201D the giant bird Roc carries elephants through the air.",
  Innen: "Inside",
  Irrlicht: "Will-o'-the-wisp",
  "Irrlichter tanzen \xFCber Mooren; man erkl\xE4rt sie heute mit brennendem Sumpfgas.": "Will-o'-the-wisps dance over moors; today they are explained as burning marsh gas.",
  "Iso-Kachel 32\xD716": "Iso tile 32\xD716",
  "Iso-Kachel 64\xD732": "Iso tile 64\xD732",
  Jabberwock: "Jabberwock",
  Jaguar: "Jaguar",
  "Jaguare schwimmen gern und jagen sogar im Wasser.": "Jaguars like to swim and even hunt in water.",
  "Japanische Oger mit H\xF6rnern und Keule; beim Fest Setsubun vertreibt man sie mit Bohnen.": "Japanese ogres with horns and a club; at the Setsubun festival they are driven away with beans.",
  "Japanischer Wassergeist mit einer Wasserschale auf dem Kopf \u2013 verbeugt er sich, verliert er seine Kraft.": "Japanese water spirit with a water bowl on its head \u2013 if it bows, it loses its power.",
  "Jedes Bild des Projekts ist eine Kachel ({0}\xD7{1}). Die Karte setzt sie zu einem Level zusammen. Gel\xE4nde sind Tags mit genau 16 Bildern \u2014 Bild \u2192 \xBB16 Randkacheln erzeugen\xAB macht so einen Satz aus einer Kachel.": "Each frame of the project is a tile ({0}\xD7{1}). The map assembles them into a level. Terrain is tags with exactly 16 frames \u2014 Frame \u2192 \u201CGenerate 16 edge tiles\u201D makes a set from a single tile.",
  "Jedes Pixel bekommt die \xE4hnlichste Farbe der neuen Palette.": "Each pixel gets the most similar color of the new palette.",
  Jiaoren: "Jiaoren",
  Journey: "Journey",
  J\u00F6tunn: "J\xF6tunn",
  "Kachel oder Gel\xE4nde setzen (Rechtsklick leert)": "place tile or terrain (right-click clears)",
  "Kacheln (Bilder)": "Tiles (images)",
  "Kacheln und Figuren": "Tiles and figures",
  Kachelraster: "Tile grid",
  Kaffeegeist: "Coffee spirit",
  Kante: "Edge",
  "Kanten: gew\xE4hlte Farbe \xB7 Fl\xE4chen: die andere, schattiert (Licht von oben links) \xB7 Shift: W\xFCrfel/Kugel": "Edges: selected color \xB7 Faces: the other one, shaded (light from top left) \xB7 Shift: cube/sphere",
  Kappa: "Kappa",
  Kapuzineraffe: "Capuchin monkey",
  "Kapuzineraffen knacken N\xFCsse mit Steinen \u2013 sie benutzen Werkzeuge.": "Capuchin monkeys crack nuts with stones \u2013 they use tools.",
  Karo: "Diamond",
  "Karte anlegen": "Create map",
  "Kaum zu unterscheiden: {0}. Eine davon reicht meist \u2014 weniger Farben wirken klarer.": "Hardly distinguishable: {0}. One of them is usually enough \u2014 fewer colors look clearer.",
  Kegel: "Cone",
  Keimling: "Sprout",
  "Kein Streifenmuster gleicht dem anderen, wie ein Fingerabdruck.": "No stripe pattern is like another, like a fingerprint.",
  "Keine belegten Felder in dieser Gr\xF6\xDFe gefunden.": "No filled cells found at this size.",
  "Keine typischen Fehler gefunden \u{1F44D}": "No typical errors found \u{1F44D}",
  Kelpie: "Kelpie",
  Kerberos: "Cerberus",
  "Kerrie Lake": "Kerrie Lake",
  Kippen: "Tilt",
  Kirke: "Circe",
  Kirokaze: "Kirokaze",
  "Kirokaze Gameboy": "Kirokaze Gameboy",
  "Kissen-Schattierung": "Pillow shading",
  Kitsune: "Kitsune",
  "Kleine Teufel sind Spa\xDFfiguren im Kasperltheater.": "Little devils are comic figures in puppet theater.",
  "Klick auf die Leinwand: links = \u21C6, rechts = \u21C5. Ohne Auswahl wird die ganze Leinwand gespiegelt.": "Click on the canvas: left = \u21C6, right = \u21C5. Without a selection the whole canvas is mirrored.",
  "Klick ins Bild:": "Click in the image:",
  "Klick ins Leere beginnt eine Form, Klick auf eine Form w\xE4hlt sie.": "Clicking empty space starts a shape, clicking a shape selects it.",
  "Klick setzt den Anker": "Click sets the anchor",
  "Klick: Bild w\xE4hlen \xB7 Shift+Klick: Bereich \xB7 Strg+Klick oder Rechtsklick: einzeln dazu oder weg": "Click: select frame \xB7 Shift+click: range \xB7 Ctrl+click or right-click: add or remove individually",
  "Klick: leer \u2192 a (gew\xE4hlte Farbe) \u2192 b (andere Farbe). Ziehen malt weiter. Das Muster liegt fest am Leinwandraster und kachelt nahtlos.": "Click: empty \u2192 a (chosen color) \u2192 b (other color). Dragging keeps painting. The pattern is locked to the canvas grid and tiles seamlessly.",
  "Klicken setzt Punkte. Klick auf den ersten schlie\xDFt, auf den letzten (oder Enter) endet offen.": "Clicking places points. Click on the first closes it, on the last (or Enter) ends it open.",
  "Knick oder Rundung am gew\xE4hlten Punkt": "Corner or curve at the selected point",
  "Knie links": "Left knee",
  "Knie rechts": "Right knee",
  "Knopf \xBBGelenke \u2026\xAB in der Bilderleiste unter der Leinwand.": "\u201CJoints \u2026\u201D button in the frame strip below the canvas.",
  Kokatrix: "Cockatrice",
  Konsolen: "Consoles",
  Kontrast: "Contrast",
  Kopf: "Head",
  "Kopie anlegen": "Create copy",
  Kopieren: "Copy",
  Korallenriff: "Coral reef",
  "Kreis \u2192 Kugel, Quadrat \u2192 W\xFCrfel: das Bild bekommt Tiefe, beim Drehen sieht man Seiten": "Circle \u2192 sphere, square \u2192 cube: the image gets depth, and sides become visible when rotating",
  Kreuz: "Cross",
  Kreuzschraffur: "Cross-hatching",
  Kristallschnecke: "Crystal Snail",
  "Kruppe (H\xFCfte)": "Rump (hip)",
  Kugel: "Sphere",
  "Kurze Animation: so geht es Schritt f\xFCr Schritt": "Short animation: this is how it goes step by step",
  K\u00F6rper: "Body",
  "K\xF6rper-Effekte: W\xFCrfel, Kugel, Prisma": "Body effects: cube, sphere, prism",
  "K\xF6rper: die zwei Eckpunkte ziehen den Rahmen auf. Farben und Tonstufen rechnet das Studio aus der Palette.": "Body: drag the two corner points to draw the frame. The studio calculates colors and tone levels from the palette.",
  "K\xF6rperboxen etwas kleiner als die Figur machen \u2013 das f\xFChlt sich fairer an.": "Make body boxes slightly smaller than the figure \u2013 it feels fairer that way.",
  "Lade \u2026": "Loading \u2026",
  Laden: "Load",
  "Lage der Kachel": "Position of the tile",
  "Lage zur\xFCcksetzen": "Reset position",
  Lagerfeuer: "Campfire",
  Lasso: "Lasso",
  Laternenfrosch: "Lantern frog",
  Lebensbalken: "Health bar",
  "Leertaste oder mittlere Maustaste + Ziehen: Ansicht verschieben": "Space or middle mouse button + drag: pan the view",
  "Leg die Seitenansicht in ein zweites Bild.": "Put the side view in a second image.",
  Leguan: "Iguana",
  Leinwandgr\u00F6\u00DFe: "Canvas size",
  Lemming: "Lemming",
  "Lemminge bleiben den ganzen Winter wach \u2013 in G\xE4ngen unter der warmen Schneedecke.": "Lemmings stay awake all winter \u2013 in tunnels under the warm snow cover.",
  Leprechaun: "Leprechaun",
  "Lese das Bild \u2026": "Reading the image \u2026",
  Lexi: "Lexi",
  "Lexi, unsere Bibliothekarin": "Lexi, our librarian",
  Lich: "Lich",
  Lichtstrahl: "Light beam",
  Lichts\u00E4ule: "Light pillar",
  Linie: "Line",
  "Linke Maustaste malt mit der linken, rechte mit der rechten Farbe; X tauscht sie": "Left mouse button paints with the left color, right with the right one; X swaps them",
  "Linke Maustaste setzt, rechte leert. Gel\xE4nde: Kachel 1 seines Tags hat keinen Nachbarn, Kachel 16 Nachbarn ringsum (oben 1, rechts 2, unten 4, links 8). Animierte Kacheln laufen hier mit; \xBBals neues Projekt\xAB macht daraus Bilder f\xFCr ein GIF. Die Karte wird mit dem Projekt gespeichert.": "Left click paints, right click erases. Terrain: tile 1 of its tag has no neighbors, tile 16 has neighbors all around (top 1, right 2, bottom 4, left 8). Animated tiles play along here; \u201Cas new project\u201D turns them into frames for a GIF. The map is saved with the project.",
  "Linke Maustaste: dunkler \xB7 rechte: heller \xB7 jedes Pixel einmal je Strich": "Left mouse button: darker \xB7 right: lighter \xB7 each pixel once per stroke",
  "Links malt Pixel zum gew\xE4hlten Glied, rechts gibt sie an die Automatik zur\xFCck.": "Left paints pixels to the selected limb, right hands it back to automatic.",
  Linse: "Lens",
  Lospec: "Lospec",
  "Lost Century": "Lost Century",
  Luchs: "Lynx",
  "Luis Miguel Maldonado": "Luis Miguel Maldonado",
  "L\xF6cher ab": "Holes from",
  L\u00F6schen: "Delete",
  "L\xF6wenleib, Fl\xFCgel, Stachelschwanz: ein persisches Fabelwesen.": "Lion body, wings, spiked tail: a Persian mythical creature.",
  Malen: "Paint",
  Malhilfen: "Drawing aids",
  Mantarochen: "Manta ray",
  "Mantas haben im Verh\xE4ltnis zum K\xF6rper eines der gr\xF6\xDFten Gehirne aller Fische.": "Relative to body size, manta rays have one of the largest brains of all fish.",
  Mantikor: "Manticore",
  Marid: "Marid",
  "Marids sind die stolzesten Dschinn und wohnen im Meer.": "Marids are the proudest djinn and live in the sea.",
  Marke: "Mark",
  Marken: "Marks",
  "Mausrad (auf dem Touchpad: zwei Finger schieben oder spreizen) oder + und \u2212: Zoom \xB7 0: einpassen": "Mouse wheel (on the touchpad: two-finger slide or pinch) or + and \u2212: zoom \xB7 0: fit",
  "Mausrad: Zoom \xB7 Leertaste + Ziehen: verschieben \xB7 Alt+Mausrad oder 1\u20139: Pinselgr\xF6\xDFe \xB7 Alt+Klick: Farbe aufnehmen": "Mouse wheel: Zoom \xB7 Space + drag: move \xB7 Alt+mouse wheel or 1\u20139: brush size \xB7 Alt+click: pick color",
  Meeresschildkr\u00F6te: "Sea turtle",
  "Mehr als {0} Bilder gehen nicht.": "More than {0} frames is not possible.",
  "Mehr als {0} Formen je Ebene gehen nicht.": "More than {0} shapes per layer aren't allowed.",
  "Mein Muster": "My pattern",
  "Mein Sprite": "My sprite",
  Menehune: "Menehune",
  "Menehune sind kleine Baumeister aus Sagen von Hawaii, die nur nachts arbeiten.": "Menehune are little builders from Hawaiian legends who work only at night.",
  "Mensch bei Tag, Wolf bei Vollmond \u2013 eine Sage aus ganz Europa.": "Human by day, wolf at full moon \u2013 a legend from all over Europe.",
  Mephisto: "Mephisto",
  Milchdrache: "Milk Dragon",
  Minotaurus: "Minotaur",
  "Mit Dithering wird direkt auf die Palette gerastert.": "With dithering, it is rasterized directly onto the palette.",
  "Mit dem H\xE4kchen w\xE4hlen, dann als ein Atlas f\xFCr eine Spiel-Engine packen:": "Tick projects, then pack them into one atlas for a game engine:",
  "Mit der Formen-Feder die Eckpunkte ziehen: Die Form w\xE4chst mit, nichts muss neu gemalt werden.": "Drag the corner points with the Shape pen: the shape grows along, nothing has to be repainted.",
  "Mit drei Werkzeugen kippst und drehst du eine Zeichnung, statt sie neu zu malen. Alles ohne Gl\xE4tten: Es entstehen keine neuen Farben.": "With three tools you tilt and rotate a drawing instead of repainting it. All without smoothing: no new colors are created.",
  "Mit einem Haken schwingt der ganze Schwanz auf einmal.": "With one hook the whole tail swings at once.",
  "Mit seinem R\xFCckensegel und der schmalen Schnauze jagte er vor allem Fische.": "With its dorsal sail and narrow snout, it mainly hunted fish.",
  "Mit seinem kurzen R\xFCssel pfl\xFCckt der Tapir Bl\xE4tter und Fr\xFCchte.": "With its short trunk the tapir picks leaves and fruit.",
  "Mit seinen langen Sto\xDFz\xE4hnen zieht sich das Walross aufs Eis.": "With its long tusks the walrus hauls itself onto the ice.",
  "Mittelt\xF6ne heller (> 1) oder dunkler (< 1), Schwarz und Wei\xDF bleiben": "midtones lighter (> 1) or darker (< 1); black and white stay",
  "Mittelwert (glatt, f\xFCr Fotos)": "Mean (smooth, for photos)",
  Mondhase: "Moon Hare",
  Moosling: "Mossling",
  Moschusochse: "Musk ox",
  Mumie: "Mummy",
  Mur\u00E4ne: "Moray eel",
  Muster: "Pattern",
  "Muster-Raster": "Pattern grid",
  Naga: "Naga",
  "Nagas sind Schlangenwesen aus Indien und S\xFCdostasien, oft H\xFCter von Wasser.": "Nagas are snake beings from India and Southeast Asia, often guardians of water.",
  "Nahtlose 16\xD716-Kachel (Kachel 3\xD73 in der Vorschau), die per Verschieben mit Umlauf str\xF6mt.": "Seamless 16\xD716 tile (tile 3\xD73 in the preview) that flows by scrolling with wraparound.",
  Name: "Name",
  "Name der Ebene": "Layer name",
  "Name der Palette": "Palette name",
  "Name des Gel\xE4ndes (wird ein Tag)": "Name of the terrain (becomes a tag)",
  "Name des Projekts": "Project name",
  "Name f\xFCr die Bilder {0}\u2013{1}": "Name for frames {0}\u2013{1}",
  "Name oder Link einer Palette von": "Name or link of a palette from",
  Narwal: "Narwhal",
  Nase: "Nose",
  Nashorn: "Rhinoceros",
  "Natur (16)": "Nature (16)",
  Nauris: "Nauris",
  Nebelsee: "Mist lake",
  Negativ: "Negative",
  "Nein. Boxen sind keine Pixel, sondern": "No. Boxes are not pixels, but",
  Nessie: "Nessie",
  "Neue Ebene \xBBFormen\xAB f\xFCr Vektorformen angelegt.": "New layer \u201CShapes\u201D created for vector shapes.",
  "Neue Ebene \xBB{0}\xAB zum Malen \u2013 \xBB{1}\xAB enth\xE4lt Vektorformen.": "New layer \u201C{0}\u201D for painting \u2013 \u201C{1}\u201D contains vector shapes.",
  "Nichts zum Umformen: die Ebene ist leer.": "Nothing to reshape: the layer is empty.",
  Nicken: "Nod",
  "Nimm bei \xBBGlieder mit Gelenken\xAB den Haken bei Bein links und Bein rechts weg. Die Gelenkpunkte der Beine verschwinden.": "In \u201CLimbs with joints\u201D, remove the checkmark at Left Leg and Right Leg. The leg joint points disappear.",
  "Nintendo Gameboy (bgb)": "Nintendo Game Boy (bgb)",
  "Noch keine Projekte. Leg oben eins an!": "No projects yet. Create one at the top!",
  "Noch nichts aufgezeichnet. Der Zeitraffer zeichnet jede \xC4nderung seit dem \xD6ffnen des Projekts auf.": "Nothing recorded yet. The time-lapse records every change since the project was opened.",
  Nordland: "Nordland",
  "Norwegische Trolle werden im Sonnenlicht zu Stein.": "Norwegian trolls turn to stone in sunlight.",
  "Nur der gew\xE4hlte Teil bewegt sich, in jedem Bild mit seinem eigenen Inhalt. Es entstehen keine neuen Bilder.": "Only the selected part moves, in each frame with its own content. No new frames are created.",
  "Nur die gew\xE4hlte Form ({0} \xD7 {1} px)": "Only the selected shape ({0} \xD7 {1} px)",
  "Nur ein Teil bewegt sich": "Only one part moves",
  "Nur {0} von {1} Bildern passten hinein (h\xF6chstens {2}).": "Only {0} of {1} frames fit (at most {2}).",
  "N\xE4chster Pixel (hart, f\xFCr echte Pixelgrafik)": "Next pixel (hard, for true pixel art)",
  "N\xE4chstes Bild": "Next frame",
  Oberarm: "Upper arm",
  Oberschenkel: "Thigh",
  Oger: "Ogre",
  "Oger sind Menschenfresser-Riesen aus franz\xF6sischen M\xE4rchen \u2013 meist ziemlich dumm.": "Ogres are man-eating giants from French fairy tales \u2013 usually rather dim.",
  "Ohne Auswahl wirken sie auf den Inhalt der Ebene, mit Auswahl nur auf deren Teil.": "Without a selection they affect the content of the layer, with a selection only its part.",
  "Ohne Hitboxen entsteht nur die Figur. Boxen setzt das Werkzeug \u{1F3AF} (H).": "Without hitboxes only the figure is created. Boxes are set with the tool \u{1F3AF} (H).",
  "Ohne Namen": "Untitled",
  "Oil 6": "Oil 6",
  Oktopus: "Octopus",
  Oni: "Oni",
  Original: "Original",
  "Original {0}\xD7{1} \xB7 {2} {3}\xD7{4}": "Original {0}\xD7{1} \xB7 {2} {3}\xD7{4}",
  Ork: "Orc",
  "Orks wurden durch die B\xFCcher von J. R. R. Tolkien bekannt.": "Orcs became known through the books of J. R. R. Tolkien.",
  "Ostasiatische Drachen haben keine Fl\xFCgel und bringen den Regen.": "East Asian dragons have no wings and bring the rain.",
  "PNG \u2013 dieses Bild": "PNG \u2013 this image",
  "PNG \u2013 dieses Bild, 8\xD7 gro\xDF": "PNG \u2013 this frame, 8\xD7 size",
  "PNG, GIF oder Sprite-Sheet in beliebiger ganzzahliger Vergr\xF6\xDFerung, GIF auch nur f\xFCr einen Tag": "PNG, GIF or sprite sheet at any whole-number scale, GIF also just for one day",
  Palette: "Palette",
  "Palette des Projekts ({0})": "Project palette ({0})",
  "Palette ersetzen": "Replace palette",
  "Palette laden": "Load palette",
  "Palette laden \u2026": "Load palette \u2026",
  "Palette von lospec.com per Name laden (z. B. PICO-8, Endesga 32)": "Load palette from lospec.com by name (e.g. PICO-8, Endesga 32)",
  "Palette \xBB{0}\xAB laden?": "Load palette \u201C{0}\u201D?",
  "Palette \u2026": "Palette \u2026",
  Parasaurolophus: "Parasaurolophus",
  Pause: "Pause",
  Pegasus: "Pegasus",
  Pfeil: "Arrow",
  Pfeilgiftfrosch: "Poison dart frog",
  "Pferd, Hund, Wolf (stehend)": "Horse, dog, wolf (standing)",
  Pflaster: "Bandage",
  Ph\u00F6nix: "Phoenix",
  Piek: "Thrust",
  Pilzwichtel: "Mushroom Brownie",
  Pinselform: "Brush shape",
  "Pinselform (Alt+Shift+Mausrad)": "Brush shape (Alt+Shift+mouse wheel)",
  "Pinselgr\xF6\xDFe (Ziffern 1\u20139, Alt+Mausrad, [ und ])": "Brush size (digits 1\u20139, Alt+mouse wheel, [ and ])",
  Pipette: "Eyedropper",
  "Pixel mindestens so hell (und kaum farbig) gelten als Hintergrund": "Pixels at least this bright (and barely colored) count as background",
  "Pixel ohne Nachbarn in derselben Farbe wirken wie Rauschen. Gewollte Glanzlichter d\xFCrfen bleiben, sonst entfernen oder an eine Fl\xE4che anschlie\xDFen.": "Pixels with no neighbors of the same color look like noise. Intentional highlights may stay; otherwise remove them or attach them to an area.",
  "Pixel-Pr\xFCfung": "Pixel check",
  Pixelraster: "Pixel grid",
  Pixie: "Pixie",
  "Pixies sind Kobolde aus Cornwall in England, ber\xFChmt f\xFCr ihre Streiche.": "Pixies are sprites from Cornwall in England, famous for their pranks.",
  Pluszeichen: "Plus sign",
  Polarfuchs: "Arctic fox",
  Polyducks: "Polyducks",
  "Pony, Einhorn (gedrungen)": "Pony, unicorn (stocky)",
  Portal: "Portal",
  Prisma: "Prism",
  "Prisma (Dreiecksprisma)": "Prism (triangular prism)",
  Projektdatei: "Project file",
  "Projektdatei (.json)": "Project file (.json)",
  Pteranodon: "Pteranodon",
  "Pteranodon war kein Dinosaurier, sondern ein Flugsaurier \u2013 ohne Z\xE4hne im Schnabel.": "Pteranodon was not a dinosaur but a pterosaur \u2013 without teeth in its beak.",
  Pulsieren: "Pulsate",
  Punkte: "Points",
  "Punkte auf die Gelenke der Figur ziehen. Die Farben zeigen, welcher Pixel zu welchem Glied geh\xF6rt.": "Drag points onto the sprite's joints. The colors show which pixel belongs to which limb.",
  "Punkte ziehen, Kreise auf den Strecken ziehen neue heraus, Alt+Klick l\xF6scht einen Punkt.": "Drag points, circles on the paths pull out new ones, Alt+click deletes a point.",
  Pyramide: "Pyramid",
  Qilin: "Qilin",
  Quadrat: "Square",
  Qualle: "Jellyfish",
  "Quallen bestehen zu fast 98 Prozent aus Wasser.": "Jellyfish are almost 98 percent water.",
  "Querschnitt der Figur: 0 = kantig wie ein Karton, 100 = rund. Bei schr\xE4gem Blick wirkt eine kantige Figur zu breit.": "Cross-section of the figure: 0 = angular like a cardboard box, 100 = round. From an angled view, an angular figure looks too wide.",
  Radieren: "Erase",
  Radierer: "Eraser",
  Rand: "Border",
  "Rand wiederholen": "Extrude edges",
  "Rand: gew\xE4hlte Farbe \xB7 innen: die andere (durchsichtig = leer)": "Border: selected color \xB7 inside: the other (transparent = empty)",
  "Rand: gew\xE4hlte Farbe \xB7 innen: die andere \xB7 Shift: gleich hoch wie breit": "Border: selected color \xB7 inside: the other \xB7 Shift: same height as width",
  "Randfarbe vom Rand her entfernen": "Remove the border color from the edge inward",
  "Randpixel um jedes Bild wiederholen: verhindert Linien an den Kanten, wenn Sprites skaliert oder gegl\xE4ttet werden": "Repeat the edge pixels around every frame: prevents lines at the edges when sprites are scaled or filtered",
  Raster: "Grid",
  Rauchgeist: "Smoke spirit",
  Rauchschritt: "Smoke step",
  Rauschen: "Noise",
  Raute: "Diamond",
  Rechteck: "Rectangle",
  "Rechtwinkliges Dreieck": "Right triangle",
  Referenzbild: "Reference image",
  "Referenzbild entfernen": "Remove reference image",
  "Referenzbild laden": "Load reference image",
  Reh: "Roe deer",
  "Rehkitze haben wei\xDFe Flecken, damit sie im Sonnenlicht am Waldboden kaum auffallen.": "Fawns have white spots so they hardly stand out on the forest floor in sunlight.",
  Rentier: "Reindeer",
  "Resurrect 64": "Resurrect 64",
  "Retro-Gr\xFCn (4)": "Retro green (4)",
  Richtungen: "Directions",
  Robbe: "Seal",
  "Robben k\xF6nnen \xFCber eine Stunde lang die Luft anhalten.": "Seals can hold their breath for over an hour.",
  Rot: "Red",
  "RotSprite: erst 8-fach mit Scale2x vergr\xF6\xDFern, dann drehen \u2014 Kanten bleiben sauber": "RotSprite: first enlarge 8\xD7 with Scale2x, then rotate \u2014 edges stay clean",
  "Roter Drache": "Red Dragon",
  Rotkehlchen: "Robin",
  "Rotkehlchen singen auch im Winter und sogar nachts unter Stra\xDFenlaternen.": "Robins sing in winter too, even at night under streetlights.",
  Rumpf: "Torso",
  "Rumpf, Arme, Waffe auf eigenen Ebenen: jedes Teil bekommt seine eigene Tiefe aus seinem Seitenbild, vorn liegende verdecken die hinteren. Das Ergebnis kommt zusammen in die aktive Ebene.": "Torso, arms, weapon on separate layers: each part gets its own depth from its side view; parts in front cover the ones behind. The result goes together into the active layer.",
  Rund: "Round",
  Rundung: "Rounding",
  Runenring: "Rune ring",
  "Rust Gold 8": "Rust Gold 8",
  "R\xF6hre aus": "Tube off",
  R\u00FCckg\u00E4ngig: "Undo",
  "R\xFCckg\xE4ngig (Strg+Z)": "Undo (Ctrl+Z)",
  R\u00FCckseite: "Back",
  "S: Spiegeln (Klick links \u21C6, rechts \u21C5) \xB7 X: Transformieren (Skalieren, 90\xB0-Drehen) \u2014 beides auf Auswahl oder Ebene": "S: Mirror (left click \u21C6, right click \u21C5) \xB7 X: Transform (scale, rotate 90\xB0) \u2014 both on selection or layer",
  Sagenwald: "Legend forest",
  Saum: "Hem",
  Savanne: "Savanna",
  Scanstrahl: "Scan beam",
  Scharren: "Scratch",
  Schatten: "Shadow",
  Scheitel: "Crown",
  Schemen: "Silhouette",
  "Schie\xDFt oben aus dem Bild; beim Erscheinen f\xE4llt sie von oben herein und staucht sich bei der Landung (Sky Drop).": "Shoots in from the top of the frame; when appearing it drops in from above and squashes on landing (Sky Drop).",
  Schleife: "Loop",
  Schleim: "Slime",
  Schlie\u00DFen: "Close",
  Schneeeule: "Snowy owl",
  "Schneeeulen jagen auch am Tag \u2013 im Sommer wird es in der Arktis gar nicht dunkel.": "Snowy owls also hunt by day \u2013 in summer it never gets dark in the Arctic.",
  Schneehase: "Snowshoe hare",
  Schraffur: "Hatching",
  Schritt: "Step",
  "Schulter links": "Shoulder left",
  "Schulter rechts": "Right shoulder",
  Schuppen: "Scales",
  Schuppentier: "Pangolin",
  Schwanz: "Tail",
  "Schwanz 2": "Tail 2",
  "Schwanz 3": "Tail 3",
  "Schwanz 4": "Tail 4",
  "Schwanz mit mehreren Haken": "Tail with several hooks",
  "Schwanz wedeln": "Tail wag",
  "Schwanz-Haken 1": "Tail hook 1",
  "Schwanz-Haken 2": "Tail hook 2",
  "Schwanz-Haken 3": "Tail hook 3",
  "Schwanz-Haken 4": "Tail hook 4",
  "Scratch kennt keine Boxdaten, aber \xBBwird \u2026 ber\xFChrt?\xAB. Darum: Datei \u2192 Exportieren \u2192": "Scratch knows no box data, but \u201C\u2026 touched?\u201D. Therefore: File \u2192 Export \u2192",
  "Scratch-Figur": "Scratch sprite",
  Seepferdchen: "Seahorse",
  Seeschlange: "Sea serpent",
  "Seeschlangen stehen auf alten Seekarten in den unbekannten Meeren.": "Sea serpents appear on old sea charts in the unknown seas.",
  Seestern: "Starfish",
  "Seesterne haben an jeder Armspitze ein einfaches Auge.": "Starfish have a simple eye at the tip of each arm.",
  "Sehr \xE4hnliche Farben": "Very similar colors",
  "Sein Panzer und die Keule am Schwanz sch\xFCtzten ihn wie eine R\xFCstung.": "Its armor and the club on its tail protected it like a suit of armor.",
  "Sein Unterfell ist w\xE4rmer als Schafwolle; bei Gefahr bildet die Herde einen Kreis.": "Its underfur is warmer than sheep wool; when threatened, the herd forms a circle.",
  "Seine breiten, behaarten Pfoten wirken wie Schneeschuhe.": "Its broad, hairy paws work like snowshoes.",
  "Seine leuchtenden Farben warnen: Ich bin giftig!": "Its bright colors warn: I am poisonous!",
  "Seit dem \xD6ffnen des Projekts; nach dem Schlie\xDFen ist der Zeitraffer weg.": "Since the project was opened; after closing it, the time-lapse is gone.",
  Seiten: "Sides",
  Seitenbild: "Side view",
  "Seitenbild schaut nach links (sonst rechts)": "Side view faces left (otherwise right)",
  Selkie: "Selkie",
  "Selkies sind Robben, die an Land ihr Fell ablegen \u2013 eine Sage von den schottischen Inseln.": "Selkies are seals that shed their skin on land \u2013 a legend from the Scottish islands.",
  Shellycoat: "Shellycoat",
  "Shift: dazu \xB7 Alt: weg \xB7 Esc: aufheben": "Shift: add \xB7 Alt: remove \xB7 Esc: clear",
  "Shift: gerade Linien und Quadrate": "Shift: straight lines and squares",
  "Sie kehren zum Eierlegen an den Strand zur\xFCck, an dem sie selbst geschl\xFCpft sind.": "They return to the beach where they hatched to lay their eggs.",
  Siegel: "Seal",
  "Sitzen die Beine nicht richtig, wechsle auf \xBBPixel zuordnen\xAB und male, zu welchem Glied ein Pixel geh\xF6rt.": "If the legs don't sit right, switch to \u201CAssign pixels\u201D and paint which limb a pixel belongs to.",
  "So sieht die Figur aus: Die Gelenke sitzen auch an den Beinen, die gar nicht da sind.": "This is what the figure looks like: the joints are also placed on the legs, which aren't there at all.",
  "Space Sandwich": "Space Sandwich",
  Spalten: "Columns",
  Speichern: "Save",
  Sphinx: "Sphinx",
  Spiegeln: "Mirror",
  "Spiegeln, Drehen, Skalieren": "Flip, rotate, scale",
  "Spiel-Engine": "game engine",
  "Spiele pr\xFCfen Zusammenst\xF6\xDFe fast nie Pixel f\xFCr Pixel, sondern mit einfachen Rechtecken. Die legst du hier je Bild fest:": "Games rarely check collisions pixel by pixel, but with simple rectangles. You define these here per image:",
  Spinosaurus: "Spinosaurus",
  Sprache: "Language",
  Spray: "Spray",
  "Springt hoch und landet wieder, unten kurz gestaucht.": "Jumps up and lands again, briefly squashed at the bottom.",
  "Sprite-Sheet": "Sprite sheet",
  "Sprite-Sheet (PNG + JSON)": "Sprite sheet (PNG + JSON)",
  "Sprite-Sheet zerschneiden": "Slice sprite sheet",
  "Sprites, Figuren und Kacheln Pixel f\xFCr Pixel zeichnen und animieren. Projekte liegen als Dateien auf deinem Rechner.": "Draw and animate sprites, figures and tiles pixel by pixel. Projects are stored as files on your computer.",
  "Sprunggelenk links": "Left ankle",
  "Sprunggelenk rechts": "Right ankle",
  "Standard (Esc)": "Default (Esc)",
  "Standardwerkzeug (Esc)": "Default tool (Esc)",
  Star: "Star",
  Stegosaurus: "Stegosaurus",
  "Stelle bei \xBBSchwanz\xAB vier Haken ein. Die Spitze bleibt, wo sie war, die Haken verteilen sich.": "Set four hooks for \u201CTail\u201D. The tip stays where it was, the hooks spread out.",
  "Stelle im Film": "Position in the film",
  "Stempel (Ablage)": "Stamp (tray)",
  "Stempel um 90\xB0 drehen": "Rotate stamp 90\xB0",
  "Stempel {0}\xD7{1}": "Stamp {0}\xD7{1}",
  "Stempel \xE4ndern": "Change stamp",
  Stern: "Star",
  Sternenhirsch: "Star Stag",
  Stich: "Stab",
  Stift: "Pencil",
  Strau\u00DF: "Ostrich",
  Strg: "Ctrl",
  "Strg+C / X / V: kopieren, ausschneiden, einf\xFCgen \xB7 Strg+A: alles \xB7 Esc oder Klick daneben: Auswahl aufheben \xB7 Entf: leeren": "Ctrl+C / X / V: copy, cut, paste \xB7 Ctrl+A: all \xB7 Esc or click outside: deselect \xB7 Del: clear",
  "Strg+Klick: als Standard f\xFCr Esc": "Ctrl+click: as default for Esc",
  "Strg+Z / Strg+Y: r\xFCckg\xE4ngig / wiederholen": "Ctrl+Z / Ctrl+Y: undo / redo",
  "Striche ohne dicke Ecken: an Knicken bleibt kein zus\xE4tzliches Pixel stehen": "Strokes without thick corners: no extra pixel remains at bends",
  "Stufen je Seite": "Steps per side",
  "Sturmgeister vor Schottland, die Seeleute mit Reimr\xE4tseln pr\xFCfen.": "Storm spirits off Scotland who test sailors with rhyming riddles.",
  St\u00E4rke: "Strength",
  "St\xE4rke (%)": "Strength (%)",
  "Sweetie 16": "Sweetie 16",
  Sylphe: "Sylph",
  "Sylphen sind Luftgeister, die sich der Arzt Paracelsus vor 500 Jahren ausgedacht hat.": "Sylphs are air spirits that the physician Paracelsus invented 500 years ago.",
  "Symmetrie links/rechts: jeder Strich wird gespiegelt": "Left/right symmetry: every stroke is mirrored",
  "Symmetrie oben/unten: jeder Strich wird gespiegelt": "Symmetry top/bottom: every stroke is mirrored",
  S\u00E4ttigung: "Saturation",
  "Tab: Felder rechts ein- und ausblenden": "Tab: show/hide fields on the right",
  "Tablet: zwei Finger verschieben und zoomen \xB7 mit zwei Fingern tippen: r\xFCckg\xE4ngig \xB7 mit drei: wiederholen \xB7 Farbe lange dr\xFCcken: rechte Farbe": "Tablet: move and zoom with two fingers \xB7 tap with two fingers: undo \xB7 with three: redo \xB7 long-press color: right color",
  "Tag anlegen": "Create tag",
  "Tag je Richtung": "Tag per direction",
  "Tag l\xF6schen (die Bilder bleiben)": "Delete tag (the frames stay)",
  "Tags je Zeile (mit Komma)": "Tags per line (comma separated)",
  "Tags:": "Tags:",
  Tapir: "Tapir",
  "Taucht Pixel f\xFCr Pixel im Dither-Muster auf.": "Appears pixel by pixel in a dither pattern.",
  Teleport: "Teleport",
  "Teleport ver\xE4ndert die Figur auf der aktiven Ebene (mit \xBBalle Ebenen\xAB auf allen). \xBBweg\xAB endet mit leerem Bild, \xBBan\xAB mit der Figur \u2013 im Spiel: \xBBweg\xAB abspielen, Figur versetzen, \xBBan\xAB abspielen.": "Teleport changes the figure on the active layer (on all layers with \u201Call layers\u201D). \u201Coff\u201D ends with an empty frame, \u201Con\u201D with the figure \u2013 in-game: play \u201Coff\u201D, move the figure, play \u201Con\u201D.",
  Tempo: "Speed",
  Teufelchen: "Little devil",
  Tipps: "Tips",
  Toleranz: "Tolerance",
  Trab: "Trot",
  "Transformieren (Skalieren, 90\xB0-Drehen, Spiegeln)": "Transform (scale, rotate 90\xB0, flip)",
  Treffer: "Hits",
  "Treffer-Boxen nur in den Bildern, in denen der Schlag wirklich trifft \u2013 nicht beim Ausholen.": "Hitboxes only in the frames where the blow actually hits \u2013 not during the windup.",
  Triceratops: "Triceratops",
  "Triceratops hei\xDFt \xBBDreihorngesicht\xAB.": "Triceratops means \u201Cthree-horned face\u201D.",
  "Trigo Mathmancer": "Trigo Mathmancer",
  Troll: "Troll",
  Tukan: "Toucan",
  "Twilight 5": "Twilight 5",
  Tyrannosaurus: "Tyrannosaurus",
  Umlauf: "Cycle",
  "Umriss au\xDFen oder innen": "outline outside or inside",
  "Umriss neu ziehen": "Redraw outline",
  "Unruhige Treppen (Jaggies)": "Jagged stairs (jaggies)",
  "Unter dem wei\xDFen Fell ist die Haut des Eisb\xE4ren schwarz \u2013 sie nimmt die W\xE4rme der Sonne auf.": "Under the white fur, the polar bear's skin is black \u2013 it absorbs the warmth of the sun.",
  Unterarm: "Forearm",
  Unterschenkel: "Lower leg",
  Urzeit: "Primeval",
  "Vektor-Formen": "Vector shapes",
  "Vektor-Modus: Formen bleiben ver\xE4nderbar": "Vector mode: shapes stay editable",
  "Vektor: die Form bleibt ver\xE4nderbar (Punkte ziehen mit der Formen-Feder) und liegt auf einer Vektor-Ebene \u2013 der aktiven, wenn sie Formen hat, sonst einer vorhandenen oder einer neuen. Spiegeln und Dither gelten dabei nicht.": "Vector: the shape stays editable (drag points with the Shape pen) and sits on a vector layer \u2013 the active one if it has shapes, otherwise an existing or a new one. Mirror and dither don't apply here.",
  Verformen: "Warp",
  Vergr\u00F6\u00DFern: "Zoom in",
  Vergr\u00F6\u00DFerung: "Zoom",
  Verh\u00E4ltnis: "Ratio",
  Verkleinern: "Shrink",
  Verschieben: "Move",
  "Verschieben und Umformen": "Move and reshape",
  "Verschwindet Pixel f\xFCr Pixel im Dither-Muster.": "Disappears pixel by pixel into the dither pattern.",
  "Verschwindet in sieben Rauchwolken und tritt beim Erscheinen aus einer zweiten Wolke heraus (Smoke Step).": "Disappears in seven puffs of smoke and emerges from a second cloud when appearing (Smoke Step).",
  Vieleck: "Polygon",
  "Vierbeiner (Pferd, Wolf, Hase \u2026)": "Quadrupeds (horse, wolf, hare \u2026)",
  "Vogel Roch": "Roc bird",
  "Von der anderen Seite \xFCbernehmen": "Take over from the other side",
  "Von oben": "From above",
  "Von vorn": "From front",
  "Vorder- + Seitenbild": "Front + side view",
  Vorderbein: "Front leg",
  "Vorderbein links": "Left foreleg",
  "Vorderbein oben": "Upper foreleg",
  "Vorderbein rechts": "Front leg right",
  "Vorderbein unten": "Front leg bottom",
  "Vorderhuf links": "Front hoof left",
  "Vorderhuf rechts": "Front hoof right",
  "Vorderknie links": "Left front knee",
  "Vorderknie rechts": "Front knee right",
  "Vorheriges Bild": "Previous frame",
  Vorlage: "Template",
  "Vorn ist das aktuelle Bild (Bild {0}). Bei +90\xB0 um y zeigt der K\xF6rper genau das Seitenbild, bei \u221290\xB0 gespiegelt, bei 180\xB0 die R\xFCckseite ohne Gesicht. F\xFCr fertige Blickrichtungen: Animation \u2192 Rundum-Ansichten.": "The front is the current frame (frame {0}). At +90\xB0 around y the body shows exactly the side view, at \u221290\xB0 mirrored, at 180\xB0 the back without a face. For finished viewing directions: Animation \u2192 turnaround views.",
  "Vorne Adler, hinten Pferd \u2013 erfunden vom italienischen Dichter Ariosto.": "Eagle in front, horse behind \u2013 invented by the Italian poet Ariosto.",
  Vorschau: "Preview",
  "Vorschau als Kachel 3\xD73": "Preview as 3\xD73 tile",
  "Vorschau: {0}": "Preview: {0}",
  Wabengitter: "Honeycomb grid",
  Wackeln: "Wobble",
  Waffe: "Weapon",
  "Waffe: ausholen, schnell durchziehen, zur\xFCck \u2014 um den Griff gedreht (Schwert, Dolch, Keule).": "Weapon: wind up, swing quickly through, back \u2014 rotated around the grip (sword, dagger, club).",
  "Waffe: dreht sich um ihre Mitte (Stab, geworfene Axt, Bumerang).": "Weapon: rotates around its center (staff, thrown axe, boomerang).",
  "Waffe: weit hinter den Kopf ausholen und mit Wucht nach vorn unten schlagen (Axt, Hammer, Stab).": "Weapon: wind up far behind the head and strike forward and down with force (axe, hammer, staff).",
  "Waffe: zur\xFCckziehen und weit nach vorn sto\xDFen, entlang der Klinge (Speer, Degen, Lanze).": "Weapon: pull back and thrust far forward, along the blade (spear, sword, lance).",
  "Waffe: zwei kurze, schnelle St\xF6\xDFe nach vorn (Dolch, Stock, Finger).": "Weapon: two short, quick thrusts forward (dagger, staff, finger).",
  Waffen: "Weapons",
  "Waffen-Schw\xFCnge aus \u{1F3AC} Effekte bekommen ihre Treffer-Boxen automatisch.": "Weapon swings from \u{1F3AC} Effects get their hit boxes automatically.",
  Wald: "Forest",
  Waldhirsch: "Forest stag",
  Waldkauz: "Tawny owl",
  Walross: "Walrus",
  "Wandelnde B\xE4ume gibt es in vielen Sagen \u2013 sie bewegen sich nur ganz langsam.": "Walking trees appear in many legends \u2013 they move only very slowly.",
  Warzenschwein: "Warthog",
  "Was abgespielt wird": "What is played",
  "Was ein Klick ins Original tut": "What a click on the original does",
  "Was ist das?": "What is this?",
  "Was sind Hitboxen, wie liest ein Spiel sie, wie kommen sie nach Scratch?": "What are hitboxes, how does a game read them, how do they get into Scratch?",
  Wasser: "Water",
  "Wasser-Kachel": "Water tile",
  Wassergeist: "Water spirit",
  Wasserspeier: "Gargoyle",
  "Wasserspeier an Kirchen leiten Regenwasser ab \u2013 und sollen b\xF6se Geister fernhalten.": "Gargoyles on churches drain rainwater \u2013 and are meant to ward off evil spirits.",
  "Wechselt zwischen sichtbar und unsichtbar.": "Toggles between visible and invisible.",
  "Weg: verwischt blitzschnell zur Seite. An: vier minzgr\xFCne Nachbilder schnappen ein, die Figur rutscht noch ein St\xFCck (Smear Dash).": "Off: smears sideways in a flash. On: four mint-green afterimages snap in, the figure slides a bit further (Smear Dash).",
  "Weite (px)": "Width (px)",
  "Weiter auf Ebene \xBB{0}\xAB \u2013 \xBB{1}\xAB enth\xE4lt Vektorformen.": "Continue on layer \u201C{0}\u201D \u2013 \u201C{1}\u201D contains vector shapes.",
  Weitere: "More",
  "Weitere Formen liegen auf derselben Vektor-Ebene. Gibt es keine, legt das Studio die Ebene \xBBFormen\xAB an und sagt es dir.": "Further shapes lie on the same vector layer. If there are none, the studio creates the layer \u201CShapes\u201D and tells you.",
  Welle: "Wave",
  Wellen: "Waves",
  "Wellen laufen quer durch Zeilen und Spalten, der Raum wabert (Portal, Hitze, Unterwasser, Zauber).": "Waves run across rows and columns, the space shimmers (portal, heat, underwater, magic).",
  Wendigo: "Wendigo",
  "Werkzeug \xBBAuswahl\xAB (M), Zeitleiste mit Shift+Klick, Knopf \xBBEffekte \u2026\xAB.": "Tool \u201CSelection\u201D (M), timeline with Shift+click, button \u201CEffects \u2026\u201D.",
  Werkzeuge: "Tools",
  "Werkzeuge \xBBSpiegeln\xAB (S) und \xBBTransformieren\xAB (X), Gruppe \xBBVerschieben und Umformen\xAB.": "Tools \u201CMirror\u201D (S) and \u201CTransform\u201D (X), group \u201CMove and reshape\u201D.",
  "Werkzeuge:": "Tools:",
  "Werkzeugkasten als schwebendes Fenster \xFCber die Leinwand legen": "Place the toolbox as a floating window over the canvas",
  "Werkzeugkasten schwebend": "Floating toolbox",
  Werwolf: "Werewolf",
  Wichtel: "Brownie",
  "Wichtel sind kleine Hausgeister aus Sagen im ganzen deutschsprachigen Raum.": "Brownies are small house spirits from legends throughout the German-speaking region.",
  "Widerrist (Halsansatz)": "Withers (base of neck)",
  "Wie liest ein Spiel sie, und warum sieht man sie nicht?": "How does a game read them, and why can't you see them?",
  Wiederholen: "Redo",
  "Wiederholen (Strg+Y)": "Repeat (Ctrl+Y)",
  Wiegen: "Sway",
  Wildschwein: "Wild boar",
  Windgeist: "Wind spirit",
  Winkel: "Angle",
  "Winkel (\xB0)": "Angle (\xB0)",
  "Winkel (\xB0, minus = andersherum)": "Angle (\xB0, minus = the other way)",
  Winken: "Waving",
  Wirbeln: "Swirl",
  "Wird gr\xF6\xDFer und kleiner (Herz, Leuchten, Auswahl).": "Grows and shrinks (heart, glow, selection).",
  "Wird sein Schneckenhaus zu eng, zieht der Einsiedlerkrebs in ein gr\xF6\xDFeres um.": "When its shell becomes too tight, the hermit crab moves into a larger one.",
  "Wirkt auf die Palette, also auf alle Ebenen und Bilder. Die Leinwand zeigt das Ergebnis sofort, gespeichert wird erst mit \xBB\xDCbernehmen\xAB.": "Affects the palette, i.e. all layers and images. The canvas shows the result immediately; it's only saved with \u201CApply\u201D.",
  "Wirkt nur auf die Auswahl (": "Applies only to the selection (",
  Wischsprung: "Swipe jump",
  Wischspur: "Smear trail",
  Wolkendrache: "Cloud dragon",
  Wolkenreich: "Cloud realm",
  Wolkenschaf: "Cloud sheep",
  Wolpertinger: "Wolpertinger",
  "W\xE4hl das Bild mit der Seitenansicht.": "Choose the frame with the side view.",
  "W\xE4hle eine Bewegung, zum Beispiel Schritt, Trab oder Galopp.": "Choose a movement, for example walk, trot or gallop.",
  "W\xE4hle eine Vektorform aus und \xF6ffne \xBBEffekte \u2026\xAB: Dann wirken die Effekte nur auf diese Form, und ein W\xFCrfel dreht sich wirklich.": "Select a vector shape and open \u201CEffects \u2026\u201D: the effects then apply only to that shape, and a cube really rotates.",
  "W\xE4hle mit dem Auswahl-Werkzeug nur den Teil, der sich bewegen soll, hier die Krone.": "Use the selection tool to pick only the part that should move, here the crown.",
  "W\xE4hle \xBBSchwanz wedeln\xAB: Der Schwanz biegt sich wie eine Peitsche.": "Choose \u201CWag tail\u201D: the tail bends like a whip.",
  "W\xE4hle \xBBWinken\xAB: Der Arm winkt, der Rest des Geists bleibt unver\xE4ndert, auch das Kleid unten.": "Choose \u201CWaving\u201D: the arm waves, the rest of the ghost stays unchanged, including the robe below.",
  "W\xFCrfel / Quader": "Cube / Cuboid",
  W\u00FCstenoase: "Desert oasis",
  Yaksha: "Yaksha",
  "Yakshas sind Naturgeister aus Indien, die Sch\xE4tze unter der Erde h\xFCten.": "Yakshas are nature spirits from India that guard treasures beneath the earth.",
  Yeti: "Yeti",
  "Yuki-onna": "Yuki-onna",
  "ZX Spectrum": "ZX Spectrum",
  Zacken: "Spikes",
  Zahl: "Number",
  Zahlen: "Numbers",
  Zauberkreis: "Magic circle",
  Zauberstab: "Magic wand",
  Zebra: "Zebra",
  "Zeichen, Ringe und Licht kommen auf die aktive Ebene, ausgerichtet an der Figur auf allen sichtbaren Ebenen. Tipp: erst eine leere Ebene \xBBEffekt\xAB \xFCber der Figur anlegen, dann bleibt die Figur unber\xFChrt.": "Marks, rings and light go onto the active layer, aligned to the figure on all visible layers. Tip: first create an empty layer \u201CEffect\u201D above the figure, then the figure stays untouched.",
  "Zeichne die Figur einmal, von der Seite.": "Draw the figure once, from the side.",
  Zeilen: "Rows",
  Zeitleiste: "Timeline",
  Zeitraffer: "Time-lapse",
  Zentaur: "Centaur",
  Ziegel: "Brick",
  "Ziehe die Gelenkpunkte auf Nase, Hals, Schultern, Knie und Hufe. Rot ist links, Blau rechts.": "Drag the joint points onto nose, neck, shoulders, knees and hooves. Red is left, blue is right.",
  "Ziehe die Haken danach auf die Kr\xFCmmung deines Schwanzes, dann folgt die Bewegung seiner Form.": "Then drag the hooks onto the curve of your tail, and the motion will follow its shape.",
  "Ziehe mit \xBB\u25C7 Vektor\xAB einen W\xFCrfel auf und w\xE4hle ihn aus. Im Fenster \xBBEffekte\xAB erscheint die Zeile \xBBK\xF6rper\xAB.": "Drag a cube with \u201C\u25C7 Vector\u201D and select it. In the \u201CEffects\u201D window the line \u201CBody\u201D appears.",
  "Ziehen legt eine Box an": "Dragging creates a box",
  "Ziehen \xE4ndert die St\xE4rke; Shift beim Drehen: 15\xB0-Schritte": "Dragging changes the strength; Shift when rotating: 15\xB0 steps",
  "Ziehen: waagrecht um y, senkrecht um x. Art oder Achse wechseln \xFCbernimmt das Bisherige.": "Drag: horizontally around y, vertically around x. Changing type or axis keeps the previous values.",
  "Zieht sich wie ein alter R\xF6hrenfernseher zur Linie und dann zum Punkt zusammen; beim Erscheinen umgekehrt (CRT Collapse).": "Collapses like an old CRT TV to a line and then to a point; reversed when appearing (CRT Collapse).",
  "Ziffern 1\u20139, Alt+Mausrad oder [ und ]: Pinselgr\xF6\xDFe \xB7 Alt+Shift+Mausrad: Pinselform": "Digits 1\u20139, Alt+mouse wheel or [ and ]: brush size \xB7 Alt+Shift+mouse wheel: brush shape",
  "Zittert hin und her (Treffer, K\xE4lte, \xC4rger).": "Shakes back and forth (hit, cold, anger).",
  "Zum Ansehen und Abspielen; \xBBAls Kopie bearbeiten\xAB legt eins in deine Projekte, dann kannst du alles darin \xE4ndern.": "For viewing and playback; \u201CEdit as copy\u201D puts one into your projects, then you can change everything in it.",
  "Zum Hinlegen ist die Leinwand zu schmal: erst Bild \u2192 Leinwandgr\xF6\xDFe breiter machen (mindestens {0} Pixel).": "The canvas is too narrow to lay down: first Frame \u2192 Canvas size, make it wider (at least {0} pixels).",
  "Zum Pr\xFCfen den Geist-Block im Skript der Hitbox-Figur abziehen \u2013 dann siehst du die Boxen mitlaufen.": "To check, subtract the ghost block in the script of the hitbox figure \u2013 then you see the boxes moving along.",
  "Zwei Ebenen (Figur und halbdurchsichtiger Schatten), Tags \xBBstehen\xAB und \xBBh\xFCpfen\xAB, Umriss als Modifier.": "Two layers (figure and semi-transparent shadow), tags \u201Cstand\u201D and \u201Chop\u201D, outline as modifier.",
  "Zwei Ringe erscheinen in der Luft und drehen sich gegeneinander, mit zw\xF6lf Zeichen-Punkten (Double Ring).": "Two rings appear in the air and rotate against each other, with twelve glyph dots (Double Ring).",
  "Zwei flache Ringe wachsen von den F\xFC\xDFen aus nach au\xDFen (Ground Circle).": "Two flat rings grow outward from the feet (Ground Circle).",
  "Zweibeiner (Mensch, Zwerg \u2026)": "Biped (human, dwarf \u2026)",
  Zweierpotenz: "power of two",
  Zwerg: "Dwarf",
  "Zwerge schmieden in nordischen Sagen Sch\xE4tze tief im Berg.": "In Norse legends, dwarves forge treasures deep in the mountain.",
  "Zwischenbilder je L\xFCcke": "In-betweens per gap",
  Zyklop: "Cyclops",
  Zylinder: "Cylinder",
  "ab Helligkeit": "from brightness",
  "ab dem aktuellen Bild in die aktive Ebene; ein Sheet wird zu mehreren Bildern": "from the current frame into the active layer; a sheet becomes multiple frames",
  "abbrechen (Esc)": "cancel (Esc)",
  abspielen: "play",
  "alle (": "all (",
  "alle Bilder": "all frames",
  "alle Bilder in einem Raster als PNG, dazu ein JSON mit Lage, Dauer, Tags, Hitboxen und Ankerpunkt": "all frames in a grid as PNG, plus a JSON with position, duration, tags, hitboxes and anchor point",
  "alle Ebenen": "all layers",
  "alle Formen dieser Ebene in diesem Bild werden zu normalen Pixeln": "all shapes of this layer in this frame become normal pixels",
  "alle Kan\xE4le heller oder dunkler": "all channels lighter or darker",
  "alle Marken l\xF6schen": "clear all tags",
  "alle Pixel dieser Farbe, nicht nur zusammenh\xE4ngende": "all pixels of this color, not just connected ones",
  "alle weg": "all gone",
  "als verschiebbares Fenster \xFCber der Leinwand statt als Leiste links": "as a movable window over the canvas instead of a bar on the left",
  "animierte Anleitungen f\xFCr Gelenke, Auswahl + Effekte, Transformieren, Vektor-Modus und K\xF6rper-Effekte": "animated guides for joints, selection + effects, transform, vector mode and body effects",
  "auch au\xDFerhalb des Hitbox-Werkzeugs": "also outside the hitbox tool",
  "auf allen Ebenen, nicht nur der aktiven": "on all layers, not just the active one",
  "auf den Inhalt der Ebene": "to the content of the layer",
  "auf den Kopf stellen": "flip upside down",
  "auf den sichtbaren Ebenen": "on the visible layers",
  "auf die Auswahl": "to the selection",
  "auf die ganze Ebene": "to the whole layer",
  "auf die ganze Leinwand": "to the whole canvas",
  "auf dieser Ebene": "on this layer",
  aufbauen: "build up",
  aus: "off",
  "aus (klare Fl\xE4chen)": "off (clear areas)",
  "aus dem Rand gesch\xE4tzt": "estimated from the edge",
  "aus dem aktuellen Bild 16 Kacheln mit Rand in der linken Farbe an den offenen Seiten, als Tag \u2014 f\xFCr Auto-Tiling in der Kachelkarte": "from the current image 16 tiles with a border in the left color on the open sides, as a tag \u2014 for auto-tiling in the tile map",
  "aus der Ansicht von vorn (dieses Bild) und einer von der Seite die Figur in 4, 8 oder 16 Blickrichtungen, jede mit eigenem Tag": "from the front view (this frame) and one from the side, the figure in 4, 8 or 16 facing directions, each with its own tag",
  "aus diesem Bild eine Animation erzeugen": "create an animation from this frame",
  "aus diesem Bild eine Animation: h\xFCpfen, drehen, Portal, Waffen-Schw\xFCnge, K\xF6rper drehen, Linse, Prisma \u2026": "an animation from this image: hop, spin, portal, weapon swings, body rotation, lens, prism \u2026",
  ausblenden: "hide",
  automatisch: "automatic",
  "automatisch (Verl\xE4ufe, Schatten, saubere Kanten)": "automatic (gradients, shadows, clean edges)",
  au\u00DFen: "outside",
  "beim Erzeugen angleichen": "match when generating",
  "beim \xC4ndern von Breite oder H\xF6he zieht die andere Seite mit": "when changing width or height, the other side follows",
  "das aktuelle Bild": "the current frame",
  "das aktuelle Bild ist vorn, ein zweites Bild die Seite (Blick nach rechts); dazwischen entstehen die \xDCberg\xE4nge, hinten eine R\xFCckseite ohne Gesicht": "the current frame is the front, a second frame the side (looking right); transitions are created in between, and at the back a back view without face",
  "das \xFCbernommene Glied eine Stufe dunkler, wenn es hinten liegt": "the adopted limb one step darker when it lies at the back",
  "dasselbe in allen {0} Bildern": "the same in all {0} frames",
  "der Umriss wird vor dem Drehen abgenommen und danach neu gezogen \u2014 sonst wandert er als dunkler Streifen ins Innere. Bei 0\xB0, 90\xB0, 180\xB0 und 270\xB0 bleiben die Bilder unber\xFChrt.": "the outline is lifted before rotating and redrawn afterward \u2013 otherwise it drifts inward as a dark stripe. At 0\xB0, 90\xB0, 180\xB0 and 270\xB0 the frames stay untouched.",
  "die Animation (alle Bilder oder ein Tag)": "the animation (all frames or a tag)",
  "die Auswahl aus diesem Bild auf eine neue Ebene \xBBWaffe\xAB legen": "put the selection from this frame onto a new layer \u201CWeapon\u201D",
  "die Bilder des Projekts als Kacheln zu einem Level zusammensetzen, mit Auto-Tiling": "assemble the project's frames into a level as tiles, with auto-tiling",
  "die Figur": "the figure",
  "die Karte als ein Bild in ein neues Projekt (h\xF6chstens {0}\xD7{1})": "the map as one image into a new project (at most {0}\xD7{1})",
  "die Tonstufen sucht das Studio in der Palette \u2014 eine Palette mit Farbverl\xE4ufen (Rampen) sieht am besten aus; Bild \u2192 Farbrampe hilft": "the studio looks up the tone steps in the palette \u2014 a palette with color ramps works best; Image \u2192 color ramp helps",
  "die angeklickte Farbe gilt als Hintergrund": "the clicked color counts as background",
  "die letzte Marke zur\xFCcknehmen": "undo the last mark",
  "die senkrechte Achse biegen (Zeilen wandern seitlich)": "bend the vertical axis (rows move sideways)",
  "die waagrechte Achse biegen (Spalten wandern auf und ab)": "bend the horizontal axis (columns move up and down)",
  "die \xE4u\xDFersten Pixel der Figur werden eine Stufe dunkler": "the outermost pixels of the figure become one step darker",
  "diese Fl\xE4che bleibt stehen \u2014 z. B. ein wei\xDFes Hemd vor wei\xDFem Hintergrund (auch Alt+Klick)": "this area stays \u2014 e.g. a white shirt in front of a white background (also Alt+Click)",
  "diese Fl\xE4che f\xE4llt auch weg \u2014 z. B. ein eingeschlossenes St\xFCck Hintergrund zwischen Arm und K\xF6rper (auch Shift+Klick)": "this area is removed as well \u2014 e.g. an enclosed piece of background between arm and body (also Shift+click)",
  "dieselbe \xC4nderung in jedem Bild der aktiven Ebene": "the same change in every frame of the active layer",
  "dieses Projekt als neues Projekt in der Bibliothek": "this project as a new project in the library",
  "doppelt so gro\xDF": "twice as large",
  "drehen lassen": "let it rotate",
  "dreht alle Farben im Farbkreis": "rotates all colors on the color wheel",
  dunkler: "darker",
  "dunklere T\xF6ne Richtung Blau, hellere Richtung Gelb; Stufen und St\xE4rke w\xE4hlbar": "darker tones toward blue, lighter toward yellow; steps and strength selectable",
  durchsichtig: "transparent",
  "durchsichtige Pixel neben belegten bekommen die linke Farbe": "transparent pixels next to filled ones take the left color",
  "durchsichtige R\xE4nder abschneiden (spart Platz; die Lage wird mitgespeichert)": "Cut off transparent borders (saves space; the position is stored with it)",
  "eigene Farben aus dem Bild": "own colors from the image",
  "eigenes Muster bearbeiten": "edit own pattern",
  "eigenes Muster zeichnen (wird f\xFCr dich gemerkt)": "draw your own pattern (it will be remembered for you)",
  "ein Bild (PNG) als Stempel laden: Farben auf die Palette, durchsichtige Stellen bleiben frei; h\xF6chstens so gro\xDF wie die Leinwand": "load an image (PNG) as a stamp: colors go onto the palette, transparent areas stay free; no larger than the canvas",
  "ein Foto oder eine Skizze zum Nachzeichnen unter die Pixel legen (wird nicht gespeichert)": "place a photo or sketch under the pixels to trace over (not saved)",
  "ein Tag markiert sie.": "a tag marks them.",
  "ein- und ausblenden": "show and hide",
  "ein/aus": "on/off",
  einblenden: "show",
  "eine .sprite3 je Figur zum Hochladen in Scratch: alle Bilder als Kost\xFCme, Ankerpunkt als Drehpunkt, Hitboxen als eigene unsichtbare Figuren": "one .sprite3 per figure for uploading to Scratch: all frames as costumes, anchor point as rotation center, hitboxes as separate invisible sprites",
  "eine Farbe \xFCberall entfernen (auch L\xF6cher)": "remove one color everywhere (including holes)",
  "eine Hitbox-Figur": "a hitbox figure",
  "eine Kopie 1 Pixel nach rechts unten, hinter die Figur": "a copy 1 pixel to the bottom right, behind the figure",
  "eingeschlossene Fl\xE4chen in Hintergrundfarbe ab so vielen Pixeln (im Original) entfernen; 0 = aus. Klein lassen sch\xFCtzt Augen und Lichter.": "remove enclosed areas in background color up to this many pixels (in the original); 0 = off. Keep it small to protect eyes and highlights.",
  "eingeschlossene Fl\xE4chen \xFCber die Folge": "enclosed areas across the sequence",
  "einpassen (0)": "fit (0)",
  entfernen: "remove",
  erscheinen: "appear",
  "erst die Waffe ausw\xE4hlen": "select the weapon first",
  "falls <wird [Held Treffer] ber\xFChrt?> dann\n  \xE4ndere [Leben] um (-1)": "if <[Hero hit] touched?> then\n  change [Life] by (-1)",
  "fast rechteckig \u2192 Block, sonst gew\xF6lbt": "nearly rectangular \u2192 block, otherwise domed",
  flach: "flat",
  frei: "free",
  "frei oder mit Seitenverh\xE4ltnis, dazu \xFCbliche Formate (Konsolen, Bildschirm, Kacheln)": "free or with aspect ratio, plus common formats (consoles, screens, tiles)",
  "fr\xFCher anwenden": "apply earlier",
  "f\xFCr den Atlas w\xE4hlen": "select for the atlas",
  "gedr\xFCckt halten: Original auf der Leinwand zeigen": "hold down: show original on the canvas",
  "gegen den Uhrzeigersinn": "counterclockwise",
  "gerasterte Zwischenlagen bei schnellen Bewegungen": "dithered intermediate tones for fast movements",
  geschlossen: "closed",
  gew\u00E4hlt: "selected",
  "gew\xE4hlt wird die n\xE4chste Farbe der Palette, die wirklich dunkler bzw. heller ist \u2014 der Farbton wandert dabei Richtung Blau bzw. Gelb": "the next palette color that is actually darker resp. lighter is chosen \u2014 the hue shifts toward blue resp. yellow",
  gew\u00F6lbt: "domed",
  glatt: "smooth",
  "gleich gro\xDFe Felder in Spalten und Zeilen": "equally sized cells in columns and rows",
  "gleiche Bilder nur einmal ablegen": "Store identical frames only once",
  "gro\xDFes Motiv, Karte": "large motif, map",
  "gr\xF6\xDFte Figur": "largest sprite",
  "halb so gro\xDF": "half the size",
  "halbdurchsichtige Pixel darunter werden durchsichtig, dar\xFCber deckend": "semi-transparent pixels underneath become transparent, opaque ones above",
  heilen: "heal",
  "helles Wei\xDF/Grau vom Rand her (Lichter innen bleiben)": "light white/grey from the edge (highlights inside stay)",
  "h\xE4ufigste Randfarbe": "most common edge color",
  "h\xE4ufigste Randfarbe je Feld": "most common edge color per cell",
  h\u00F6chstens: "at most",
  h\u00FCpfen: "hop",
  "im Uhrzeigersinn": "clockwise",
  "in anderer H\xF6he und ist anders hoch": "at a different height and is differently tall",
  "in der Bildebene, vor dem Kippen": "in the image plane, before tilting",
  innen: "inside",
  "je Boxart": "per box type",
  "je Feld vom Feldrand her": "each cell from the cell edge",
  "je Stufe kr\xE4ftiger (+) oder blasser (\u2212)": "each step stronger (+) or paler (\u2212)",
  "jede sichtbare Ebene ist ein eigenes K\xF6rperteil": "each visible layer is its own body part",
  "jeder Abschnitt bekommt einen eigenen Tag.": "each section gets its own tag.",
  "jedes Pixel bekommt die \xE4hnlichste Farbe der neuen Palette": "each pixel gets the most similar color of the new palette",
  "jedes Pixelst\xFCck wird ein Bild einer Animation, unten mittig ausgerichtet": "each pixel piece becomes a frame of an animation, aligned bottom center",
  "jedes zusammenh\xE4ngende Pixelst\xFCck kommt in ein eigenes Rasterfeld, von oben links": "each connected piece of pixels goes into its own grid cell, from top left",
  "kreisen (Schleife)": "orbit (loop)",
  "leere Felder weglassen": "omit empty cells",
  "leere Pixel zwischen den Bildern": "empty pixels between the frames",
  leeren: "clear",
  "leeres Bild dahinter": "empty frame behind",
  "legt eine leere Ebene \xBBEffekt\xAB \xFCber der aktiven an und malt den Effekt dorthin; sonst wird auf die aktive Ebene gemalt": "creates an empty \u201CEffect\u201D layer above the active one and paints the effect there; otherwise painting happens on the active layer",
  "linke Farbe": "left color",
  "linke Farbe {0}": "left color {0}",
  "linke und rechte Farbe (X tauscht)": "left and right color (X swaps)",
  "linker Arm": "left arm",
  links: "left",
  "links/rechts spiegeln": "flip left/right",
  "l\xE4dt \u2026": "loading \u2026",
  "mit Dither wird das Innere gerastert": "with dither, the interior is rasterized",
  "mit der Ebene darunter verschmelzen": "merge with the layer below",
  "nach innen dicker: ein Kreis wird eine Kugel": "thicker toward the inside: a circle becomes a sphere",
  "nach links": "to the left",
  "nach links r\xFCcken": "shift left",
  "nach oben": "upward",
  "nach rechts": "to the right",
  "nach rechts r\xFCcken": "shift right",
  "nach unten": "down",
  "nach \xC4nderungen neu pr\xFCfen": "recheck after changes",
  "neue Ebene": "new layer",
  "neue Farbe": "new color",
  "nicht freistellen": "don't cut out",
  nur: "only",
  "nur Farben, die noch fehlen, kommen dazu": "only colors that are still missing get added",
  "nur die Knopfzeile der Zeitleiste zeigen \u2014 mehr Platz f\xFCr die Leinwand": "show only the button row of the timeline \u2014 more room for the canvas",
  "n\xE4chste Kacheln um 180\xB0 gedreht setzen (nicht quadratisch)": "set next tiles rotated by 180\xB0 (not square)",
  "n\xE4chste Kacheln um 90\xB0 gedreht setzen": "place the next tiles rotated by 90\xB0",
  oben: "top",
  "oben/unten spiegeln": "mirror top/bottom",
  oder: "or",
  ohne: "without",
  ok: "OK",
  "passt der Rand nahtlos?": "does the edge fit seamlessly?",
  pink: "pink",
  "plus = im Uhrzeigersinn, minus = dagegen": "plus = clockwise, minus = counterclockwise",
  "px), alles andere bleibt stehen.": "px), everything else stays as is.",
  "rastet an Umrissen und Farbgrenzen der aktiven Ebene ein und folgt ihnen": "snaps to outlines and color boundaries of the active layer and follows them",
  "rechte Farbe": "right color",
  "rechte Farbe {0}": "right color {0}",
  "rechter Arm": "right arm",
  rechts: "right",
  "rechts \u2192": "right \u2192",
  rund: "round",
  schlie\u00DFen: "close",
  "so gezeichnet, wie man die Figur von hinten sieht; ohne Bild: Gesicht und Aufdrucke fallen weg, am Hinterkopf steht die Farbe von der R\xFCckkante des Seitenbilds": "drawn as seen from behind; without image: face and prints drop out, the back of the head takes the color of the back edge of the side image",
  "so viele Pixel heller Rand (Kantengl\xE4ttung) werden an der Figur noch entfernt": "this many pixels of light edge (anti-aliasing) are still removed from the figure",
  "so viele Pixel tief wird die Kante entmischt (Kantengl\xE4ttung des Originals); 0 = Kante bleibt, wie sie ist": "this many pixels deep the edge is unmixed (edge smoothing of the original); 0 = edge stays as it is",
  "so viele dunklere und so viele hellere T\xF6ne": "this many darker and this many lighter tones",
  "sonst bewegt sich nur die aktive Ebene, die anderen bleiben stehen": "otherwise only the active layer moves, the others stay still",
  "sonst entstehen neue Bilder hinter dem aktuellen Bild": "otherwise new frames are created after the current frame",
  "sonst ist das untere (bei waagrechter Waffe das linke) Ende der Griff": "otherwise the lower end (the left end for a horizontal weapon) is the grip",
  "sonst nach rechts": "otherwise to the right",
  "speichert \u2026": "saving \u2026",
  "spielt ab, wie das Bild entstanden ist (seit dem \xD6ffnen); als GIF speicherbar": "plays back how the image was created (since opening); can be saved as a GIF",
  "statt einer Auswahl: Bewegungen wirken nur auf die Pixel der gew\xE4hlten Vektorform": "instead of a selection: movements only affect the pixels of the selected vector shape",
  str\u00F6men: "flow",
  "sucht die einzelnen Figuren im freigestellten Bild, ordnet sie zeilenweise und stellt alle mit den F\xFC\xDFen auf dieselbe Linie \u2014 f\xFCr Sheets, deren Figuren nicht genau im Raster stehen": "finds the individual figures in the cut-out image, arranges them row by row, and puts all their feet on the same line \u2014 for sheets whose figures aren't exactly on the grid",
  "sucht typische Fehler im aktuellen Bild: Einzelpixel, unruhige Treppen, Banding, Kissen-Schattierung, \xE4hnliche Farben": "looks for typical mistakes in the current frame: stray pixels, uneven staircases, banding, pillow shading, similar colors",
  "um 90\xB0 gegen den Uhrzeigersinn drehen": "rotate 90\xB0 counterclockwise",
  "um 90\xB0 im Uhrzeigersinn drehen": "rotate 90\xB0 clockwise",
  "um die k\xFCrzere Seite herausgezogen: ein Quadrat wird ein W\xFCrfel": "pulled out along the shorter side: a square becomes a cube",
  "um die senkrechte Achse (wie eine T\xFCr)": "around the vertical axis (like a door)",
  "um die waagrechte Achse (nach vorn/hinten kippen)": "around the horizontal axis (tilt forward/back)",
  "umrandet.": "outlined.",
  "vergr\xF6\xDFern (+)": "zoom in (+)",
  "verkleinern (\u2212)": "shrink (\u2212)",
  verschwinden: "disappear",
  "von der Seite": "from the side",
  "vorheriges und n\xE4chstes Bild durchscheinen lassen": "show the previous and next frames faintly",
  "vorn, rechts, hinten, links \u2026 \u2014 ein Spiel spielt dann genau die Richtung ab, in die die Figur l\xE4uft; sonst ein Tag \xBBrundum\xAB \xFCber alle Bilder": "front, right, back, left \u2026 \u2014 a game then plays exactly the direction the figure walks in; otherwise a tag \u201Call-around\u201D across all frames",
  "vorn: Bild {0}": "front: frame {0}",
  "was hinausgleitet, kommt gegen\xFCber wieder herein": "what slides out comes back in on the opposite side",
  "weiche Schatten bis zu dieser St\xE4rke (Prozent dunkler als der Hintergrund) fallen mit weg; 0 = Schatten bleiben": "soft shadows up to this strength (percent darker than the background) are removed too; 0 = keep shadows",
  "wie dicht ein Strich deckt": "how densely a stroke covers",
  "wie ein Blatt Papier": "like a sheet of paper",
  "wie stark das Referenzbild durchscheint": "how strongly the reference image shows through",
  "wie stark die Linse vergr\xF6\xDFert": "how strongly the lens magnifies",
  "wie stark eine Farbe vom gesch\xE4tzten Hintergrund abweichen darf; bis zur H\xE4lfte gilt sie sicher als Hintergrund, dar\xFCber nur abseits von Kanten": "how much a color may deviate from the estimated background; up to half it counts as background for sure, above that only away from edges",
  "wie stark eine Farbe von der Hintergrundfarbe abweichen darf": "how much a color may deviate from the background color",
  "wie tief die Zacken eingeschnitten sind": "how deeply the notches are cut",
  "wie weit Schatten Richtung Blau und Licht Richtung Gelb wandern": "how far shadows shift toward blue and light toward yellow",
  "wieder als Leiste links andocken": "dock again as a bar on the left",
  "wo die Figur getroffen werden kann (Hurtbox)": "where the figure can be hit (hurtbox)",
  "wo ein Angriff Schaden macht (Hitbox)": "where an attack deals damage (hitbox)",
  "wohin die Figur im Seitenbild schaut \u2014 danach richtet sich, wo beim Drehen das Gesicht ist": "where the figure looks in the side image \u2014 this determines where the face is when turning",
  "z. B. eine Laufanimation nach links aus der nach rechts": "e.g. a walk animation to the left from the one to the right",
  "z. B. gras, wasser, mauer": "e.g. grass, water, wall",
  "z. B. laufen, springen, angreifen": "e.g. walk, jump, attack",
  "zeigt bei Kacheln die Naht in der Mitte": "shows the seam in the middle for tiles",
  "zeilenweise Felder fester Gr\xF6\xDFe werden Bilder eines neuen Projekts, leere fallen weg": "row-by-row fields of fixed size become frames of a new project, empty ones are dropped",
  "ziehen zum Verschieben": "drag to move",
  "zum Weitergeben oder Sichern; l\xE4sst sich wieder importieren": "for passing on or saving; can be imported again",
  "zur Bibliothek": "to library",
  "zur\xFCck auf neutral": "back to neutral",
  "zur\xFCcksetzen (Esc)": "reset (Esc)",
  "zusammenh\xE4ngende gleiche Felder f\xFCllen": "fill connected cells of the same color",
  zuschneiden: "trim",
  "{0} (Bilder)": "{0} (frames)",
  "{0} (Karte)": "{0} (map)",
  "{0} (Kopie)": "{0} (copy)",
  "{0} (Sheet)": "{0} (sheet)",
  "{0} ({1}\xB0) \u2014 anklicken zeigt sie gro\xDF": "{0} ({1}\xB0) \u2014 click to view enlarged",
  "{0} Bild 1 bleibt die Form, dahinter kommen die neuen Bilder; ein Tag markiert sie.": "{0} Frame 1 stays the shape, the new frames follow it; a tag marks them.",
  "{0} Bilder erzeugen": "Create {0} frames",
  "{0} Das aktuelle Bild wird Bild 1, dahinter kommen die neuen Bilder; {1}": "{0} The current frame becomes frame 1, the new frames follow it; {1}",
  "{0} Ganzzahlig und ohne Gl\xE4tten vergr\xF6\xDFert \u2014 so bleibt Pixelgrafik in Folien und Dokumenten scharf.": "{0} Scaled up by whole numbers without smoothing \u2014 this keeps pixel art sharp in slides and documents.",
  "{0} Kopie": "{0} copy",
  "{0} Pixel zu {1}": "{0} pixels to {1}",
  "{0} Projekte werden zu einem Bild gepackt. Jede Marke (Tag) wird eine Animation.": "{0} projects are packed into one image. Every tag becomes an animation.",
  "{0} Schritte/s": "{0} steps/s",
  "{0} Zeilen": "{0} rows",
  "{0} gew\xE4hlte Bilder l\xF6schen (eines bleibt immer)": "Delete {0} selected frames (one always remains)",
  "{0} halten": "keep {0}",
  "{0} neue Bilder mit dem Tag \xBB{1}\xAB hinter dem aktuellen; nur die aktive Ebene bewegt sich.": "{0} new frames with the tag \u201C{1}\u201D after the current one; only the active layer moves.",
  "{0} neue Farben": "{0} new colors",
  "{0} \xB7 Alt+Klick l\xF6scht eine Box \xB7 {1} Boxen": "{0} \xB7 Alt+Click deletes a box \xB7 {1} boxes",
  "{0} \xB7 {1} Farben": "{0} \xB7 {1} colors",
  "{0} \u2014 Doppelklick: \xE4ndern \xB7 Rechtsklick oder lange dr\xFCcken: rechte Farbe": "{0} \u2014 double-click: change \xB7 right-click or long press: right color",
  "{0} \u2014 daf\xFCr muss der Hintergrund freigestellt (oder schon durchsichtig) sein. Alle Figuren bekommen denselben Ma\xDFstab.": "{0} \u2014 for this the background must be cut out (or already transparent). All figures get the same scale.",
  "{0}-Boxen von \xBB{1}\xAB ({2}). Das Skript macht diese Figur unsichtbar und l\xE4sst sie \xBB{3}\xAB folgen: Ort, Richtung, Gr\xF6\xDFe, Kost\xFCmnummer. Im Spiel z. B. in der Gegner-Figur: falls <wird [{4}] ber\xFChrt?>. Zum Ansehen den Geist-Block abziehen. Wichtig: \xBB{5}\xAB darf nicht umbenannt werden.": "{0} boxes of \u201C{1}\u201D ({2}). The script makes this sprite invisible and has it follow \u201C{3}\u201D: position, direction, size, costume number. In the game, e.g. in the enemy sprite: if <touching [{4}]?>. To view it, remove the ghost block. Important: \u201C{5}\u201D must not be renamed.",
  "{0}: Werkzeug wechseln": "{0}: switch tool",
  "{0}: weitere Werkzeuge": "{0}: more tools",
  "{0}{1} \xB7 h\xF6chstens {2} je Seite": "{0}{1} \xB7 at most {2} per side",
  "{0}\xD7{1} \xB7 Bild {2}/{3}": "{0}\xD7{1} \xB7 Frame {2}/{3}",
  "\xB7 rechnet \u2026": "\xB7 calculating \u2026",
  "\xB7 {0} {1} \xB7 {2} Farben \xB7 {3}\xD7{4}{5}": "\xB7 {0} {1} \xB7 {2} colors \xB7 {3}\xD7{4}{5}",
  "\xBBBilder erzeugen\xAB: Die Figur l\xE4uft, jedes Bild ist ein neues Bild deiner Animation.": "\u201CGenerate frames\u201D: the figure walks, and each frame is a new frame of your animation.",
  "\xBBDrehen um\xAB nimmt jeden Winkel von \u2212360\xB0 bis 360\xB0. Plus dreht im Uhrzeigersinn, der Ausschnitt w\xE4chst mit.": "\u201CRotate by\u201D takes any angle from \u2212360\xB0 to 360\xB0. Plus rotates clockwise, the crop grows with it.",
  "\xBBDrehen\xAB dreht den W\xFCrfel um die senkrechte Achse (\xBBKippen\xAB um die waagrechte): Man sieht jede Seite in echter Sicht.": "\u201CRotate\u201D turns the cube around the vertical axis (\u201CTilt\u201D around the horizontal one): you see every side in true view.",
  "\xBBH\xE4ufigste Farbe\xAB rastert nicht: jedes Pixel bekommt eine Farbe, die im Original an dieser Stelle wirklich vorkommt.": "\u201CMost frequent color\u201D doesn't rasterize: each pixel gets a color that actually occurs at that spot in the original.",
  "\xBBRastern\xAB macht aus allen Formen dieser Ebene normale Pixel, die du mit Pinsel und Radierer weitermalen kannst.": "\u201CRasterize\u201D turns all shapes on this layer into normal pixels that you can keep painting with the brush and eraser.",
  "\xBBSeiten\xAB f\xE4rbt jede Seite des W\xFCrfels in einer eigenen Palettenfarbe und dreht ihn Viertel f\xFCr Viertel weiter.": "\u201CSides\u201D colors each side of the cube in its own palette color and turns it further, quarter by quarter.",
  "\xBBSelout\xAB: jedes Umrisspixel bekommt die Farbe seines Nachbarn, zwei Stufen dunkler \u2014 statt \xFCberall Schwarz": "\u201CSelout\u201D: every outline pixel gets its neighbor's color, two steps darker \u2014 instead of black everywhere",
  "\xBBa\xAB malt die gew\xE4hlte Farbe, \xBBb\xAB die andere": "\u201Ca\u201D paints the selected color, \u201Cb\u201D the other",
  "\xBB{0}\xAB exportiert: {1}": "\u201C{0}\u201D exported: {1}",
  "\xBB{0}\xAB l\xF6schen?": "Delete \u201C{0}\u201D?",
  "\xBB\u21E2 vom vorigen\xAB \xFCbernimmt Boxen und Anker, dann nur anpassen. \xBB\u21C9 auf alle Bilder\xAB f\xFCr Figuren, die sich kaum bewegen.": "\u201C\u21E2 from previous\u201D takes over boxes and anchors, then just adjust. \u201C\u21C9 to all frames\u201D for figures that barely move.",
  "\xBD Skalieren (halb)": "\xBD Scale (half)",
  "\xD6ffne \xBBEffekte \u2026\xAB, w\xE4hle \xBBWiegen\xAB und lass \xBBIn den gew\xE4hlten Bildern anwenden\xAB an.": "Open \u201CEffects \u2026\u201D, choose \u201CWiggle\u201D and leave \u201CApply to selected frames\u201D on.",
  "\xDCber dem Kopf f\xFCllt sich der Lebensbalken hinter einem blassen Zielbalken und blitzt dann auf (Bar Fill).": "Above the head the life bar fills up behind a pale target bar and then flashes (Bar Fill).",
  \u00DCberkopf: "Overhead",
  \u00DCbernehmen: "Apply",
  "\xFCber statt unter den Pixeln": "over instead of under the pixels",
  \u00FCberall: "everywhere",
  "\u2013 jedes Bild ein Kost\xFCm, der Anker ist der Drehpunkt;": "\u2013 each frame a costume, the anchor is the pivot point;",
  "\u2026 ungespeichert": "\u2026 unsaved",
  "\u2190 Zur Bibliothek": "\u2190 To library",
  "\u2190 links": "\u2190 left",
  "\u2194 Um halbe Gr\xF6\xDFe verschieben": "\u2194 Shift by half size",
  "\u21BB 90\xB0 dreht im Uhrzeigersinn, \u21BA 90\xB0 dagegen.": "\u21BB 90\xB0 rotates clockwise, \u21BA 90\xB0 counterclockwise.",
  "\u21BB Um 90\xB0 drehen": "\u21BB Rotate 90\xB0",
  "\u21C5 Spiegeln (oben/unten)": "\u21C5 Mirror (top/bottom)",
  "\u21C6 Alle Bilder spiegeln": "\u21C6 Flip all frames",
  "\u21C6 Spiegeln (links/rechts)": "\u21C6 Flip (left/right)",
  "\u21C6 vertauscht links und rechts, \u21C5 oben und unten. Beim Spiegeln-Werkzeug reicht ein Klick auf die Leinwand.": "\u21C6 swaps left and right, \u21C5 top and bottom. With the Mirror tool, one click on the canvas is enough.",
  "\u21C9 auf alle Bilder": "\u21C9 to all frames",
  "\u21E2 vom vorigen": "\u21E2 from previous",
  "\u2212 Punkt": "\u2212 Point",
  "\u2212100 = grau, +100 = doppelt so kr\xE4ftig": "\u2212100 = gray, +100 = twice as vivid",
  "\u2328\uFE0F Tasten und Maus": "\u2328\uFE0F Keys and mouse",
  "\u2328\uFE0F Tasten und Maus \u2026": "\u2328\uFE0F Keys and mouse \u2026",
  "\u23F1\uFE0F Zeitraffer": "\u23F1\uFE0F Time-lapse",
  "\u23F1\uFE0F Zeitraffer \u2026": "\u23F1\uFE0F Time-lapse \u2026",
  "\u23F8 Anhalten": "\u23F8 Pause",
  "\u25A3 Rand innen abdunkeln": "\u25A3 Darken edge inside",
  "\u25A6 Raster": "\u25A6 Rasterize",
  "\u25A6 Rastern": "\u25A6 Dither",
  "\u25B6 Abspielen": "\u25B6 Play",
  "\u25C7 Vektor": "\u25C7 Vector",
  "\u25CF Gelenke ziehen": "\u25CF Drag joints",
  "\u25E2 Schatten in linker Farbe": "\u25E2 Shadow in left color",
  "\u25E2 pixelgenau": "\u25E2 pixel-perfect",
  "\u25E3 Ecke": "\u25E3 Corner",
  "\u25FB Farbiger Umriss (dunkler als die Figur)": "\u25FB Colored outline (darker than the figure)",
  "\u25FB Umriss": "\u25FB Outline",
  "\u25FB Umriss in linker Farbe": "\u25FB Outline in left color",
  "\u25FC Umriss mit Ecken": "\u25FC Outline with corners",
  "\u26A0\uFE0F nicht gespeichert": "\u26A0\uFE0F not saved",
  "\u2702\uFE0F Auswahl \u2192 Ebene \xBBWaffe\xAB": "\u2702\uFE0F Selection \u2192 \u201CWeapon\u201D layer",
  "\u2702\uFE0F Auswahl \u2192 neue Ebene": "\u2702\uFE0F Selection \u2192 new layer",
  "\u2702\uFE0F Hintergrund freistellen": "\u2702\uFE0F Remove background",
  "\u2702\uFE0F Sprite-Sheet zerschneiden \u2026": "\u2702\uFE0F Slice sprite sheet \u2026",
  "\u2702\uFE0F auch entfernen": "\u2702\uFE0F also remove",
  "\u270F\uFE0F Malen": "\u270F\uFE0F Paint",
  "\u2713 gespeichert": "\u2713 saved",
  "\u2714 Anwenden": "\u2714 Apply",
  "\u2714 Anwenden (einbacken)": "\u2714 Apply (bake in)",
  "\u2714 Drehen": "\u2714 Rotate",
  "\u2714 Skalieren": "\u2714 Scale",
  "\u2714 fertig": "\u2714 done",
  "\u27162 Skalieren (doppelt)": "\u27162 Scale (double)",
  "\u271B Anker": "\u271B Anchor",
  "\u2728 Modifier": "\u2728 Modifier",
  "\u2728 Neues Projekt": "\u2728 New project",
  "\u2753 Wie geht das?": "\u2753 How does it work?",
  "\u27F3 Ebene": "\u27F3 Layer",
  "\u283F Werkzeuge": "\u283F Tools",
  "\u29C9 Bild verdoppeln": "\u29C9 Duplicate frame",
  "\u29C9 Kopie": "\u29C9 Copy",
  "\u2B07\uFE0F Exportieren": "\u2B07\uFE0F Export",
  "\u2B07\uFE0F Exportieren \u2026": "\u2B07\uFE0F Export \u2026",
  "\u2B07\uFE0F GIF": "\u2B07\uFE0F GIF",
  "\u2B07\uFE0F PNG": "\u2B07\uFE0F PNG",
  "\uFF0B Farbe": "\uFF0B color",
  "\uFF0B Leeres Bild dahinter": "\uFF0B Empty frame after",
  "\uFF0B Tag {0}\u2013{1}": "\uFF0B Tag {0}\u2013{1}",
  "\uFF0B Umriss": "\uFF0B Outline",
  "\uFF0B eigenes": "\uFF0B custom",
  "\uFF0B leer": "\uFF0B empty",
  "\u{1F308} Farbrampe": "\u{1F308} Color ramp",
  "\u{1F308} Farbrampe aus linker Farbe \u2026": "\u{1F308} Color ramp from left color \u2026",
  "\u{1F310} Lospec": "\u{1F310} Lospec",
  "\u{1F310} Palette von Lospec": "\u{1F310} Palette from Lospec",
  "\u{1F31F} Beispiele": "\u{1F31F} Examples",
  "\u{1F39E}\uFE0F Animation": "\u{1F39E}\uFE0F Animation",
  "\u{1F39E}\uFE0F Bilder": "\u{1F39E}\uFE0F Frames",
  "\u{1F39E}\uFE0F GIF": "\u{1F39E}\uFE0F GIF",
  "\u{1F39E}\uFE0F Inseln \u2192 Bilder (neues Projekt)": "\u{1F39E}\uFE0F Islands \u2192 Frames (new project)",
  "\u{1F39E}\uFE0F Zwischenbilder": "\u{1F39E}\uFE0F In-between frames",
  "\u{1F3A8} Farbe": "\u{1F3A8} Color",
  "\u{1F3A8} Farben": "\u{1F3A8} Colors",
  "\u{1F3A8} Farben anpassen": "\u{1F3A8} Adjust colors",
  "\u{1F3A8} Farben anpassen \u2026": "\u{1F3A8} Adjust colors \u2026",
  "\u{1F3A8} Hintergrundfarbe": "\u{1F3A8} Background color",
  "\u{1F3A8} Linke Farbe \u2192 rechte Farbe": "\u{1F3A8} Left color \u2192 right color",
  "\u{1F3AC} Effekte erzeugen": "\u{1F3AC} Generate effects",
  "\u{1F3AC} Effekte erzeugen \u2026": "\u{1F3AC} Create effects \u2026",
  "\u{1F3AC} Effekte \u2026": "\u{1F3AC} Effects \u2026",
  "\u{1F3AC} Kurze Demos: Wie geht das? \u2026": "\u{1F3AC} Short demos: How does it work? \u2026",
  "\u{1F3AC} Nur ein Teil bewegen \u2013 zeig mir": "\u{1F3AC} Move only one part \u2013 show me",
  "\u{1F3AC} Wie geht das? \u2013 kurz zum Zuschauen": "\u{1F3AC} How does it work? \u2013 short watch-along",
  "\u{1F3AC} Zeig mir": "\u{1F3AC} Show me",
  "\u{1F3AE} Atlas f\xFCr eine Engine": "\u{1F3AE} Atlas for a game engine",
  "\u{1F3AE} Atlas packen ({0})": "\u{1F3AE} Pack atlas ({0})",
  "\u{1F3AE} Spiel-Engine": "\u{1F3AE} Game engine",
  "\u{1F3AF} Hitboxen und Anker erkl\xE4rt \u2026": "\u{1F3AF} Hitboxes and anchors explained \u2026",
  "\u{1F3AF} Hitboxen und Anker zeigen": "\u{1F3AF} Show hitboxes and anchors",
  "\u{1F3AF} Hitboxen und Anker \u2013 wie geht das?": "\u{1F3AF} Hitboxes and anchors \u2013 how does it work?",
  "\u{1F3F7}\uFE0F {0} Tags \u25BE": "\u{1F3F7}\uFE0F {0} tags \u25BE",
  "\u{1F409} Kreaturen ({0})": "\u{1F409} Creatures ({0})",
  "\u{1F431} In Scratch": "\u{1F431} In Scratch",
  "\u{1F431} Scratch-Figur": "\u{1F431} Scratch sprite",
  "\u{1F440} Vorschau": "\u{1F440} Preview",
  "\u{1F441} Vorher": "\u{1F441} Before",
  "\u{1F47E} PixelWeave": "\u{1F47E} PixelWeave",
  "\u{1F4BE} Projektdatei": "\u{1F4BE} Project file",
  "\u{1F4C1} Meine Projekte": "\u{1F4C1} My projects",
  "\u{1F4CB} aus Auswahl": "\u{1F4CB} from selection",
  "\u{1F4D0} Leinwandgr\xF6\xDFe / Format \u2026": "\u{1F4D0} Canvas size / format \u2026",
  "\u{1F4DA} Beispiel (nur ansehen)": "\u{1F4DA} Example (view only)",
  "\u{1F4F7} Referenzbild laden \u2026": "\u{1F4F7} Load reference image \u2026",
  "\u{1F4F7} Referenzbild zeigen": "\u{1F4F7} Show reference image",
  "\u{1F50D} Figuren finden": "\u{1F50D} Find sprites",
  "\u{1F50D} Pixel-Pr\xFCfung": "\u{1F50D} Pixel check",
  "\u{1F532} Raster und Gr\xF6\xDFe": "\u{1F532} Grid and size",
  "\u{1F58C}\uFE0F Pixel zuordnen": "\u{1F58C}\uFE0F Assign pixels",
  "\u{1F5BC}\uFE0F Bild importieren": "\u{1F5BC}\uFE0F Import image",
  "\u{1F5BC}\uFE0F Bild importieren \u2026": "\u{1F5BC}\uFE0F Import image \u2026",
  "\u{1F5BC}\uFE0F Bild oder Projektdatei importieren \u2026": "\u{1F5BC}\uFE0F Import image or project file \u2026",
  "\u{1F5BC}\uFE0F PNG": "\u{1F5BC}\uFE0F PNG",
  "\u{1F5BC}\uFE0F PNG laden": "\u{1F5BC}\uFE0F Load PNG",
  "\u{1F5BC}\uFE0F als neues Projekt": "\u{1F5BC}\uFE0F as new project",
  "\u{1F5C2}\uFE0F Ebenen": "\u{1F5C2}\uFE0F Layers",
  "\u{1F5D1} Bild l\xF6schen": "\u{1F5D1} Delete frame",
  "\u{1F5D1} Form": "\u{1F5D1} Shape",
  "\u{1F5D1} L\xF6schen": "\u{1F5D1} Delete",
  "\u{1F5D1} {0} Bilder l\xF6schen": "\u{1F5D1} Delete {0} frames",
  "\u{1F5FA}\uFE0F Kachelkarte": "\u{1F5FA}\uFE0F Tile map",
  "\u{1F5FA}\uFE0F Kachelkarte \u2026": "\u{1F5FA}\uFE0F Tile map \u2026",
  "\u{1F6E1}\uFE0F behalten": "\u{1F6E1}\uFE0F keep",
  "\u{1F9B4} Gelenke und Bewegungen": "\u{1F9B4} Joints and movements",
  "\u{1F9B4} Gelenke \u2026": "\u{1F9B4} Joints \u2026",
  "\u{1F9B4} Gelenke: gehen, winken, knien \u2026": "\u{1F9B4} Joints: walk, wave, kneel \u2026",
  "\u{1F9C5} Zwiebelhaut": "\u{1F9C5} Onion skin",
  "\u{1F9E9} Eigenes Muster": "\u{1F9E9} Custom pattern",
  "\u{1F9E9} Inseln ordnen": "\u{1F9E9} Arrange islands",
  "\u{1F9ED} Rundum-Ansichten erzeugen": "\u{1F9ED} Generate turnaround views",
  "\u{1F9ED} Rundum-Ansichten erzeugen \u2026": "\u{1F9ED} Generate turnaround views \u2026",
  "\u{1F9F1} 16 Randkacheln erzeugen (Gel\xE4nde) \u2026": "\u{1F9F1} Generate 16 edge tiles (terrain) \u2026",
  "\u{1F9F1} Sprite-Sheet": "\u{1F9F1} Sprite sheet",
  "\u{1F9F2} magnetisch": "\u{1F9F2} magnetic",
  "\u{1F9F9} Bild leeren (alle Ebenen)": "\u{1F9F9} Clear frame (all layers)",
  "\u{1F9FD} Leeren": "\u{1F9FD} Clear",
  "\u{1FAA3} F\xFCllen": "\u{1FAA3} Fill",
  "Benannter Anker": "Named anchor",
  "Benannte Anker": "Named anchors",
  "Punkt, an den das Spiel etwas ansetzt, z. B. head, hand, wings": "Point where the game attaches something, e.g. head, hand, wings",
  "Benannten Anker anlegen: ein Punkt, an den das Spiel etwas ansetzt, z. B. head, hand, wings": "Add a named anchor: a point where the game attaches something, e.g. head, hand, wings",
  "\uFF0B Name": "\uFF0B Name",
  "Klick setzt \xBB{0}\xAB \xB7 Alt+Klick l\xF6scht ihn in diesem Bild": "Click sets \u201C{0}\u201D \xB7 Alt+Click deletes it in this frame",
  ": weitere Punkte mit Namen, an die das Spiel etwas ansetzt, z. B. \xBBhead\xAB f\xFCr einen Hut oder \xBBhand\xAB f\xFCr eine Waffe. Mit \xBB\uFF0B Name\xAB anlegen, dann in jedem Bild anklicken.": ": more points, each with a name, where the game attaches something, e.g. \u201Chead\u201D for a hat or \u201Chand\u201D for a weapon. Add one with \u201C\uFF0B Name\u201D, then click its place in every frame."
};

// src/i18n/index.ts
var LANGS = [{ id: "en", name: "English" }, { id: "de", name: "Deutsch" }];
var KEY = "pixelweave.lang";
var TABLES = { de: {}, en: en_default };
var isLang = (x2) => LANGS.some((l) => l.id === x2);
function detectLang() {
  if (typeof window === "undefined") return "de";
  try {
    const s = localStorage.getItem(KEY);
    if (isLang(s)) return s;
  } catch {
  }
  const first = String((navigator.languages ?? [navigator.language])[0] ?? "en").toLowerCase();
  return first.startsWith("de") ? "de" : "en";
}
var current = detectLang();
var dict = TABLES[current];
if (typeof document !== "undefined") document.documentElement.lang = current;
function tr(de, ...args) {
  const s = dict[de] ?? de;
  return args.length ? s.replace(/\{(\d+)\}/g, (m, i2) => args[+i2] !== void 0 ? String(args[+i2]) : m) : s;
}

// src/pixel/boxen.ts
var BOX_ARTEN = [
  { id: "koerper", label: tr("K\xF6rper"), farbe: "#22c55e", text: tr("wo die Figur getroffen werden kann (Hurtbox)") },
  { id: "treffer", label: tr("Treffer"), farbe: "#ef4444", text: tr("wo ein Angriff Schaden macht (Hitbox)") }
];
var MAX_BOXEN = 16;
var MAX_PUNKTE = 16;
var MAX_PUNKTNAME = 30;
function boxenLesen(roh, w, h) {
  if (!Array.isArray(roh)) return void 0;
  const aus = [];
  for (const b of roh.slice(0, MAX_BOXEN)) {
    const o = b;
    if (o?.art !== "koerper" && o?.art !== "treffer") continue;
    const box = kappen({ art: o.art, x: o.x ?? 0, y: o.y ?? 0, w: o.w ?? 0, h: o.h ?? 0 }, w, h);
    if (box) aus.push(box);
  }
  return aus.length ? aus : void 0;
}
function ankerLesen(roh, w, h) {
  if (!Array.isArray(roh) || roh.length !== 2 || !roh.every((v) => typeof v === "number" && Number.isFinite(v))) return void 0;
  return [Math.max(0, Math.min(w - 1, Math.round(roh[0]))), Math.max(0, Math.min(h - 1, Math.round(roh[1])))];
}
function punkteLesen(roh, w, h) {
  if (!Array.isArray(roh)) return void 0;
  const aus = [];
  for (const r2 of roh.slice(0, MAX_PUNKTE)) {
    const o = r2, name = typeof o?.name === "string" ? o.name.trim().slice(0, MAX_PUNKTNAME) : "";
    const ort = ankerLesen([o?.x, o?.y], w, h);
    if (name && ort && !aus.some((p) => p.name === name)) aus.push({ name, x: ort[0], y: ort[1] });
  }
  return aus.length ? aus : void 0;
}
function kappen(b, w, h) {
  const x0 = Math.max(0, Math.round(b.x)), y0 = Math.max(0, Math.round(b.y));
  const x1 = Math.min(w, Math.round(b.x + b.w)), y1 = Math.min(h, Math.round(b.y + b.h));
  return x1 > x0 && y1 > y0 ? { art: b.art, x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
var bildZusatz = (b) => ({
  ...b.boxen ? { boxen: b.boxen.map((x2) => ({ ...x2 })) } : {},
  ...b.anker ? { anker: [b.anker[0], b.anker[1]] } : {},
  ...b.punkte ? { punkte: b.punkte.map((x2) => ({ ...x2 })) } : {},
  ...b.formen ? { formen: formenKopie(b.formen) } : {}
});

// src/pixel/modifier.ts
function rgbZuHsl(r2, g, b) {
  r2 /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r2, g, b), min = Math.min(r2, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r2 ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r2) / d + 2 : (r2 - g) / d + 4;
  return [h * 60, s, l];
}
function hslZuRgb(h, s, l) {
  h = (h % 360 + 360) % 360 / 360;
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => {
    t = (t % 1 + 1) % 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}
var hex = (h) => {
  const v = parseInt(h.replace("#", "").slice(0, 6), 16);
  return [v >> 16 & 255, v >> 8 & 255, v & 255];
};
function farbeAendern(r2, g, b, m) {
  let [h, s, l] = rgbZuHsl(r2, g, b);
  h += m.farbton;
  s = Math.max(0, Math.min(1, s * (1 + m.saettigung / 100)));
  l = Math.max(0, Math.min(1, m.helligkeit >= 0 ? l + (1 - l) * m.helligkeit / 100 : l * (1 + m.helligkeit / 100)));
  let [nr, ng, nb] = hslZuRgb(h, s, l);
  if (m.kontrast) {
    const c = m.kontrast * 2.55, f = 259 * (c + 255) / (255 * (259 - c));
    [nr, ng, nb] = [nr, ng, nb].map((v) => (v - 128) * f + 128);
  }
  return [nr, ng, nb].map((v) => Math.max(0, Math.min(255, Math.round(v))));
}
function umrissMaske(belegt, w, h, breite, innen) {
  const quelle = innen ? belegt.map((v) => v ? 0 : 1) : belegt.slice();
  let front = quelle.slice();
  const ring = new Uint8Array(belegt.length);
  for (let s = 0; s < breite; s++) {
    const neu = front.slice();
    for (let y = 0; y < h; y++) for (let x2 = 0; x2 < w; x2++) {
      const i2 = y * w + x2;
      if (front[i2]) continue;
      let nah = false;
      for (let dy = -1; dy <= 1 && !nah; dy++) for (let dx = -1; dx <= 1; dx++) {
        const a = x2 + dx, b = y + dy;
        if (a < 0 || b < 0 || a >= w || b >= h) {
          if (innen) {
            nah = true;
            break;
          }
          continue;
        }
        if (front[b * w + a]) {
          nah = true;
          break;
        }
      }
      if (nah) {
        neu[i2] = 1;
        ring[i2] = 1;
      }
    }
    front = neu;
  }
  return ring;
}
function modifierAnwenden(rgba, w, h, mods) {
  for (const m of mods) {
    if (!m.an) continue;
    if (m.art === "farbe") {
      for (let i2 = 0; i2 < w * h; i2++) {
        const o = i2 * 4;
        if (!rgba[o + 3]) continue;
        const [r2, g, b] = farbeAendern(rgba[o], rgba[o + 1], rgba[o + 2], m);
        rgba[o] = r2;
        rgba[o + 1] = g;
        rgba[o + 2] = b;
        rgba[o + 3] = Math.round(rgba[o + 3] * m.deckkraft / 100);
      }
    } else {
      const belegt = new Uint8Array(w * h);
      for (let i2 = 0; i2 < w * h; i2++) belegt[i2] = rgba[i2 * 4 + 3] >= 128 ? 1 : 0;
      const ring = umrissMaske(belegt, w, h, Math.max(1, Math.min(8, m.breite)), m.lage === "innen");
      const [r2, g, b] = hex(m.farbe), a = m.deckkraft / 100;
      for (let i2 = 0; i2 < w * h; i2++) {
        if (!ring[i2]) continue;
        const o = i2 * 4, da = rgba[o + 3] / 255, na = a + da * (1 - a);
        rgba[o] = (r2 * a + rgba[o] * da * (1 - a)) / (na || 1);
        rgba[o + 1] = (g * a + rgba[o + 1] * da * (1 - a)) / (na || 1);
        rgba[o + 2] = (b * a + rgba[o + 2] * da * (1 - a)) / (na || 1);
        rgba[o + 3] = na * 255;
      }
    }
  }
}

// src/pixel/verformen.ts
var KOERPER = [
  { id: "flach", label: tr("flach"), text: tr("wie ein Blatt Papier") },
  { id: "auto", label: tr("automatisch"), text: tr("fast rechteckig \u2192 Block, sonst gew\xF6lbt") },
  { id: "gewoelbt", label: tr("gew\xF6lbt"), text: tr("nach innen dicker: ein Kreis wird eine Kugel") },
  { id: "block", label: tr("Block"), text: tr("um die k\xFCrzere Seite herausgezogen: ein Quadrat wird ein W\xFCrfel") },
  { id: "ansichten", label: tr("Vorder- + Seitenbild"), text: tr("das aktuelle Bild ist vorn, ein zweites Bild die Seite (Blick nach rechts); dazwischen entstehen die \xDCberg\xE4nge, hinten eine R\xFCckseite ohne Gesicht") }
];

// src/pixel/formen.ts
var FORMEN_2D = [
  { id: "dreieck", icon: "\u25B3", label: tr("Dreieck") },
  { id: "rechtwinklig", icon: "\u25FA", label: tr("Rechtwinkliges Dreieck") },
  { id: "raute", icon: "\u25C7", label: tr("Raute") },
  { id: "vieleck", icon: "\u2B20", label: tr("Vieleck") },
  { id: "stern", icon: "\u2606", label: tr("Stern") },
  { id: "herz", icon: "\u2661", label: tr("Herz") },
  { id: "pfeil", icon: "\u27AA", label: tr("Pfeil") },
  { id: "kreuz", icon: "\u271A", label: tr("Kreuz") },
  { id: "abgerundet", icon: "\u25A2", label: tr("Abgerundetes Rechteck") }
];
var KOERPER2 = [
  { id: "quader", icon: "\u{1F9CA}", label: tr("W\xFCrfel / Quader") },
  { id: "pyramide", icon: "\u{1F53A}", label: tr("Pyramide") },
  { id: "kugel", icon: "\u{1F535}", label: tr("Kugel") },
  { id: "zylinder", icon: "\u{1F96B}", label: tr("Zylinder") },
  { id: "kegel", icon: "\u{1F366}", label: tr("Kegel") },
  { id: "prisma", icon: "\u{1F4D0}", label: tr("Prisma (Dreiecksprisma)") }
];
var LICHT = (() => {
  const v = [-0.45, -0.55, 0.7], l = Math.hypot(...v);
  return v.map((x2) => x2 / l);
})();

// src/pixel/gerippe.ts
var GELENKE = [
  "kopf",
  "hals",
  "becken",
  "schulterL",
  "ellbogenL",
  "handL",
  "schulterR",
  "ellbogenR",
  "handR",
  "huefteL",
  "knieL",
  "fussL",
  "huefteR",
  "knieR",
  "fussR"
];
var TEILE = [
  "rumpf",
  "kopf",
  "oberarmL",
  "unterarmL",
  "handL",
  "oberarmR",
  "unterarmR",
  "handR",
  "oberschenkelL",
  "unterschenkelL",
  "oberschenkelR",
  "unterschenkelR"
];
var VIER_GELENKE = [
  "nase",
  "genick",
  "widerrist",
  "kruppe",
  "schwanz",
  "bugL",
  "vknieL",
  "vfussL",
  "bugR",
  "vknieR",
  "vfussR",
  "huefteL",
  "sprungL",
  "hfussL",
  "huefteR",
  "sprungR",
  "hfussR",
  // Schwanz mit bis zu vier Gliedern: »schwanz« ist das Ende des ersten, die weiteren hängen hinten an (alte Dateien bleiben gültig)
  "schwanz2",
  "schwanz3",
  "schwanz4"
];
var VIER_TEILE = [
  "rumpf",
  "hals",
  "kopf",
  "schwanz",
  "oberVL",
  "unterVL",
  "oberVR",
  "unterVR",
  "oberHL",
  "unterHL",
  "oberHR",
  "unterHR",
  "schwanz2",
  "schwanz3",
  "schwanz4"
];
var SCHWANZ_GLIEDER = ["schwanz", "schwanz2", "schwanz3", "schwanz4"];
var VIER_BAU = {
  rumpf: { a: "kruppe", b: "widerrist", eltern: null, dick: 0.17 },
  hals: { a: "widerrist", b: "genick", eltern: "rumpf", dick: 0.09 },
  kopf: { a: "genick", b: "nase", eltern: "hals", dick: 0.09 },
  schwanz: { a: "kruppe", b: "schwanz", eltern: "rumpf", dick: 0.05 },
  schwanz2: { a: "schwanz", b: "schwanz2", eltern: "schwanz", dick: 0.045 },
  schwanz3: { a: "schwanz2", b: "schwanz3", eltern: "schwanz2", dick: 0.04 },
  schwanz4: { a: "schwanz3", b: "schwanz4", eltern: "schwanz3", dick: 0.035 },
  ...Object.fromEntries(["L", "R"].flatMap((s) => [
    [`oberV${s}`, { a: `bug${s}`, b: `vknie${s}`, eltern: "rumpf", dick: 0.07 }],
    [`unterV${s}`, { a: `vknie${s}`, b: `vfuss${s}`, eltern: `oberV${s}`, dick: 0.05 }],
    [`oberH${s}`, { a: `huefte${s}`, b: `sprung${s}`, eltern: "rumpf", dick: 0.08 }],
    [`unterH${s}`, { a: `sprung${s}`, b: `hfuss${s}`, eltern: `oberH${s}`, dick: 0.05 }]
  ]))
};
var vorder = (s) => [`oberV${s}`, `unterV${s}`];
var hinter = (s) => [`oberH${s}`, `unterH${s}`];
var VIERBEINER = {
  art: "vierbein",
  gelenke: VIER_GELENKE,
  teile: VIER_TEILE,
  bau: VIER_BAU,
  beugen: ["hals", "kopf", "unterVL", "unterVR", "unterHL", "unterHR", "schwanz2", "schwanz3", "schwanz4"],
  ansatz: (t) => t === "hals" || t === "kopf" || t === "schwanz" || t.startsWith("ober"),
  paare: [{ feld: "arm", label: tr("Vorderbein"), teile: vorder }, { feld: "bein", label: tr("Hinterbein"), teile: hinter }],
  glieder: [
    { id: "kopf", label: tr("Kopf"), teile: ["kopf"], farbe: "#f59e0b" },
    { id: "hals", label: tr("Hals"), teile: ["hals"], farbe: "#eab308" },
    { id: "rumpf", label: tr("Rumpf"), teile: ["rumpf"], farbe: "#64748b" },
    { id: "schwanz", label: tr("Schwanz"), teile: [...SCHWANZ_GLIEDER], farbe: "#a855f7" },
    { id: "vL", label: tr("Vorderbein links"), teile: vorder("L"), farbe: "#ef4444" },
    { id: "vR", label: tr("Vorderbein rechts"), teile: vorder("R"), farbe: "#3b82f6" },
    { id: "hL", label: tr("Hinterbein links"), teile: hinter("L"), farbe: "#d946ef" },
    { id: "hR", label: tr("Hinterbein rechts"), teile: hinter("R"), farbe: "#22c55e" }
  ],
  // Seitenansicht: die Beine der hinteren Seite zuerst, dann Schwanz, Rumpf, Hals, Kopf, vorn die Beine der vorderen Seite
  reihe: (r2) => {
    const h = r2.hinten, v = h === "L" ? "R" : "L";
    return [...vorder(h), ...hinter(h), ...SCHWANZ_GLIEDER, "rumpf", "hals", "kopf", ...hinter(v), ...vorder(v)];
  }
};
var BAU = {
  rumpf: { a: "becken", b: "hals", eltern: null, dick: 0.13 },
  kopf: { a: "hals", b: "kopf", eltern: "rumpf", dick: 0.16 },
  oberarmL: { a: "schulterL", b: "ellbogenL", eltern: "rumpf", dick: 0.05 },
  unterarmL: { a: "ellbogenL", b: "handL", eltern: "oberarmL", dick: 0.05 },
  handL: { a: "handL", b: null, eltern: "unterarmL", dick: 0.05 },
  oberarmR: { a: "schulterR", b: "ellbogenR", eltern: "rumpf", dick: 0.05 },
  unterarmR: { a: "ellbogenR", b: "handR", eltern: "oberarmR", dick: 0.05 },
  handR: { a: "handR", b: null, eltern: "unterarmR", dick: 0.05 },
  oberschenkelL: { a: "huefteL", b: "knieL", eltern: null, dick: 0.07 },
  unterschenkelL: { a: "knieL", b: "fussL", eltern: "oberschenkelL", dick: 0.065 },
  oberschenkelR: { a: "huefteR", b: "knieR", eltern: null, dick: 0.07 },
  unterschenkelR: { a: "knieR", b: "fussR", eltern: "oberschenkelR", dick: 0.065 }
};
var arm = (s) => [`oberarm${s}`, `unterarm${s}`, `hand${s}`];
var bein = (s) => [`oberschenkel${s}`, `unterschenkel${s}`];
var GLIEDER = [
  { id: "kopf", label: tr("Kopf"), teile: ["kopf"], farbe: "#f59e0b" },
  { id: "rumpf", label: tr("Rumpf"), teile: ["rumpf"], farbe: "#64748b" },
  { id: "armL", label: tr("Arm links"), teile: arm("L"), farbe: "#ef4444" },
  { id: "armR", label: tr("Arm rechts"), teile: arm("R"), farbe: "#3b82f6" },
  { id: "beinL", label: tr("Bein links"), teile: bein("L"), farbe: "#d946ef" },
  { id: "beinR", label: tr("Bein rechts"), teile: bein("R"), farbe: "#22c55e" }
];
var bauplan = (art) => art === "vierbein" ? VIERBEINER : ZWEIBEINER;
var VIER_VORLAGEN = [
  { id: "pferd", label: tr("Pferd, Hund, Wolf (stehend)"), fern: [0.07, 0.07], gelenke: {
    nase: [0.98, 0.2],
    genick: [0.8, 0.06],
    widerrist: [0.66, 0.3],
    kruppe: [0.24, 0.32],
    schwanz: [0.02, 0.62],
    bugL: [0.6, 0.5],
    vknieL: [0.62, 0.76],
    vfussL: [0.62, 1],
    huefteL: [0.26, 0.5],
    sprungL: [0.19, 0.74],
    hfussL: [0.21, 1]
  } },
  { id: "pony", label: tr("Pony, Einhorn (gedrungen)"), fern: [0.16, 0.06], gelenke: {
    nase: [0.94, 0.22],
    genick: [0.72, 0.13],
    widerrist: [0.58, 0.47],
    kruppe: [0.28, 0.53],
    schwanz: [0.06, 0.76],
    bugL: [0.56, 0.56],
    vknieL: [0.56, 0.78],
    vfussL: [0.56, 1],
    huefteL: [0.34, 0.58],
    sprungL: [0.3, 0.82],
    hfussL: [0.32, 1]
  } },
  { id: "hase", label: tr("Hase, Wolpertinger (geduckt)"), fern: [0.06, 0.06], gelenke: {
    nase: [0.98, 0.69],
    genick: [0.78, 0.5],
    widerrist: [0.58, 0.4],
    kruppe: [0.13, 0.55],
    schwanz: [0.02, 0.71],
    bugL: [0.6, 0.74],
    vknieL: [0.67, 0.9],
    vfussL: [0.73, 1],
    huefteL: [0.24, 0.79],
    sprungL: [0.18, 0.95],
    hfussL: [0.42, 1]
  } }
];
function gerippeLesen(roh) {
  const o = roh;
  if (!o || typeof o !== "object" || !o.gelenke) return void 0;
  const art = o.art === "vierbein" ? "vierbein" : void 0, plan = bauplan(art);
  const gelenke = {};
  const neuAus = [];
  if (art && o.gelenke.schwanz) {
    for (const g of SCHWANZ_GLIEDER.slice(1)) if (!o.gelenke[g]) {
      o.gelenke[g] = o.gelenke.schwanz;
      neuAus.push(g);
    }
  }
  for (const g of plan.gelenke) {
    const v = o.gelenke[g];
    if (!Array.isArray(v) || !v.every((n) => Number.isFinite(n))) return void 0;
    gelenke[g] = [Math.round(v[0]), Math.round(v[1])];
  }
  const seite = (s) => s === "L" || s === "R" ? s : void 0;
  return {
    ...art ? { art, ...VIER_VORLAGEN.some((v) => v.id === o.vorlage) ? { vorlage: o.vorlage } : {} } : {},
    gelenke,
    manuell: typeof o.manuell === "string" ? o.manuell : "",
    ansicht: o.ansicht === "seite" ? "seite" : "vorn",
    links: !!o.links,
    hinten: seite(o.hinten) ?? "L",
    aus: [...Array.isArray(o.aus) ? o.aus.filter((t) => plan.teile.includes(t)) : [], ...neuAus.filter((t) => !o.aus?.includes(t))],
    ...seite(o.arm) ? { arm: seite(o.arm) } : {},
    ...seite(o.bein) ? { bein: seite(o.bein) } : {},
    dunkel: !!o.dunkel
  };
}
var BEUGEN = ["unterarmL", "handL", "unterarmR", "handR", "unterschenkelL", "unterschenkelR"];
var ZWEIBEINER = {
  art: "zweibein",
  gelenke: GELENKE,
  teile: TEILE,
  bau: BAU,
  beugen: BEUGEN,
  ansatz: (t) => t === "kopf" || t.startsWith("ober"),
  paare: [{ feld: "arm", label: tr("Arm"), teile: arm }, { feld: "bein", label: tr("Bein"), teile: bein }],
  glieder: GLIEDER,
  reihe: (r2) => reihenfolge(r2)
};
var reihenfolge = (r2) => {
  if (r2.ansicht === "vorn") return ["oberschenkelL", "oberschenkelR", "unterschenkelL", "unterschenkelR", "rumpf", "kopf", ...arm("L"), ...arm("R")];
  const h = r2.hinten, v = h === "L" ? "R" : "L";
  return [...arm(h), ...bein(h), ...bein(v), "rumpf", "kopf", ...arm(v)];
};
var BEWEGUNGEN_GELENK = [
  { id: "gehen", label: tr("Gehen"), icon: "\u{1F6B6}", bilder: 8, dauer: 100, schleife: true },
  { id: "winken", label: tr("Winken"), icon: "\u{1F44B}", bilder: 6, dauer: 120, schleife: true },
  { id: "nicken", label: tr("Nicken"), icon: "\u{1F642}", bilder: 6, dauer: 110, schleife: true },
  { id: "knien", label: tr("Hinknien"), icon: "\u{1F9CE}", bilder: 5, dauer: 130, schleife: false },
  { id: "hinlegen", label: tr("Hinlegen"), icon: "\u{1F6CC}", bilder: 6, dauer: 130, schleife: false }
];
var BEWEGUNGEN_VIERBEIN = [
  { id: "schritt", label: tr("Schritt"), icon: "\u{1F434}", bilder: 8, dauer: 110, schleife: true },
  { id: "trab", label: tr("Trab"), icon: "\u{1F415}", bilder: 6, dauer: 90, schleife: true },
  { id: "galopp", label: tr("Galopp"), icon: "\u{1F3C7}", bilder: 8, dauer: 70, schleife: true },
  { id: "huepfen", label: tr("Hoppeln"), icon: "\u{1F407}", bilder: 8, dauer: 90, schleife: true },
  { id: "grasen", label: tr("Grasen"), icon: "\u{1F33F}", bilder: 8, dauer: 130, schleife: true },
  { id: "wedeln", label: tr("Schwanz wedeln"), icon: "\u{1F415}", bilder: 6, dauer: 100, schleife: true },
  { id: "scharren", label: tr("Scharren"), icon: "\u{1F97E}", bilder: 6, dauer: 120, schleife: true }
];
var SCHWING = 2 * Math.PI;

// src/pixel/dokument.ts
var MAX_SEITE = 512;
var MAX_BILDER = 64;
var MAX_EBENEN = 16;
var MAX_FARBEN = 255;
var PALETTEN = [
  { id: "tt16", name: "TT 16", farben: ["#1a1c2c", "#5d275d", "#b13e53", "#ef7d57", "#ffcd75", "#a7f070", "#38b764", "#257179", "#29366f", "#3b5dc9", "#41a6f6", "#73eff7", "#f4f4f4", "#94b0c2", "#566c86", "#333c57"] },
  { id: "retro4", name: tr("Retro-Gr\xFCn (4)"), farben: ["#0f380f", "#306230", "#8bac0f", "#9bbc0f"] },
  { id: "grau8", name: tr("Graustufen (8)"), farben: ["#000000", "#242424", "#494949", "#6d6d6d", "#929292", "#b6b6b6", "#dbdbdb", "#ffffff"] },
  { id: "figur", name: tr("Figuren (16)"), farben: ["#2b1d14", "#5a3a26", "#8d5a3b", "#c58c62", "#f1c39b", "#ffe3c8", "#3a2a1e", "#6b4423", "#d9a441", "#b52e2e", "#e86a5a", "#2e5fa3", "#6fa8dc", "#3f7d3a", "#ffffff", "#141414"] },
  { id: "natur", name: tr("Natur (16)"), farben: ["#1b2a1f", "#2f4a2a", "#4f7a36", "#86b04a", "#c7d77a", "#6b4b2e", "#9c6d43", "#d1a26a", "#5b5f66", "#8f949b", "#c9ccd1", "#2d5f8a", "#4f97c9", "#a7d7f0", "#f2e6c9", "#fffaf0"] }
];
var zaehler = 0;
var neueId = () => `e${Date.now().toString(36)}${(zaehler++).toString(36)}`;
function leereZelle(p) {
  return new Uint8Array(p.breite * p.hoehe);
}
function neuesProjekt(breite, hoehe, palette = PALETTEN[0].farben) {
  const id = neueId();
  const p = {
    v: 1,
    breite,
    hoehe,
    palette: [...palette],
    ebenen: [{ id, name: tr("Ebene 1"), sichtbar: true, deckkraft: 1 }],
    bilder: [{ dauer: 120 }],
    zellen: {},
    tags: [],
    kachel: 0
  };
  p.zellen[id] = [leereZelle(p)];
  return p;
}
function kodiere(z) {
  if (!z.some((v) => v)) return "";
  const aus = [];
  for (let i2 = 0; i2 < z.length; ) {
    const v = z[i2];
    let n = 1;
    while (i2 + n < z.length && z[i2 + n] === v && n < 255) n++;
    aus.push(n, v);
    i2 += n;
  }
  let s = "";
  for (let i2 = 0; i2 < aus.length; i2 += 32768) s += String.fromCharCode(...aus.slice(i2, i2 + 32768));
  return btoa(s);
}
function dekodiere(s, laenge) {
  const z = new Uint8Array(laenge);
  if (!s) return z;
  const b = atob(s);
  let k = 0;
  for (let i2 = 0; i2 + 1 < b.length && k < laenge; i2 += 2) {
    const n = b.charCodeAt(i2), v = b.charCodeAt(i2 + 1);
    z.fill(v, k, Math.min(laenge, k + n));
    k += n;
  }
  return z;
}
function zuDaten(p) {
  return { ...p, zellen: Object.fromEntries(Object.entries(p.zellen).map(([k, z]) => [k, z.map(kodiere)])) };
}
function ausDaten(d) {
  const breite = Math.max(1, Math.min(MAX_SEITE, d.breite | 0)), hoehe = Math.max(1, Math.min(MAX_SEITE, d.hoehe | 0));
  const bilder = (d.bilder?.length ? d.bilder : [{ dauer: 120 }]).slice(0, MAX_BILDER).map((b) => {
    const boxen = boxenLesen(b.boxen, breite, hoehe), anker = ankerLesen(b.anker, breite, hoehe), punkte = punkteLesen(b.punkte, breite, hoehe);
    const formen = formenLesen(b.formen, Math.min(MAX_FARBEN, d.palette?.length ?? 0));
    return { dauer: Math.max(20, b.dauer | 0 || 120), ...boxen ? { boxen } : {}, ...anker ? { anker } : {}, ...punkte ? { punkte } : {}, ...formen ? { formen } : {} };
  });
  const ebenen = (d.ebenen?.length ? d.ebenen : [{ id: neueId(), name: tr("Ebene 1"), sichtbar: true, deckkraft: 1 }]).slice(0, MAX_EBENEN);
  const palette = (d.palette ?? []).slice(0, MAX_FARBEN);
  const p = { v: 1, breite, hoehe, palette, ebenen, bilder, tags: d.tags ?? [], kachel: d.kachel ?? 0, zellen: {} };
  const karte = karteLesen(d.karte, bilder.length);
  if (karte) p.karte = karte;
  const gerippe = gerippeLesen(d.gerippe);
  if (gerippe) p.gerippe = gerippe;
  for (const e of ebenen) {
    p.zellen[e.id] = bilder.map((_, k) => {
      const z = dekodiere(d.zellen?.[e.id]?.[k] ?? "", breite * hoehe);
      for (let i2 = 0; i2 < z.length; i2++) if (z[i2] > palette.length) z[i2] = 0;
      return z;
    });
  }
  return p;
}
function hexZuRgb(h) {
  const s = h.replace("#", "");
  const v = parseInt(s.length === 3 ? s.split("").map((c) => c + c).join("") : s.slice(0, 6), 16);
  return [v >> 16 & 255, v >> 8 & 255, v & 255];
}
function naechsteFarbe(palette, r2, g, b) {
  let best = 1, bd = Infinity;
  for (let k = 0; k < palette.length; k++) {
    const [pr, pg, pb] = palette[k];
    const d = 0.3 * (pr - r2) ** 2 + 0.59 * (pg - g) ** 2 + 0.11 * (pb - b) ** 2;
    if (d < bd) {
      bd = d;
      best = k + 1;
    }
  }
  return best;
}
function zusammensetzen(p, bild, nurEbene, ohneMods = false) {
  const n = p.breite * p.hoehe, rgba = new Uint8ClampedArray(n * 4);
  const pal = p.palette.map(hexZuRgb);
  for (const e of p.ebenen) {
    if (nurEbene ? e.id !== nurEbene : !e.sichtbar) continue;
    const z = p.zellen[e.id]?.[bild];
    if (!z) continue;
    const a = nurEbene ? 1 : e.deckkraft;
    const mods = ohneMods ? void 0 : e.mods?.filter((m) => m.an);
    if (mods?.length) {
      const eb = ebenenBild(p, e.id, bild, pal);
      modifierAnwenden(eb, p.breite, p.hoehe, mods);
      for (let i2 = 0; i2 < n; i2++) mische(rgba, i2 * 4, eb[i2 * 4], eb[i2 * 4 + 1], eb[i2 * 4 + 2], a * eb[i2 * 4 + 3] / 255);
      continue;
    }
    for (let i2 = 0; i2 < n; i2++) {
      const v = z[i2];
      if (!v) continue;
      const [r2, g, b] = pal[v - 1] ?? [255, 0, 255];
      mische(rgba, i2 * 4, r2, g, b, a);
    }
  }
  return rgba;
}
function ebenenBild(p, ebene, bild, pal = p.palette.map(hexZuRgb)) {
  const z = p.zellen[ebene][bild], eb = new Uint8ClampedArray(z.length * 4);
  for (let i2 = 0; i2 < z.length; i2++) {
    const v = z[i2];
    if (!v) continue;
    const [r2, g, b] = pal[v - 1] ?? [255, 0, 255];
    eb[i2 * 4] = r2;
    eb[i2 * 4 + 1] = g;
    eb[i2 * 4 + 2] = b;
    eb[i2 * 4 + 3] = 255;
  }
  return eb;
}
function mische(rgba, o, r2, g, b, a) {
  if (a <= 0) return;
  if (a >= 1) {
    rgba[o] = r2;
    rgba[o + 1] = g;
    rgba[o + 2] = b;
    rgba[o + 3] = 255;
    return;
  }
  const da = rgba[o + 3] / 255, na = a + da * (1 - a);
  rgba[o] = (r2 * a + rgba[o] * da * (1 - a)) / na;
  rgba[o + 1] = (g * a + rgba[o + 1] * da * (1 - a)) / na;
  rgba[o + 2] = (b * a + rgba[o + 2] * da * (1 - a)) / na;
  rgba[o + 3] = na * 255;
}
function zusammensetzenIndex(p, bild) {
  const rgba = zusammensetzen(p, bild), pal = p.palette.map(hexZuRgb), z = new Uint8Array(p.breite * p.hoehe);
  for (let i2 = 0; i2 < z.length; i2++) {
    if (rgba[i2 * 4 + 3] < 128) continue;
    z[i2] = naechsteFarbe(pal, rgba[i2 * 4], rgba[i2 * 4 + 1], rgba[i2 * 4 + 2]);
  }
  return z;
}

// src/shared/lzw.ts
function lzw(pixel, minBits) {
  const clear = 1 << minBits, ende = clear + 1;
  let breite = minBits + 1, naechster = ende + 1;
  let tabelle = /* @__PURE__ */ new Map();
  const bytes = [];
  let puffer = 0, bits = 0;
  const schreib = (code) => {
    puffer |= code << bits;
    bits += breite;
    while (bits >= 8) {
      bytes.push(puffer & 255);
      puffer >>= 8;
      bits -= 8;
    }
  };
  schreib(clear);
  let w = String(pixel[0]);
  for (let i2 = 1; i2 < pixel.length; i2++) {
    const k = pixel[i2], wk = w + "," + k;
    if (tabelle.has(wk)) {
      w = wk;
      continue;
    }
    schreib(w.includes(",") ? tabelle.get(w) : Number(w));
    if (naechster < 4096) {
      tabelle.set(wk, naechster++);
      if (naechster > 1 << breite && breite < 12) breite++;
    } else {
      schreib(clear);
      tabelle = /* @__PURE__ */ new Map();
      breite = minBits + 1;
      naechster = ende + 1;
    }
    w = String(k);
  }
  schreib(w.includes(",") ? tabelle.get(w) : Number(w));
  schreib(ende);
  if (bits > 0) bytes.push(puffer & 255);
  const aus = [];
  for (let i2 = 0; i2 < bytes.length; i2 += 255) {
    const teil = bytes.slice(i2, i2 + 255);
    aus.push(teil.length, ...teil);
  }
  aus.push(0);
  return aus;
}

// src/pixel/export.ts
function gif(p, zoom = 1, von = 0, bis = p.bilder.length - 1) {
  const w = p.breite * zoom, h = p.hoehe * zoom;
  let tiefe = 1;
  while (1 << tiefe < p.palette.length + 1) tiefe++;
  const groesse = 1 << tiefe, minBits = Math.max(2, tiefe);
  const out = [];
  const wort = (v) => out.push(v & 255, v >> 8 & 255);
  out.push(..."GIF89a".split("").map((c) => c.charCodeAt(0)));
  wort(w);
  wort(h);
  out.push(128 | tiefe - 1 << 4 | tiefe - 1, 0, 0);
  for (let k = 0; k < groesse; k++) {
    const [r2, g, b] = k === 0 ? [0, 0, 0] : hexZuRgb(p.palette[k - 1] ?? "#000000");
    out.push(r2, g, b);
  }
  out.push(33, 255, 11, ..."NETSCAPE2.0".split("").map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);
  for (let k = von; k <= bis; k++) {
    const z = zusammensetzenIndex(p, k);
    const gross = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x2 = 0; x2 < w; x2++) gross[y * w + x2] = z[Math.floor(y / zoom) * p.breite + Math.floor(x2 / zoom)];
    out.push(33, 249, 4, 2 << 2 | 1);
    wort(Math.max(2, Math.round(p.bilder[k].dauer / 10)));
    out.push(0, 0);
    out.push(44);
    wort(0);
    wort(0);
    wort(w);
    wort(h);
    out.push(0);
    out.push(minBits, ...lzw(gross, minBits));
  }
  out.push(59);
  return new Uint8Array(out);
}
function spriteSheet(p, spalten = p.bilder.length) {
  const s = Math.max(1, Math.min(spalten, p.bilder.length)), zeilen = Math.ceil(p.bilder.length / s);
  const bilder = p.bilder.map((b, k) => ({ x: k % s * p.breite, y: Math.floor(k / s) * p.hoehe, w: p.breite, h: p.hoehe, dauer: b.dauer, ...bildZusatz(b) }));
  return { breite: s * p.breite, hoehe: zeilen * p.hoehe, bilder, tags: p.tags.map((t) => ({ ...t })) };
}

// node_modules/fflate/esm/index.mjs
import { createRequire } from "module";
var require2 = createRequire("/");
var _a;
var Worker;
var isMarkedAsUntransferable;
try {
  _a = require2("worker_threads"), Worker = _a.Worker, isMarkedAsUntransferable = _a.isMarkedAsUntransferable;
} catch (e) {
}
var u8 = Uint8Array;
var u16 = Uint16Array;
var i32 = Int32Array;
var fleb = new u8([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]);
var fdeb = new u8([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]);
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
var freb = function(eb, start) {
  var b = new u16(31);
  for (var i2 = 0; i2 < 31; ++i2) {
    b[i2] = start += 1 << eb[i2 - 1];
  }
  var r2 = new i32(b[30]);
  for (var i2 = 1; i2 < 30; ++i2) {
    for (var j = b[i2]; j < b[i2 + 1]; ++j) {
      r2[j] = j - b[i2] << 5 | i2;
    }
  }
  return { b, r: r2 };
};
var _a = freb(fleb, 2);
var fl = _a.b;
var revfl = _a.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
var revfd = _b.r;
var rev = new u16(32768);
for (i = 0; i < 32768; ++i) {
  x = (i & 43690) >> 1 | (i & 21845) << 1;
  x = (x & 52428) >> 2 | (x & 13107) << 2;
  x = (x & 61680) >> 4 | (x & 3855) << 4;
  rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var x;
var i;
var hMap = (function(cd, mb, r2) {
  var s = cd.length;
  var i2 = 0;
  var l = new u16(mb);
  for (; i2 < s; ++i2) {
    if (cd[i2])
      ++l[cd[i2] - 1];
  }
  var le = new u16(mb);
  for (i2 = 1; i2 < mb; ++i2) {
    le[i2] = le[i2 - 1] + l[i2 - 1] << 1;
  }
  var co;
  if (r2) {
    co = new u16(1 << mb);
    var rvb = 15 - mb;
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        var sv = i2 << 4 | cd[i2];
        var r_1 = mb - cd[i2];
        var v = le[cd[i2] - 1]++ << r_1;
        for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
          co[rev[v] >> rvb] = sv;
        }
      }
    }
  } else {
    co = new u16(s);
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        co[i2] = rev[le[cd[i2] - 1]++] >> 15 - cd[i2];
      }
    }
  }
  return co;
});
var flt = new u8(288);
for (i = 0; i < 144; ++i)
  flt[i] = 8;
var i;
for (i = 144; i < 256; ++i)
  flt[i] = 9;
var i;
for (i = 256; i < 280; ++i)
  flt[i] = 7;
var i;
for (i = 280; i < 288; ++i)
  flt[i] = 8;
var i;
var fdt = new u8(32);
for (i = 0; i < 32; ++i)
  fdt[i] = 5;
var i;
var flm = /* @__PURE__ */ hMap(flt, 9, 0);
var fdm = /* @__PURE__ */ hMap(fdt, 5, 0);
var shft = function(p) {
  return (p + 7) / 8 | 0;
};
var slc = function(v, s, e) {
  if (s == null || s < 0)
    s = 0;
  if (e == null || e > v.length)
    e = v.length;
  return new u8(v.subarray(s, e));
};
var wbits = function(d, p, v) {
  v <<= p & 7;
  var o = p / 8 | 0;
  d[o] |= v;
  d[o + 1] |= v >> 8;
};
var wbits16 = function(d, p, v) {
  v <<= p & 7;
  var o = p / 8 | 0;
  d[o] |= v;
  d[o + 1] |= v >> 8;
  d[o + 2] |= v >> 16;
};
var hTree = function(d, mb) {
  var t = [];
  for (var i2 = 0; i2 < d.length; ++i2) {
    if (d[i2])
      t.push({ s: i2, f: d[i2] });
  }
  var s = t.length;
  var t2 = t.slice();
  if (s <= 1) {
    var c = s && t[0].s;
    var v = new u8(c + 1);
    v[c] = 1;
    return { t: v, l: 1 };
  }
  t.sort(function(a, b) {
    return a.f - b.f;
  });
  t.push({ s: -1, f: 25001 });
  var l = t[0], r2 = t[1], i0 = 0, i1 = 1, i22 = 2;
  t[0] = { s: -1, f: l.f + r2.f, l, r: r2 };
  while (i1 != s - 1) {
    l = t[t[i0].f < t[i22].f ? i0++ : i22++];
    r2 = t[i0 != i1 && t[i0].f < t[i22].f ? i0++ : i22++];
    t[i1++] = { s: -1, f: l.f + r2.f, l, r: r2 };
  }
  var maxSym = t2[0].s;
  for (var i2 = 1; i2 < s; ++i2) {
    if (t2[i2].s > maxSym)
      maxSym = t2[i2].s;
  }
  var tr2 = new u16(maxSym + 1);
  var mbt = ln(t[i1 - 1], tr2, 0);
  if (mbt > mb) {
    var i2 = 0, dt = 0;
    var lft = mbt - mb, cst = 1 << lft;
    t2.sort(function(a, b) {
      return tr2[b.s] - tr2[a.s] || a.f - b.f;
    });
    for (; i2 < s; ++i2) {
      var i2_1 = t2[i2].s;
      if (tr2[i2_1] > mb) {
        dt += cst - (1 << mbt - tr2[i2_1]);
        tr2[i2_1] = mb;
      } else
        break;
    }
    dt >>= lft;
    while (dt > 0) {
      var i2_2 = t2[i2].s;
      if (tr2[i2_2] < mb)
        dt -= 1 << mb - tr2[i2_2]++ - 1;
      else
        ++i2;
    }
    for (; i2 >= 0 && dt; --i2) {
      var i2_3 = t2[i2].s;
      if (tr2[i2_3] == mb) {
        --tr2[i2_3];
        ++dt;
      }
    }
    mbt = mb;
  }
  return { t: new u8(tr2), l: mbt };
};
var ln = function(n, l, d) {
  return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
};
var lc = function(c) {
  var s = c.length;
  while (s && !c[--s])
    ;
  var cl = new u16(++s);
  var cli = 0, cln = c[0], cls = 1;
  var w = function(v) {
    cl[cli++] = v;
  };
  for (var i2 = 1; i2 <= s; ++i2) {
    if (c[i2] == cln && i2 != s)
      ++cls;
    else {
      if (!cln && cls > 2) {
        for (; cls > 138; cls -= 138)
          w(32754);
        if (cls > 2) {
          w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
          cls = 0;
        }
      } else if (cls > 3) {
        w(cln), --cls;
        for (; cls > 6; cls -= 6)
          w(8304);
        if (cls > 2)
          w(cls - 3 << 5 | 8208), cls = 0;
      }
      while (cls--)
        w(cln);
      cls = 1;
      cln = c[i2];
    }
  }
  return { c: cl.subarray(0, cli), n: s };
};
var clen = function(cf, cl) {
  var l = 0;
  for (var i2 = 0; i2 < cl.length; ++i2)
    l += cf[i2] * cl[i2];
  return l;
};
var wfblk = function(out, pos, dat) {
  var s = dat.length;
  var o = shft(pos + 2);
  out[o] = s;
  out[o + 1] = s >> 8;
  out[o + 2] = out[o] ^ 255;
  out[o + 3] = out[o + 1] ^ 255;
  for (var i2 = 0; i2 < s; ++i2)
    out[o + i2 + 4] = dat[i2];
  return (o + 4 + s) * 8;
};
var wblk = function(dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
  wbits(out, p++, final);
  ++lf[256];
  var _a2 = hTree(lf, 15), dlt = _a2.t, mlb = _a2.l;
  var _b2 = hTree(df, 15), ddt = _b2.t, mdb = _b2.l;
  var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
  var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
  var lcfreq = new u16(19);
  for (var i2 = 0; i2 < lclt.length; ++i2)
    ++lcfreq[lclt[i2] & 31];
  for (var i2 = 0; i2 < lcdt.length; ++i2)
    ++lcfreq[lcdt[i2] & 31];
  var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
  var nlcc = 19;
  for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
    ;
  var flen = bl + 5 << 3;
  var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
  var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
  if (bs >= 0 && flen <= ftlen && flen <= dtlen)
    return wfblk(out, p, dat.subarray(bs, bs + bl));
  var lm, ll, dm, dl;
  wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
  if (dtlen < ftlen) {
    lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
    var llm = hMap(lct, mlcb, 0);
    wbits(out, p, nlc - 257);
    wbits(out, p + 5, ndc - 1);
    wbits(out, p + 10, nlcc - 4);
    p += 14;
    for (var i2 = 0; i2 < nlcc; ++i2)
      wbits(out, p + 3 * i2, lct[clim[i2]]);
    p += 3 * nlcc;
    var lcts = [lclt, lcdt];
    for (var it = 0; it < 2; ++it) {
      var clct = lcts[it];
      for (var i2 = 0; i2 < clct.length; ++i2) {
        var len = clct[i2] & 31;
        wbits(out, p, llm[len]), p += lct[len];
        if (len > 15)
          wbits(out, p, clct[i2] >> 5 & 127), p += clct[i2] >> 12;
      }
    }
  } else {
    lm = flm, ll = flt, dm = fdm, dl = fdt;
  }
  for (var i2 = 0; i2 < li; ++i2) {
    var sym = syms[i2];
    if (sym > 255) {
      var len = sym >> 18 & 31;
      wbits16(out, p, lm[len + 257]), p += ll[len + 257];
      if (len > 7)
        wbits(out, p, sym >> 23 & 31), p += fleb[len];
      var dst = sym & 31;
      wbits16(out, p, dm[dst]), p += dl[dst];
      if (dst > 3)
        wbits16(out, p, sym >> 5 & 8191), p += fdeb[dst];
    } else {
      wbits16(out, p, lm[sym]), p += ll[sym];
    }
  }
  wbits16(out, p, lm[256]);
  return p + ll[256];
};
var deo = /* @__PURE__ */ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
var et = /* @__PURE__ */ new u8(0);
var dflt = function(dat, lvl, plvl, pre, post, st) {
  var s = st.z == null ? dat.length : st.z;
  var o = new u8(pre + s + 5 * (1 + Math.ceil(s / 7e3)) + post);
  var w = o.subarray(pre, o.length - post);
  var lst = st.l;
  var pos = (st.r || 0) & 7, wi = st.w || 0;
  if (lvl) {
    if (pos)
      w[0] = st.r >> 3;
    var opt = deo[lvl - 1];
    var n = opt >> 13, c = opt & 8191;
    var msk_1 = (1 << plvl) - 1;
    var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
    var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
    var hsh = function(i3) {
      return (dat[i3] ^ dat[i3 + 1] << bs1_1 ^ dat[i3 + 2] << bs2_1) & msk_1;
    };
    var syms = new i32(25e3);
    var lf = new u16(288), df = new u16(32);
    var lc_1 = 0, eb = 0, i2 = st.i || 0, li = 0, bs = wi;
    for (; i2 + 2 < s; ++i2) {
      var hv = hsh(i2);
      var imod = i2 & 32767, pimod = head[hv];
      prev[imod] = pimod;
      head[hv] = imod;
      if (wi <= i2) {
        var rem = s - i2;
        if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
          pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i2 - bs, pos);
          li = lc_1 = eb = 0, bs = i2;
          for (var j = 0; j < 286; ++j)
            lf[j] = 0;
          for (var j = 0; j < 30; ++j)
            df[j] = 0;
        }
        var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
        if (rem > 2 && hv == hsh(i2 - dif)) {
          var maxn = Math.min(n, rem) - 1;
          var maxd = Math.min(32767, i2);
          var ml = Math.min(258, rem);
          while (dif <= maxd && --ch_1 && imod != pimod) {
            if (dat[i2 + l] == dat[i2 + l - dif]) {
              var nl = 0;
              for (; nl < ml && dat[i2 + nl] == dat[i2 + nl - dif]; ++nl)
                ;
              if (nl > l) {
                l = nl, d = dif;
                if (nl > maxn)
                  break;
                var mmd = Math.min(dif, nl - 2);
                var md = 0;
                for (var j = 0; j < mmd; ++j) {
                  var ti = i2 - dif + j & 32767;
                  var pti = prev[ti];
                  var cd = ti - pti & 32767;
                  if (cd > md)
                    md = cd, pimod = ti;
                }
              }
            }
            imod = pimod, pimod = prev[imod];
            dif += imod - pimod & 32767;
          }
        }
        if (d) {
          syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
          var lin = revfl[l] & 31, din = revfd[d] & 31;
          eb += fleb[lin] + fdeb[din];
          ++lf[257 + lin];
          ++df[din];
          wi = i2 + l;
          ++lc_1;
        } else {
          syms[li++] = dat[i2];
          ++lf[dat[i2]];
        }
      }
    }
    for (i2 = Math.max(i2, wi); i2 < s; ++i2) {
      syms[li++] = dat[i2];
      ++lf[dat[i2]];
    }
    pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i2 - bs, pos);
    if (!lst) {
      st.r = pos & 7 | w[pos / 8 | 0] << 3;
      pos -= 7;
      st.h = head, st.p = prev, st.i = i2;
    }
  } else {
    var z = Math.max(s, wi + lst);
    for (var i2 = wi; i2 < z; i2 += 65535) {
      var e = i2 + 65535;
      if (e >= s) {
        w[pos / 8 | 0] = lst;
        e = s;
      }
      pos = wfblk(w, pos + 1, dat.subarray(i2, e));
    }
    st.i = s;
  }
  return slc(o, 0, pre + shft(pos) + post);
};
var adler = function() {
  var a = 1, b = 0;
  return {
    p: function(d) {
      var n = a, m = b;
      var l = d.length | 0;
      for (var i2 = 0; i2 != l; ) {
        var e = Math.min(i2 + 2655, l);
        for (; i2 < e; ++i2)
          m += n += d[i2];
        n = (n & 65535) + 15 * (n >> 16), m = (m & 65535) + 15 * (m >> 16);
      }
      a = n, b = m;
    },
    d: function() {
      a %= 65521, b %= 65521;
      return (a & 255) << 24 | (a & 65280) << 8 | (b & 255) << 8 | b >> 8;
    }
  };
};
var dopt = function(dat, opt, pre, post, st) {
  if (!st) {
    st = { l: 1 };
    if (opt.dictionary) {
      var dict2 = opt.dictionary.subarray(-32768);
      var newDat = new u8(dict2.length + dat.length);
      newDat.set(dict2);
      newDat.set(dat, dict2.length);
      dat = newDat;
      st.w = dict2.length;
    }
  }
  return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt.mem, pre, post, st);
};
var wbytes = function(d, b, v) {
  for (; v; ++b)
    d[b] = v, v >>>= 8;
};
var zlh = function(c, o) {
  var lv = o.level, fl2 = lv == 0 ? 0 : lv < 6 ? 1 : lv == 9 ? 3 : 2;
  c[0] = 120, c[1] = fl2 << 6 | (o.dictionary && 32);
  c[1] |= 31 - (c[0] << 8 | c[1]) % 31;
  if (o.dictionary) {
    var h = adler();
    h.p(o.dictionary);
    wbytes(c, 2, h.d());
  }
};
function zlibSync(data, opts) {
  if (!opts)
    opts = {};
  var a = adler();
  a.p(data);
  var d = dopt(data, opts, opts.dictionary ? 6 : 2, 4);
  return zlh(d, opts), wbytes(d, d.length - 4, a.d()), d;
}
var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
var tds = 0;
try {
  td.decode(et, { stream: true });
  tds = 1;
} catch (e) {
}

// src/pixel/atlas.ts
function trimBounds(rgba, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x2 = 0; x2 < w; x2++) if (rgba[(y * w + x2) * 4 + 3] > 0) {
    if (x2 < x0) x0 = x2;
    if (x2 > x1) x1 = x2;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
var MaxRects = class {
  constructor(W, H) {
    this.W = W;
    this.H = H;
    this.free = [{ x: 0, y: 0, w: W, h: H }];
  }
  W;
  H;
  free;
  used = [];
  place(w, h) {
    let best = null, s1 = Infinity, s2 = Infinity;
    for (const f of this.free) {
      if (f.w < w || f.h < h) continue;
      const a = Math.min(f.w - w, f.h - h), b = Math.max(f.w - w, f.h - h);
      if (a < s1 || a === s1 && b < s2) {
        best = { x: f.x, y: f.y, w, h };
        s1 = a;
        s2 = b;
      }
    }
    if (!best) return null;
    const next = [];
    for (const f of this.free) {
      if (best.x >= f.x + f.w || best.x + best.w <= f.x || best.y >= f.y + f.h || best.y + best.h <= f.y) {
        next.push(f);
        continue;
      }
      if (best.x > f.x) next.push({ x: f.x, y: f.y, w: best.x - f.x, h: f.h });
      if (best.x + best.w < f.x + f.w) next.push({ x: best.x + best.w, y: f.y, w: f.x + f.w - best.x - best.w, h: f.h });
      if (best.y > f.y) next.push({ x: f.x, y: f.y, w: f.w, h: best.y - f.y });
      if (best.y + best.h < f.y + f.h) next.push({ x: f.x, y: best.y + best.h, w: f.w, h: f.y + f.h - best.y - best.h });
    }
    this.free = next.filter((a, i2) => !next.some((b, j) => i2 !== j && b.x <= a.x && b.y <= a.y && b.x + b.w >= a.x + a.w && b.y + b.h >= a.y + a.h && (i2 > j || a.w !== b.w || a.h !== b.h || a.x !== b.x || a.y !== b.y)));
    this.used.push(best);
    return best;
  }
};
var pow2 = (n) => {
  let p = 1;
  while (p < n) p *= 2;
  return p;
};
function tryPack(pieces, W, H) {
  const m = new MaxRects(W, H);
  for (const p of pieces) {
    const r2 = m.place(p.sw, p.sh);
    if (!r2) return false;
    p.slot = r2;
  }
  return true;
}
function packAtlas(inputs, o = {}) {
  const pad = Math.max(0, Math.floor(o.padding ?? 2)), ext = Math.max(0, Math.floor(o.extrude ?? 1));
  const trim = o.trim !== false, dedupe = o.dedupe !== false, maxSize = o.maxSize ?? 4096;
  const frames = [], pieces = [], crops = [], seen = /* @__PURE__ */ new Map();
  inputs.forEach((f, i2) => {
    if (f.rgba.length !== f.w * f.h * 4) throw new Error(`frame "${f.name}": pixel data does not match its size`);
    const b = trim ? trimBounds(f.rgba, f.w, f.h) ?? { x: 0, y: 0, w: 1, h: 1 } : { x: 0, y: 0, w: f.w, h: f.h };
    const crop = new Uint8Array(b.w * b.h * 4);
    for (let y = 0; y < b.h; y++) for (let x2 = 0; x2 < b.w; x2++) {
      const s = ((b.y + y) * f.w + b.x + x2) * 4, d = (y * b.w + x2) * 4;
      crop[d] = f.rgba[s];
      crop[d + 1] = f.rgba[s + 1];
      crop[d + 2] = f.rgba[s + 2];
      crop[d + 3] = f.rgba[s + 3];
    }
    let sameAs = i2;
    if (dedupe) {
      let h = 2166136261;
      for (let k = 0; k < crop.length; k++) h = Math.imul(h ^ crop[k], 16777619);
      const key = `${b.w}x${b.h}:${h >>> 0}`, prev = seen.get(key);
      if (prev !== void 0 && crops[prev].w === b.w && crops[prev].h === b.h && crops[prev].rgba.every((v, k) => v === crop[k])) sameAs = prev;
      else seen.set(key, i2);
    }
    crops.push({ rgba: crop, w: b.w, h: b.h });
    frames.push({ name: f.name, x: 0, y: 0, w: b.w, h: b.h, offsetX: b.x, offsetY: b.y, sourceW: f.w, sourceH: f.h, trimmed: b.w !== f.w || b.h !== f.h, sameAs });
    if (sameAs === i2) pieces.push({ id: i2, w: b.w, h: b.h, sw: b.w + 2 * ext + pad, sh: b.h + 2 * ext + pad });
  });
  if (!pieces.length) return { width: 1, height: 1, rgba: new Uint8Array(4), frames, unique: 0 };
  for (const p of pieces) if (p.sw > maxSize || p.sh > maxSize) throw new Error(`frame "${frames[p.id].name}" (${p.w}\xD7${p.h}) does not fit into a ${maxSize}px atlas`);
  pieces.sort((a, b) => Math.max(b.sw, b.sh) - Math.max(a.sw, a.sh) || b.sw * b.sh - a.sw * a.sh);
  const area = pieces.reduce((n, p) => n + p.sw * p.sh, 0), widest = Math.max(...pieces.map((p) => p.sw)), tallest = Math.max(...pieces.map((p) => p.sh));
  let W = 0, H = 0;
  if (o.pot) {
    const cands = [];
    for (let w = pow2(widest); w <= maxSize; w *= 2) for (let h = pow2(tallest); h <= maxSize; h *= 2) if (w * h >= area && (!o.square || w === h)) cands.push([w, h]);
    cands.sort((a, b) => a[0] * a[1] - b[0] * b[1] || Math.abs(a[0] - a[1]) - Math.abs(b[0] - b[1]));
    for (const [w, h] of cands) if (tryPack(pieces, w, h)) {
      W = w;
      H = h;
      break;
    }
  } else {
    const lo = Math.max(widest, Math.ceil(Math.sqrt(area))), step = Math.max(1, Math.ceil(lo / 48));
    let bestArea = Infinity;
    for (let w = lo; w <= maxSize; w += step) {
      if (W && w > W * 1.4) break;
      if (!tryPack(pieces, w, o.square ? w : maxSize)) continue;
      const used = o.square ? w : Math.max(...pieces.map((p) => p.slot.y + p.slot.h)), a = w * used;
      if (a < bestArea) {
        bestArea = a;
        W = w;
        H = used;
      }
    }
    if (W) tryPack(pieces, W, o.square ? W : maxSize);
  }
  if (!W) throw new Error(`the frames do not fit into a ${maxSize}\xD7${maxSize} atlas`);
  if (o.pot || o.square) {
  } else {
    H = Math.max(1, H - pad);
    W = Math.max(1, Math.min(W, Math.max(...pieces.map((p) => p.slot.x + p.slot.w)) - pad));
  }
  if (o.pot) {
    W = pow2(W);
    H = pow2(H);
  }
  const out = new Uint8Array(W * H * 4);
  for (const p of pieces) {
    const c = crops[p.id], f = frames[p.id], ox = p.slot.x + ext, oy = p.slot.y + ext;
    f.x = ox;
    f.y = oy;
    for (let dy = -ext; dy < c.h + ext; dy++) for (let dx = -ext; dx < c.w + ext; dx++) {
      const sx = Math.min(c.w - 1, Math.max(0, dx)), sy = Math.min(c.h - 1, Math.max(0, dy)), s = (sy * c.w + sx) * 4, d = ((oy + dy) * W + ox + dx) * 4;
      out[d] = c.rgba[s];
      out[d + 1] = c.rgba[s + 1];
      out[d + 2] = c.rgba[s + 2];
      out[d + 3] = c.rgba[s + 3];
    }
  }
  for (const f of frames) if (f.sameAs !== frames.indexOf(f)) {
    const s = frames[f.sameAs];
    f.x = s.x;
    f.y = s.y;
  }
  return { width: W, height: H, rgba: out, frames, unique: pieces.length };
}

// src/pixel/png.ts
var CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
var crc32 = (b) => {
  let c = ~0;
  for (let i2 = 0; i2 < b.length; i2++) c = CRC[(c ^ b[i2]) & 255] ^ c >>> 8;
  return ~c >>> 0;
};
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i2 = 0; i2 < 4; i2++) out[4 + i2] = type.charCodeAt(i2);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
function encodePng(width, height, rgba) {
  if (rgba.length !== width * height * 4) throw new Error("PNG: pixel data does not match the size");
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
  v.setUint32(0, width);
  v.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlibSync(raw, { level: 9 })), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// src/pixel/engines.ts
var ENGINE_FORMATS = [
  { id: "phaser", label: "Phaser 3", files: ".png + .json", usage: "this.load.aseprite('key', 'name.png', 'name.json'); this.anims.createFromAseprite('key');" },
  { id: "pixi", label: "PixiJS", files: ".png + .json", usage: "const sheet = await Assets.load('name.json'); new AnimatedSprite(sheet.animations['walk']);" },
  { id: "godot", label: "Godot 4", files: ".png + .tres", usage: "Copy both files into the project; set an AnimatedSprite2D's Sprite Frames to name.tres." },
  { id: "libgdx", label: "libGDX", files: ".png + .atlas", usage: "new TextureAtlas('name.atlas').findRegions('walk') \u2192 new Animation<>(0.1f, regions)." },
  { id: "aseprite", label: "Aseprite JSON", files: ".png + .json", usage: "Aseprite 'array' sheet format with frame tags and slices; many engines and tools read it." },
  { id: "json", label: "PixelWeave JSON", files: ".png + .json", usage: "Everything: frames, trims, durations, animations, anchors, hitboxes." }
];
var slug = (s) => (s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "sprite").slice(0, 60);
function buildAtlas(projects, o = {}) {
  if (!projects.length) throw new Error("nothing to export");
  const multi = projects.length > 1, inputs = [], meta = [], anims = [];
  const used = /* @__PURE__ */ new Set();
  for (const { name, p } of projects) {
    const base = slug(name);
    let b = base, n = 2;
    while (used.has(b)) b = `${base}_${n++}`;
    used.add(b);
    const first = inputs.length;
    p.bilder.forEach((bild, k) => {
      inputs.push({ name: `${b}_${k}`, w: p.breite, h: p.hoehe, rgba: zusammensetzen(p, k) });
      meta.push({
        duration: bild.dauer,
        project: b,
        ...bild.anker ? { anchor: [bild.anker[0], bild.anker[1]] } : {},
        ...bild.punkte?.length ? { anchors: Object.fromEntries(bild.punkte.map((q) => [q.name, [q.x, q.y]])) } : {},
        ...bild.boxen?.length ? { boxes: bild.boxen.map((x2) => ({ kind: x2.art === "treffer" ? "hit" : "body", x: x2.x, y: x2.y, w: x2.w, h: x2.h })) } : {}
      });
    });
    const prefix = multi ? `${b}_` : "";
    if (p.tags.length) for (const t of p.tags) {
      const von = Math.max(0, Math.min(t.von, p.bilder.length - 1)), bis = Math.max(von, Math.min(t.bis, p.bilder.length - 1));
      anims.push({ name: prefix + t.name, frames: Array.from({ length: bis - von + 1 }, (_, i2) => first + von + i2), loop: true });
    }
    else anims.push({ name: multi ? b : "all", frames: p.bilder.map((_, k) => first + k), loop: true });
  }
  return { atlas: packAtlas(inputs, o), meta, anims };
}
var r = (f) => ({ x: f.x, y: f.y, w: f.w, h: f.h });
function richJson(d, image) {
  return {
    image,
    size: { w: d.atlas.width, h: d.atlas.height },
    frames: d.atlas.frames.map((f, i2) => ({
      name: f.name,
      ...r(f),
      offsetX: f.offsetX,
      offsetY: f.offsetY,
      sourceW: f.sourceW,
      sourceH: f.sourceH,
      trimmed: f.trimmed,
      duration: d.meta[i2].duration,
      ...d.meta[i2].anchor ? { anchor: d.meta[i2].anchor } : {},
      ...d.meta[i2].anchors ? { anchors: d.meta[i2].anchors } : {},
      ...d.meta[i2].boxes ? { boxes: d.meta[i2].boxes } : {}
    })),
    animations: d.anims.map((a) => ({ name: a.name, frames: a.frames, loop: a.loop })),
    note: "x/y/w/h are pixels in the atlas; offsetX/offsetY locate them inside the sourceW\xD7sourceH frame; anchor, anchors (by name) and boxes are in source-frame pixels."
  };
}
function asepriteJson(d, image, byIndex = false) {
  const sliceKeys = /* @__PURE__ */ new Map();
  d.meta.forEach((m, i2) => {
    for (const b of m.boxes ?? []) {
      const k = `${m.project}_${b.kind === "hit" ? "hitbox" : "hurtbox"}`;
      (sliceKeys.get(k) ?? sliceKeys.set(k, []).get(k)).push({ frame: i2, bounds: { x: b.x, y: b.y, w: b.w, h: b.h } });
    }
    const punkte = [...m.anchor ? [["", m.anchor]] : [], ...Object.entries(m.anchors ?? {}).map(([n, a]) => [`_${n}`, a])];
    for (const [n, a] of punkte) {
      const k = `${m.project}_anchor${n}`;
      (sliceKeys.get(k) ?? sliceKeys.set(k, []).get(k)).push({ frame: i2, bounds: { x: a[0], y: a[1], w: 1, h: 1 } });
    }
  });
  return {
    frames: d.atlas.frames.map((f, i2) => ({
      filename: byIndex ? String(i2) : f.name,
      frame: r(f),
      rotated: false,
      trimmed: f.trimmed,
      spriteSourceSize: { x: f.offsetX, y: f.offsetY, w: f.w, h: f.h },
      sourceSize: { w: f.sourceW, h: f.sourceH },
      duration: d.meta[i2].duration
    })),
    meta: {
      app: "https://github.com/DonMischo/pixelweave",
      version: "1.0",
      image,
      format: "RGBA8888",
      size: { w: d.atlas.width, h: d.atlas.height },
      scale: "1",
      frameTags: d.anims.map((a) => ({ name: a.name, from: Math.min(...a.frames), to: Math.max(...a.frames), direction: "forward" })),
      slices: [...sliceKeys].map(([name, keys]) => ({ name, color: "#0000ffff", keys }))
    }
  };
}
function pixiJson(d, image) {
  const frames = {};
  d.atlas.frames.forEach((f, i2) => {
    const m = d.meta[i2];
    frames[f.name] = {
      frame: r(f),
      rotated: false,
      trimmed: f.trimmed,
      spriteSourceSize: { x: f.offsetX, y: f.offsetY, w: f.w, h: f.h },
      sourceSize: { w: f.sourceW, h: f.sourceH },
      ...m.anchor ? { anchor: { x: (m.anchor[0] + 0.5) / f.sourceW, y: (m.anchor[1] + 0.5) / f.sourceH } } : {}
    };
  });
  return { frames, animations: Object.fromEntries(d.anims.map((a) => [a.name, a.frames.map((i2) => d.atlas.frames[i2].name)])), meta: { app: "PixelWeave", image, format: "RGBA8888", size: { w: d.atlas.width, h: d.atlas.height }, scale: "1" } };
}
var gdq = (s) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
function godotTres(d, image) {
  const fps = 10, L = [];
  L.push(`[gd_resource type="SpriteFrames" load_steps=${d.atlas.frames.length + 2} format=3]`, "", `[ext_resource type="Texture2D" path="res://${gdq(image)}" id="1_atlas"]`, "");
  d.atlas.frames.forEach((f, i2) => {
    L.push(`[sub_resource type="AtlasTexture" id="AtlasTexture_${i2}"]`, `atlas = ExtResource("1_atlas")`, `region = Rect2(${f.x}, ${f.y}, ${f.w}, ${f.h})`);
    if (f.trimmed) L.push(`margin = Rect2(${f.offsetX}, ${f.offsetY}, ${f.sourceW - f.w}, ${f.sourceH - f.h})`);
    L.push("filter_clip = true", "");
  });
  const num = (x2) => Number.isInteger(x2) ? x2.toFixed(1) : String(+x2.toFixed(4));
  const anims = d.anims.map((a) => `{
"frames": [${a.frames.map((i2) => `{
"duration": ${num(d.meta[i2].duration / (1e3 / fps))},
"texture": SubResource("AtlasTexture_${i2}")
}`).join(", ")}],
"loop": ${a.loop},
"name": &"${gdq(a.name)}",
"speed": ${num(fps)}
}`);
  L.push("[resource]", `animations = [${anims.join(", ")}]`, "");
  return L.join("\n");
}
function libgdxAtlas(d, image) {
  const L = ["", image, `size: ${d.atlas.width}, ${d.atlas.height}`, "format: RGBA8888", "filter: Nearest, Nearest", "repeat: none"];
  const region = (name, i2, index) => {
    const f = d.atlas.frames[i2];
    L.push(name, "  rotate: false", `  xy: ${f.x}, ${f.y}`, `  size: ${f.w}, ${f.h}`, `  orig: ${f.sourceW}, ${f.sourceH}`, `  offset: ${f.offsetX}, ${f.sourceH - f.offsetY - f.h}`, `  index: ${index}`);
  };
  const inAnim = /* @__PURE__ */ new Set();
  for (const a of d.anims) a.frames.forEach((i2, k) => {
    inAnim.add(i2);
    region(a.name, i2, k);
  });
  d.atlas.frames.forEach((f, i2) => {
    if (!inAnim.has(i2)) region(f.name, i2, -1);
  });
  return L.join("\n") + "\n";
}
function renderFormat(d, format, base) {
  const image = `${base}.png`, js = (o) => JSON.stringify(o, null, 1) + "\n";
  switch (format) {
    case "aseprite":
    case "phaser":
      return [{ name: `${base}.json`, data: js(asepriteJson(d, image, format === "phaser")) }];
    case "pixi":
      return [{ name: `${base}.json`, data: js(pixiJson(d, image)) }];
    case "godot":
      return [{ name: `${base}.tres`, data: godotTres(d, image) }, { name: `${base}.meta.json`, data: js(richJson(d, image)) }];
    case "libgdx":
      return [{ name: `${base}.atlas`, data: libgdxAtlas(d, image) }, { name: `${base}.meta.json`, data: js(richJson(d, image)) }];
    case "json":
      return [{ name: `${base}.json`, data: js(richJson(d, image)) }];
  }
}
function exportAtlas(projects, format, o = {}) {
  const d = buildAtlas(projects, o), base = slug(o.name ?? (projects.length === 1 ? projects[0].name : "atlas"));
  return {
    files: [{ name: `${base}.png`, data: encodePng(d.atlas.width, d.atlas.height, d.atlas.rgba) }, ...renderFormat(d, format, base)],
    summary: { width: d.atlas.width, height: d.atlas.height, frames: d.atlas.frames.length, uniqueFrames: d.atlas.unique, animations: d.anims.length }
  };
}

// src/mcp/core.ts
var HEX = /^#[0-9a-fA-F]{6}$/;
var int = (v, name) => {
  if (typeof v !== "number" || !Number.isInteger(v)) throw new Error(`${name} must be an integer`);
  return v;
};
function createProject(width, height, palette) {
  int(width, "width");
  int(height, "height");
  if (width < 1 || height < 1 || width > MAX_SEITE || height > MAX_SEITE) throw new Error(`width and height must be 1..${MAX_SEITE}`);
  let farben = PALETTEN[0].farben;
  if (typeof palette === "string") {
    const p = PALETTEN.find((x2) => x2.id === palette);
    if (!p) throw new Error(`unknown palette "${palette}" (known: ${PALETTEN.map((x2) => x2.id).join(", ")})`);
    farben = p.farben;
  } else if (Array.isArray(palette)) {
    if (!palette.length || palette.length > MAX_FARBEN || !palette.every((c) => HEX.test(c))) throw new Error(`palette must be 1..${MAX_FARBEN} colors like "#rrggbb"`);
    farben = palette.map((c) => c.toLowerCase());
  }
  return zuDaten(neuesProjekt(width, height, farben));
}
function summarize(d) {
  return {
    width: d.breite,
    height: d.hoehe,
    frames: d.bilder.length,
    durations_ms: d.bilder.map((b) => b.dauer),
    layers: d.ebenen.map((e, i2) => ({ index: i2, id: e.id, name: e.name, visible: e.sichtbar, opacity: e.deckkraft })),
    palette: d.palette,
    tags: d.tags.map((t) => ({ name: t.name, from: t.von, to: t.bis }))
  };
}
function open(d) {
  return ausDaten(d);
}
function layer(p, ref) {
  const i2 = ref === void 0 ? 0 : typeof ref === "number" ? ref : p.ebenen.findIndex((e2) => e2.id === ref || e2.name === ref);
  const e = p.ebenen[i2];
  if (!e) throw new Error(`no such layer: ${String(ref)}`);
  return e.id;
}
function frameIdx(p, f) {
  const k = f === void 0 ? 0 : int(f, "frame");
  if (k < 0 || k >= p.bilder.length) throw new Error(`frame ${k} out of range 0..${p.bilder.length - 1}`);
  return k;
}
function colorValue(p, c) {
  if (c === "transparent" || c === null) return 0;
  if (typeof c !== "string" || !HEX.test(c)) throw new Error(`color must be "#rrggbb" or "transparent", got ${JSON.stringify(c)}`);
  const hex2 = c.toLowerCase();
  let k = p.palette.findIndex((x2) => x2.toLowerCase() === hex2);
  if (k < 0) {
    if (p.palette.length >= MAX_FARBEN) throw new Error(`palette is full (${MAX_FARBEN} colors)`);
    p.palette.push(hex2);
    k = p.palette.length - 1;
  }
  return k + 1;
}
function setPixels(d, a) {
  if (!Array.isArray(a.pixels) || a.pixels.length > 5e4) throw new Error("pixels must be a list of at most 50000 {x,y,color}");
  const p = open(d), id = layer(p, a.layer), z = p.zellen[id][frameIdx(p, a.frame)];
  for (const px of a.pixels) {
    int(px.x, "x");
    int(px.y, "y");
    if (px.x < 0 || px.y < 0 || px.x >= p.breite || px.y >= p.hoehe) throw new Error(`pixel (${px.x},${px.y}) is outside ${p.breite}x${p.hoehe}`);
    z[px.y * p.breite + px.x] = colorValue(p, px.color);
  }
  return zuDaten(p);
}
function fillRect(d, a) {
  const p = open(d), id = layer(p, a.layer), z = p.zellen[id][frameIdx(p, a.frame)], v = colorValue(p, a.color);
  for (const n of ["x", "y", "w", "h"]) int(a[n], n);
  for (let y = Math.max(0, a.y); y < Math.min(p.hoehe, a.y + a.h); y++) for (let x2 = Math.max(0, a.x); x2 < Math.min(p.breite, a.x + a.w); x2++) z[y * p.breite + x2] = v;
  return zuDaten(p);
}
function drawLine(d, a) {
  const p = open(d), id = layer(p, a.layer), z = p.zellen[id][frameIdx(p, a.frame)], v = colorValue(p, a.color);
  let { x0, y0 } = a;
  const { x1, y1 } = a;
  for (const n of [x0, y0, x1, y1]) int(n, "coordinate");
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 4 * (MAX_SEITE + 1); guard++) {
    if (x0 >= 0 && y0 >= 0 && x0 < p.breite && y0 < p.hoehe) z[y0 * p.breite + x0] = v;
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
  return zuDaten(p);
}
function addFrame(d, a) {
  const p = open(d);
  if (p.bilder.length >= MAX_BILDER) throw new Error(`at most ${MAX_BILDER} frames`);
  const von = a.copy_of === void 0 ? void 0 : frameIdx(p, a.copy_of);
  p.bilder.push({ dauer: Math.max(10, Math.min(5e3, a.duration_ms ?? (von !== void 0 ? p.bilder[von].dauer : 120))) });
  for (const e of p.ebenen) p.zellen[e.id].push(von === void 0 ? leereZelle(p) : new Uint8Array(p.zellen[e.id][von]));
  return zuDaten(p);
}
function addLayer(d, a) {
  const p = open(d);
  if (p.ebenen.length >= MAX_EBENEN) throw new Error(`at most ${MAX_EBENEN} layers`);
  const id = neueId();
  p.ebenen.push({ id, name: (a.name ?? `Layer ${p.ebenen.length + 1}`).slice(0, 40), sichtbar: true, deckkraft: 1 });
  p.zellen[id] = p.bilder.map(() => leereZelle(p));
  return zuDaten(p);
}
function addTag(d, a) {
  const p = open(d);
  int(a.from, "from");
  int(a.to, "to");
  if (a.from < 0 || a.to < a.from || a.to >= p.bilder.length) throw new Error(`tag range must satisfy 0 <= from <= to < ${p.bilder.length}`);
  p.tags.push({ name: String(a.name).slice(0, 40), von: a.from, bis: a.to });
  return zuDaten(p);
}
function renderRgba(d, frame = 0, zoom = 1) {
  const p = open(d), k = frameIdx(p, frame), z = Math.max(1, Math.min(32, Math.floor(zoom)));
  if (p.breite * z > 4096 || p.hoehe * z > 4096) throw new Error("zoomed image would exceed 4096 px");
  const src = zusammensetzen(p, k), w = p.breite * z, h = p.hoehe * z, out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x2 = 0; x2 < w; x2++) {
    const s = (Math.floor(y / z) * p.breite + Math.floor(x2 / z)) * 4, o = (y * w + x2) * 4;
    out[o] = src[s];
    out[o + 1] = src[s + 1];
    out[o + 2] = src[s + 2];
    out[o + 3] = src[s + 3];
  }
  return { width: w, height: h, rgba: out };
}
function renderGif(d, zoom = 1) {
  return gif(open(d), Math.max(1, Math.min(16, Math.floor(zoom))));
}
function sheetLayout(d, columns) {
  return spriteSheet(open(d), columns);
}
function sheetRgba(d, columns, zoom = 1) {
  const p = open(d), lay = spriteSheet(p, columns), z = Math.max(1, Math.min(16, Math.floor(zoom)));
  const w = lay.breite * z, h = lay.hoehe * z, out = new Uint8Array(w * h * 4);
  lay.bilder.forEach((b, k) => {
    const f = renderRgba(d, k, z);
    for (let y = 0; y < f.height; y++) out.set(f.rgba.subarray(y * f.width * 4, (y + 1) * f.width * 4), ((b.y * z + y) * w + b.x * z) * 4);
  });
  return { width: w, height: h, rgba: out, layout: lay };
}
var colorToRgb = hexZuRgb;
function exportForEngine(projects, format, o = {}) {
  if (!ENGINE_FORMATS.some((f) => f.id === format)) throw new Error(`unknown format "${format}" (known: ${ENGINE_FORMATS.map((f) => f.id).join(", ")})`);
  for (const k of ["padding", "extrude"]) {
    const v = o[k];
    if (v !== void 0 && (!Number.isInteger(v) || v < 0 || v > 16)) throw new Error(`${k} must be an integer 0..16`);
  }
  return exportAtlas(projects.map((x2) => ({ name: x2.name, p: open(x2.daten) })), format, o);
}
export {
  ENGINE_FORMATS,
  MAX_BILDER,
  MAX_EBENEN,
  MAX_FARBEN,
  MAX_SEITE,
  PALETTEN,
  addFrame,
  addLayer,
  addTag,
  colorToRgb,
  createProject,
  drawLine,
  encodePng,
  exportForEngine,
  fillRect,
  renderGif,
  renderRgba,
  setPixels,
  sheetLayout,
  sheetRgba,
  summarize
};
