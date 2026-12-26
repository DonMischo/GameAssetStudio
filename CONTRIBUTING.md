# Contributing

Bug reports and pull requests are welcome.

* The repo holds the apps and the desktop app that bundles four of them: `apps/pixelweave`, `apps/palettekit`, `apps/wondervfx`, `apps/synthforge`, `apps/studio`, and the command-line tools `apps/dreamweave`, `apps/playproof`, `apps/figureforge`, `apps/balancebench`, `apps/voiceforge`. Change the app a bug lives in; each has its own `package.json` and tests.
* Run an app's scripts from the root: `npm run app -- <name> <script>` (for example `npm run app -- pixelweave test`). `npm run install:all` installs every app, `npm run test:all` tests them all.
* Desktop app: `npm run sync:build` and `npm run smoke` in `apps/studio` rebuild the apps and check all four tabs; `npm run dist:win` builds the Windows installer.
* Keep changes small and focused, add or update a test where it fits, and make sure the tests pass before opening a pull request.
* Please don't attach copyrighted artwork, models or audio to issues.

By contributing you agree that your work is released under the MIT licence of this repo.
