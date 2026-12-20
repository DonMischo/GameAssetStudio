# ✦ Sparkwright

Build your own visual effects in **2D, isometric and 3D**: shapes, powers, lenses and real maths, with a UI simple enough for school kids.
Draw a curve with your mouse and it becomes the movement. Press **🔍 Show math** and see the formula behind it.

See [docs/DESIGN.md](docs/DESIGN.md) for the ideas, architecture and roadmap.

## Run it

```powershell
npm install
npm run dev          # browser at http://localhost:5173
npm run electron     # build + open the desktop app
npm test             # 45 tests: formula language, determinism, ops/undo, hostile input, fills, MCP end-to-end
npm run test:smoke   # boots the real Electron app, checks a frame is drawn, does an AI-bridge round trip
```

## Build installers

```powershell
npm run dist:win     # NSIS installer + portable .exe   -> release/
npm run dist:mac     # .dmg + .zip   (run on a Mac)
npm run dist:linux   # AppImage + tar.gz (run on Linux)
npm run icon         # regenerate build/icon.png
```

Installers are **unsigned** (no certificates configured), so Windows SmartScreen / macOS Gatekeeper will warn on first launch.
To sign, add your certificate secrets to the workflow and drop `CSC_IDENTITY_AUTO_DISCOVERY`.

### Release (GitHub Actions)

`.github/workflows/release.yml` builds Windows, macOS and Linux, smoke-tests the packaged app, and attaches everything to a **draft** GitHub Release:

```powershell
git tag v0.1.0
git push origin v0.1.0
```

`ci.yml` runs typecheck, tests, build and the Electron smoke test on every push and pull request.

## AI helper (MCP)

Sparkwright can let an AI (Claude Desktop, Claude Code, any MCP client) build effects *with* you.

1. Open the app, click **🤖 Helper**, switch on **Let a helper connect**, and copy the settings it shows.
2. Paste them into your MCP client's config (needs Node.js 22+):

```json
{ "mcpServers": { "sparkwright": { "command": "node", "args": ["C:/path/to/Sparkwright/resources/mcp/server.mjs"] } } }
```

From a source checkout the path is `mcp/server.mjs`. The helper gets 10 tools: `get_catalog`, `get_spell`, `apply_ops`, `set_spell`,
`load_template`, `set_view`, `set_time`, `screenshot`, `check_formula`, `probe`. Everything it does is **one undo step**.
It is off by default, loopback-only, token-protected, and refuses browsers.

## Project map

| Path | What |
| --- | --- |
| `src/core` | pure engine: formulas, animation, catalog, powers, filters, ops/undo, spell codes |
| `src/render` | three.js stage, camera rig, filter passes |
| `src/ui`, `src/app` | the kid UI, export, bridge handler |
| `electron/` | main process, preload, bridge server |
| `mcp/server.mjs` | stdio MCP server (zero dependencies) |
| `test/` | vitest suites |
