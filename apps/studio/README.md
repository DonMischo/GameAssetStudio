# GameAssetStudio (desktop app)

PixelWeave, PaletteKit, WonderVFX and SynthForge in one window.

| Tab | Shortcut | Notes |
|---|---|---|
| PixelWeave | Ctrl+1 | pixel art, sprite animation, engine atlases. Projects live in `%APPDATA%/PixelWeave/projects`, shared with the standalone app. |
| PaletteKit | Ctrl+2 | open a `.glb`, edit the colour strips, apply and save a new `.glb`. The original is never overwritten. |
| WonderVFX | Ctrl+3 | effects and sprite-sheet baking. The AI helper bridge uses `%APPDATA%/WonderVFX`, so its MCP script works as before. |
| SynthForge | Ctrl+4 | sound effects and music. |

Ctrl+Tab / Ctrl+Shift+Tab move between tabs. Tabs are created on first visit and stay alive, so switching never loses work.

The theme picker in the tab bar (Weave, Classic, Cyberpunk, Fantasy, EGE light) restyles the bar and every tab at once; the apps'
own theme pickers are hidden here. All apps share one `themes.css` (copies checked by `npm run test:themes` at the repo root).

## How it is built

* `src/main.cjs`: one `BrowserWindow` (the tab bar page) with one `WebContentsView` per app. Each view has its own custom
  scheme (`pixelweave://`, ...), storage partition, preload and permission list (only WonderVFX and SynthForge may write the
  clipboard). Pages never get Node access; IPC calls are accepted only from the view that owns them.
* `src/tabs.cjs`: the tab list, the per-app permissions and CSP, and the path guard for the custom schemes.
* `ui/shell`: the tab bar. `ui/palettekit`: the PaletteKit UI; its work (extract, apply, preview) runs in the main process.
* `scripts/sync.mjs` copies every app's built UI, preload and MCP script into `bundle/` (an app whose sources are newer than its build is rebuilt first); `scripts/build-main.mjs` bundles the
  main process (with PaletteKit's core, ws and gltf-transform) into `dist-main/main.cjs`.
* `src/smoke.cjs` is the headless self-test: per tab it probes the real app (project save/load, PaletteKit extract and apply
  on a model, a WonderVFX helper round trip including a sprite-sheet bake, a SynthForge sound render) and saves screenshots.

## Develop

```
npm install                 # here, plus npm install in apps/pixelweave, wondervfx and synthforge (or `npm run install:all` at the repo root)
npm run electron            # build and run
npm test                    # unit tests (tab list, path guard)
npm run smoke               # headless check of all four tabs
npm run smoke -- --packed   # the same against release/win-unpacked
npm run dist:win            # rebuilds the three web apps, then packages (unsigned)
```

## Known limits

* Each app keeps its own language selector (PaletteKit's tab is English only).
* PaletteKit has no 3D preview yet: it edits and previews the palette image, not the model.
* The MCP servers are separate scripts; the packaged app ships PixelWeave's and WonderVFX's. The combined gateway in `mcp/` is not
  packaged (SynthForge's server needs `tsx`, PaletteKit's needs `node_modules`).
* Installers are unsigned, so Windows SmartScreen asks for confirmation.
