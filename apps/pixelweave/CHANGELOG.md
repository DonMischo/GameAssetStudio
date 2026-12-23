# Changelog

## Unreleased

* Named anchors: besides the one anchor per frame, the hitbox tool sets up to 16 named points (`head`, `hand`, ...). They follow resizing, scaling and turning, and are exported to the PixelWeave, Godot, libGDX, Phaser and Aseprite data files. Projects without them keep their data as it is.
* Fixed: the Phaser export did not animate, because Phaser looks frames up by number. They are now called `0`, `1`, ... in that format; the Aseprite format keeps `<project>_<n>`.
* Fixed: changes made in the last second before going back to the library or closing the window were lost.
* The library imports project files: the exported `.ttpixel.json` and `.pixelweave` files.

## 0.1.0

First public version. Standalone successor of the Pixel-Studio module from Hauspokal.

* Pixel editor with layers, frames, tags, palettes (Lospec import), onion skin, selections, shapes, fills and symmetry.
* Tile maps, tile sets and sprite slicing; hitboxes, anchors and joints.
* Export: PNG, GIF, sprite sheet, Scratch costumes, project file.
* Game-engine export (Phaser, PixiJS, Godot 4, libGDX, Aseprite JSON) and a multi-project atlas packer with trim, padding, edge extrusion and power-of-two sizes; `pixelweave pack` on the command line.
* MCP server for AI assistants: create, draw, animate, render and export projects, and pack atlases.
* English and German UI, five themes (Weave, Classic, Cyberpunk, Fantasy, light EGE), desktop app (Electron) with local `.pixelweave` project files and autosave.
