# Changelog

## 0.3.0 (2026-12-21)

- MCP server (`palettekit-mcp`): extract a palette from a `.glb` and apply an edited palette from an AI assistant
- Part of the GameAssetStudio desktop app, which has a PaletteKit tab

## 0.2.0 (2026-12-16)

- `apply` replaces only the base colour. Glow, metalness, roughness, transparency, double-sidedness, other textures and material extensions are kept (before, everything became one matte material)
- A material with its own colour texture is left alone, unless `map` names it; so are primitives without a material
- The output can have more than one material: one for each different set of material settings
- Fixed: `extract` wrote a palette that `apply` rejected for models with unnamed or same-named materials
- New dependency: `@gltf-transform/extensions`
- README with pictures of a barrel and a chest mimic, and a note on sculta

## 0.1.0 (2026-12-16)

First version.

- `extract`: a palette with one flat strip per material of a model
- `apply`: replaces all materials with one palette material and writes the UVs
- `colourways`: one model per palette
- `png`: renders the palette image
- Flat and gradient strips, a `map` from material to strip
