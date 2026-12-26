# VoiceForge

Clone your own game voices on your own PC: record given sentences, fine-tune with one button, and compare three engines
side by side. Nothing is uploaded; rendering and training run with the model hub switched offline. German first, English too.

Needs Windows, an NVIDIA card (tried on an RTX 4090), Node 20+, [uv](https://docs.astral.sh/uv/) and, for Chatterbox, git.

```
cd apps/voiceforge
npm start
```

This opens a page on `http://127.0.0.1:8765/` that only this PC can reach. The first start makes a small base environment.

| Button or tab | What it does |
|---|---|
| Models & setup | installs an engine and downloads its model at a pinned version, one button each |
| 1 Record | shows a sentence and its mood; Space records and stops; the take is trimmed, checked and saved |
| 2 Import files | takes any number of recordings, cuts long ones at the pauses, writes down the words (you correct them) |
| 3 Train | pick engine and mood handling, press Start fine-tuning |
| 4 Listen | renders the test lines with every engine that is set up and every trained model, side by side |

## Command line and MCP

```
node src/cli.mjs status
node src/cli.mjs setup qwen whisper      (without names: everything missing)
node src/cli.mjs render --takes 3
```

`src/mcp.mjs` offers `voiceforge_status`. Downloading and recording stay with the person, in the page.

## Where your files go

Code is in the repo; environments, models, recordings and trained voices are in the data folder, which git ignores:
`VOICEFORGE_HOME`, else the folder named in `apps/voiceforge/home.txt`, else `apps/voiceforge/data`. Plan for about
25 GB, plus 70 MB (VoxCPM2), 2 GB (Chatterbox) or 4.3 GB (Qwen) per trained model.

## Recording

- A quiet room with soft things in it. A decent USB mic or headset about a hand's width away, a little to the side.
- Turn off noise suppression and "enhance voice" filters (Windows, NVIDIA Broadcast, the headset's software).
- A voice is one character from one person: `goblin`, `witch`. Stay in that character's voice in every mood.
- Each voice needs a consent note (who agreed, when). Only record people who agreed; for a child, a parent decides.
  No clips from videos, games or films.
- Start with the reference clips (`de_neutral` is required). That is enough to compare the engines.
- If the plain clones are not close enough: 143 German sentences in five moods (10 to 15 minutes of speech) and 20
  optional English ones. Twelve are read once in every mood.

## Fine-tuning and moods

- **one model, moods tagged**: training texts start with `(angry)` etc. VoxCPM2 reads it as an instruction; now and then a
  tagged take loses its first word. In short trial runs Qwen and Chatterbox said the tag out loud; whether real training
  teaches them not to is untested. The tagged VoxCPM2 column also clones without the reference transcript.
- **one model, no tags**: the mood comes only from the reference clip.
- **one model per mood**: needs at least 8 clips per mood. A mood without its own model uses the neutral one.

The training paths have been run only as trials on a few synthetic clips. No engine has been judged on a real voice yet.

## Engines (checked 2026-12-26)

| Engine | Code and model licence | Notes |
|---|---|---|
| Qwen3-TTS 1.7B Base | Apache-2.0 | |
| VoxCPM2 | Apache-2.0 | 48 kHz output |
| Chatterbox Multilingual v3 and VC | MIT | retired by its maker in August 2026; every file carries an inaudible watermark |
| Whisper large-v3-turbo (word check only) | MIT | |

Left out: F5-TTS, XTTS-v2, OmniVoice (non-commercial weights), Seed-VC (GPL-3.0, archived), RVC / Applio (training per voice).
The licences cover software and models; the right to use a voice comes from the person. If you publish a game with a
clone of a real person's voice, check your duty to say it is synthetic (EU AI Act, Article 50).

**Voice conversion**: put acted lines into `performances/<name>/` (data folder) with a `consent.txt`; with Chatterbox set
up, rendering turns each into every recorded voice, keeping your timing.

`py/vendor/` holds Apache-2.0 training scripts from the engines' authors (see the README there).

`npm test` checks the Node side only.
