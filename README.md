# GameAssetStudio

Small tools for making game assets and checking games, in one repo, plus a desktop app that puts the four asset editors in a single window with tabs:

| App | What it does | Path |
|---|---|---|
| **PixelWeave** | pixel art, sprite animation, tiles | `apps/pixelweave` |
| **PaletteKit** | palette-strip texturing for `.glb` models (CLI) | `apps/palettekit` |
| **WonderVFX** | weave 2D / iso / 3D visual effects | `apps/wondervfx` |
| **SynthForge** | synthesize sound effects and music | `apps/synthforge` |
| **GameAssetStudio** | the desktop app: the four above in one window, one tab each | `apps/studio` |
| **DreamWeave** | batch art generation on a local ComfyUI, with a pick sheet and cut-out (CLI, MCP) | `apps/dreamweave` |
| **PlayProof** | screenshots, frame times and before/after comparison for Godot 4 games (CLI, MCP) | `apps/playproof` |
| **FigureForge** | sprite sheets from animated `.glb` figures through Blender (CLI, MCP) | `apps/figureforge` |
| **BalanceBench** | simulate a game economy or rule set and check design targets (CLI, MCP) | `apps/balancebench` |
| **BodyForge** | tunable human bodies: fat, muscle, body features and face as sliders, exported as one small rigged `.glb` at a chosen detail level, through Blender and MPFB (local page, CLI, MCP) | `apps/bodyforge` |
| **VoiceForge** | clone your own voices locally: record, fine-tune, compare (local page, CLI, MCP; Windows + NVIDIA) | `apps/voiceforge` |

Each app keeps its own `package.json`, tests and (where it has one) MCP server. Histories of the original repos are preserved.
Run any app's script from the root with `npm run <script> -w apps/<name>`-style helpers below.

```
npm run app -- pixelweave dev
npm run app -- wondervfx test
```

## The desktop app (`apps/studio`)

An Electron window with a tab bar (Ctrl+1 to 4, Ctrl+Tab). Every tool runs in its own isolated view with its own storage and
permissions, so the apps stay exactly as they are standalone; PaletteKit gets a small editor UI for the first time.
Projects, the WonderVFX helper bridge and the MCP scripts use the same folders as the standalone apps.

```
cd apps/studio && npm install
npm run electron      # build and start
npm run smoke         # headless: visits every tab and checks the real apps work
npm run dist:win      # installer + portable exe in apps/studio/release
```

Each app's own `npm install` is needed once (`npm run install:all` at the root). Details: [apps/studio/README.md](apps/studio/README.md).

## MCP servers

| App | Server | Mode |
|---|---|---|
| PixelWeave | `apps/pixelweave/mcp/server.mjs` | works on project files, no running app needed |
| PaletteKit | `apps/palettekit/src/mcp.mjs` | wraps extract / apply / render |
| WonderVFX | `apps/wondervfx/mcp/server.mjs` | talks to the running app ("Helper" switch) |
| SynthForge | `apps/synthforge/src/mcp/server.ts` (`npm run mcp` in that folder) | runs the synth core headless |
| DreamWeave | `apps/dreamweave/src/mcp.mjs` | needs a running ComfyUI to generate |
| PlayProof | `apps/playproof/src/mcp.mjs` | needs Godot 4 (`GODOT` or PATH) |
| FigureForge | `apps/figureforge/src/mcp.mjs` | needs Blender (`BLENDER`, PATH or a standard install) |
| BalanceBench | `apps/balancebench/src/mcp.mjs` | runs on Node alone |
| BodyForge | `apps/bodyforge/src/mcp.mjs` | sliders and recipe lint on Node alone; a build needs Blender with the MPFB add-on |
| VoiceForge | `apps/voiceforge/src/mcp.mjs` | status only, runs on Node alone |

Register any of them in your MCP client as `{ "command": "node", "args": ["<path>"] }` (SynthForge: `npx tsx <path>`).

### One server for everything

`mcp/server.mjs` is a gateway: it starts the servers above as child processes and merges their tools
(`pixelweave_*`, `palettekit_*`, `wondervfx_*`, `synthforge_*`, `dreamweave_*`, `playproof_*`, `figureforge_*`,
`balancebench_*`, `bodyforge_*`, `voiceforge_*`), so one registration covers all apps:

```json
{ "mcpServers": { "gameassetstudio": { "command": "node", "args": ["<repo>/mcp/server.mjs"] } } }
```

An app that is not set up (e.g. `npm install` not run in `apps/synthforge`) is left out instead of breaking the rest;
`gameassetstudio_status` says which apps are connected and what is missing. `GAS_APPS=pixelweave,palettekit` limits the apps.
Test: `node --test test/gateway.test.mjs`. The SynthForge route is only checked for the "not installed" case so far.

## Licence and support

MIT, see [LICENSE](LICENSE). Security reports: [SECURITY.md](SECURITY.md). Contributions: [CONTRIBUTING.md](CONTRIBUTING.md). Changes: [CHANGELOG.md](CHANGELOG.md).
If the tools are useful to you, you can support the work on [Ko-fi](https://ko-fi.com/DonMischo).
