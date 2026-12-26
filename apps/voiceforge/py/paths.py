"""Where the code is and where the user's material is.

The repo holds only code. Environments, models, recordings and trained voices go into the data folder:
VOICEFORGE_HOME, else the folder named in apps/voiceforge/home.txt, else apps/voiceforge/data (both ignored by git).
"""
import json
import os
from pathlib import Path

CODE = Path(__file__).resolve().parent


def _home():
    if os.environ.get("VOICEFORGE_HOME"):
        return Path(os.environ["VOICEFORGE_HOME"]).resolve()
    pointer = CODE.parent / "home.txt"
    if pointer.is_file() and pointer.read_text(encoding="utf-8-sig").strip():
        return Path(pointer.read_text(encoding="utf-8-sig").strip()).resolve()
    return CODE.parent / "data"


HOME = _home()
COMPONENTS = json.loads((CODE / "components.json").read_text(encoding="utf-8"))


def venv_python(venv):
    return HOME / "venvs" / venv / "Scripts" / "python.exe"


def env_ready(key):
    c = COMPONENTS[key]
    return "venv" not in c or (HOME / "venvs" / c["venv"] / "Lib" / "site-packages" / c["package"]).is_dir()


def model_ready(key):
    c = COMPONENTS[key]
    model = all((HOME / "models" / key / f).is_file() for f in c["model"]["files"])
    return model and ("extra" not in c or (HOME / c["extra"]["dir"]).is_dir())


def ready(key):
    return env_ready(key) and model_ready(key)


def any_engine_python():
    """An engine environment that can run Whisper."""
    return next((venv_python(COMPONENTS[k]["venv"]) for k in ("qwen", "voxcpm", "chatterbox") if env_ready(k)), None)
