// CLI-only module form. default export: { model, functions?, post? }
//   post(run) runs once per run and returns extra measures, usable in targets as measure:NAME.
//   run has: marks, measures, series (recorded arrays, NaN where not sampled), every, ticks, params.
// The MCP server never loads this file; it accepts .json only.
import { readFileSync } from 'node:fs';

const model = JSON.parse(readFileSync(new URL('./lantern-town.json', import.meta.url), 'utf8'));

export default {
  model,
  functions: {
    // whitelisted as a function in expressions: clamp01(x)
    clamp01: (x) => Math.min(1, Math.max(0, x)),
  },
  post(run) {
    const oil = run.series.oil;
    let sampled = 0, withOil = 0;
    for (const v of oil) if (Number.isFinite(v)) { sampled++; if (v > 0) withOil++; }
    return { share_of_samples_with_oil: sampled ? withOil / sampled : 0 };
  },
};
