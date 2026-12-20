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

## MCP servers

| App | Server | Mode |
|---|---|---|
| PixelWeave | `apps/pixelweave/mcp/server.mjs` | works on project files, no running app needed |
| PaletteKit | `apps/palettekit/src/mcp.mjs` | wraps extract / apply / render |
| WonderVFX | `apps/wondervfx/mcp/server.mjs` | talks to the running app ("Helper" switch) |
| SynthForge | `apps/synthforge/src/mcp/server.ts` (`npm run mcp` in that folder) | runs the synth core headless |

Register any of them in your MCP client as `{ "command": "node", "args": ["<path>"] }` (SynthForge: `npx tsx <path>`).

### One server for everything

`mcp/server.mjs` is a gateway: it starts the four servers above as child processes and merges their tools
(`pixelweave_*`, `palettekit_*`, `wondervfx_*`, `synthforge_*`), so one registration covers all apps:

```json
{ "mcpServers": { "gameassetstudio": { "command": "node", "args": ["<repo>/mcp/server.mjs"] } } }
```

An app that is not set up (e.g. `npm install` not run in `apps/synthforge`) is left out instead of breaking the rest;
`gameassetstudio_status` says which apps are connected and what is missing. `GAS_APPS=pixelweave,palettekit` limits the apps.
Test: `node --test test/gateway.test.mjs`. The SynthForge route is only checked for the "not installed" case so far.
