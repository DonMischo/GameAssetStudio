# PlayProof

Screenshots and frame times for a Godot 4 game, checked against saved pictures. You write a shot list (JSON): which scene
to load or which user arguments to pass, how long to wait, which input actions to press or hold, and which methods to
call on nodes for setup. PlayProof opens the game once per shot in a window, saves a PNG, samples frame times and
engine monitors, collects script errors from the log, and writes a contact sheet. With a baseline folder it also
compares each picture and can fail the run.

Nothing is copied into the game. The runner is a script in this folder that Godot runs with `--script` against the
game's project folder. Godot itself creates its `.godot` cache folder in a project it opens, as it does for any run.

## Quick start

You need Node 20+, Godot 4 (tested with 4.8) and a machine with a display: shots are taken from a real window, so do
not pass `--headless`. If the project has never been opened in the Godot editor, open it once first: `class_name`
scripts and imported resources need the editor's cache (`.godot/`), and the run prints a note when it is missing.

```
cd apps/playproof && npm install        # once (pngjs)
node src/cli.mjs run my-shots.json --godot "C:/Godot/Godot_v4.8-stable_win64_console.exe"
```

Godot is found from `--godot`, else the `GODOT` environment variable, else `godot` on PATH. Use the `_console` build on
Windows so the log reaches the terminal.

## Example

A shot file, `tools/playproof.json` in your game (the names and scenes are invented):

```json
{
  "game": "..",
  "window": [1280, 720],
  "shots": [
    { "name": "title", "wait": { "seconds": 1.0 } },
    { "name": "level_1", "scene": "res://levels/level_1.tscn", "wait": { "frames": 30 },
      "input": [{ "at": 0.2, "action": "move_right", "hold": 1.5 }, { "at": 2.0, "action": "jump" }],
      "sample_seconds": 2.5, "budget": { "p95_ms": 16.7 } },
    { "name": "night", "args": ["--mode=night"], "calls": [{ "node": "/root/Main", "method": "set_time", "args": [22.0] }] }
  ]
}
```

```
node apps/playproof/src/cli.mjs run tools/playproof.json --baseline tools/baseline
node apps/playproof/src/cli.mjs run tools/playproof.json --baseline tools/baseline --update-baseline --overwrite
node apps/playproof/src/cli.mjs compare tools/baseline playproof-out/20261226-101500
```

The run prints one line per shot (`pass`, `fail` or `error`), the frame-time numbers and the changed share against the
baseline. It exits 0 when all shots pass, 1 when a check failed, 2 on a usage or setup error. The output folder holds:

| File | What it is |
|---|---|
| `<name>.png` | the picture at the end of the shot |
| `<name>.result.json` | what the runner measured: frame times, process and physics time, draw calls, objects, memory |
| `<name>.log` | everything Godot printed for that shot |
| `<name>.shot.json` | the exact shot the runner was given |
| `diff/<name>.png` | with a baseline: changed pixels in magenta, the rest dimmed |
| `sheet.png` | all shots in one picture with names; border green pass, red fail, amber error, blue new |
| `report.json` | the whole report |

## Shot fields

| Field | Meaning |
|---|---|
| `name` | required; letters, digits, `_` and `-`; becomes the file name |
| `scene` | `res://` scene to change to first (default: the project's main scene) |
| `args` | user arguments for the game, read with `OS.get_cmdline_user_args()`; `--playproof-` is reserved |
| `calls` | `{node, method, args}` run after the scene loads. `node` is `/root/...` (absolute) or relative to the scene root (`.` is the root) |
| `wait` | `{frames, seconds}` after the calls, before input (default 30 frames) |
| `input` | `{at, action, hold}`: press `action` at `at` seconds, release after `hold` seconds (default 0.1, a tap). The action must exist in the game's input map |
| `sample_seconds` | how long to sample frame times (default 1 s, about 60 frames); the run lasts until this and the last release, and the picture is taken then |
| `budget` | `{p95_ms, worst_ms}`: a shot over budget fails |
| `timeout` | seconds before the shot is killed (default 120) |

Top level: `game` (relative to the shot file), `window` (`[width, height]`, passed to Godot as `--resolution`), `vsync`
(`false` passes `--disable-vsync`, so frame times are not capped by the display; default: the project's setting). With vsync
on, a 144 Hz display shows about 7 ms per frame whatever the game costs.

## Checks

- **Baseline:** `--baseline DIR` compares `DIR/<name>.png`. A pixel is changed when a channel differs by more than
  `--pixel-tolerance` (default 8 of 255). A shot fails when the changed share is above `--max-changed` (default 0.001,
  0.1%). A picture with no baseline is reported as new and does not fail. A picture of another size always fails.
- **Budgets:** the shot's `budget`, or `--budget-p95-ms` for shots without one.
- **Script errors:** `ERROR:` and `SCRIPT ERROR:` lines from the log are listed with their `res://` location, each once
  with a count when it repeats. They do not fail a shot unless `--fail-on-errors` is given.
- **Errors:** a shot where the runner reported a problem (for example a node or method that does not exist, or an input
  action missing from the map), where Godot crashed or timed out, or where no picture was saved is `error`.

Replacing files needs `--overwrite`: an out folder that already has files, and a baseline folder when updating it. The
default out folder is new for each run.

The tool writes an empty `.gdignore` into the out folder and into any baseline folder it creates, so the Godot editor does
not import the pictures. A folder inside the game is still a folder in the game: point `--out` outside the project if you
want the game folder to stay untouched. With `--update-baseline` a changed shot still exits 1; its new picture is the
baseline from then on.

## MCP

`src/mcp.mjs` (`playproof-mcp`) is a stdio server named `playproof`:

```json
{ "mcpServers": { "playproof": { "command": "node", "args": ["<repo>/apps/playproof/src/mcp.mjs"] } } }
```

- `playproof_run`: start a run from absolute paths (`shots`, optional `game`, `out`, `baseline`, and the options above).
  Returns a job id at once. One run at a time.
- `playproof_status`: `running` (with the shot in progress), `done` (per-shot status, frame p95, changed share, errors) or `failed`.
- `playproof_view`: from a finished job, the picture of a shot (`kind: shot`), its diff against the baseline (`kind: diff`),
  or the contact sheet (`kind: sheet`).

The MCP server never takes the Godot path as an argument: it uses `GODOT` or PATH.

## Limits (v1)

- Each shot is a separate Godot process: a game with a long start-up takes that long for every shot.
- Screenshots depend on timing when input moves things by frame time. A box moved for 1.2 s differs by a few pixels
  between runs (about 0.05% in the fixture). Set `--max-changed` to what your game needs, or make the shot wait for a
  settled state.
- Frame times come from the real run on this machine. Compare numbers only between runs on the same machine and settings.
- No video, no multi-window or split-screen capture (the main window only). 3D and audio games were not tried.
- Calls and input are fire-and-forget: there is no wait for a signal or a condition. Use `wait` or `sample_seconds`.
- Mouse input and `Vector2` or `Color` call arguments are not expressible; only JSON values reach a call.
- Only PNG is written; comparisons use pngjs.

## Tests

`npm test` runs without Godot or a GPU: a stand-in executable (`fixtures/fake-godot.mjs`) writes what the runner would.
The real engine (Godot 4.8, Windows, a window with Vulkan) was checked with the fixture project in `fixtures/game`, using
`fixtures/shots.json`: passing and failing baselines, a changed title, a script error from a `push_error` and from a null
call, a `class_name` on a project with its cache, scene loading, user args, `vsync: false`, a timeout that kills Godot, the
MCP job flow and its image output. Not tried: other operating systems, headless runs, real games (only the fixture).

```
node src/cli.mjs run fixtures/shots.json --godot <godot.exe> --out <folder>
```
