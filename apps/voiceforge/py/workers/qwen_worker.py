"""Qwen3-TTS 1.7B: zero-shot voice clone; with a "model" folder in the jobs file, a fine-tuned voice."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common

import soundfile as sf
import torch

MODEL = os.path.join(os.environ["VOICEFORGE_HOME"], "models", "qwen")
TUNED = json.load(open(sys.argv[1], encoding="utf-8")).get("model")
LANGUAGE = {"de": "German", "en": "English"}
prompts = {}


def load():
    from qwen_tts import Qwen3TTSModel
    return Qwen3TTSModel.from_pretrained(TUNED or MODEL, device_map="cuda:0", dtype=torch.bfloat16,
                                         attn_implementation="sdpa")


def render(model, job):
    text = f"({job['tag']}) {job['text']}" if job.get("tag") else job["text"]
    if TUNED:  # the voice is built into the model
        wavs, rate = model.generate_custom_voice(text=text, language=LANGUAGE[job["lang"]], speaker="custom",
                                                 max_new_tokens=2048)
    else:
        key = (job["ref"], job["ref_text"])
        if key not in prompts:
            # without a transcript only the speaker embedding is used
            prompts[key] = model.create_voice_clone_prompt(ref_audio=job["ref"], ref_text=job["ref_text"],
                                                           x_vector_only_mode=not job["ref_text"])
        wavs, rate = model.generate_voice_clone(text=text, language=LANGUAGE[job["lang"]],
                                                voice_clone_prompt=prompts[key], max_new_tokens=2048)
    sf.write(job["out"], wavs[0], rate)


common.main(load, render)
