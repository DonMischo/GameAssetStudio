# Changelog

## Unreleased

* BodyForge (`apps/bodyforge`): tunable human bodies for games. A recipe of sliders (fat and muscle per body part, breasts,
  body shape, 119 face sliders) becomes one rigged `.glb` with its skin picture, at a detail level that sets triangles,
  bones and picture size (from about 110 kB). A local slider page, a command line, and MCP tools with a recipe lint
  written for language models. Builds run in Blender with the MPFB add-on. Adults only. Not yet a desktop tab.
  The page has a live 3D view that reshapes the body while a slider moves, computed in the browser.
* BodyForge 0.2: clothes and hair. 21 garments that are cut from the body's own surface, so each fits every body
  (T-shirt, pullover, jeans, leggings, lingerie, jacket, armour plates, a cape ...), with four fits from tight to
  oversized and eleven fabrics; MakeHuman's clothes, shoes and hair models from the installed asset packs. Skin under
  clothes is left out of the file, clothes share the triangle budget, and every build writes a credits file with
  author, licence and source of what it used (`ATTRIBUTIONS.md`). A clothes tab with live preview in the page, a
  `wardrobe` command and the MCP tool `bodyforge_wardrobe`.
* VoiceForge (`apps/voiceforge`): clone your own voices on your own PC. A local page to set up the engines, record or
  import, fine-tune and compare Qwen3-TTS, VoxCPM2 and Chatterbox; command line and status-only MCP. Not yet a desktop tab.
* Four new tools, as command line and MCP (not yet tabs in the desktop app), all in the MCP gateway:
  DreamWeave (batch art on a local ComfyUI), PlayProof (Godot screenshot and frame-time checks),
  FigureForge (sprite sheets from animated `.glb` figures) and BalanceBench (economy and rule simulation).
* The studio lets PixelWeave save the last strokes before the window closes.
* PaletteKit tab: a renamed strip keeps colouring the material it came from (before, Apply failed with "no strip for material"), and the preview shows the bottom colour at the bottom.
* `npm run electron`, `smoke` and `pack` rebuild an app whose sources are newer than its last build.

## 0.1.0

* GameAssetStudio desktop app (`apps/studio`): PixelWeave, PaletteKit, WonderVFX and SynthForge in one window, one tab each, with a shared theme picker and per-app icons.
* PixelWeave: game-engine export (Phaser, PixiJS, Godot 4, libGDX, Aseprite JSON) and a multi-project atlas packer.
* WonderVFX: bake an effect to a sprite sheet (app and MCP tool).
* One MCP gateway (`mcp/server.mjs`) that exposes the tools of all four apps.
* Security: SynthForge window hardening, test tooling updates.

Each app keeps its own changelog in its folder.
