"""Shared worker loop: load the model once, render every job, keep going if one line fails."""
import json
import sys
import time
import traceback

import torch


def main(load, render, need_gpu=True):
    """load() -> model; render(model, job) writes job['out']. Exit code 1 if any job failed."""
    if need_gpu and not torch.cuda.is_available():
        sys.exit("no CUDA GPU visible to this environment")
    jobs = json.load(open(sys.argv[1], encoding="utf-8"))["jobs"]
    t0 = time.time()
    model = load()
    print(f"model loaded in {time.time() - t0:.0f} s", flush=True)
    failed = 0
    for i, job in enumerate(jobs, 1):
        t = time.time()
        try:
            torch.manual_seed(job.get("seed", 0))
            render(model, job)
            print(f"  {i}/{len(jobs)} {time.time() - t:.1f} s {job['out']}", flush=True)
        except Exception:
            failed += 1
            print(f"  {i}/{len(jobs)} FAILED {job['out']}\n{traceback.format_exc()}", flush=True)
    if need_gpu:
        print(f"peak GPU memory {torch.cuda.max_memory_allocated() / 1e9:.1f} GB", flush=True)
    sys.exit(1 if failed else 0)
