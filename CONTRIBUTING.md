# Contributing

Thanks for helping. SynthForge has one rule that matters more than the others: **sound comes from math, never from
recordings.** No samples, impulse responses or audio files in the source; a test enforces it.

## Setup

```bash
npm install
npm run dev        # web UI on http://127.0.0.1:5273
npm run typecheck
npm test           # takes about a minute: it renders the whole tone bank
```

Node 20 or newer. The same checks run in CI on Linux and Windows.

## How the code is laid out

* `src/core` is the DSP and composer. It must stay free of Node and browser APIs, so the CLI, the MCP server and the
  web worker render identical samples.
* `src/node`, `src/cli.ts`, `src/mcp` are Node only. `web/` is the UI, `electron/` the desktop shell.
* Everything is deterministic: same JSON and seed, same samples. Use the seeded PRNG in `src/core/util.ts`, never `Math.random`.

## Translations

The UI speaks English, German, French, Spanish, Italian and Swedish; the README exists in the same languages.
Texts live in `web/locales/` (`en.ts` is the source). To add or fix a language, edit or copy one of those files and add the
code to `LANGS` and `LANG_NAMES` in `web/locales/index.ts`. The type system and `test/i18n.test.ts` check that no key is
missing, that `{placeholders}` and markup survive, and that every key used by the page exists. Keep technical terms such as
"patch", "seed" and "JSON" as users of that language know them. New UI text goes into `en.ts` first.

## Pull requests

* Add or adjust a test when behaviour changes (pitch, level, determinism, seams are already measured there).
* Nobody can hear the test run, so describe what you listened to, or say that you only measured.
* Keep the format docs in `docs/FORMAT.md` in step with the JSON types.
* By contributing you agree that your work is released under the MIT license of this project.

## Releases

Maintainers push a tag such as `v0.2.0`. The release workflow builds Windows, macOS and Linux apps and attaches them to a
draft GitHub release. Review the draft, then publish it.
