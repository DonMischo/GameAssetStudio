"""Writes down (Whisper) what imported clips say, as a draft to correct.  draft.py <voice>"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compare
import dataset as ds

todo = [c for c in ds.clips(ds.safe(sys.argv[1]), drafts=True) if not c["text"]]
print(f"{len(todo)} clip(s) to write down", flush=True)
compare.WORK.mkdir(parents=True, exist_ok=True)
heard, problem = compare.transcribe([(c["path"], c["lang"]) for c in todo])
for c in todo:
    if c["path"] in heard:
        c["path"].with_suffix(".draft").write_text(heard[c["path"]] + "\n", encoding="utf-8")
if problem:
    sys.exit(f"Whisper {problem}")
print("done: check each text on the Import tab")
