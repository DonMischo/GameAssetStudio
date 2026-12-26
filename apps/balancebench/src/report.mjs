// Text tables for the terminal and MCP, and one self-contained HTML page (inline SVG, no script, no CDN).
// Every model-supplied string goes through esc(); nothing from the model is put into a <script>.
import { seriesBands, columnSummary, statOf, columnOf } from './analysis.mjs';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (v, d = 1) => (v === null || v === undefined ? '-' : Number.isInteger(v) && Math.abs(v) < 1e7 ? String(v) : (+v).toFixed(d));
const pct = (v) => (v === null ? '-' : `${Math.round(v * 100)}%`);

export function downsample(points, max = 12) {
  if (points.length <= max) return points;
  const out = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round((i * (points.length - 1)) / (max - 1))]);
  return out;
}

// Per variant: marks, measures and a short band table per recorded series.
export function textVariant(prep, res) {
  const lines = [`variant: ${res.label}  (runs ${res.runs}, ticks ${res.ticks})`];
  if (prep.marks.length) {
    lines.push('  marks (time since the mark\'s "from"; runs that never reached it are left out of the stats)');
    lines.push('    name'.padEnd(26) + 'reached'.padStart(9) + 'median'.padStart(10) + 'p10'.padStart(9) + 'p90'.padStart(9));
    for (const m of prep.marks) {
      const s = columnSummary(res.marks[m.name]);
      lines.push(`    ${m.name}`.padEnd(26) + pct(s.reached).padStart(9) + fmt(s.median).padStart(10) + fmt(s.p10).padStart(9) + fmt(s.p90).padStart(9));
    }
  }
  const names = Object.keys(res.measures);
  if (names.length) {
    lines.push('  measures');
    lines.push('    name'.padEnd(26) + 'median'.padStart(10) + 'mean'.padStart(10) + 'p10'.padStart(9) + 'p90'.padStart(9));
    for (const n of names) {
      const s = columnSummary(res.measures[n]);
      lines.push(`    ${n}`.padEnd(26) + fmt(s.median).padStart(10) + fmt(s.mean).padStart(10) + fmt(s.p10).padStart(9) + fmt(s.p90).padStart(9));
    }
  }
  for (const r of prep.record) {
    const pts = downsample(seriesBands(res, r.name));
    lines.push(`  series ${r.name} (p10 / median / p90 at sampled ticks)`);
    for (const p of pts) lines.push(`    tick ${String(p.tick).padStart(7)}  ${fmt(p.p10).padStart(10)} ${fmt(p.p50).padStart(10)} ${fmt(p.p90).padStart(10)}`);
  }
  return lines.join('\n');
}

export function textTargets(rows) {
  if (!rows.length) return 'no targets in the model';
  const lines = ['targets'];
  for (const r of rows) {
    const got = r.value === null ? 'none' : fmt(r.value, 2);
    lines.push(`  ${r.pass ? 'ok  ' : 'MISS'} ${r.name}: ${r.stat} of ${r.metric} = ${got}, want ${r.between[0]}..${r.between[1]}${r.note ? ` (${r.note})` : ''}`);
  }
  const miss = rows.filter((r) => !r.pass).length;
  lines.push(`  ${rows.length - miss} of ${rows.length} targets met`);
  return lines.join('\n');
}

export function textSweep(param, metric, stat, rows) {
  const lines = [`sweep ${param}: ${stat} of ${metric}`];
  for (const r of rows) {
    const col = columnOf(r.res, metric);
    lines.push(`  ${param} = ${String(r.value).padEnd(10)} ${fmt(statOf(col, stat), 2).padStart(12)}   reached ${pct(statOf(col, 'reached'))}`);
  }
  return lines.join('\n');
}

export function textCompare(cmp, labels) {
  const lines = [`compare: A = ${labels[0]}   B = ${labels[1]}`];
  for (const r of cmp.rows) {
    const p = r.paired;
    lines.push(`  ${r.metric}: median A ${fmt(r.a.median, 2)}, median B ${fmt(r.b.median, 2)}; paired mean diff B-A ${fmt(p.meanDiff, 2)} over ${p.runs} runs; B higher in ${pct(p.shareBIsHigher)}`);
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------- HTML
const PALETTE = ['#2b6cb0', '#c05621', '#2f855a', '#805ad5', '#b7791f', '#c53030'];

function lineChart({ series, width = 640, height = 260, xLabel = 'tick', yLabel = '' }) {
  const pad = { l: 56, r: 12, t: 12, b: 36 };
  let x0 = Infinity, x1 = -Infinity, lo = Infinity, hi = -Infinity, count = 0;
  for (const s of series) for (const p of s.points) {
    count++;
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.lo < lo) lo = p.lo;
    if (p.hi > hi) hi = p.hi;
  }
  if (!count) return '<p class="muted">no data</p>';
  const span = hi - lo || 1, xs = x1 - x0 || 1;
  const X = (x) => pad.l + ((x - x0) / xs) * (width - pad.l - pad.r);
  const Y = (y) => height - pad.b - ((y - lo) / span) * (height - pad.t - pad.b);
  let svg = `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img" xmlns="http://www.w3.org/2000/svg">`;
  svg += `<line x1="${pad.l}" y1="${height - pad.b}" x2="${width - pad.r}" y2="${height - pad.b}" stroke="#888"/>`;
  svg += `<line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${height - pad.b}" stroke="#888"/>`;
  for (let k = 0; k <= 4; k++) {
    const yv = lo + (span * k) / 4, xv = x0 + (xs * k) / 4;
    svg += `<text x="${pad.l - 6}" y="${Y(yv) + 4}" text-anchor="end" font-size="11">${esc(fmt(yv, 1))}</text>`;
    svg += `<text x="${X(xv)}" y="${height - pad.b + 16}" text-anchor="middle" font-size="11">${esc(fmt(xv, 0))}</text>`;
  }
  svg += `<text x="${width - pad.r}" y="${height - 4}" text-anchor="end" font-size="11">${esc(xLabel)}</text>`;
  svg += `<text x="4" y="${pad.t + 10}" font-size="11">${esc(yLabel)}</text>`;
  series.forEach((s, i) => {
    const c = PALETTE[i % PALETTE.length];
    if (s.points.length > 1) {
      const top = s.points.map((p) => `${X(p.x).toFixed(1)},${Y(p.hi).toFixed(1)}`);
      const bot = s.points.slice().reverse().map((p) => `${X(p.x).toFixed(1)},${Y(p.lo).toFixed(1)}`);
      svg += `<polygon points="${[...top, ...bot].join(' ')}" fill="${c}" fill-opacity="0.12" stroke="none"/>`;
    }
    svg += `<polyline fill="none" stroke="${c}" stroke-width="2" points="${s.points.map((p) => `${X(p.x).toFixed(1)},${Y(p.mid).toFixed(1)}`).join(' ')}"/>`;
    svg += `<text x="${pad.l + 8 + i * 160}" y="${pad.t + 12}" font-size="12" fill="${c}">${esc(s.label)}</text>`;
  });
  return svg + '</svg>';
}

const CSS = `body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#1a202c;max-width:900px}
h1{font-size:20px}h2{font-size:16px;margin-top:28px;border-bottom:1px solid #cbd5e0}
table{border-collapse:collapse;margin:6px 0}td,th{border:1px solid #cbd5e0;padding:3px 8px;text-align:right}
td:first-child,th:first-child{text-align:left}.ok{color:#2f855a;font-weight:600}.miss{color:#c53030;font-weight:600}
.muted{color:#718096}code{background:#edf2f7;padding:1px 4px}`;

export function htmlReport({ title, modelName, description, runs, seed, variants, prep, targetRows = [], sweeps = [], compares = [] }) {
  const parts = [];
  parts.push(`<h1>${esc(title)}</h1>`);
  parts.push(`<p>Model <b>${esc(modelName)}</b>${description ? ` &middot; ${esc(description)}` : ''}<br>runs per variant ${runs}, seed ${seed}</p>`);
  if (targetRows.length) {
    parts.push('<h2>Targets</h2><table><tr><th>target</th><th>metric</th><th>stat</th><th>value</th><th>want</th><th>result</th></tr>');
    for (const r of targetRows) {
      parts.push(`<tr><td>${esc(r.name)}</td><td>${esc(r.metric)}</td><td>${esc(r.stat)}</td><td>${r.value === null ? 'none' : esc(fmt(r.value, 2))}</td><td>${esc(r.between[0])}..${esc(r.between[1])}</td><td class="${r.pass ? 'ok' : 'miss'}">${r.pass ? 'pass' : 'miss'}${r.note ? ` <span class="muted">${esc(r.note)}</span>` : ''}</td></tr>`);
    }
    parts.push('</table>');
  }
  for (const r of prep.record) {
    parts.push(`<h2>${esc(r.name)} over time</h2>`);
    const series = variants.map((v) => ({ label: v.label, points: downsample(seriesBands(v.res, r.name), 300).map((p) => ({ x: p.tick, lo: p.p10, hi: p.p90, mid: p.p50 })) }));
    parts.push(lineChart({ series, yLabel: r.name }));
    parts.push('<p class="muted">Line = median over runs, band = 10th to 90th percentile.</p>');
  }
  if (prep.marks.length || prep.measures.length) {
    parts.push('<h2>Marks and measures</h2><table><tr><th>variant</th><th>name</th><th>reached</th><th>median</th><th>p10</th><th>p90</th></tr>');
    for (const v of variants) {
      for (const m of prep.marks) {
        const s = columnSummary(v.res.marks[m.name]);
        parts.push(`<tr><td>${esc(v.label)}</td><td>mark ${esc(m.name)}</td><td>${esc(pct(s.reached))}</td><td>${esc(fmt(s.median))}</td><td>${esc(fmt(s.p10))}</td><td>${esc(fmt(s.p90))}</td></tr>`);
      }
      for (const n of Object.keys(v.res.measures)) {
        const s = columnSummary(v.res.measures[n]);
        parts.push(`<tr><td>${esc(v.label)}</td><td>${esc(n)}</td><td>-</td><td>${esc(fmt(s.median))}</td><td>${esc(fmt(s.p10))}</td><td>${esc(fmt(s.p90))}</td></tr>`);
      }
    }
    parts.push('</table><p class="muted">Times are in time units (hoursPerTick, default 1 hour) since the mark&apos;s start; runs that never reached a mark are left out of its percentiles and counted in "reached".</p>');
  }
  for (const sw of sweeps) {
    parts.push(`<h2>Sweep of ${esc(sw.param)}</h2>`);
    const pts = sw.rows.map((r) => ({ x: Number(r.value), lo: statOf(columnOf(r.res, sw.metric), 'p10') ?? NaN, hi: statOf(columnOf(r.res, sw.metric), 'p90') ?? NaN, mid: statOf(columnOf(r.res, sw.metric), sw.stat) ?? NaN })).filter((p) => Number.isFinite(p.mid));
    if (pts.length) parts.push(lineChart({ series: [{ label: `${sw.stat} of ${sw.metric}`, points: pts.map((p) => ({ ...p, lo: Number.isFinite(p.lo) ? p.lo : p.mid, hi: Number.isFinite(p.hi) ? p.hi : p.mid })) }], xLabel: sw.param, yLabel: sw.metric }));
    parts.push(`<table><tr><th>${esc(sw.param)}</th><th>${esc(sw.stat)}</th><th>reached</th></tr>${sw.rows.map((r) => `<tr><td>${esc(r.value)}</td><td>${esc(fmt(statOf(columnOf(r.res, sw.metric), sw.stat), 2))}</td><td>${esc(pct(statOf(columnOf(r.res, sw.metric), 'reached')))}</td></tr>`).join('')}</table>`);
  }
  for (const c of compares) {
    parts.push(`<h2>Compare ${esc(c.labels[0])} and ${esc(c.labels[1])}</h2><table><tr><th>metric</th><th>median A</th><th>median B</th><th>mean diff B-A</th><th>B higher</th></tr>`);
    for (const r of c.cmp.rows) parts.push(`<tr><td>${esc(r.metric)}</td><td>${esc(fmt(r.a.median, 2))}</td><td>${esc(fmt(r.b.median, 2))}</td><td>${esc(fmt(r.paired.meanDiff, 2))}</td><td>${esc(pct(r.paired.shareBIsHigher))}</td></tr>`);
    parts.push('</table>');
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${parts.join('\n')}</body></html>\n`;
}
