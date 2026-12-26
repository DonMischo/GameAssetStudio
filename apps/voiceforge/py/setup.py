"""Installs engines and downloads their models into the data folder.  setup.py [qwen voxcpm chatterbox whisper]

Without names: everything that is missing. Needs uv (and git for Chatterbox). Only downloads; nothing is sent.
Run with venvs/base (the studio and the command line do that).
"""
import os
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import paths
from paths import COMPONENTS, HOME

ENV = dict(os.environ, UV_CACHE_DIR=str(HOME / ".cache" / "uv"), HF_HOME=str(HOME / ".cache" / "hf"),
           HF_HUB_DISABLE_TELEMETRY="1")


def uv(*args):
    print("> uv " + " ".join(args), flush=True)
    if subprocess.run(["uv", *args], env=ENV).returncode:
        raise RuntimeError(f"uv {args[0]} {args[1]} failed, see the messages above")


def install_env(c):
    py = paths.venv_python(c["venv"])
    if not py.is_file():
        uv("venv", "--python", "3.12", str(HOME / "venvs" / c["venv"]))
    uv("pip", "install", "--python", str(py), f"torch=={c['torch']}", f"torchaudio=={c['torch']}",
       "--index-url", f"https://download.pytorch.org/whl/{c['cuda']}")
    uv("pip", "install", "--python", str(py), *c["packages"])


def download(key, c):
    os.environ["HF_HOME"], os.environ["HF_HUB_DISABLE_TELEMETRY"] = ENV["HF_HOME"], "1"
    from huggingface_hub import snapshot_download
    m = c["model"]
    print(f"--- {m['repo']}@{m['revision'][:8]}, about {m['gb']} GB", flush=True)
    snapshot_download(repo_id=m["repo"], revision=m["revision"], allow_patterns=m.get("patterns"),
                      local_dir=HOME / "models" / key)
    extra = c.get("extra")
    if extra and not (HOME / extra["dir"]).is_dir():
        # Chatterbox's Chinese tokenizer fetches this on first load, even offline; put it there once instead
        print(f"--- {extra['url']}", flush=True)
        target = HOME / extra["dir"]
        part = target.with_name(target.name + ".part")
        part.mkdir(parents=True, exist_ok=True)
        archive = part.parent / "download.zip"
        urllib.request.urlretrieve(extra["url"], archive)
        with zipfile.ZipFile(archive) as z:
            z.extractall(part)
        archive.unlink()
        part.rename(target)


def main():
    names = sys.argv[1:] or [k for k in COMPONENTS if not paths.ready(k)]
    if unknown := [n for n in names if n not in COMPONENTS]:
        sys.exit(f"unknown: {', '.join(unknown)} (choose from {', '.join(COMPONENTS)})")
    if not shutil.which("uv"):
        sys.exit("uv is not installed: https://docs.astral.sh/uv/")
    failed = []
    for key in names:
        c = COMPONENTS[key]
        print(f"\n=== {c['label']} ({c['licence']})", flush=True)
        try:
            if c.get("git") and not paths.env_ready(key) and not shutil.which("git"):
                raise RuntimeError("git is not installed")
            if "venv" in c and not paths.env_ready(key):
                install_env(c)
            if not paths.model_ready(key):
                download(key, c)
            print(f"=== {key} ready", flush=True)
        except Exception as e:  # one failed part must not stop the others
            failed.append(key)
            print(f"FAILED {key}: {e}", flush=True)
    if failed:
        sys.exit(f"not set up: {', '.join(failed)}")
    print("\nSetup done.")


if __name__ == "__main__":
    main()
