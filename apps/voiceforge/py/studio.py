"""Recording and training page on this PC only.  'voiceforge start' runs it (venvs/base)."""
import argparse
import collections
import json
import mimetypes
import shutil
import subprocess
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
import soundfile as sf

import dataset as ds
import paths
from audio import AUDIO, clean, load_audio, save_wav, split

ROOT = ds.ROOT
OUT = ROOT / "out"
READING = paths.CODE / "reading"
LIMIT = 500 * 1024 * 1024


class Job:
    """One background program at a time: they all want the GPU."""

    def __init__(self):
        self.proc, self.title, self.log = None, "", collections.deque(maxlen=300)
        self.lock = threading.Lock()

    def running(self):
        return self.proc is not None and self.proc.poll() is None

    def start(self, title, script, *args):
        with self.lock:
            if self.running():
                raise ValueError(f"wait for '{self.title}' to finish (or stop it)")
            self.title = title
            self.log.clear()
            self.proc = subprocess.Popen(
                [sys.executable, "-X", "utf8", "-u", "-I", str(paths.CODE / script), *args], stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT, encoding="utf-8", errors="replace")
            threading.Thread(target=self._read, args=(self.proc,), daemon=True).start()

    def _read(self, proc):
        for line in proc.stdout:
            self.log.append(line.rstrip())

    def stop(self):
        if self.running():  # the trainer is a grandchild: end the whole tree we started
            subprocess.run(["taskkill", "/PID", str(self.proc.pid), "/T", "/F"], capture_output=True)
            self.log.append("stopped")

    def state(self):
        code = self.proc.poll() if self.proc else None
        return {"title": self.title, "running": self.running(), "code": code, "log": list(self.log)}


JOB = Job()


def clip_path(voice, kind, mood, clip_id):
    voice, clip_id = ds.safe(voice), ds.safe(clip_id)
    if kind == "ref":
        return ds.RECORD / voice / f"{clip_id}.wav"
    return ds.TRAIN / voice / ds.mood_of(mood) / f"{clip_id}.wav"


def reading_scripts():
    out = []
    for f in sorted(READING.glob("*.txt")):
        lang, mood = f.stem.split("_", 1)
        out.append({"id": f.stem, "lang": lang, "mood": mood, "text": " ".join(f.read_text("utf-8-sig").split())})
    return sorted(out, key=lambda r: (r["lang"] != "de", ds.MOODS.index(r["mood"]) if r["mood"] in ds.MOODS else 9))


def state(voice):
    voice = ds.safe(voice) if voice else None
    out = {"voices": ds.voices(), "voice": voice, "moods": ds.MOODS, "engines": ds.ENGINES, "layouts": ds.LAYOUTS}
    sentences, refs = ds.sentences(), reading_scripts()
    if voice:
        have = {(c["mood"], c["id"]): c for c in ds.clips(voice)}
        for s in sentences:
            clip = have.get((s["mood"], s["id"]))
            s["done"], s["seconds"] = bool(clip), clip and round(clip["seconds"], 1)
        for r in refs:
            r["done"] = (ds.RECORD / voice / f"{r['id']}.wav").is_file()
        show = lambda c: {"id": c["id"], "mood": c["mood"], "text": c["text"], "seconds": round(c["seconds"], 1)}
        out.update(
            consent=ds.consent(voice),
            drafts=[show(c) for c in ds.clips(voice, drafts=True)],
            imports=[show(c) for c in have.values() if c["id"].startswith("imp-")],
            stats={m: {"clips": sum(c["mood"] == m for c in have.values()),
                       "minutes": round(sum(c["seconds"] for c in have.values() if c["mood"] == m) / 60, 1)}
                   for m in ds.MOODS},
            models=[{k: m.get(k) for k in ("engine", "layout", "mood", "clips", "steps", "trained", "smoke")}
                    for m in ds.models(voice)])
    out.update(sentences=sentences, refs=refs, listen=(OUT / "index.html").is_file())
    return out


def record(q, body):
    voice, kind, mood = ds.safe(q["voice"]), q["kind"], q.get("mood", "neutral")
    if not ds.consent(voice):
        raise ValueError("enter the consent note first")
    if kind == "ref":
        item = next(r for r in reading_scripts() if r["id"] == q["id"])
    else:
        item = next(s for s in ds.sentences() if s["id"] == q["id"] and s["mood"] == mood)
    raw = OUT / "_upload" / "upload.wav"
    raw.parent.mkdir(parents=True, exist_ok=True)
    raw.write_bytes(body)
    x, rate = load_audio(raw)
    x, warnings = clean(x, rate)
    seconds = len(x) / rate
    if seconds < 1:
        raise ValueError("that was shorter than one second")
    if kind == "ref":
        if seconds < 6:
            warnings.append("short for a reference: aim for 10 to 20 s")
    elif not 2 <= seconds <= 20:
        warnings.append("Chatterbox skips clips shorter than 2 s or longer than 20 s")
    path = clip_path(voice, kind, mood, item["id"])
    save_wav(path, x, rate)
    if kind != "ref":
        path.with_suffix(".txt").write_text(item["text"] + "\n", encoding="utf-8")
    return {"seconds": round(seconds, 1), "warnings": warnings}


def import_file(q, body):
    """Any recording: cut at pauses into clips that wait for a checked text."""
    voice, mood, lang = ds.safe(q["voice"]), ds.mood_of(q["mood"]), q.get("lang", "de")
    if lang not in ("de", "en"):
        raise ValueError("language is de or en")
    if not ds.consent(voice):
        raise ValueError("enter the consent note first")
    suffix = Path(q["name"]).suffix.lower()
    if suffix not in AUDIO:
        raise ValueError(f"not an audio file: {q['name']}")
    raw = OUT / "_upload" / f"upload{suffix}"
    raw.parent.mkdir(parents=True, exist_ok=True)
    raw.write_bytes(body)
    x, rate = load_audio(raw)
    seconds = len(x) / rate
    pieces = [x] if seconds <= 15 else split(x, rate)
    folder = ds.TRAIN / voice / mood
    taken = [int(f.stem.rsplit("-", 1)[1]) for f in (ds.TRAIN / voice).glob(f"*/imp-{lang}-*.wav")]
    n, saved, skipped = max(taken, default=0), 0, 0
    for piece in pieces:
        try:
            piece, _ = clean(piece, rate)
        except ValueError:
            skipped += 1
            continue
        if len(piece) / rate < 1.5:
            skipped += 1
            continue
        n, saved = n + 1, saved + 1
        path = folder / f"imp-{lang}-{n:04d}.wav"
        save_wav(path, piece, rate)
        # a .txt that came with the file only fits if the file was not cut
        path.with_suffix(".draft").write_text(q.get("text", "") if len(pieces) == 1 else "", encoding="utf-8")
    return {"clips": saved, "skipped": skipped}


def confirm(data):
    """Keep an imported clip with this text and mood."""
    voice = ds.safe(data["voice"])
    old = clip_path(voice, "train", data["mood"], data["id"])
    new = clip_path(voice, "train", data["newmood"], data["id"])
    text = " ".join(data["text"].split())
    if not text:
        raise ValueError("write what is said in the clip")
    if not old.is_file():
        raise ValueError("that clip is gone")
    if new != old:
        new.parent.mkdir(parents=True, exist_ok=True)
        old.replace(new)
    new.with_suffix(".txt").write_text(text + "\n", encoding="utf-8")
    old.with_suffix(".draft").unlink(missing_ok=True)
    return {}


def delete(data):
    path = clip_path(data["voice"], data.get("kind", "train"), data.get("mood", "neutral"), data["id"])
    for suffix in (".wav", ".txt", ".draft"):
        path.with_suffix(suffix).unlink(missing_ok=True)
    return {}


def add_voice(data):
    name = ds.safe(data["name"])
    if name.startswith("_"):
        raise ValueError("names starting with _ are reserved for examples")
    if len(data.get("consent", "").strip()) < 10:
        raise ValueError("write who agreed, and when (that is the consent note)")
    ds.give_consent(name, data["consent"])
    return {"voice": name}


def setup_state():
    parts = [{"id": k, "label": c["label"], "licence": c["licence"], "note": c["note"], "gb": c["model"]["gb"],
              "repo": c["model"]["repo"], "has_env": "venv" in c, "env": paths.env_ready(k), "model": paths.model_ready(k)}
             for k, c in paths.COMPONENTS.items()]
    return {"home": str(paths.HOME), "parts": parts, "uv": bool(shutil.which("uv")), "git": bool(shutil.which("git"))}


def start_setup(data):
    names = [n for n in data.get("parts", []) if n in paths.COMPONENTS]
    if not names:
        raise ValueError("nothing to set up")
    JOB.start("setting up " + ", ".join(names), "setup.py", *names)
    return {}


def start_train(data):
    voice = ds.safe(data["voice"])
    if data["engine"] not in ds.ENGINES or data["layout"] not in ds.LAYOUTS:
        raise ValueError("unknown engine or layout")
    args = ["--voice", voice, "--engine", data["engine"], "--layout", data["layout"]]
    if data.get("steps"):
        args += ["--steps", str(max(1, int(data["steps"])))]
    if data.get("full") and data["engine"] == "chatterbox":
        args.append("--full")
    if data.get("smoke"):
        args.append("--smoke")
    JOB.start(f"training {ds.ENGINES[data['engine']]} on {voice}", "train.py", *args)
    return {}


def start_compare(data):
    voice = ds.safe(data["voice"])
    if not any((ds.RECORD / voice).glob("*.wav")):
        raise ValueError("record at least the reference clip de_neutral first")
    args = ["--speaker", voice] + (["--example"] if voice.startswith("_") else [])
    JOB.start(f"rendering test lines for {voice}", "compare.py", *args)
    return {}


def start_transcribe(data):
    voice = ds.safe(data["voice"])
    JOB.start(f"writing down what the imported clips say ({voice})", "draft.py", voice)
    return {}


POSTS = {"/api/voice": add_voice, "/api/clip": confirm, "/api/delete": delete, "/api/train": start_train,
         "/api/setup": start_setup, "/api/compare": start_compare, "/api/transcribe": start_transcribe,
         "/api/stop": lambda data: JOB.stop() or {}}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _local(self):
        # no other web page may talk to this server (DNS rebinding, cross-site posts)
        port = self.server.server_address[1]
        return self.headers.get("Host") in (f"127.0.0.1:{port}", f"localhost:{port}")

    def _send(self, code, body, kind="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _file(self, path):
        if not path.is_file():
            return self._send(404, {"error": "not found"})
        kind = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        if kind == "text/html":
            kind += "; charset=utf-8"
        self._send(200, path.read_bytes(), kind)

    def do_GET(self):
        if not self._local():
            return self._send(403, {"error": "local use only"})
        url = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            if url.path == "/":
                return self._file(paths.CODE / "web" / "studio.html")
            if url.path == "/api/state":
                return self._send(200, state(q.get("voice")))
            if url.path == "/api/setup":
                return self._send(200, setup_state())
            if url.path == "/api/job":
                return self._send(200, JOB.state())
            if url.path == "/audio":
                return self._file(clip_path(q["voice"], q["kind"], q.get("mood", "neutral"), q["id"]))
            if url.path.startswith("/out/"):
                path = (OUT / unquote(url.path[5:])).resolve()
                if OUT.resolve() in path.parents:
                    return self._file(path)
            self._send(404, {"error": "not found"})
        except (KeyError, ValueError, StopIteration) as e:
            self._send(400, {"error": str(e)})

    def do_POST(self):
        # a custom header cannot be sent cross-site without permission, which this server never gives
        if not self._local() or self.headers.get("X-Studio") != "1":
            return self._send(403, {"error": "local use only"})
        url = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            size = int(self.headers.get("Content-Length", 0))
            if size > LIMIT:
                raise ValueError("file too large (500 MB at most)")
            body = self.rfile.read(size)
            if url.path == "/api/record":
                return self._send(200, record(q, body))
            if url.path == "/api/import":
                return self._send(200, import_file(q, body))
            if url.path in POSTS:
                return self._send(200, POSTS[url.path](json.loads(body or b"{}")))
            self._send(404, {"error": "not found"})
        except Exception as e:  # show the reason on the page
            self._send(400, {"error": str(e) or type(e).__name__})


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-browser", action="store_true")
    args = ap.parse_args()
    ROOT.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    url = f"http://127.0.0.1:{args.port}/"
    print(f"Voice studio: {url}   data: {ROOT}   (Ctrl+C ends it)", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        JOB.stop()


if __name__ == "__main__":
    main()
