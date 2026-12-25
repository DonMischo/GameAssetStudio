// Before/after: did a change do what it was meant to do? Numbers, lint findings that appeared or
// disappeared, and one picture with both versions on the same time axis and the same colour scale.

import { analyze, type Stats } from './analyze';
import { lintAudio, type LintFinding, type LintOpts } from './lint';
import { renderSpectrogram, type SpectrogramImage, type SpectrogramOpts } from './spectrogram';
import type { Stereo } from './types';

export interface Comparison {
  /** true when both renders hold exactly the same samples */ identical: boolean;
  before: Summary;
  after: Summary;
  delta: { seconds: number; peakDb: number; rmsDb: number; centroidHz: number; bands: Stats['bands'] };
  /** where the two differ, in seconds (100 ms resolution), largest changes first; levels are after minus before */
  changed: { start: number; end: number; rmsDeltaDb: number }[];
  lintFixed: string[];
  lintNew: string[];
}

interface Summary {
  seconds: number;
  peakDb: number;
  rmsDb: number;
  centroidHz: number;
  pitch: string | null;
  bands: Stats['bands'];
  lint: LintFinding[];
}

const round = (x: number, d = 2): number => +x.toFixed(d);

function summary(st: Stereo, lint: LintOpts): Summary {
  const a = analyze(st.l, st.r, st.sr);
  return {
    seconds: a.durationSec, peakDb: a.peakDb, rmsDb: a.rmsDb, centroidHz: a.centroidHz,
    pitch: a.pitchNote ? `${a.pitchNote} (${a.pitchHz} Hz)` : null, bands: a.bands,
    lint: lintAudio(st.l, st.r, st.sr, lint),
  };
}

/** Stretches of 100 ms windows whose samples differ, with the level change in each. */
function changedSections(a: Stereo, b: Stereo): Comparison['changed'] {
  const win = Math.max(1, Math.round(a.sr * 0.1));
  const n = Math.max(a.l.length, b.l.length);
  const out: { start: number; end: number; ea: number; eb: number }[] = [];
  for (let s = 0; s < n; s += win) {
    let diff = 0, ea = 0, eb = 0;
    for (let i = s; i < s + win && i < n; i++) {
      const al = a.l[i] ?? 0, ar = a.r[i] ?? 0, bl = b.l[i] ?? 0, br = b.r[i] ?? 0;
      diff += (al - bl) ** 2 + (ar - br) ** 2;
      ea += al * al + ar * ar;
      eb += bl * bl + br * br;
    }
    // below -60 dB relative to the window's own level the two are the same to the ear
    if (diff <= (ea + eb) * 0.5e-6 + win * 1e-10) continue;
    const last = out[out.length - 1];
    if (last && s - last.end <= win * 2) { last.end = s + win; last.ea += ea; last.eb += eb; }
    else out.push({ start: s, end: s + win, ea, eb });
  }
  return out
    .map((x) => ({ start: round(x.start / a.sr, 1), end: round(Math.min(x.end, n) / a.sr, 1), rmsDeltaDb: round(10 * Math.log10((x.eb + 1e-9) / (x.ea + 1e-9)), 1) }))
    .sort((p, q) => Math.abs(q.rmsDeltaDb) * (q.end - q.start) - Math.abs(p.rmsDeltaDb) * (p.end - p.start))
    .slice(0, 8);
}

export function compareAudio(before: Stereo, after: Stereo, lint: LintOpts = {}): Comparison {
  if (before.sr !== after.sr) throw new Error(`sample rates differ (${before.sr} and ${after.sr} Hz); convert one of them first`);
  const a = summary(before, lint), b = summary(after, lint);
  const identical = before.l.length === after.l.length && before.l.every((v, i) => v === after.l[i]) && before.r.every((v, i) => v === after.r[i]);
  const codes = (f: LintFinding[]) => new Set(f.filter((x) => x.code !== 'ok').map((x) => x.code));
  const ca = codes(a.lint), cb = codes(b.lint);
  return {
    identical,
    before: a,
    after: b,
    delta: {
      seconds: round(b.seconds - a.seconds, 3), peakDb: round(b.peakDb - a.peakDb), rmsDb: round(b.rmsDb - a.rmsDb), centroidHz: Math.round(b.centroidHz - a.centroidHz),
      bands: { sub: round(b.bands.sub - a.bands.sub, 4), low: round(b.bands.low - a.bands.low, 4), mid: round(b.bands.mid - a.bands.mid, 4), high: round(b.bands.high - a.bands.high, 4), air: round(b.bands.air - a.bands.air, 4) },
    },
    changed: identical ? [] : changedSections(before, after),
    lintFixed: [...ca].filter((c) => !cb.has(c)),
    lintNew: [...cb].filter((c) => !ca.has(c)),
  };
}

/** Before on top, after below: same time axis (the longer of the two) and same colour scale. */
export function renderComparison(before: Stereo, after: Stereo, o: Omit<SpectrogramOpts, 'refDb'> = {}): SpectrogramImage {
  const len = Math.max(before.l.length, after.l.length);
  const pad = (x: Float32Array): Float32Array => {
    if (x.length === len) return x;
    const out = new Float32Array(len);
    out.set(x);
    return out;
  };
  const a = [pad(before.l), pad(before.r)] as const, b = [pad(after.l), pad(after.r)] as const;
  let top = renderSpectrogram(a[0], a[1], before.sr, o);
  let bottom = renderSpectrogram(b[0], b[1], after.sr, o);
  const ref = Math.max(top.refDb, bottom.refDb);
  if (top.refDb !== ref) top = renderSpectrogram(a[0], a[1], before.sr, { ...o, refDb: ref });
  if (bottom.refDb !== ref) bottom = renderSpectrogram(b[0], b[1], after.sr, { ...o, refDb: ref });

  // an orange bar between the two, so it is plain where one ends and the other starts
  const SEP = 6;
  const W = top.width, H = top.height + SEP + bottom.height;
  const rgba = new Uint8Array(W * H * 4);
  rgba.set(top.rgba, 0);
  for (let i = W * top.height; i < W * (top.height + SEP); i++) rgba.set([250, 170, 40, 255], i * 4);
  rgba.set(bottom.rgba, W * (top.height + SEP) * 4);
  return { ...top, height: H, rgba, refDb: ref };
}
