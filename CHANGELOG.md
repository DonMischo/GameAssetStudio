# Changelog

## Unreleased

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
