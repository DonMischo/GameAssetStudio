# BodyForge

Tunable human bodies for games. A recipe of sliders (how much fat and muscle and where, breasts, body shape, a
detailed face) becomes **one rigged `.glb`**: one mesh, one skeleton, one skin picture, at a detail level you choose.
The smallest level is about 110 kB.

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
underwear, ethnicity). Save recipe / Load recipe keep a person as a small JSON file.

**The live view** reshapes the body while you drag a slider, as a character editor in a game does. The page reads
MakeHuman's mesh and shape files from your MPFB install and adds them up itself (WebGL 2, no Blender involved); the
points land where Blender puts them, to within a hundredth of a millimetre. Drag to turn, wheel to zoom,
double-click to reset; the Face button, or the face tab, moves the camera to the head. It is a sketch: the full
mesh with the skin's own picture, with underwear, cropped hair and eyes drawn by the shader. Brows, the shading of
the hollows and your detail level only come with a build.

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
`browColour`, `hair` (`cropped` or `none`), `hairColour`, `underwear` (`auto`, `none`, `briefs`, `briefs+top`),
`underwearColour`. Colours are `"#rrggbb"`.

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
joints in metres, warnings) and `<name>.recipe.json` (the checked recipe with every default filled in, to build the
same body again). The `.glb` holds two WebP pictures: the skin, and a small one with the shade of the hollows in red
and the roughness in green.

## MCP: for a language model writing recipes

```json
{ "mcpServers": { "bodyforge": { "command": "node", "args": ["<repo>/apps/bodyforge/src/mcp.mjs"] } } }
```

(or use the studio's gateway, `mcp/server.mjs`, which includes it)

| Tool | What it does |
|---|---|
| `bodyforge_status` | Blender found? MPFB installed? Which skins, eyes and brows exist; state of the builds |
| `bodyforge_sliders` | the catalogue: an overview with an example recipe, or the sliders of a group, a region or a search |
| `bodyforge_lint` | checks a recipe without building: errors, warnings and hints, each with the field's path and a fix; the recipe with defaults filled in; the size it will have |
| `bodyforge_build` | starts a build and returns a job id; a recipe with errors is refused with its findings |
| `bodyforge_job` | queued, running, done (with the report) or failed (with the reason) |
| `bodyforge_preview` | the preview picture, to look at the result |

The lint is the part written for models. It names the nearest real slider for a misspelt one
(`"fat.bely"` → `did you mean "fat.belly"?`), says where a misplaced key belongs, gives every range, refuses ages
under 18, and warns about recipes that build but are probably not meant: breast sliders on a male body, a toned
stomach together with a belly, a plain slider and its detail slider adding up past the limit, many sliders at their
limit, triangle counts and picture sizes at which the face falls apart. `node src/cli.mjs lint recipe.json` prints
the same findings.

## Limits

* Hair is cropped hair painted on the scalp, or none. Longer hair is a model of its own on the head bone.
* One finger chain per hand: no single fingers.
* No facial expressions and no left/right asymmetry yet (MakeHuman has shapes for both; see "Planned").
* Clothes are not part of BodyForge yet: the body comes in painted underwear (see "Planned").
* Breast sliders work on any body. MakeHuman does not scale them by the sex slider, so a male body with
  `breasts.size` away from 0.5 gets female breasts; the lint warns.
* The body keeps separate toes. Shoes that are grown from the body's surface need a closed foot to grow on.
* The preview is a plain studio render; look at the `.glb` in your engine before judging skin tone.

## Planned

Nothing in this section is built yet.

### Clothes that fit themselves

Clothing built around these bodies, in whatever size the body has: one garment, every body.

* **How a garment knows its size.** Every body BodyForge makes is the same mesh with its points moved. A garment
  is stored relative to that mesh: each of its points as weights on three body points plus a distance from the
  skin. Reshape the body and the garment is worked out again from the same numbers: it follows fat, muscle,
  breasts and height without being made in sizes. MakeHuman's clothes format (`.mhclo`) stores garments this way,
  so existing MakeHuman clothes can be read, and the live view can dress the body with the maths it already has.
* **Fit, not size.** Per garment: ease (tight to loose), length, and layer (what goes over what). The report gains
  the body's measurements (chest, waist, hip, inseam), from which a size label can be read off if a game wants one.
* **Less to draw.** Skin that a garment covers is left out of the export, which stops skin poking through and
  saves triangles. A garment takes its bone weights from the body points it hangs on, so it moves with the same
  skeleton and the same animations. Detail levels apply to clothes as to the body.
* **Where garments come from.** Three sources, in this order: read `.mhclo` clothes from MakeHuman asset packs
  (each item has its own licence, which the lint will show); a builder in the page that grows a garment from the
  body's surface (mark a region, set thickness and ease, close the hems); garments modelled in Blender and bound
  with a script.
* **In a recipe:** `"wear": [{ "item": "shirt", "ease": 0.2, "colour": "#445566" }]`, checked by the lint (unknown
  item, two items in one layer, a garment that needs a body part another one hides).

Order of work: read and refit `.mhclo` with a test against MPFB's own fit; draw garments in the live view; export
them with weights and hide the covered skin; the builder; the measurements.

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
* Asset packs from other authors keep their own licences (some are CC BY and need a credit). A skin, eye colour or
  eyebrow set you name in a recipe ends up painted into your model: check the licence of the pack it came from.

## Tests

`npm test`: the slider catalogue, the lint, the live view's shape maths and the MCP server run offline; two tests
need Blender with MPFB (a real build, and the live view's mesh and shapes) and are skipped without it.
