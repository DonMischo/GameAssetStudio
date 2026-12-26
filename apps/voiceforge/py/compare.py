"""Renders the same test lines with several local engines, from your own recordings, and builds out/index.html.

Run through the studio or 'voiceforge render' (uses venvs/base). See README.md for the folder layout.
"""
import argparse
import difflib
import html
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # -I leaves the script's folder out
import dataset as ds
import paths
from audio import AUDIO, clean, level, load_audio, save_wav

CODE = paths.CODE
ROOT = paths.HOME
# older piper/ and kokoro/ setups next to the data folder, shown as baselines when they are there
VOICES = Path(os.environ.get("VOICEFORGE_BASELINES") or ROOT.parent)
OUT = ROOT / "out"
WORK = OUT / "_work"
ENGINES = {
    "qwen": "Qwen3-TTS 1.7B",
    "voxcpm": "VoxCPM2",
    "chatterbox": "Chatterbox ML v3",
}
BASELINES = {"piper": "old: Piper Thorsten", "kokoro": "old: Kokoro Victoria"}


# ---------- audio helpers ----------

def prepare_reference(src, dst):
    """Trim the silence at both ends, level the peak; returns (seconds, warnings)."""
    x, rate = load_audio(src)
    x, warn = clean(x, rate)
    seconds = len(x) / rate
    if seconds < 6:
        warn.append("short: aim for 10-20 s")
    if seconds > 30:
        warn.append("long: aim for 10-20 s, the engines only use the start or get slow")
    save_wav(dst, x, rate)
    return seconds, warn


# ---------- inputs ----------

def people(folder, only, example):
    """Sub-folders with audio and a consent.txt. Folders starting with _ are examples."""
    found = []
    for d in sorted(folder.glob("*")):
        if not d.is_dir() or d.name.startswith("_") != example or (only and d.name not in only):
            continue
        clips = sorted(f for f in d.iterdir() if f.suffix.lower() in AUDIO)
        if not clips:
            continue
        consent = d / "consent.txt"
        if not consent.is_file() or not consent.read_text(encoding="utf-8-sig").strip():
            print(f"SKIPPED {d.relative_to(ROOT)}: no consent.txt (who agreed, and when; see README.md)")
            continue
        found.append((d.name, clips))
    return found


def read_lines(path):
    lines = []
    for no, raw in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        parts = [p.strip() for p in raw.split("|", 3)]
        if len(parts) != 4 or not all(parts) or parts[1] not in ("de", "en"):
            sys.exit(f"{path.name} line {no}: expected 'id | de or en | style | text'")
        if not all(c.isalnum() or c in "-_" for c in parts[0]):
            sys.exit(f"{path.name} line {no}: the id may only use letters, digits, - and _")
        lines.append(dict(zip(("id", "lang", "style", "text"), parts)))
    if len({l["id"] for l in lines}) != len(lines):
        sys.exit(f"{path.name}: line ids must be unique")
    return lines


def transcript(speaker_dir, stem):
    """What is said in a recording: <name>.txt next to it, else the reading script of the same name."""
    for f in (speaker_dir / f"{stem}.txt", CODE / "reading" / f"{stem}.txt"):
        if f.is_file():
            return " ".join(f.read_text(encoding="utf-8-sig").split())
    return None


def pick_reference(refs, lang, style):
    wanted = [f"{lang}_{style}", f"de_{style}", f"en_{style}", f"{lang}_neutral", "de_neutral", "en_neutral"]
    return next((w for w in wanted if w in refs), sorted(refs)[0])


# ---------- engines ----------

def worker_env():
    env = dict(os.environ)
    # offline: nothing is fetched at render time, and nothing about your recordings leaves this machine
    env.update(VOICEFORGE_HOME=str(ROOT), HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
               HF_HOME=str(ROOT / ".cache" / "hf"), PKUSEG_HOME=str(ROOT / ".cache" / "pkuseg"))
    return env


def run_worker(python, script, jobs, name, env, model=None):
    if not jobs:
        return None
    if not python.is_file():
        return f"not installed ({python}); set it up on the Setup tab"
    jf = WORK / f"jobs_{name}.json"
    jf.write_text(json.dumps({"model": model, "jobs": jobs}, ensure_ascii=False, indent=1), encoding="utf-8")
    r = subprocess.run([str(python), "-X", "utf8", "-u", "-I", str(script), str(jf)], env=env)
    return None if r.returncode == 0 else f"some or all lines failed (exit {r.returncode}), see the messages above"


def run_engine(name, jobs, model=None, tag=""):
    script = CODE / "workers" / f"{'chatterbox' if name.startswith('chatterbox') else name}_worker.py"
    venv = "chatterbox" if name.startswith("chatterbox") else name
    return run_worker(ROOT / "venvs" / venv / "Scripts" / "python.exe", script, jobs, name + tag, worker_env(), model)


def run_baseline(name, jobs):
    if name == "kokoro":
        jf_jobs = [dict(j, voices=str(VOICES)) for j in jobs]
        return run_worker(VOICES / "kokoro" / "venv" / "Scripts" / "python.exe",
                          CODE / "workers" / "kokoro_worker.py", jf_jobs, name, worker_env())
    python = VOICES / "piper" / "venv" / "Scripts" / "python.exe"
    model = VOICES / "piper" / "models" / "de_DE-thorsten-high.onnx"
    if not python.is_file() or not model.is_file():
        return "not installed"
    failed = 0
    for j in jobs:
        r = subprocess.run([str(python), "-X", "utf8", "-I", "-m", "piper", "-m", str(model), "-f", j["out"]],
                           input=(j["text"] + "\n").encode("utf-8"), capture_output=True)
        failed += r.returncode != 0
    return f"{failed} line(s) failed" if failed else None


# ---------- check ----------

def match(wanted, got):
    """0-100: how many of the words came out as written, ignoring case and punctuation."""
    a, b = (re.findall(r"\w+", t.lower()) for t in (wanted, got))
    return round(100 * difflib.SequenceMatcher(None, a, b, autojunk=False).ratio())


def transcribe(files):
    """[(path, lang)] -> ({path: heard text}, problem or None)."""
    python = paths.any_engine_python()
    present = [{"wav": str(f), "lang": lang} for f, lang in files if f.is_file()]
    if not present:
        return {}, None
    if not python or not paths.model_ready("whisper"):
        return {}, "not installed; set it up on the Setup tab"
    jf, out = WORK / "jobs_whisper.json", WORK / "heard.json"
    jf.write_text(json.dumps({"out": str(out), "jobs": present}), encoding="utf-8")
    r = subprocess.run([str(python), "-X", "utf8", "-I", str(CODE / "workers" / "whisper_worker.py"), str(jf)],
                       env=worker_env())
    if not out.is_file():
        return {}, f"failed (exit {r.returncode}), see the messages above"
    heard = {Path(k): v for k, v in json.loads(out.read_text(encoding="utf-8")).items()}
    missed = len(present) - len(heard)
    return heard, f"{missed} file(s) could not be checked" if r.returncode or missed else None


# ---------- report ----------

PAGE = """<!doctype html><meta charset="utf-8"><title>Voice comparison</title>
<style>
 body{font:14px system-ui;margin:24px;background:#16181d;color:#e6e6e6} h2{margin-top:32px}
 table{border-collapse:collapse} td,th{border:1px solid #333a45;padding:8px;vertical-align:top;text-align:left}
 audio{width:230px;display:block;margin-bottom:4px} small{color:#98a1b0} textarea{width:100%;height:180px}
 .old{opacity:.6} .bad{color:#ff9d7a} td{max-width:260px} select,button{font:inherit}
</style>
<h1>Voice comparison</h1>
<p>Rate 1 (unusable) to 5 (ship it). Judge: does it sound like the person, is the German right, does the acting fit?
Then press the button and paste the text back to Claude.</p>
__BODY__
<h2>Result</h2><button onclick="copy()">Copy ratings</button><p><textarea id="t" readonly></textarea></p>
<script>
const key='voice-ratings:'+location.pathname, saved=JSON.parse(localStorage.getItem(key)||'{}');
const sels=[...document.querySelectorAll('select')];
function report(){
  const sum={}, rows=[];
  for(const s of sels){ if(!s.value) continue; rows.push(s.dataset.k+' = '+s.value);
    const e=s.dataset.e; (sum[e]=sum[e]||[]).push(+s.value); }
  const avg=Object.entries(sum).map(([e,v])=>e+': '+(v.reduce((a,b)=>a+b)/v.length).toFixed(2)+' ('+v.length+' rated)');
  document.getElementById('t').value=avg.concat('',rows).join('\\n');
}
for(const s of sels){ s.value=saved[s.dataset.k]||''; s.onchange=()=>{saved[s.dataset.k]=s.value;
  localStorage.setItem(key,JSON.stringify(saved)); report();}; }
function copy(){ report(); const t=document.getElementById('t'); t.select(); navigator.clipboard?.writeText(t.value); }
document.addEventListener('play',e=>{for(const a of document.querySelectorAll('audio')) if(a!==e.target) a.pause();},true);
report();
</script>
"""


def player(path):
    rel = path.relative_to(OUT).as_posix()
    # the time stamp stops the browser from playing an older render from its cache
    return f'<audio controls preload="none" src="{html.escape(rel)}?{int(path.stat().st_mtime)}"></audio>'


def rating(path, engine):
    rel = path.relative_to(OUT).as_posix()
    options = "".join(f"<option>{i}</option>" for i in range(1, 6))
    return f'<select data-k="{html.escape(rel)}" data-e="{html.escape(engine)}"><option value="">-</option>{options}</select>'


def checked(path, text, heard):
    if path not in heard:
        return ""
    score = match(text, heard[path])
    detail = "" if score == 100 else f": {html.escape(heard[path])}"
    return f'<br><small class="{"bad" if score < 80 else ""}">words {score}%{detail}</small>'


def cell(paths, engine, text="", heard={}):
    parts = [player(p) + rating(p, engine) + checked(p, text, heard) for p in paths if p.is_file()]
    return "".join(parts) or "<small>no output (not rendered or failed)</small>"


def table(head, rows):
    return "<table><tr>" + "".join(f"<th>{h}</th>" for h in head) + "</tr>" + "".join(rows) + "</table>"


# ---------- main ----------

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--speaker", action="append", help="only this recordings/ folder (repeatable)")
    ap.add_argument("--engines", default=",".join(e for e in ENGINES if paths.ready(e)), help="comma list of: " + ", ".join(ENGINES))
    ap.add_argument("--lines", type=Path, default=CODE / "lines.txt")
    ap.add_argument("--takes", type=int, default=1, help="renders per line and engine, different seeds")
    ap.add_argument("--no-baselines", action="store_true", help="leave out the old Piper/Kokoro voices")
    ap.add_argument("--no-trained", action="store_true", help="leave out fine-tuned models")
    ap.add_argument("--no-check", action="store_true", help="skip the Whisper word check")
    ap.add_argument("--no-convert", action="store_true", help="skip performances/ (voice conversion)")
    ap.add_argument("--example", action="store_true", help="use the _example folders instead of your recordings")
    args = ap.parse_args()
    engines = [e.strip() for e in args.engines.split(",") if e.strip()]
    if unknown := [e for e in engines if e not in ENGINES]:
        sys.exit(f"unknown engine(s): {', '.join(unknown)}")
    if not engines:
        sys.exit("No engine is set up yet: use the Setup tab, or 'voiceforge setup qwen'.")
    takes = max(1, args.takes)
    lines = read_lines(args.lines)

    speakers = people(ROOT / "recordings", args.speaker, args.example)
    if not speakers:
        sys.exit("Nothing to do: put recordings into recordings\\<name>\\ plus a consent.txt (see README.md), "
                 "or try --example.")
    shutil.rmtree(WORK, ignore_errors=True)
    WORK.mkdir(parents=True)

    def prepare(kind, name, clips):
        ready = {}
        for clip in clips:
            stem = clip.stem.lower()
            dst = OUT / "_ref" / kind / name / f"{stem}.wav"
            try:
                seconds, warn = prepare_reference(clip, dst)
            except Exception as e:  # one bad file must not stop the run
                print(f"SKIPPED {clip.name}: {e}")
                continue
            print(f"{kind} {name}/{clip.name}: {seconds:.1f} s" + "".join(f"\n    WARNING {w}" for w in warn))
            ready[stem] = {"wav": dst, "text": transcript(clip.parent, clip.stem), "warn": warn}
        return ready

    refs = {name: r for name, clips in speakers if (r := prepare("recordings", name, clips))}
    for name, r in refs.items():
        for stem, v in r.items():
            if not v["text"]:
                print(f"note: {name}/{stem} has no transcript ({stem}.txt); cloning quality is lower without it")

    def fresh(path):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.unlink(missing_ok=True)
        return str(path)

    def outputs(folder, engine):
        return [folder / f"{engine}{'' if t == 0 else f'_{t + 1}'}.wav" for t in range(takes)]

    jobs = {e: [] for e in engines}
    for name, r in refs.items():
        for line in lines:
            stem = pick_reference(r, line["lang"], line["style"])
            for e in engines:
                for t, out in enumerate(outputs(OUT / name / line["id"], e)):
                    jobs[e].append({"out": fresh(out), "text": line["text"], "lang": line["lang"],
                                    "ref": str(r[stem]["wav"]), "ref_text": r[stem]["text"], "seed": 1000 + t})

    # one column per (engine, layout); a per-mood column picks the model of the line's mood
    trained = {}  # voice -> {column: [(model folder, jobs)]}
    for name, r in refs.items():
        groups = {}
        for m in ([] if args.no_trained else ds.models(name)):
            if m["engine"] in engines:
                groups.setdefault((m["engine"], m["layout"]), {})[m["mood"]] = m
        for (engine, layout), by_mood in sorted(groups.items()):
            column = f"trained {ENGINES[engine]}, {ds.LAYOUTS[layout]}"
            per_model = {}
            for line in lines:
                m = by_mood.get(line["style"] if layout == "per-mood" else None) or by_mood.get("neutral")
                if not m:
                    continue
                stem = pick_reference(r, line["lang"], line["style"])
                for t, out in enumerate(outputs(OUT / name / line["id"], f"{engine}-{layout}")):
                    per_model.setdefault(str(m["dir"]), []).append(
                        {"out": fresh(out), "text": line["text"], "lang": line["lang"], "ref": str(r[stem]["wav"]),
                         "ref_text": r[stem]["text"], "seed": 1000 + t,
                         "tag": line["style"] if layout == "tagged" else None})
            trained.setdefault(name, {})[column] = (engine, f"{engine}-{layout}", per_model)

    conversions = []
    if not args.no_convert and paths.ready("chatterbox"):
        for performer, clips in people(ROOT / "performances", None, args.example):
            for stem, src in prepare("performances", performer, clips).items():
                for name, r in refs.items():
                    target = r[pick_reference(r, "de", "neutral")]["wav"]
                    out = OUT / "convert" / name / f"{performer}-{stem}.wav"
                    conversions.append({"out": fresh(out), "src": str(src["wav"]), "ref": str(target), "seed": 1000,
                                        "speaker": name, "source": src["wav"]})

    problems = {}
    for e in engines:
        print(f"\n=== {ENGINES[e]}: {len(jobs[e])} file(s)", flush=True)
        problems[ENGINES[e]] = run_engine(e, jobs[e])
    for name, columns in trained.items():
        for column, (engine, key, per_model) in columns.items():
            for i, (model, model_jobs) in enumerate(per_model.items()):
                print(f"\n=== {name}: {column}: {len(model_jobs)} file(s)", flush=True)
                problem = run_engine(engine, model_jobs, model=model, tag=f"_{name}_{key}_{i}")
                if problem:
                    problems[f"{name}: {column}"] = problem
    if conversions:
        print(f"\n=== voice conversion (Chatterbox VC): {len(conversions)} file(s)", flush=True)
        payload = [{k: v for k, v in c.items() if k not in ("speaker", "source")} for c in conversions]
        problems["Chatterbox VC"] = run_engine("chatterbox_vc", payload)

    baselines = [] if args.no_baselines else [b for b in BASELINES if (VOICES / b / "venv").is_dir()]
    for b in baselines:
        german = [{"out": fresh(OUT / "_baseline" / l["id"] / f"{b}.wav"), "text": l["text"], "speed": 1.0}
                  for l in lines if l["lang"] == "de"]
        print(f"\n=== {BASELINES[b]}: {len(german)} file(s)", flush=True)
        problems[BASELINES[b]] = run_baseline(b, german)

    quiet = []
    for f in OUT.rglob("*.wav"):
        if f.relative_to(OUT).parts[0] in ("_ref", "_work", "_upload"):
            continue
        peak, seconds = level(f)
        if peak < -60 or seconds < 0.2:
            quiet.append(f.relative_to(OUT).as_posix())

    wanted = []  # (file, line, column)
    for line in lines:
        for name in refs:
            wanted += [(f, line, ENGINES[e]) for e in engines for f in outputs(OUT / name / line["id"], e)]
            wanted += [(f, line, column) for column, (_, key, _) in trained.get(name, {}).items()
                       for f in outputs(OUT / name / line["id"], key)]
        if line["lang"] == "de":
            wanted += [(OUT / "_baseline" / line["id"] / f"{b}.wav", line, BASELINES[b]) for b in baselines]
    heard = {}
    if not args.no_check:
        print("\n=== checking what is heard (Whisper)", flush=True)
        heard, problems["Whisper check"] = transcribe([(f, line["lang"]) for f, line, _ in wanted])
    scores = {}
    for f, line, column in wanted:
        if f in heard:
            scores.setdefault((column, line["lang"]), []).append(match(line["text"], heard[f]))
    summary = [f"{column}, {lang}: {sum(v) / len(v):.0f}% of words heard as written ({len(v)} files)"
               for (column, lang), v in sorted(scores.items(), key=lambda kv: (kv[0][1], kv[0][0]))]
    for s in summary:
        print("  " + s)

    body = []
    if summary:
        body.append("<p>" + "<br>".join(map(html.escape, summary))
                    + "<br><small>Machine check for missing or garbled words. It says nothing about "
                    + "how natural it sounds or whether it sounds like you.</small></p>")
    for name, r in refs.items():
        body.append(f"<h2>Voice: {html.escape(name)}</h2><p>")
        for stem, v in sorted(r.items()):
            note = "; ".join(v["warn"])
            body.append(f'<small>your recording {html.escape(stem)} {html.escape(note)}</small>{player(v["wav"])}')
        own = trained.get(name, {})
        rows = []
        for line in lines:
            stem = pick_reference(r, line["lang"], line["style"])
            tds = [f'<td><b>{html.escape(line["id"])}</b> <small>{line["lang"]} {html.escape(line["style"])}'
                   f'<br>cloned from {html.escape(stem)}</small><br>{html.escape(line["text"])}</td>']
            tds += [f"<td>{cell(outputs(OUT / name / line['id'], e), ENGINES[e], line['text'], heard)}</td>"
                    for e in engines]
            tds += [f"<td>{cell(outputs(OUT / name / line['id'], key), column, line['text'], heard)}</td>"
                    for column, (_, key, _) in own.items()]
            tds += [f'<td class="old">{cell([OUT / "_baseline" / line["id"] / (b + ".wav")], BASELINES[b], line["text"], heard)}</td>'
                    if line["lang"] == "de" else "<td></td>" for b in baselines]
            rows.append("<tr>" + "".join(tds) + "</tr>")
        head = ["line"] + [ENGINES[e] for e in engines] + list(own) + [BASELINES[b] for b in baselines]
        body.append("</p>" + table(head, rows))
        mine = [c for c in conversions if c["speaker"] == name]
        if mine:
            rows = ["<tr><td>" + html.escape(Path(c["out"]).stem) + "</td><td>" + player(c["source"]) + "</td><td>"
                    + cell([Path(c["out"])], "Chatterbox VC") + "</td></tr>" for c in mine]
            body.append(f"<h3>Your acting, converted to {html.escape(name)}</h3>"
                        + table(["take", "as acted", "converted"], rows))
    (OUT / "index.html").write_text(PAGE.replace("__BODY__", "".join(body)), encoding="utf-8")

    bad = {k: v for k, v in problems.items() if v}
    for k, v in bad.items():
        print(f"PROBLEM {k}: {v}")
    if quiet:
        print("PROBLEM silent or near-empty output: " + ", ".join(quiet))
    print(f"\nListen: {OUT / 'index.html'}")
    sys.exit(1 if bad or quiet else 0)


if __name__ == "__main__":
    main()
