# Changelog

## Unreleased

* Tone generator for exact frequencies (CLI `tone`, MCP `make_tone`, a card in the UI): chords, glides, beating pairs, saturation and seamless loops. The pitch detector now finds tones down to 20 Hz.
* 567 new patches (2114 in total): dubstep wobble, growl, talking and reese basses, screech leads, sub tones and sub drops, cinematic braams, industrial and servo sounds.
* 4 new wavetables (34): growl, scream, hoover, wub. New LFO shapes `rsaw` and `sh` and the LFO target `fm`; effect layer filters can wobble.
* 21 new effect kinds (54): transform, servo, braam, roar, stomp, cannon, clang, scrape, horn, reactor (40 Hz hum), drone, riser, impact, beam, airlock, creak, ping, comm, wobble, sub_drop, siren.
* New composer style `dubstep`: half-time drums and a wobble bass whose LFO is locked to the tempo.
* `npm run derelict` renders a 20 minute synthwave piece, "Derelict", from the core alone.
* The UI and the README are available in German, French, Spanish, Italian and Swedish. The UI picks the browser language and has a language selector.

## 0.1.0

First public version.

* Pure TypeScript DSP core: eight synthesis engines, 30 band-limited wavetables of 1024 samples, 15 effects.
* Tone bank with 1547 named patches.
* Composer for synthwave, cyberpunk, techno, ambient, orchestral and boss music, with auto-balanced mixes and seamless loops.
* 33 game sound effect kinds generated from a seed.
* CLI, MCP server with 11 tools, web UI and desktop app (Windows, macOS, Linux).
