# PixelWeave

Pixel art, sprite animation and tile editor. Draw sprites, characters and tiles pixel by pixel, animate with layers,
onion skin and tags, check tile seams, and export PNG, GIF and sprite sheets. Desktop app (Electron) with a built-in
MCP server so an AI can draw with you.

Formerly the *Pixel-Studio* module of Hauspokal; now a standalone app and part of
[GameAssetStudio](../GameAssetStudio) together with PaletteKit, WonderVFX and SynthForge.

## Run

```
npm install
npm run dev        # browser, http://localhost:5174
npm run electron   # desktop app
npm test           # 250+ tests (drawing, import, export, animation, MCP end-to-end)
npm run dist:win   # installer + portable
```

Projects are plain `.pixelweave` JSON files in `<userData>/projects` (browser: localStorage) and autosave.

## AI helper (MCP)

```json
{ "mcpServers": { "pixelweave": { "command": "node", "args": ["C:/path/to/PixelWeave/resources/mcp/server.mjs"] } } }
```

From a source checkout the path is `mcp/server.mjs` (run `npm run build:mcp` once). Tools: `list_projects`, `create_project`,
`get_project`, `set_pixels`, `fill_rect`, `draw_line`, `add_frame`, `add_layer`, `add_tag`, `render` (returns a PNG so the AI can
look at its work), `export` (png / gif / sheet), `delete_project`. Close a project in the editor before an AI edits it.

## Notes

* UI language: English or German (selector in the library header; follows the browser language by default). Strings live in code as German `tr("…")` keys, English is `src/i18n/locales/en.json`; `npm test` checks that every string is translated.
* Dropped from the Hauspokal version: accounts, teacher template sharing and classroom challenges.
* Theme: `data-theme="weave"` (default, matches WonderVFX/SynthForge) or `"classic"` (the old neutral-dark/yellow look).

MIT
