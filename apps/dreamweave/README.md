# DreamWeave

Batch game-art generation on a local ComfyUI, with a pick sheet and finishing. You write a job list (name, prompt,
number of seeds), DreamWeave renders every image into a folder with a manifest, you pick the good ones in a small
local page or with the contact sheet, and it cuts them out and saves them under their item names.

- Talks to ComfyUI's HTTP API (default `http://127.0.0.1:8188`, or `DREAMWEAVE_COMFY_URL`). Nothing is downloaded, updated or restarted.
- Renders are resumable: rerunning only renders what is missing.
- Works with any checkpoint: the built-in preset asks ComfyUI which checkpoints it has. Your own API-format workflow
  (with `{{placeholders}}`) works for other model families.

## Quick start

```
cd apps/dreamweave
npm install
node src/cli.mjs info                                   # is ComfyUI up? which checkpoints and LoRAs?
node src/cli.mjs run jobs.json out/run1 --seeds 2       # render into out/run1
node src/cli.mjs pick out/run1                          # pick page on 127.0.0.1, Ctrl+C to stop
node src/cli.mjs sheet out/run1 --picked                # numbered contact sheet PNG
node src/cli.mjs finish out/run1 out/art                # picked images -> out/art/<name>.png
```

Example `jobs.json` (names and prompts are invented):

```json
{
  "items": [
    { "name": "moss_golem", "prompt": "a small golem made of moss, side view, game sprite" },
    { "name": "tower_gate", "prompt": "a tall stone gate tower, front view", "negative": "people", "seeds": 3 },
    { "name": "lamp_post", "prompt": "an old iron lamp post", "width": 768, "height": 1024 }
  ]
}
```

A plain array of the same items works too. Per item: `name` (letters, digits, `_`, `-`), `prompt`, optional `negative`,
`seeds` (default from `--seeds`, 1), `seed_start` (default: derived from the name, so reruns use the same seeds), `width`,
`height`, `steps`, `cfg`, and `finish` (options for the finishing step, see below).

Output of a run folder:

```
out/run1/
  moss_golem_0.png  tower_gate_0.png ...   the renders
  manifest.json                            prompt, seed, preset and status of every image
  picks.json                               pick / reject per image (written by the pick page and the MCP tools)
  contact-sheet-1.png                      after `sheet`
```

## Presets

Without `--preset` the built-in preset is used: a generic graph with checkpoint `auto` (the first one ComfyUI lists;
the choice is recorded in the manifest and reused on resume), 1024x1024, 25 steps, cfg 6, euler / normal.

A preset file:

```json
{
  "name": "invented-style",
  "checkpoint": "auto",
  "loras": [{ "name": "style_lora.safetensors", "strength": 0.8 }],
  "prompt_prefix": "pixel art",
  "prompt_suffix": "plain background",
  "negative": "text, watermark",
  "width": 1024, "height": 1024, "steps": 28, "cfg": 6, "sampler": "dpmpp_2m", "scheduler": "karras"
}
```

Workflows: export a graph with ComfyUI's "Save (API Format)" and point `workflow` at it. Placeholders:
`{{checkpoint}} {{prompt}} {{negative}} {{seed}} {{width}} {{height}} {{steps}} {{cfg}} {{sampler}} {{scheduler}}`.
A value that is exactly a placeholder keeps its type (`"seed": "{{seed}}"` becomes a number). UI-format files
(`nodes`/`links`) are refused with a hint.

```json
{ "name": "other-model", "workflow": "other_model_api.json", "checkpoint": "auto", "width": 1024, "height": 1024, "steps": 20, "cfg": 4 }
```

## Stale images

An image records the settings it was made with. If you change the prompt, preset or seed, the existing image is reported
as stale and left alone. `--refresh-stale` (or `refresh_stale` in MCP) re-renders those and clears their pick. A file
that the manifest does not know is never overwritten.

## Finishing

`finish` takes the picked images (or `--ids`) and writes `<name>.png`:

1. Cut-out: `flood` removes the paper colour connected to the border (colour estimated from the border pixels), with a
   soft edge (`--feather`). `ink` makes the paper transparent by how dark each pixel is, for paintings on paper. `auto`
   cuts only if the image has no transparency yet, so a workflow that already delivers alpha is left alone.
2. Trim to the visible part, with `--pad` pixels around.
3. Resize to `--width` / `--height` (aspect kept with `contain`, or `--fit stretch`). `smooth` averages premultiplied
   colour, `nearest` keeps hard pixel edges.

Existing files are refused unless `--overwrite`. Two chosen images with the same name are an error.

## MCP

Register `src/mcp.mjs` as a stdio server (`{ "command": "node", "args": ["<path>/src/mcp.mjs"] }`). Tools:

| Tool | What it does |
|---|---|
| `dreamweave_info` | ComfyUI reachable? checkpoints, LoRAs, samplers, queue |
| `dreamweave_run` | start a render in the background (`items` or `jobs`, `out`, optional `preset`) |
| `dreamweave_status` | progress of a run folder; `cancel: true` stops it |
| `dreamweave_pick` | set picks (`marks`) and/or open the local pick page (`page: true`) |
| `dreamweave_contact_sheet` | numbered PNG plus legend, paginated |
| `dreamweave_finish` | write the picked images under their names |

Paths in MCP arguments must be absolute.

## Safety of the local server

The pick page binds to `127.0.0.1` and rejects foreign `Host` and `Origin` headers. Images are served by manifest id only.
The ComfyUI client only submits its own prompts and, when cancelling, deletes only its own unstarted ones. It never
clears the queue or interrupts other jobs.

## Limits (v1)

- No silhouette inpainting, no placing a mask on a blank canvas, no WebP export.
- No automatic restart of ComfyUI, no model downloads, no node installs.
- One active render per folder; two processes must not render into the same folder at once.
- Seeds come from the item name plus the seed index, not from random numbers; a `{{seed}}`-less workflow renders the same image for every seed (a warning says so).
- The flood cut-out assumes the background connects to the image border. Textured paper needs a higher `--tolerance`.
- The contact sheet numbers images; it does not write the names into the picture.

## Tests

```
npm test
```

The tests use a fake ComfyUI server, so no GPU is needed.
