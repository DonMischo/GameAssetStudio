# palettekit

[![test](https://github.com/DonMischo/palettekit/actions/workflows/test.yml/badge.svg)](https://github.com/DonMischo/palettekit/actions/workflows/test.yml)
[![licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-support-ff5e5b.svg)](https://ko-fi.com/DonMischo)

Palette-strip texturing for `.glb` models. It paints a model from a small palette image that is embedded in the file: each material gets a flat colour or a gradient, and the UVs are moved onto its strip. It works on models without UVs, and one model can have any number of colourways.

![A barrel mimic three times: in its original colours, with a moss palette and with an ice palette](docs/colourways.png)

*The original (left) and the same model with a moss and an ice palette.*

![A chest mimic three times: in its original colours, in purple with gold fittings, and with a teal to green gradient](docs/colourways-chest.png)

*A chest mimic: the original, a royal palette that uses `map` to paint the iron with the gold strip, and a toxic palette with left to right gradients (`"axis": "x"`).*

The chest row comes from one model and three small JSON files:

```
node src/cli.mjs colourways fixtures/mimik.glb out/chest fixtures/mimik.palette.json fixtures/mimik.royal.palette.json fixtures/mimik.toxic.palette.json
```

## sculta

The models in `fixtures/` were made with [sculta](https://github.com/wrong-nebula/sculta) (`sculta-3d` on npm, GPL-3.0-or-later). sculta models have no UVs, and their material names become the strip names, so `extract` gives you an editable palette right away.

palettekit is a separate project: it only reads and writes `.glb` files, contains no sculta code and works with any `.glb`.

## Install

Needs Node 20 or newer.

```
git clone https://github.com/DonMischo/palettekit
cd palettekit
npm install
```

## Use

```
node src/cli.mjs extract <in.glb> [palette.json]                  # palette with the model's own colours
node src/cli.mjs apply <in.glb> <palette.json> <out.glb>          # move UVs, embed the palette image
node src/cli.mjs colourways <in.glb> <outdir> <a.json> [b.json]   # one .glb per palette
node src/cli.mjs png <palette.json> <out.png>                     # render the palette image
```

Start with `extract`, change colours in the JSON, then `apply`.

## Palette file

```json
{
  "strips": [
    { "name": "wood", "color": "#7a5230" },
    { "name": "moss", "gradient": ["#2f4a35", "#8fae5a"], "axis": "y" }
  ],
  "map": { "crate_wood": "wood" }
}
```

A primitive uses the strip named like its material, unless `map` names another one. A gradient follows the vertex position along `axis` (default `y`, up) within the primitive's bounds: the first colour is at the low end. A material without a strip is an error.

A material without a name is called `material_<index>`. If two materials share a name but not a colour, the second one is `<name>_2`; without a `<name>_2` strip it uses `<name>`. `extract` writes these names for you.

The moss palette from the picture, as `png` renders it (enlarged):

![Seven palette strips, one of them a gradient from dark brown to green](docs/palette-moos.png)

## What changes and what stays

Only the base colour is replaced.

- **Kept:** glow (emissive colour and strength), metalness, roughness, transparency (alpha, alpha mode), double-sidedness, normal, occlusion, emissive and metallic-roughness textures, and glTF material extensions.
- **Merged:** materials that differ only in colour become one material, so a plain low-poly model ends up with exactly one.
- **Left alone:** a material with its own colour texture, unless `map` names it, and primitives without a material.
- **Extra UV set:** if a material has another texture, the palette UVs go into the next free set (`TEXCOORD_1`), so that texture stays in place.

Limits: a palette does not recolour glow, so a glowing material glows in its old colour. Vertex colours still multiply with the palette. Material variants are not repainted. Draco or meshopt compressed files are not supported.

## Test

```
npm test
```

The pictures are rendered with Blender:

```
blender -b -P docs/render.py -- <out.png> <a.glb> [b.glb ...]
```

## Support

If this saves you time, you can [buy me a coffee on Ko-fi](https://ko-fi.com/DonMischo).

## Licence

[MIT](LICENSE)

## MCP server

`node src/mcp.mjs` (or the `palettekit-mcp` bin) exposes `palettekit_extract`, `palettekit_apply` and `palettekit_render_png`
to any MCP client: `{ "mcpServers": { "palettekit": { "command": "node", "args": ["<path>/src/mcp.mjs"] } } }`.
Paths must be absolute and existing files are not overwritten unless `overwrite: true`.
