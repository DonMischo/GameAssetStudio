# BodyForge

Tunable human bodies for games. A recipe of sliders (how much fat and muscle and where, breasts, body shape, a
detailed face) becomes **one rigged `.glb`**: one mesh, one skeleton, one skin picture, at a detail level you choose.
The smallest level is about 110 kB. The body can be dressed: clothes that are cut to whatever body the sliders
describe, and hair, shoes and clothes from MakeHuman.

```
node src/cli.mjs start                                  # the slider page, in your browser
node src/cli.mjs build recipes/woman.json --out bodies --detail tiny
```

BodyForge does not model anything itself. It drives [MakeHuman](http://www.makehumancommunity.org/)'s base mesh
through the **MPFB** add-on inside a headless Blender, then folds the result down for games: fewer bones, fewer
triangles, eyes, brows, cropped hair and underwear painted into a single picture.

BodyForge builds **adults only**: the age slider runs from 18 to 90.

## What you need

* Node 20+ (no packages to install)
* Blender 4.2 or newer (tested with **Blender 5.3**), found through `--blender <path>`, the `BLENDER` environment
  variable, `PATH`, or the usual install folders
* the **MPFB** add-on installed in that Blender, with the asset packs **"makehuman system assets"** and **"skins"**
  (eyebrows come with the system assets): <https://static.makehumancommunity.org/mpfb.html>

`node src/cli.mjs status` says what is found and which skins, eye colours and eyebrows are installed.

## The slider page

`npm start` (or `node src/cli.mjs start [--port 4707] [--out <folder>]`) serves a page on this machine only.
Sliders are grouped: **body, fat, muscle, breasts, shape, face, body detail**, plus **look** (skin, eyes, brows, hair,
underwear, ethnicity) and **clothes** (add a piece; set its fit, fabric, colour and lengths). Save recipe / Load
recipe keep a person as a small JSON file.

**The live view** reshapes the body while you drag a slider, as a character editor in a game does. The page reads
MakeHuman's mesh and shape files from your MPFB install and adds them up itself (WebGL 2, no Blender involved); the
points land where Blender puts them, to within a hundredth of a millimetre. Drag to turn, wheel to zoom,
double-click to reset; the Face button, or the face tab, moves the camera to the head. It is a sketch: the full
mesh with the skin's own picture, with underwear, cropped hair and eyes drawn by the shader. Clothes and hair models
are fitted in the page by the same code the build uses, so they follow every slider as you drag it. Brows, the
shading of the hollows and your detail level only come with a build.

**Build** runs Blender (about 15 to 20 seconds), writes the files and shows the built body from the front, the side,
the back, and the face, with its real file size, triangles and bones. The recipe is checked while you move sliders.

## Recipes

```json
{
  "name": "guard",
  "height": 1.82,
  "sliders": {
    "body.sex": 1, "body.age": 35,
    "fat.overall": 0.55, "fat.belly": 0.2,
    "muscle.overall": 0.7, "muscle.chest": 0.4,
    "nose.hump": 0.4, "chin.width": 0.3
  },
  "ethnicity": { "caucasian": 1 },
  "look": { "eyes": "brown", "hairColour": "#2a1c12" },
  "detail": "game"
}
```

Only sliders that differ from their default need to be written. `recipes/` holds five examples.

| Group | Sliders | Examples |
|---|---|---|
| body | 3 | `body.sex` (0 female, 1 male, between blends), `body.age` (years, 18 to 90), `body.proportions` |
| fat | 12 | `fat.overall`, `fat.belly`, `fat.hips`, `fat.thighs`, `fat.upper_arms`, `fat.face`, `fat.double_chin` |
| muscle | 11 | `muscle.overall`, `muscle.chest`, `muscle.back`, `muscle.shoulders`, `muscle.abs`, `muscle.v_shape` |
| breasts | 8 | `breasts.size`, `breasts.firmness`, `breasts.spacing`, `breasts.height`, `breasts.fullness` |
| shape | 11 | `shape.shoulder_width`, `shape.torso_length`, `shape.thigh_length`, `shape.hand_size`, `shape.head_size` |
| face | 119 | `nose.hump`, `nose.width2`, `eyes.scale`, `eyes.bag`, `mouth.upperlip-volume`, `chin.width`, `cheek.bones`, `ears.wing`, `head.square` |
| body detail | 83 | `torso.measure-waist-circ`, `arms.upperarm-scale-horiz`, `legs.leg-valgus`, `hip.scale-horiz` |

`node src/cli.mjs sliders nose` lists a group, a region or everything that matches a word, with ranges.
A slider whose two ends are not plain "less / more" is named after its positive end: `nose.trans-up: -0.5` moves the
nose down. The plain sliders (fat, muscle, breasts, shape) drive the detail sliders behind them; set both and they add.

`look`: `skin` (`auto` picks by sex, age and ethnicity), `skinTone` (1 as painted; engines that brighten their
figures want less, e.g. 0.6), `roughness`, `definition` (shading of the hollows between muscles), `eyes`, `brows`,
`browColour`, `hair` (`cropped`, `none`, or an installed hair model such as `long01`), `hairColour` (on a hair model it dyes
the model's picture; leave it out to keep the model's own colours), `underwear` (`auto`, `none`, `briefs`, `briefs+top`),
`underwearColour`. Colours are `"#rrggbb"`.

## Clothes and hair

```json
"look": { "hair": "bob01" },
"wear": ["tshirt", { "garment": "jeans", "fit": "loose", "colour": "#2f4468" }, { "garment": "pullover", "fit": "oversized" }, "shoes01"]
```

**Garments fit themselves.** A garment is not modelled and not made in sizes. It is cut out of the body's own
surface ("the trunk from the hip up, the arms down to 0.22" is a T-shirt) and lifted off the skin. Change the body
and the same garment is cut again, so it follows fat, muscle, breasts and height. Hems are clean lines across the
body's triangles. Each point of cloth takes its bone weights from the skin under it: clothes move with the same
skeleton and the same animations.

**Fit is the distance from the skin.**

| Fit | Off the skin | How it lies |
|---|---|---|
| `tight` | 4 mm | follows every curve |
| `regular` | 9 mm | bridges small hollows, hangs a little |
| `loose` | 20 mm | hangs straight from chest and seat |
| `oversized` | 32 mm | hangs wide |

`"ease": 0.015` sets the distance in metres instead. Each garment has a fit of its own, which a recipe can change.

| Garments | |
|---|---|
| underwear | `briefs`, `bra`, `bandeau`, `socks` |
| legs | `leggings`, `jeans`, `trousers`, `shorts` |
| tops | `tanktop`, `tshirt`, `turtleneck`, `pullover`, `jacket` (`open` above 0: worn open at the front) |
| small pieces | `gloves`, `belt`, `boots` (a sleeve over foot and shin), `armbands` and `panel` (they light up) |
| armour | `shoulderpads`, `kneepads`: stiff plates around a joint, bound to one bone, with a `size` |
| hard pieces | `speakers` (a loudspeaker below each knee), `headphones` (around the neck), `buckle` (on a belt): small rigid meshes, made and set on top of whatever is worn there, each following one bone |
| `cape` | not cut from the skin: a sheet pinned along the shoulders that hangs down the back over whatever is worn, with `length`, `width` and `flare` |

Every garment has its own numbers (`hem`, `sleeve`, `neck`, `rise`, `leg`, `height` ...), measured along the body:
on the trunk 0 is the hip joints and 1 the base of the neck (navel 0.26, under the bust 0.54); on an arm 0 is the
shoulder, 0.5 the elbow, 1 the wrist; on a leg 0 is the hip, 0.5 the knee, 1 the ankle. `node src/cli.mjs wardrobe`
prints all garments with their numbers and ranges.

**Fabrics** are materials: `cotton`, `jersey`, `knit`, `denim`, `satin`, `lace`, `leather`, `rubber`, `plastic`,
`metal`, `pearl`, `light`. A fabric is a roughness, a metal value, a surface (ribs of a knit, the diagonal of denim,
the grain of leather, the scales of pearl), how deeply it creases and, for `light`, a glow. `colour` tints it;
`emission` makes any cloth light up.

**All garments of a figure are painted on one sheet.** Cloth in games looks made, not coloured in, because the
light is painted into it: shade in the folds and under what is worn on top, a hem with its row of stitches, seams
where a tailor would sew them. BodyForge paints this for every outfit ([src/tailor.mjs](src/tailor.mjs)): one
picture for colour, one for relief (folds, ribs, stitches, studs as a normal map), one for roughness and metal, and
one for light where something glows. All garments share them and one material.

| A piece can say | |
|---|---|
| `edge` | how it ends: `raw`, `hem`, `rib`, `waistband`, `elastic`, `roll`, `trim`, `frame` |
| `seams` | which seams it has, each `plain`, `top` (a row of stitches), `double`, `piping`, `zip`, `buttons` or `lacing`: `[["outseam", "double"], "inseam"]` |
| `closure` | how a closed front is shut: `zip`, `buttons`, `lacing` |
| `folds`, `worn` | how much it creases (0 to 2), how far edges and fold crests are rubbed light (0 to 1) |
| `stitch`, `trim` | the colour of the thread; of rims, piping and the lit ring of a hard piece |
| `studs` | rows of metal studs along a band such as the belt (0 to 3) |
| `lights` | fields of small lights set into the cloth: `[{ "at": "chest", "pattern": "bars", "colour": "#39c5ff" }]`, at `chest`, `belly`, `back`, `upperarm`, `forearm`, `thigh`, `shin`; patterns `bars`, `dots`, `lines`, `solid` |

Every garment starts with a finish of its own (jeans: a waistband, doubled seams in a thread of another colour, a
fly; a pullover: ribbed cuffs and hem that pull it in, so it blouses over them), so a recipe says only what it
wants different. **[docs/outfits.md](docs/outfits.md) is the way from a reference picture to a recipe.**

**Layers.** What lies over what is decided by the kind of garment, not by the order in the list: underwear, tops
and trousers, pullover, jacket, belts and lit pieces, plates, cape. Skin that clothes cover is left out of the file,
and so is cloth under other cloth, so the triangles go to what is seen. After the mesh is thinned, each garment is
lifted back out of what it is worn over.

**MakeHuman clothes, shoes and hair** that are installed with MPFB can be worn as they are:
`{ "asset": "shoes04", "colour": "#141416" }` in `wear`, `"hair": "long01"` in `look`. They are fitted to the body
the way MakeHuman fits them, keep their own picture, and `colour` dyes it. `node src/cli.mjs wardrobe --assets` lists
what is installed, with licence and author. BodyForge uses assets under CC0 and CC-BY, warns that CC-BY must be
credited, and refuses anything else. Every build writes the credits: see [ATTRIBUTIONS.md](ATTRIBUTIONS.md).

**What it costs.** The triangle budget of the detail level is shared by body and clothes. A game draws a figure
once per material: the skin is one, all garments together are one, and every piece from the MakeHuman packs and
every hair model is one more. The sheet is as large as the picture size of the detail level, and smaller when a
small outfit is sharp on less. The example outfits measure 670 to 790 kB at the `game` level (the body alone:
459 kB); about 200 kB of that is the sheet of a full outfit.

**What clothes cannot do yet.**

* They are shells shaped by the body. Zips, buttons, laces, seams and pockets' stitches are painted, not modelled;
  an open jacket is the one open shape. No collars that stand, no skirts or dresses.
* Folds are painted relief. They do not change the outline, and they do not move when a joint bends.
* What is painted is as sharp as the sheet: on a full outfit at 1024 px a pixel is about 2 mm. Rows of small lights
  and laces are at that limit; they are drawn larger so they survive, and they blur when seen very close.
* The live view in the slider page shows shape, fit and colour of the clothes, not the painted sheet. Build to see it.
* Hard pieces do not know about hair: headphones can cut through long hair at the back of the neck.
* A belt's mesh is creased a few centimetres to each side of the front middle; studs there are pulled long.
* Nothing swings. A cape is bound to the trunk; cloth that moves is the game's work (extra bones or a cloth solver).
* `boots` have no sole; shoes with soles are MakeHuman assets. Shoulder plates sit on the collarbone, so a sleeve can
  show through when the arm is raised high.
* Thin layers on top of each other (a belt on trousers on a top) can still show small specks of the layer below at
  low detail. Clothes were tried at `small` and `game`, not at `tiny`.
* MakeHuman's suits were made for bodies near the average; on extreme bodies they stretch.

## Detail levels

Detail is decided at build time, so the game ships nothing it does not draw: no morph data, no second picture set.

| Level | Triangles | Picture | Bones | Bones per point | Measured file |
|---|---|---|---|---|---|
| `tiny` | 2,500 | 256 px | 19 | 2 | 114 kB |
| `small` | 5,000 | 512 px | 29 | 4 | 226 kB |
| `game` | 10,000 | 1024 px | 29 | 4 | 459 kB |
| `full` | 26,928 (the whole mesh) | 2048 px | 29 | 4 | 1,238 kB |

Or give your own: `"detail": { "triangles": 4000, "texture": 512, "bones": "tiny", "influences": 2 }`.

**Skeleton.** `game`: hips, spine, chest, neck, head, and per side (`l`, `r`) clav, arm, fore, roll (forearm twist),
hand, fing, tip (one chain for the four fingers), thumb, leg, shin, foot, toe. `tiny` leaves out roll, fing, tip,
thumb and toe: hands and feet move in one piece, so code that looks for those bones needs the `game` skeleton.
The body stands on the origin, y up, facing +z, arms held away from the body with nearly straight elbows.

## What a build writes

`<name>.glb`, `<name>.preview.png`, `<name>.report.json` (file size, triangles, points, bones and their names, the
joints in metres, what is worn with its triangles, the credits, warnings), `<name>.recipe.json` (the checked recipe
with every default filled in, to build the same body again) and `<name>.credits.txt` (author, licence and source of
every asset in the file). The `.glb` holds two WebP pictures for the body: the skin, and a small one with the shade
of the hollows in red and the roughness in green; plus the sheet of the garments (colour, relief, roughness with
metal, and light if something glows) and the own picture of each MakeHuman asset. The report's `sheet` says how
large the sheet is and how many pixels a metre of cloth gets. Hair is cut out along its strands (alpha mask, no blending).

## MCP: for a language model writing recipes

```json
{ "mcpServers": { "bodyforge": { "command": "node", "args": ["<repo>/apps/bodyforge/src/mcp.mjs"] } } }
```

(or use the studio's gateway, `mcp/server.mjs`, which includes it)

| Tool | What it does |
|---|---|
| `bodyforge_status` | Blender found? MPFB installed? Which skins, eyes, brows, clothes and hair exist; state of the builds |
| `bodyforge_sliders` | the catalogue: an overview with an example recipe, or the sliders of a group, a region or a search |
| `bodyforge_wardrobe` | clothes and hair: the garments with their numbers and ranges, fits, fabrics, the finish (edges, seams, stitches, lights, hard pieces), an example; with `installed` also the MakeHuman clothes, shoes and hair on this machine with licence and author |
| `bodyforge_lint` | checks a recipe without building: errors, warnings and hints, each with the field's path and a fix; the recipe with defaults filled in; the size it will have |
| `bodyforge_build` | starts a build and returns a job id; a recipe with errors is refused with its findings |
| `bodyforge_job` | queued, running, done (with the report) or failed (with the reason) |
| `bodyforge_preview` | the preview picture, to look at the result |

The lint is the part written for models. It names the nearest real slider for a misspelt one
(`"fat.bely"` → `did you mean "fat.belly"?`), says where a misplaced key belongs, gives every range, refuses ages
under 18, and warns about recipes that build but are probably not meant: breast sliders on a male body, a toned
stomach together with a belly, a plain slider and its detail slider adding up past the limit, many sliders at their
limit, triangle counts and picture sizes at which the face falls apart. For clothes it names the nearest garment, gives
each number's range, warns about two garments in one place, and checks the licence of every installed asset. `node src/cli.mjs lint recipe.json` prints
the same findings.

## Limits

* Hair is cropped hair painted on the scalp, none, or a MakeHuman hair model. Hair models are stiff: they follow the
  head and neck and do not swing.
* One finger chain per hand: no single fingers.
* No facial expressions and no left/right asymmetry yet (MakeHuman has shapes for both; see "Planned").
* Clothes have limits of their own: see "Clothes and hair".
* Breast sliders work on any body. MakeHuman does not scale them by the sex slider, so a male body with
  `breasts.size` away from 0.5 gets female breasts; the lint warns.
* The preview is a plain studio render; look at the `.glb` in your engine before judging skin tone.

## Planned

Nothing in this section is built yet.

### Clothes: what comes next

* **Measurements.** The report gains chest, waist, hip and inseam of the built body, from which a game can read a
  size label.
* **Sewn shapes.** Cloth that is cut as flat panels, sewn and dropped onto the body by a cloth solver: skirts,
  dresses, coats, collars, real folds in the outline. This is how the large games make loose clothes.
* **The sheet in the live view**, and painted shade of the clothes on the skin next to them.
* **More hard pieces** (soles, pauldrons, holsters, bags) and hard pieces of your own from a small description.
* **Hanging shapes that swing.** Capes and coat tails on bones of their own.
* **Your own garments.** A garment modelled in Blender, bound to the body with a script and stored the way MakeHuman
  stores clothes, so it refits like the built-in ones.

### More detailed faces, and faces that move

What the literature gives to build on:

* **FACS**, the Facial Action Coding System (Ekman and Friesen, 1978; revised 2002 with Hager), describes every
  visible facial movement as a set of action units (44 in the usual count). Nearly every face rig is organised
  along it.
* **Blendshapes.** Lewis, Anjyo, Rhee, Zhang, Pighin and Deng, "Practice and Theory of Blendshape Facial Models"
  (Eurographics 2014 state-of-the-art report) is the standard survey. Apple's ARKit list of 52 face shapes
  (`jawOpen`, `eyeBlinkLeft`, ...) has become the common exchange format between capture tools and engines.
* **Statistical face models**: Blanz and Vetter, "A Morphable Model for the Synthesis of 3D Faces" (SIGGRAPH 1999);
  the Basel Face Model (Paysan et al., 2009); FLAME (Li et al., SIGGRAPH Asia 2017). Their licences mostly rule
  out games: Basel and most FLAME releases are for non-commercial research. ICT-FaceKit's light model is MIT.
  They use their own meshes, so they are references here, not parts.
* **Speech**: visemes, mouth shapes per group of sounds (15 in Meta's widely used set); JALI (Edwards et al.,
  SIGGRAPH 2016) for jaw and lip control; audio-driven animation from Karras et al. (2017) and VOCA (Cudeiro et
  al., CVPR 2019).
* **Cost.** Epic's Rig Logic paper describes the usual production answer: joints plus blendshapes plus
  correctives, with fewer joints at lower detail.

What is already on disk: MPFB's `faceunits01` asset pack holds the 52 ARKit-named shapes for MakeHuman's mesh
(marked CC0 in the pack), and MPFB ships MakeHuman's older set of 34 expression units and 62 left/right asymmetry
shapes. No new data is needed.

1. **Expressions in the live view**: the 52 face units as sliders with a few presets (smile, blink, open jaw), to
   judge a face in motion. For looking only, not part of the recipe.
2. **A face level next to the detail level**, with measured sizes: `none` (today); `bones` (jaw, two eyes, lids:
   the cheapest face that can talk and blink); `visemes` (15 mouth shapes); `arkit` (all 52 shapes, stored for the
   head's points only).
3. **More identity**: the asymmetry sliders; teeth, tongue and lashes as geometry; a larger share of the picture
   for the head; brows as their own layer.
4. **Later**: wrinkle maps blended by expression.

### Motion

The body is a plain humanoid skeleton in a `.glb`, so animation tools that read `.glb` or FBX can animate it and
hand the motion back. Planned: an export variant with the bone names such tools expect, a check that says which
bones a tool will not find at the `tiny` level, and a tested walk-through with one such tool. Body motion and face
motion are separate jobs: the tools for one rarely do the other.

## Licences

BodyForge's own code is MIT. It contains **no MakeHuman data**: `src/targets.mjs` lists the names of MakeHuman's
shapes, nothing more, and everything else is read from your own MPFB install, by Blender when a build runs and by
the page server for the live view (which sends it to your own browser only).

* MPFB's code is GPL v3; you install it yourself. `blender/build_body.py` and `blender/probe.py` call its Python API
  from inside Blender.
* MakeHuman's base mesh, targets and core assets are CC0, and the MakeHuman project states that it claims no rights
  over what you export. See its [LICENSE](https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.md).
* Asset packs from other authors keep their own licences (some are CC BY and need a credit). A skin, eye colour,
  eyebrow set, piece of clothing or hair model you name in a recipe ends up in your model. BodyForge checks the
  licence of clothes and hair, and writes author, licence and source of everything it used into
  `<name>.credits.txt`. [ATTRIBUTIONS.md](ATTRIBUTIONS.md) says what comes from whom.

## Tests

`npm test`: the slider catalogue, the lint (clothes and licences included), the live view's shape maths and the MCP
server run offline; four tests need Blender with MPFB (a plain and a dressed build, the live view's mesh and
shapes, and every garment cut and fitted on two shaped bodies) and are skipped without it.
