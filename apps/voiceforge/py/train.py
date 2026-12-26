"""Fine-tunes one engine on one voice.  train.py --voice goblin --engine voxcpm --layout tagged

Layouts: tagged = one model, each text starts with its mood in brackets; plain = one model, no tags;
per-mood = one model for every mood that has enough clips. Run with venvs/base (the studio does that).
"""
import argparse
import json
import os
import random
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dataset as ds
import paths
from audio import load_audio, save_wav

ROOT = ds.ROOT
STEPS = {"voxcpm": 1000, "chatterbox": 1000, "qwen": 10}  # qwen counts passes over all clips (epochs)
MINIMUM = 8  # clips per model; fewer only proves that the code runs


def python(venv):
    return str(ROOT / "venvs" / venv / "Scripts" / "python.exe")


def run(args, **extra):
    env = dict(os.environ, HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
               HF_HOME=str(ROOT / ".cache" / "hf"), PKUSEG_HOME=str(ROOT / ".cache" / "pkuseg"),
               TOKENIZERS_PARALLELISM="false", **extra)
    print("> " + " ".join(args), flush=True)
    # -X utf8: -I ignores PYTHONUTF8, and without it German texts would be read as cp1252
    r = subprocess.run([args[0], "-X", "utf8", "-u", "-I", *args[1:]], env=env)
    if r.returncode:
        raise SystemExit(f"training step failed (exit {r.returncode}), see the messages above")


def jsonl(path, rows):
    path.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")


def train_voxcpm(clips, out, work, steps, args):
    rng, rows = random.Random(1), []
    for c in clips:
        row = {"audio": str(c["path"]), "text": c["train_text"], "duration": c["seconds"]}
        # the trainer's docs: 30 to 50% of the samples with another clip of the same voice as reference
        others = [o for o in clips if o["mood"] == c["mood"] and o["path"] != c["path"]]
        if others and rng.random() < 0.4:
            other = rng.choice(others)
            row.update(ref_audio=str(other["path"]), ref_duration=other["seconds"])
        rows.append(row)
    jsonl(work / "train.jsonl", rows)
    config = {
        "pretrained_path": str(ROOT / "models" / "voxcpm"), "train_manifest": str(work / "train.jsonl"),
        "val_manifest": None, "sample_rate": 16000, "out_sample_rate": 48000, "batch_size": 2,
        "grad_accum_steps": 8, "num_workers": 0, "preprocessing_num_workers": 1, "num_iters": steps,
        "max_steps": steps, "log_interval": 10, "valid_interval": steps + 1, "save_interval": steps + 1,
        "learning_rate": 0.0001, "weight_decay": 0.01, "warmup_steps": max(1, min(100, steps // 10)),
        "max_batch_tokens": 8192, "max_grad_norm": 1.0, "save_path": str(work / "checkpoints"),
        "tensorboard": str(work / "logs"), "lambdas": {"loss/diff": 1.0, "loss/stop": 1.0},
        "lora": {"enable_lm": True, "enable_dit": True, "enable_proj": False, "r": 32, "alpha": 32, "dropout": 0.0},
    }
    (work / "config.yaml").write_text(json.dumps(config, indent=1), encoding="utf-8")  # JSON is valid YAML
    run([python("voxcpm"), str(paths.CODE / "vendor" / "train_voxcpm_finetune.py"), "--config_path",
         str(work / "config.yaml")])
    latest = work / "checkpoints" / "latest"
    for name in ("lora_weights.safetensors", "lora_config.json"):
        shutil.copy2(latest / name, out / name)


def train_chatterbox(clips, out, work, steps, args):
    usable = [c for c in clips if 2 <= c["seconds"] <= 20]
    if len(usable) < 2:
        raise SystemExit("Chatterbox needs at least two clips of 2 to 20 seconds")
    if len(usable) < len(clips):
        print(f"note: {len(clips) - len(usable)} clip(s) shorter than 2 s or longer than 20 s left out")
    jsonl(work / "train.jsonl", [{"audio_filepath": str(c["path"]), "text": c["train_text"],
                                  "language_id": c["lang"], "speaker": args.voice} for c in usable])
    run([python("chatterbox"), "-m", "chatterbox.finetune", str(work / "train.jsonl"), str(out / "t3.safetensors"),
         "--model", "multilingual-v3", "--base-dir", str(ROOT / "models" / "chatterbox"), "--steps", str(steps)]
        + (["--full"] if args.full else []))


def train_qwen(clips, out, work, epochs, args):
    # one fixed reference clip for all samples, 24 kHz (Qwen's advice); the longest neutral one
    pool = [c for c in clips if c["mood"] == "neutral"] or clips
    reference = max(pool, key=lambda c: c["seconds"])
    save_wav(work / "ref24k.wav", load_audio(reference["path"], 24000)[0], 24000)
    jsonl(work / "raw.jsonl", [{"audio": str(c["path"]), "text": c["train_text"],
                                "ref_audio": str(work / "ref24k.wav")} for c in clips])
    base = ROOT / "models" / "qwen"
    run([python("qwen"), str(paths.CODE / "vendor" / "qwen" / "prepare_data.py"), "--tokenizer_model_path",
         str(base / "speech_tokenizer"), "--input_jsonl", str(work / "raw.jsonl"),
         "--output_jsonl", str(work / "train.jsonl")])
    run([python("qwen"), str(paths.CODE / "workers" / "qwen_train.py"), "--init_model_path", str(base),
         "--output_model_path", str(out), "--train_jsonl", str(work / "train.jsonl"),
         "--num_epochs", str(epochs), "--speaker_name", "custom"])


TRAINERS = {"voxcpm": train_voxcpm, "chatterbox": train_chatterbox, "qwen": train_qwen}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--voice", required=True)
    ap.add_argument("--engine", required=True, choices=list(ds.ENGINES))
    ap.add_argument("--layout", default="plain", choices=list(ds.LAYOUTS))
    ap.add_argument("--steps", type=int, help="training steps (qwen: epochs); default " + str(STEPS))
    ap.add_argument("--full", action="store_true", help="chatterbox: train all of its speech model, not only the head")
    ap.add_argument("--smoke", action="store_true", help="allow a handful of clips, to try that the code runs")
    args = ap.parse_args()
    args.voice = ds.safe(args.voice)
    if not ds.consent(args.voice):
        sys.exit(f"no consent.txt for '{args.voice}'")
    if not paths.ready(args.engine):
        sys.exit(f"{ds.ENGINES[args.engine]} is not set up: use the Setup tab, or 'voiceforge setup {args.engine}'")
    steps = args.steps or STEPS[args.engine]
    minimum = 2 if args.smoke else MINIMUM
    clips = ds.clips(args.voice)
    groups = {m: [c for c in clips if c["mood"] == m] for m in ds.MOODS} if args.layout == "per-mood" else {None: clips}

    done = 0
    for mood, group in groups.items():
        if len(group) < minimum:
            if group or mood is None:
                print(f"skipped {mood or args.voice}: {len(group)} clip(s), need {minimum}")
            continue
        name = f"{args.engine}-{args.layout}" + (f"-{mood}" if mood else "")
        for c in group:
            c["train_text"] = f"({c['mood']}) {c['text']}" if args.layout == "tagged" else c["text"]
        final = ds.TRAINED / args.voice / name
        out, work = final.with_name(name + ".new"), final.with_name(name + ".work")
        for d in (out, work):
            shutil.rmtree(d, ignore_errors=True)
            d.mkdir(parents=True)
        minutes = sum(c["seconds"] for c in group) / 60
        print(f"\n=== {name}: {len(group)} clips, {minutes:.1f} min, {steps} {'epochs' if args.engine == 'qwen' else 'steps'}",
              flush=True)
        t0 = time.time()
        TRAINERS[args.engine](group, out, work, steps, args)
        (out / "model.json").write_text(json.dumps({
            "engine": args.engine, "layout": args.layout, "mood": mood, "clips": len(group),
            "minutes": round(minutes, 2), "steps": steps, "full": args.full, "smoke": args.smoke,
            "trained": time.strftime("%Y-%m-%d %H:%M"), "seconds": round(time.time() - t0)}, indent=1),
            encoding="utf-8")
        # the previous model of this name stays until the new one is complete
        shutil.rmtree(final, ignore_errors=True)
        out.rename(final)
        shutil.rmtree(work, ignore_errors=True)
        print(f"=== {name} done in {time.time() - t0:.0f} s", flush=True)
        done += 1
    if not done:
        sys.exit("nothing was trained: record or import more clips first")


if __name__ == "__main__":
    main()
