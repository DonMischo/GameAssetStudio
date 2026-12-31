# From a reference picture to an outfit

How to build an outfit with BodyForge so that it looks made, and how to do it again for the next one.
The steps are the same for every outfit; only the list of pieces changes.

The example at the end is [recipes/rider.json](../recipes/rider.json).

## Why outfits in games look good, and what BodyForge does about it

| What the eye reads | How large games make it | What BodyForge does |
|---|---|---|
| light and shade in the cloth | painted or baked into the picture, so it is there in any light | shade in hollows, under the piece worn on top, along hems; light from above |
| the garment is sewn | seams, stitches, hems and bands sculpted and baked as relief | seams where a tailor sews them, stitched in a thread colour; hems, ribbed cuffs, waistbands, rolled and trimmed edges |
| the cloth has weight | folds from a cloth solver, baked as relief | folds where cloth gathers (elbow, knee, waist, above a cuff, the hip crease), deeper on loose and soft cloth |
| the surface is a material | roughness and metal per pixel | knit, denim, leather grain, scales, brushed metal, each with its own roughness |
| a few things catch the eye | lights, metal, hard shapes that break the outline | fields of small lights, studs, zips, laces, and hard pieces as meshes of their own |
| it is cheap to draw | one material for the whole outfit | one sheet and one material for all garments |

The outline of the figure is the one thing paint cannot change. That is what hard pieces, the fit and an open
jacket are for.

## The steps

### 1. Read the picture as layers

Write down what is worn from the skin outwards, and for each piece three things: **what it covers**, **how it
sits** (tight, regular, loose, oversized) and **what it is made of**. Then what catches the eye: lights, metal,
hard objects.

```
skin    tight top, pale        cotton     a lit level display across the chest
over    jacket, worn open      leather    lit dots on the upper arms; worn at the edges
legs    jeans                  denim
waist   belt with studs        leather    a metal buckle
feet    laced boots            leather
hard    loudspeakers at the knees, headphones around the neck
```

Leave out what the figure will never show at the size it has on screen. A figure 200 pixels tall shows a
studded belt as a light line, and that is enough.

### 2. Find each piece in the wardrobe

```powershell
node src/cli.mjs wardrobe
```

lists every garment with its numbers and ranges, the fits, the fabrics and the finishes (`bodyforge_wardrobe`
for a model). Pick the garment whose **cut** is right; colour, fabric and fit are changed in the recipe. A long
coat that does not exist is a jacket with a low `hem`; a crop top is a `tshirt` with a high `hem`.

Numbers are measured along the body, not in centimetres, so they stay right on every body: on the trunk 0 is
the hip joints and 1 the base of the neck (navel 0.26, under the bust 0.54); on an arm 0 is the shoulder, 0.5
the elbow, 1 the wrist; on a leg 0 is the hip, 0.5 the knee, 1 the ankle.

### 3. Write the pieces, plain first

Start with garment, colour and the numbers that set its length. Do not set a finish yet: every garment has
one of its own.

```json
"wear": [
  { "garment": "tshirt", "colour": "#d8d4cc" },
  { "garment": "jacket", "colour": "#3b2417" },
  { "garment": "jeans", "colour": "#2a3d5c" },
  { "garment": "belt", "at": 0.3, "top": 0.355, "colour": "#1a1512" },
  { "garment": "boots", "height": 0.7, "colour": "#241812" }
]
```

The order in the list does not decide what lies on top: the kind of garment does. Colours: dark cloth should
not be black. `#17161a` still shows folds and seams; `#000000` shows nothing.

### 4. Check, build, look

```powershell
node src/cli.mjs lint recipes/rider.json
```

```powershell
node src/cli.mjs build recipes/rider.json --out out
```

Open `out/<name>.preview.png`. Look at the **outline** first: lengths, how far each piece stands off the body,
whether layers read as layers. Fix that with the garment's numbers and `fit` before anything else. Paint does not
repair a wrong outline.

### 5. Give each piece its finish

Now say what differs from the garment's own finish. One change at a time, build, look.

| To get | Write |
|---|---|
| a jacket worn open | `"open": 0.12` (the width of the gap in metres at the cut; the cloth falls further apart) |
| another closure on a closed front | `"closure": "buttons"` or `"lacing"` |
| seams in a thread that shows | `"stitch": "#c58a3c"`, and `"seams": [["outseam", "double"], "inseam"]` to choose them |
| a used look | `"worn": 0.5` rubs edges and the crests of folds light |
| smoother or more crumpled cloth | `"folds": 0.4` or `"folds": 1.6` |
| another edge | `"edge": "rib"`, `"roll"`, `"trim"` (with `"trim": "#colour"`) |
| studs on a belt | `"studs": 2` |
| lights in the cloth | `"lights": [{ "at": "chest", "pattern": "bars", "colour": "#39c5ff" }]` |

Lights are set into the garment that is seen at that place. Under an open jacket the chest belongs to the top
below it; the sleeves belong to the jacket. A light can be moved and sized: `from` and `to` along the part,
`around` (an angle; 0 is the front, on an arm the outside), `half` (how far it reaches to each side), `pitch`
(the distance between two lights in metres).

### 6. Add the hard pieces

```json
{ "garment": "buckle", "at": 0.33 },
{ "garment": "speakers", "trim": "#39c5ff" },
{ "garment": "headphones", "colour": "#e8e4dc", "trim": "#39c5ff" }
```

Hard pieces are small meshes set on top of whatever is worn where they sit, so they are added last, when the
clothes under them are settled. `trim` is the colour of their lit ring; leave it out and nothing glows. A buckle
goes where the belt is: its `at` lies between the belt's `at` and `top`.

### 7. Look closely, then at game size

The preview shows the whole figure. Seams, studs and lights have to be judged closer, and then at the size the
figure has in the game: open the `.glb` in the engine, or in Blender.

What to check, in this order:

1. **Outline**: does it read as the reference from far away, in one colour?
2. **Layers**: does each piece end in an edge that shows, with shade under it?
3. **Folds**: are they where the cloth would gather, and quiet where it is stretched?
4. **Accents**: three at most should catch the eye. If everything glows, nothing does.
5. **Cost**: `out/<name>.report.json` has the file size, the triangles of each piece, the number of materials
   and, under `sheet`, how large the sheet is and how many pixels a metre of cloth gets.

### 8. Keep the recipe

The recipe is the outfit. Keep it next to the game's sources, with a note of what the reference was. The same
recipe builds the same file again, and a changed body (other sliders, another height) wears the same outfit:
change the sliders, build, and every piece is cut again.

## What the sheet can hold

All garments of a figure share one sheet as large as the picture size of the detail level (1024 px at `game`).
A full outfit gets about 450 to 500 pixels per metre, so a pixel is about 2 mm:

* Seams, hems, ribs, zips and folds are sharp.
* Laces, studs and single lights are a few pixels each. They are drawn larger than life so they survive, and they
  blur when the camera comes very close.
* Small pieces that carry detail (a belt, a lit band, a hard piece) get about twice the pixels per metre.
* For a figure that is seen close, build with a larger picture:
  `"detail": { "triangles": 10000, "texture": 2048, "bones": "game", "influences": 4 }`. That is four times the
  sheet in the file.

## When something looks wrong

| What you see | Why | What to do |
|---|---|---|
| a piece looks painted on | it is `tight` and has no shade around it | give it a looser `fit`, or a garment over it |
| dark cloth is a black shape | the colour is too dark to show relief | lighten it a little (`#17161a` instead of `#050505`) |
| folds look like stripes | too many folds on tight cloth | `"folds": 0.3` on that piece |
| lights are a smear | the field is too small for its lights on the sheet | a larger `pitch`, a wider field, or a 2048 px picture |
| a light does not show | another garment covers that place | set it into the garment that is seen there |
| a hard piece floats or sinks | it is set on what is worn under it, at one point | change its `size`, or the `at` of a buckle |
| headphones cut through long hair | hard pieces do not know about hair | shorter hair, or accept it from the front |
| a belt's studs are pulled long next to the buckle | the belt's mesh is creased there | known flaw, see the README's limits |

## How it works, for those who change it

* [src/wear.mjs](../src/wear.mjs): `GARMENTS` is the wardrobe. A garment is what it covers on each part of the
  body, a fit, a fabric, and its finish: `edge`, `bands` (cuffs and waistbands, which can grip), `seams`, `folds`,
  `studs`, a `slot` for an open front. `PLACES` are the fields for lights. A new garment is one more line.
* [src/props.mjs](../src/props.mjs): `SHAPES` are the hard pieces. Each is a function that makes its mesh from
  slabs and bands, asks the body where the outside of the clothes lies (`body.surface`), and names the zones it is
  painted in and the bone it follows.
* [src/thin.mjs](../src/thin.mjs) takes points out of a garment before it is painted, without moving any, so the
  painted lines stay straight.
* [src/tailor.mjs](../src/tailor.mjs) lays all pieces out on one sheet (garments use the layout of MakeHuman's
  skin, so nothing has to be unwrapped; bands are unrolled; hard pieces bring their own) and paints it per pixel:
  surface of the fabric, folds, lights, studs, edges, seams, wear, shade.
* [blender/build_body.py](../blender/build_body.py) gives all garments one material with the sheet's pictures.
