# Sparkwright: design

> Weave your own visual effects in 2D, isometric and 3D. Made for curious kids (8–14), deep enough to keep going.

## The big ideas (what is actually new here)

1. **One scene, three worlds.** The scene is always 3D. *Flat*, *Iso* and *3D* are camera presets of a single
   dolly-zoom rig (FOV, distance, azimuth and elevation tween together), so flipping the view **morphs** the effect from a flat
   drawing into an isometric diorama into a full 3D scene. No project is ever "a 2D project".
2. **Time is a function.** An effect is a pure function of `(document, t)`: no simulation state, no frame-to-frame
   accumulation. Particles are closed-form (position = f(birth, seed, age)). This gives free scrubbing, looping, exact
   export, headless tests, and *time powers* no other kid tool has: **Echo** (every copy runs a little later: ghost trails
   from one slider), **Stop-motion**, **Back-and-forth**, **Time bender**.
3. **Every number climbs a ladder: slider → wave → formula → drawn curve.** Each numeric parameter has a ∿ button.
   Kids can *draw a curve with the mouse* and it becomes the movement. 🔍 **Reveal the math** fits the drawing with a few
   sine waves (DFT) and shows the formula, which they can promote to an editable expression. The bottom rung needs no
   reading; the top rung is real maths.
4. **Shapes from maths.** `Math shape`: `r = 0.6 + 0.4*sin(5*a)` makes a flower. Extension *packs* add shapes and powers
   made of formulas only.
5. **Spells are shareable data.** A *spell code* (`SPARK1.…`) is a compressed document. A saved **PNG carries its own spell**
   in a `tEXt` chunk: the thumbnail *is* the file; drop it on the window to get the effect back.
6. **An AI co-creator that can be undone.** An opt-in MCP server lets Claude (or any MCP client) discover the catalog, apply
   ops, **look at its own work via screenshots** and fix it. All of an AI's ops land as *one* undo step.

## Architecture

```
src/core        PURE TypeScript. No DOM, no three.js, no Electron.
  expr.ts       Pratt parser → JS closures. No eval, no Function. Friendly errors ("Did you mean sin?")
  anim.ts       Anim = number | wave | formula | curve; curve→formula (DFT)
  catalog.ts    shapes, spawn patterns, ParamSpec (single source of truth for UI/MCP/validation)
  powers.ts     time warps + movement + looks, one tiny pure function each; pack powers register here too
  filters.ts    screen lenses: metadata + GLSL strings
  engine.ts     evalLayer(layer, t) → instance buffers   (the heart)
  doc.ts        sanitizeDoc: anything (spell code, AI JSON, hacked file) → safe Doc with hard limits
  ops.ts        Store: ONE op API for UI, undo/redo, templates, MCP. batch() = atomic + one undo step
  spellcode.ts  deflate-raw + base64url;  png.ts: embed/extract spell in PNG
src/render      three.js: instanced layers, camera rig, filter passes (bloom + generic shader passes)
src/ui, app     DOM UI generated from ParamSpec; bridge.ts answers MCP requests
electron/       main (hardened window, bridge server), preload (contextBridge only)
mcp/server.mjs  zero-dependency stdio MCP server (Node 22+)
```

The model is `Stage → Layers → { Shape, Spawn pattern, Powers }`, plus stage-wide **Lenses** (filters).
A *spawn pattern* decides how many copies and where (one, ring, line, grid, ball, spiral, burst, stream); a *power* nudges a
copy (orbit, wiggle, bounce, ripple, grow, fade, colorize, formula…). Powers run top-to-bottom, so reordering changes the
result, which is a lesson in itself.

### Safety (it is a kids' app that loads shared files)

* Formulas are parsed, never evaluated as code; depth ≤ 40, length ≤ 400, results are always finite.
* Registries are prototype-less (a test caught `constructor` resolving as a variable).
* Every loaded document goes through `sanitizeDoc`: ≤ 24 layers, ≤ 3000 instances, clamped params, safe ids.
* Packs are data-only (formulas), no plugin code loading.
* Fills: a layer can be filled with a pattern, other shapes, or a picture. Patterns and shape tiles are baked on a canvas
  from the layer's own params. Pictures are **upload-only** (no remote URLs, ever): the browser decodes the file and it is
  re-encoded from scratch to a ≤ 256 px PNG/WebP/JPEG data URL (≤ 120 KB), so SVG, metadata and huge files never get in.
  On load, `sanitizeDoc` re-checks every picture (mime, magic bytes, size, ≤ 6 pictures, ≤ 600 KB total, safe ids).
  Pictures live in `doc.assets` and travel inside spell codes and PNG spells.
* MCP bridge: **off by default**, 127.0.0.1 only, random port, 192-bit per-session token in a user-only file,
  browser connections (anything with an `Origin`) refused, 30 s timeout, 8 MB cap. Visible "🤖 Helper connected" pill.
* Electron: `contextIsolation`, `sandbox`, no node integration, CSP, no navigation, denied permissions.

## How the guidance from the design review was folded in

| Review point | Decision |
| --- | --- |
| Determinism vs. stateful features | Closed-form particles; no stateful sim in v0.1. Live inputs (mic/mouse) will be *recorded tracks* stored in the doc. |
| "Always 3D" vs per-layer filters | v0.1: filters are stage-wide lenses (cheap on school GPUs); layers get a *look* (glow/flat/solid/cartoon/wire). Per-layer render targets are a roadmap item. |
| Expression cost | Compile to closures now; language is GLSL-compilable (floats only) for later. |
| Spell codes aren't short | Text code **and** PNG-with-spell. Hard caps on load. |
| MCP port in a kids' app | Off by default, token, loopback, Origin check, indicator, one undo step. |
| Defer | Plugin loader (packs are data), standalone HTML export, multiplayer, audio, webcam. |

## Roadmap (ranked by wow-per-effort)

1. **Ghost trails / time onion**: show the effect at `t-k` as fading ghosts; drag a ghost to edit. (Free given purity.)
2. **Math X-ray**: hold a key to overlay the live graph driving each motion on the stage; drag the graph to edit.
3. **Effects that eat effects**: a layer as the particle of another layer's emitter (depth ≤ 3).
4. **Beat spells**: audio → recorded beat/bass/treble tracks stored in the doc; glue any slider to a track.
5. **Remix DNA**: breed two spells, mutate dial with a 3×3 grid of variants.
6. **Quests**: gentle missions checked by inspecting the doc ("make the star orbit").
7. **Layer-as-compositing-unit** with per-layer filters and blend modes (cap ~8 layers, half-res while editing).
8. Webcam hand-as-emitter (recorded as a track; privacy review first).
9. Web build for Chromebooks/iPads (core is already DOM-free; Electron APIs sit behind `window.sparkwright`).
