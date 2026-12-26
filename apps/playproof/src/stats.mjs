// Frame-time statistics. Input: wall-clock milliseconds per frame, as sampled by the runner.

/** Nearest-rank percentile of a list of numbers (p in 0..100). */
export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

const round = (n) => Math.round(n * 100) / 100;

export function frameStats(ms) {
  if (!ms || !ms.length) return null;
  const avg = ms.reduce((a, b) => a + b, 0) / ms.length;
  return {
    frames: ms.length,
    avg_ms: round(avg),
    p50_ms: round(percentile(ms, 50)),
    p95_ms: round(percentile(ms, 95)),
    p99_ms: round(percentile(ms, 99)),
    worst_ms: round(Math.max(...ms)),
    fps_avg: round(avg > 0 ? 1000 / avg : 0),
    over_33ms: ms.filter((m) => m > 33.4).length,
  };
}
