# Contributing

Thanks for helping. PixelWeave is a pixel art, sprite animation and tile editor with an MCP server and a command line.

## Setup

```bash
npm install
npm run dev         # browser, http://localhost:5174
npm run typecheck
npm test            # drawing, import, export, atlas packing, MCP end-to-end, translations
```

Node 20 or newer (22 in CI). The same checks run in CI on Linux and Windows. Installing without the Electron binary:
`ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm install`.

## How the code is laid out

* `src/pixel` is the document model, drawing, import, export, engine formats and the atlas packer. It must stay free of
  browser APIs so the CLI and the MCP server use the same code (`npm run build:mcp` bundles it into `mcp/core.mjs`, which is committed).
* `src/ui` is the React UI, `src/shared` the storage and small UI helpers, `electron/` the desktop shell, `mcp/` the MCP
  server and the `pixelweave pack` command.

## Translations

German text in the source is the translation key: write UI text as `tr("Deutscher Text", args)`, then run
`node scripts/i18n-sync.mjs` to add new keys to `src/i18n/source.json` and add the English text to
`src/i18n/locales/en.json`. `npm test` fails if a string has no English entry or a `{0}` placeholder is lost.

## Pull requests

* Add or adjust a test when behaviour changes.
* Keep changes small and focused.
* By contributing you agree that your work is released under the MIT license of this project.

## Releases

Maintainers push a tag such as `v0.1.0`. The release workflow builds Windows, macOS and Linux apps and attaches them to a
draft GitHub release. Review the draft, then publish it.
