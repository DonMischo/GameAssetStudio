# PixelWeave

Pixel art, sprite animation and tile editor. Draw sprites, characters and tiles pixel by pixel, animate with layers,
onion skin and tags, check tile seams, and export PNG, GIF and sprite sheets. Desktop app (Electron) with a built-in
MCP server so an AI can draw with you.

Formerly the *Pixel-Studio* module of Hauspokal; now a standalone app and part of the GameAssetStudio family together
with [PaletteKit](https://github.com/DonMischo/palettekit), [WonderVFX](https://github.com/DonMischo/wondervfx) and [SynthForge](https://github.com/DonMischo/synthforge).

## Run

```
npm install
npm run dev        # browser, http://localhost:5174
npm run electron   # desktop app
npm test           # 250+ tests (drawing, import, export, animation, MCP end-to-end)
npm run dist:win   # installer + portable
```

Projects are plain `.pixelweave` JSON files in `<userData>/projects` (browser: localStorage) and autosave.

## Game-engine export and atlas packing

File → Export → **Game engine** (or tick several projects in the library and press *Pack atlas*) writes a ZIP with one atlas PNG
and the data file for your engine. Every tag becomes an animation; frames are trimmed, identical frames share pixels, and
spacing + edge extrusion prevent texture bleeding (optional power-of-two size).

| Format | Files | Notes |
|---|---|---|
| Phaser 3 / Aseprite JSON | `.png` + `.json` | frame tags, durations, slices for hitboxes and anchors |
| PixiJS | `.png` + `.json` | `animations`, per-frame anchors |
| Godot 4 | `.png` + `.tres` (+ `.meta.json`) | `SpriteFrames` with one animation per tag, trims as `margin` |
| libGDX | `.png` + `.atlas` (+ `.meta.json`) | regions indexed per animation |
| PixelWeave JSON | `.png` + `.json` | everything incl. durations, anchors, hitboxes |

**Named anchors** (hitbox tool, *＋ Name*) mark where a game attaches something: a head, a weapon, wings. They are written per frame as
`"anchors": { "head": [16, 8] }` in the PixelWeave JSON and the Godot / libGDX `.meta.json`, and as slices named `<project>_anchor_head`
in the Phaser / Aseprite JSON. The PixiJS file has only the unnamed anchor.

Not included yet: Unity (`.meta` slicing can't be verified without Unity — import the Aseprite JSON or the PNG for now).

From the command line (no app needed): `node mcp/cli.mjs pack godot out/ hero.pixelweave enemy.pixelweave --name pack --pot`
(`node mcp/cli.mjs formats` lists the formats).

## AI helper (MCP)

```json
{ "mcpServers": { "pixelweave": { "command": "node", "args": ["C:/path/to/PixelWeave/resources/mcp/server.mjs"] } } }
```

From a source checkout the path is `mcp/server.mjs` (run `npm run build:mcp` once). Tools: `list_projects`, `create_project`,
`get_project`, `set_pixels`, `fill_rect`, `draw_line`, `add_frame`, `add_layer`, `add_tag`, `render` (returns a PNG so the AI can
look at its work), `export` (png / gif / sheet), `export_atlas` (engine atlas, see above), `delete_project`. Close a project in the editor before an AI edits it.

## Notes

* UI language: English or German (selector in the library header; follows the browser language by default). Strings live in code as German `tr("…")` keys, English is `src/i18n/locales/en.json`; `npm test` checks that every string is translated.
* Dropped from the Hauspokal version: accounts, teacher template sharing and classroom challenges.
* Themes (selector in the library header, remembered per browser): **Weave** (default, matches WonderVFX/SynthForge),
  **Classic** (the old neutral-dark/yellow Pixel-Studio look) and, also from Hauspokal, **Cyberpunk**, **Fantasy** and the
  light **EGE** theme. The colours live in `src/themes.css`, shared unchanged by all GameAssetStudio apps; a new theme needs a block
  there (in every app's copy) and an entry in `src/shared/thema.ts`.

## Credits

The built-in palettes come from the [Lospec palette list](https://lospec.com/palette-list) and remain the work of their
authors, who are named in the palette picker. Thanks to everyone who shares palettes there.

## Contributing, license, support

Issues and pull requests are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
PixelWeave is released under the [MIT license](LICENSE). What you draw is yours, commercially too. Releases are built by
GitHub Actions when a `v*` tag is pushed and appear as a draft release for review ([CHANGELOG.md](CHANGELOG.md)).
If PixelWeave is useful to you, you can support its development on [Ko-fi](https://ko-fi.com/DonMischo).
