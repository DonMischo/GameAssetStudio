# FigureForge

Turns a rigged, animated 3D figure (`.glb`) into game-ready sprite sheets: one sheet per animation, one row per
direction, one column per frame. Each sheet comes with a PixelWeave JSON, and every bake gets a preview picture and a
manifest. Blender renders the frames headless; Node assembles the sheets, applies the optional pixel-art steps and
writes the files.

```
node src/cli.mjs bake figure.glb --out sheets --directions 8 --presets side,isometric --size 128
```

Needs Node 20+ and Blender (tested with **Blender 5.3**). Blender is found with `--blender <path>`, the `BLENDER`
environment variable, `PATH`, or the usual install folders (`Program Files\Blender Foundation\Blender X.Y`,
`/Applications/Blender.app`, `/usr/bin/blender`).

## Quick start

```
cd apps/figureforge
npm install                       # pngjs only
node src/cli.mjs status           # is Blender found, which version
node src/cli.mjs inspect figure.glb       # bones and clips (no Blender needed)
node src/cli.mjs bake figure.glb --out sheets
node src/cli.mjs presets
npm test                          # offline; the Blender test is skipped when Blender is missing
```

## One complete example, with an invented figure

`blender/make_test_figure.py` builds two small figures from nothing (no project assets):

```
blender -b --factory-startup --python blender/make_test_figure.py -- ./test-figure
```

It writes `test_figure.glb` (8 bones, clips `idle` and `walk`; a red left arm, a blue right arm, a backpack behind
and a nose in front), `library.glb` (the same body with other bone names, 20 % taller, clips `wave` and `dance`) and
`library.map.json`. Then:

```
node src/cli.mjs bake ./test-figure/test_figure.glb --out ./sheets \
  --library ./test-figure/library.glb --map ./test-figure/library.map.json \
  --directions 8 --presets side,isometric --size 96 --samples 16
```

Result (about 25 s on the test machine):

```
sheets/
  side/idle.png  side/idle.json  side/walk.png  side/walk.json  side/wave.png  side/dance.png ...
  isometric/...
  preview.png       every animation of the first preset, stacked
  manifest.json     frame size, fps, directions, presets with anchors, mapping report, palette
```

`side/walk.png` is 768 x 768 px: eight rows (`S, SE, E, NE, N, NW, W, SW`), eight frames each. `walk.json` says
`walk_S`, `walk_SE`, ... as tags, one per row, with the frame durations (83 ms at 12 fps) and the anchor (where the
figure stands, in frame pixels).

## Commands and options

`node src/cli.mjs bake <figure.glb> --out <folder> [options]`

| Option | Default | What it does |
|---|---|---|
| `--library <glb>` / `--map <json>` | none | Shared animations: each library needs a map after it (pairs in order). |
| `--anims a,b` | all | Clips to bake. Library clips may be named `wave` or `library 1:wave`. |
| `--directions <n>` | 8 | Directions around the figure, 1 to 16. Names: 4 and 8 use compass names, others `d22_5`. |
| `--presets a,b` | side | `side` (elevation 0), `three-quarter` (30), `top-down` (89), `isometric` (35.264 and 45 degrees around). |
| `--size 128` or `128x96` | 128 | Frame size in pixels. |
| `--fps <n>` | 12 | Sampling rate of the clips; the JSON durations are `1000 / fps` ms. |
| `--supersample <n>` | 2 | Render n times larger, then average down (smooth edges). Use 4 for crisp pixel art. |
| `--pixel-art` | off | Alpha becomes fully opaque or fully transparent. |
| `--colors <n>` | 0 | One palette of at most n colours for the whole figure, all frames and presets (median cut). |
| `--samples <n>` | 32 | Cycles samples per frame. |
| `--turn <deg>` | 0 | Turns the figure first, if its front is not +Z. |
| `--blender <path>` | | Blender executable. |
| `--overwrite` | off | Write into a folder that already has files (no folder is deleted). |
| `--keep-frames` | off | Keep the raw Blender frames and print their folder. |

MCP tools (`node src/mcp.mjs`, all paths absolute): `figureforge_status`, `figureforge_inspect`,
`figureforge_bake` (starts a bake and returns a job id), `figureforge_job` (state and result),
`figureforge_preview` (the preview picture as image content).

```json
{ "mcpServers": { "figureforge": { "command": "node", "args": ["<repo>/apps/figureforge/src/mcp.mjs"] } } }
```

## Inputs

* A `.glb` (glTF 2.0) with one armature (its joints are the bones) and its clips as glTF animations.
* The figure should face +Z (glTF forward, which is -Y in Blender). Otherwise use `--turn`.
* Direction 0 (`S`) is the figure facing the camera; `E` is the figure facing the right of the picture. Positive
  degrees turn the figure counter-clockwise seen from above.

### Mapping file (shared animations)

```json
{ "root": "pelvis", "bones": { "pelvis": "hips", "chest": "spine", "arm_up_L": "upper_arm_L" } }
```

`bones` maps library bones to figure bones. `root` is the library's root bone (optional; the first mapped bone without
a parent is used). `figureforge inspect` lists the bone names of both files. The bake stops with a clear message when
a name is not in its file. The manifest lists the library bones that were not mapped and the figure bones that
received no animation.

## Output format

* `<preset>/<clip>.png`: rows are directions, columns frames; transparent background; `frame` size from the options.
* `<preset>/<clip>.json`: the PixelWeave JSON export (`image`, `size`, `frames` with `x y w h offsetX offsetY sourceW
  sourceH trimmed duration anchor`, `animations` with one tag per direction named `<clip>_<dir>`, `note`). Load it
  like any PixelWeave export. The frame `anchor` is the figure's ground point (the world origin) in frame pixels.
* `preview.png`, `manifest.json` (format `figureforge/1`: directions, presets, anchors, palette, mapping report).

Framing is one size for the whole bake per preset: it covers every frame of every clip and every direction, so the
figure does not jump inside a clip. A figure that raises its arm high therefore looks smaller in idle frames.

## How it works

1. Node reads the `.glb` JSON (skeleton, clips, durations) and checks the mapping, the options and the output folder.
2. Node writes a job file and runs `blender -b --factory-startup --python-exit-code 1 --python blender/render_figure.py
   -- job.json` (arguments as an array, no shell).
3. The Blender script imports the figure and the libraries. A shared clip is sampled at `fps`: each mapped bone's
   rotation relative to its rest pose is taken in world space and applied to the figure's rest pose of the same bone,
   and the root moves with the library root, scaled by the ratio of the two root heights. Own clips play as the figure's
   actions. It then renders every frame with an orthographic camera and transparent film, and writes a manifest.
4. Node reads the frames, averages them down, applies the pixel-art and palette steps, assembles the sheets and writes
   the JSON, the preview and the manifest. The temporary frames are deleted unless `--keep-frames` is given.

## Limits (what v1 does not do)

* **Proportions.** Shared clips keep the figure's own bone lengths. Only the root's movement is scaled. A limb that is
  longer or shorter than in the library keeps its direction, so feet can float or sink and hands can miss objects. There
  is no IK and no foot locking. Use a library whose body is close to the figure's, or retarget the rig first.
* **Unmapped bones.** A library bone without a mapping is ignored. A figure bone without one stays in its rest pose
  (for a shared clip). Bones other than the root do not translate.
* **Rest poses.** Rotations are transferred relative to each rig's own rest pose, so bone roll may differ. A rest pose
  that is very different (a T-pose against an A-pose) gives the right direction but not a faithful pose.
* **One armature** per file (the first one is used). No morph targets, no materials-based colour changes.
* **Lighting** is one fixed sun and a flat world light: the figure turns under the same light, as in a game.
* **Pixel art** is a box downscale plus alpha threshold and palette limit, not an edge-aware pixel-art filter. There is
  no outline or dithering.
* **Speed.** Cycles on the CPU. Measured: the test figure, 8 directions, 4 clips (two shared), 2 presets, 48 px frames
  at 8 samples (512 frames) took 2.5 minutes; each frame costs about a quarter second on that machine. Use fewer
  directions, presets or samples for previews.
* Tested with Blender 5.3 on Windows only. The script uses the Blender 4.4+ action slots (guarded where a field may be
  missing); other versions are untested.

## Not in v1: auto-rigging and generated meshes

Rigging a raw mesh and generating a mesh from a concept picture are separate steps. They would sit before this tool:
produce a rigged, animated `.glb`, then bake it. One candidate for the first step is
guessing A-pose joints from the mesh's point cloud; its output would need the same bone names and a glTF export.

## Files

| Path | What it is |
|---|---|
| `src/cli.mjs` | command line |
| `src/mcp.mjs` | MCP server (stdio, JSON-RPC, same handshake as PaletteKit) |
| `src/bake.mjs` | the bake: checks, Blender run, sheets, JSON, preview, manifest |
| `src/options.mjs` | option parsing, presets, direction names |
| `src/glb.mjs` | reads the glTF JSON (skeleton, clips) and checks mappings |
| `src/blender.mjs` | finds Blender and runs it |
| `src/image.mjs`, `src/sheet.mjs` | pixels: PNG, box downscale, alpha, palette; sheet and JSON |
| `blender/render_figure.py` | the Blender job: import, retarget, frame, render |
| `blender/make_test_figure.py` | invented test figure and library |
| `test/` | `node --test` (no Blender needed) and the Blender integration test (skipped without Blender) |
