"""Baseline: the Kokoro 'victoria' voice already installed in ../kokoro (German only, CPU)."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common

import numpy as np
import soundfile as sf
import torch


def load():
    voices = json.load(open(sys.argv[1], encoding="utf-8"))["jobs"][0]["voices"]
    from kokoro import KModel, KPipeline
    k = os.path.join(voices, "kokoro")
    km = KModel(repo_id="hexgrad/Kokoro-82M", config=os.path.join(k, "model", "config.json"),
                model=os.path.join(k, "victoria", "model.pth")).eval()
    pl = KPipeline(lang_code="d", repo_id="hexgrad/Kokoro-82M", model=km)
    g = pl.g2p
    pl.g2p = lambda t: (lambda ps, tok: (ps.replace("\u028f", "y"), tok))(*g(t))  # short-u patch, as in kokoro/synth.py
    return pl, torch.load(os.path.join(k, "victoria", "victoria.pt"), map_location="cpu", weights_only=True)


def render(model, job):
    pipeline, voice = model
    chunks = [a for _, _, a in pipeline(job["text"], voice=voice, speed=job["speed"]) if a is not None]
    sf.write(job["out"], np.concatenate([np.asarray(c) for c in chunks]), 24000)


common.main(load, render, need_gpu=False)
