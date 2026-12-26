"""Audio helpers shared by the comparison and the studio (run in venvs/base)."""
import av
import numpy as np
import soundfile as sf

AUDIO = {".wav", ".flac", ".mp3", ".m4a", ".ogg", ".opus", ".aac", ".mp4", ".webm"}


def load_audio(path, rate=48000):
    """Any format -> mono float32."""
    chunks = []
    with av.open(str(path)) as box:
        res = av.AudioResampler(format="flt", layout="mono", rate=rate)
        for frame in box.decode(audio=0):
            chunks += [f.to_ndarray()[0] for f in res.resample(frame)]
        chunks += [f.to_ndarray()[0] for f in res.resample(None)]
    if not chunks:
        raise ValueError("no audio in file")
    return np.concatenate(chunks).astype(np.float32), rate


def save_wav(path, x, rate):
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(path, x, rate, subtype="PCM_16")


def frame_db(x, rate):
    n = max(1, int(rate * 0.02))
    frames = x[: len(x) // n * n].reshape(-1, n)
    return 10 * np.log10(np.mean(frames ** 2, axis=1) + 1e-12), n


def clean(x, rate):
    """Trim the silence at both ends and level the peak; returns (samples, warnings)."""
    warn = []
    if np.mean(np.abs(x) >= 0.999) > 0.0001:
        warn.append("clipped: record with less gain")
    db, n = frame_db(x, rate)
    loud = np.nonzero(db > max(db.max() - 40, -60))[0] if len(db) else []
    if not len(loud):
        raise ValueError("recording is silent")
    floor, speech = np.percentile(db, 5), np.percentile(db, 90)
    if speech - floor < 35:
        warn.append(f"noisy or roomy: speech is only {speech - floor:.0f} dB above the quietest parts (want 40+)")
    pad = int(rate * 0.2)
    x = x[max(0, loud[0] * n - pad): (loud[-1] + 1) * n + pad]
    return x * (10 ** (-1 / 20) / max(1e-6, np.abs(x).max())), warn


def split(x, rate, longest=15.0, pause=0.45):
    """Cut a long recording at its pauses into pieces of at most `longest` seconds."""
    db, n = frame_db(x, rate)
    if not len(db):
        return []
    voiced = db > max(db.max() - 35, -55)
    gap = int(pause / 0.02)
    phrases, start, quiet = [], None, 0
    for i, v in enumerate(voiced):
        if v:
            start, quiet = (i if start is None else start), 0
        elif start is not None:
            quiet += 1
            if quiet >= gap:
                phrases.append((start, i - quiet + 1))
                start = None
    if start is not None:
        phrases.append((start, len(voiced) - quiet))
    pieces = []
    for a, b in phrases:  # join short phrases, up to about 8 s
        if pieces and (b - pieces[-1][0]) * 0.02 <= min(8.0, longest):
            pieces[-1][1] = b
        else:
            pieces.append([a, b])
    out = []
    for a, b in pieces:
        while (b - a) * 0.02 > longest:  # no pause at all: cut at the quietest point of the window
            lo, hi = a + int(longest * 25), a + int(longest * 50)
            cut = lo + int(np.argmin(db[lo:hi]))
            out.append((a, cut))
            a = cut
        out.append((a, b))
    pad = int(rate * 0.2)
    return [x[max(0, a * n - pad): b * n + pad] for a, b in out if (b - a) * 0.02 >= 0.8]


def level(path):
    """Same loudness for every engine, so louder does not sound better. Returns (peak dB, seconds)."""
    x, rate = sf.read(path, dtype="float32", always_2d=True)
    x = x.mean(axis=1)
    db, _ = frame_db(x, rate)
    if not len(db) or db.max() < -60:
        return -120.0, len(x) / rate
    active = 10 * np.log10(np.mean(10 ** (db[db > db.max() - 40] / 10)))
    gain = min(10 ** ((-20 - active) / 20), 10 ** (-1 / 20) / max(1e-6, np.abs(x).max()))
    sf.write(path, x * gain, rate, subtype="PCM_16")
    return float(db.max()), len(x) / rate
