"""VoxCPM2: zero-shot voice clone, 48 kHz; with a "lora" folder in the jobs file, a fine-tuned voice."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common

import soundfile as sf

MODEL = os.path.join(os.environ["VOICEFORGE_HOME"], "models", "voxcpm")
LORA = json.load(open(sys.argv[1], encoding="utf-8")).get("model")


def load():
    from voxcpm import VoxCPM
    extra = {}
    if LORA:
        from voxcpm.model.voxcpm2 import LoRAConfig
        with open(os.path.join(LORA, "lora_config.json"), encoding="utf-8") as f:
            settings = json.load(f)["lora_config"]
        extra = {"lora_config": LoRAConfig(**settings),
                 "lora_weights_path": os.path.join(LORA, "lora_weights.safetensors")}
    return VoxCPM.from_pretrained(os.path.abspath(MODEL), load_denoiser=False, optimize=False, **extra)


def render(model, job):
    extra = {}
    # "ultimate cloning" (clip plus transcript) continues the clip; a mood tag has to come from the model instead
    if job["ref_text"] and not job.get("tag"):
        extra = {"prompt_wav_path": job["ref"], "prompt_text": job["ref_text"]}
    text = f"({job['tag']}) {job['text']}" if job.get("tag") else job["text"]
    wav = model.generate(text=text, reference_wav_path=job["ref"], cfg_value=2.0, inference_timesteps=10, **extra)
    sf.write(job["out"], wav, model.tts_model.sample_rate)


common.main(load, render)
