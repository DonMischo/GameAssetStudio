"""Chatterbox: multilingual v3 text-to-speech clone, or voice conversion for jobs that have a 'src' recording.

With a "model" folder in the jobs file, a fine-tuned t3.safetensors replaces the base speech model.
Every output carries Resemble's inaudible Perth watermark (built into the library).
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common

import soundfile as sf

MODEL = os.path.join(os.environ["VOICEFORGE_HOME"], "models", "chatterbox")
DATA = json.load(open(sys.argv[1], encoding="utf-8"))
CONVERT = "src" in DATA["jobs"][0]
TUNED = DATA.get("model")


def load():
    if CONVERT:
        from chatterbox.vc import ChatterboxVC
        return ChatterboxVC.from_local(MODEL, "cuda")
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS
    model = ChatterboxMultilingualTTS.from_local(MODEL, "cuda", t3_model="v3")
    if TUNED:
        from safetensors.torch import load_file
        model.t3.load_state_dict(load_file(os.path.join(TUNED, "t3.safetensors")))
        model.t3.to("cuda").eval()
    return model


def render(model, job):
    if CONVERT:
        wav = model.generate(job["src"], target_voice_path=job["ref"])
    else:
        text = f"({job['tag']}) {job['text']}" if job.get("tag") else job["text"]
        wav = model.generate(text, language_id=job["lang"], audio_prompt_path=job["ref"])
    sf.write(job["out"], wav.squeeze(0).cpu().numpy(), model.sr)


common.main(load, render)
