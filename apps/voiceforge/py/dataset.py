"""The voices on disk: sentences to read, recordings, consent, trained models.

training/<voice>/<mood>/<id>.wav + <id>.txt     training clips (an import that is not checked yet has <id>.draft)
recordings/<voice>/<lang>_<mood>.wav            reference clips for zero-shot cloning
trained/<voice>/<name>/model.json               trained models
"""
import json
import re
from pathlib import Path

import soundfile as sf

import paths

ROOT = paths.HOME  # the user's material
TEXTS = paths.CODE / "texts"
TRAIN = ROOT / "training"
RECORD = ROOT / "recordings"
TRAINED = ROOT / "trained"
MOODS = ["neutral", "happy", "angry", "sad", "scared"]
ENGINES = {"voxcpm": "VoxCPM2", "chatterbox": "Chatterbox", "qwen": "Qwen3-TTS"}
LAYOUTS = {"tagged": "one model, moods tagged", "plain": "one model, no tags", "per-mood": "one model per mood"}


def safe(name):
    """A folder or clip name that cannot leave its folder."""
    name = re.sub(r"[^A-Za-z0-9ÄÖÜäöüß_-]+", "-", str(name)).strip("-")
    if not name or len(name) > 40:
        raise ValueError("names need 1 to 40 letters, digits, - or _")
    return name


def mood_of(value):
    if value not in MOODS:
        raise ValueError(f"unknown mood '{value}'")
    return value


def sentences():
    out = []
    for lang in ("de", "en"):
        for raw in (TEXTS / f"{lang}.txt").read_text(encoding="utf-8-sig").splitlines():
            if not raw.strip() or raw.startswith("#"):
                continue
            sid, mood, text = (p.strip() for p in raw.split("|", 2))
            for m in MOODS if mood == "all" else [mood]:
                out.append({"id": sid, "mood": m, "text": text, "lang": lang})
    return out


def voices():
    found = set()
    for base in (TRAIN, RECORD):
        if base.is_dir():
            found |= {d.name for d in base.iterdir() if d.is_dir()}
    return sorted(found, key=str.lower)


def consent(voice):
    for base in (TRAIN, RECORD):
        f = base / voice / "consent.txt"
        if f.is_file() and f.read_text(encoding="utf-8-sig").strip():
            return f.read_text(encoding="utf-8-sig").strip()
    return None


def give_consent(voice, text):
    for base in (TRAIN, RECORD):
        (base / voice).mkdir(parents=True, exist_ok=True)
        (base / voice / "consent.txt").write_text(text.strip() + "\n", encoding="utf-8")


def language_of(clip_id):
    """Sentence ids of en.txt start with e; imports are called imp-<lang>-<n>."""
    return "en" if re.match(r"(e\d|imp-en-)", clip_id) else "de"


def clips(voice, drafts=False):
    """Training clips with their checked text; with drafts=True the unchecked imports instead."""
    out = []
    for mood in MOODS:
        for wav in sorted((TRAIN / voice / mood).glob("*.wav")):
            text = wav.with_suffix(".draft" if drafts else ".txt")
            if not text.is_file():
                continue
            out.append({"path": wav, "id": wav.stem, "mood": mood, "lang": language_of(wav.stem),
                        "text": " ".join(text.read_text(encoding="utf-8-sig").split()),
                        "seconds": sf.info(wav).duration})
    return out


def models(voice):
    out = []
    for f in sorted((TRAINED / voice).glob("*/model.json")):
        info = json.loads(f.read_text(encoding="utf-8"))
        out.append(dict(info, dir=f.parent))
    return out
