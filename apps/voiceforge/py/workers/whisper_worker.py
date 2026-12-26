"""Transcribes rendered files, to catch skipped, repeated or garbled words. Writes <out>: {file: text}."""
import json
import os
import sys

import librosa
import soundfile as sf
import torch

MODEL = os.path.join(os.environ["VOICEFORGE_HOME"], "models", "whisper")
LANGUAGE = {"de": "german", "en": "english"}

from transformers import pipeline
from transformers.pipelines import automatic_speech_recognition

# we pass samples, not files: without this transformers imports torchcodec when it is installed (as in VoxCPM's
# environment), and that fails on Windows without an FFmpeg build
automatic_speech_recognition.is_torchcodec_available = lambda: False

data = json.load(open(sys.argv[1], encoding="utf-8"))
asr = pipeline("automatic-speech-recognition", model=MODEL, dtype=torch.float16, device="cuda:0")
heard = {}
for job in data["jobs"]:
    try:
        wav, rate = sf.read(job["wav"], dtype="float32", always_2d=True)
        # resample here: left to the pipeline, 48 kHz audio came out as nonsense (found with VoxCPM2's output)
        wav = librosa.resample(wav.mean(axis=1), orig_sr=rate, target_sr=16000)
        result = asr({"raw": wav, "sampling_rate": 16000}, return_timestamps=True,
                     generate_kwargs={"language": LANGUAGE[job["lang"]], "task": "transcribe"})
        heard[job["wav"]] = result["text"].strip()
    except Exception as e:  # a failed check must not stop the others
        print(f"  check failed for {job['wav']}: {e}", flush=True)
json.dump(heard, open(data["out"], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
