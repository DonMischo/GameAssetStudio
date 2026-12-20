# GameAssetStudio

Four small tools for making game assets, in one repo:

| App | What it does | Path |
|---|---|---|
| **PixelWeave** | pixel art, sprite animation, tiles | `apps/pixelweave` |
| **PaletteKit** | palette-strip texturing for `.glb` models (CLI) | `apps/palettekit` |
| **WonderVFX** | weave 2D / iso / 3D visual effects | `apps/wondervfx` |
| **SynthForge** | synthesize sound effects and music | `apps/synthforge` |

Each app keeps its own `package.json`, tests and (where it has one) MCP server. Histories of the original repos are preserved.
Run any app's script from the root with `npm run <script> -w apps/<name>`-style helpers below.

```
npm run app -- pixelweave dev
npm run app -- wondervfx test
```
