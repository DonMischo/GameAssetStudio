# BalanceBench

Simulate a game economy or rule set many times with seeded runs, and check the results against design targets.
You describe the rules in a JSON model. The tool runs them per tick, reports percentiles over time and how often
and when marks were reached, and exits non-zero when a target is missed. Use it as a CLI, or let an AI call it
over MCP.

Node 20+, no dependencies.

## Quick start

```
node apps/balancebench/src/cli.mjs validate apps/balancebench/examples/lantern-town.json
node apps/balancebench/src/cli.mjs check    apps/balancebench/examples/lantern-town.json --runs 300
node apps/balancebench/src/cli.mjs run      apps/balancebench/examples/lantern-town.json --html ./report.html
node apps/balancebench/src/cli.mjs sweep    apps/balancebench/examples/lantern-town.json --param restock_chance --values 0.2,0.5,0.9 --metric measure:final_oil
node apps/balancebench/src/cli.mjs compare  apps/balancebench/examples/lantern-town.json --a default --b fewer_lamps --metric measure:final_oil,mark:rich
cd apps/balancebench && npm test
```

`check` on the example prints:

```
targets
  ok   after two days the median oil is 60 to 120: median of at:oil@47 = 94, want 60..120
  ok   oil runs low in at most 10% of runs: reached of mark:oil_low = 0, want 0..0.1 (reached in 0% of runs)
  ok   the town has 100 coins within 3 days (median hours): median of mark:rich = 70, want 0..72
  ok   hoarder: final oil median is 50 to 200: median of measure:final_oil = 116, want 50..200
  4 of 4 targets met
```

Exit codes: `0` ok, `1` a target missed, `2` usage or model error.

## The model (JSON)

```json
{
  "name": "Coin pot (invented)",
  "params": { "days": 3, "pay": 5, "pay_chance": 0.7, "cost": 2 },
  "time": { "ticks": "days * 24", "perDay": 24 },
  "state": { "coins": 0 },
  "derived": { "twice": "coins * 2" },
  "rules": [
    { "name": "pay out", "when": "hour == 6", "chance": "pay_chance", "do": ["coins += pay", "coins -= cost"] }
  ],
  "marks": { "rich": { "when": "coins >= 20" } },
  "measures": { "final_coins": "coins" },
  "record": { "coins": "coins" },
  "strategies": { "frugal": { "set": { "cost": 0 } } },
  "targets": [
    { "name": "median coins after 2 days", "metric": "at:coins", "at": 47, "stat": "median", "between": [0, 10] },
    { "name": "frugal ends with 5 or more coins", "strategy": "frugal", "metric": "measure:final_coins", "stat": "median", "between": [5, 100] },
    { "name": "reaches 20 coins", "metric": "mark:rich", "stat": "reached", "between": [0, 1] }
  ]
}
```

- **params**: numbers, or expressions over earlier params. Any param can be overridden by a strategy, a target or `--set`.
- **time**: `ticks` (required), `perDay` (ticks per day, default 1), `startHour`, `hoursPerTick` (default 1).
  Built-ins: `tick` (0-based), `hour` (time of day in ticks), `day`.
- **state**: initial values. **derived**: expressions recomputed whenever read.
- **rules**: run in order each tick; each statement is visible to the next rule. `when` gates a rule. `chance` is a
  probability (drawn from the run's stream). `repeat` runs the statements that many times, and `when` is checked again
  before each repetition. Statements are `name = expr`, `name += expr` or `name -= expr`.
- **marks**: the first tick a condition becomes true, reported as time units since `from` (default 0; `hoursPerTick` sets the unit). `value` records an
  expression at that moment. A run that never reaches a mark is "never", not a time.
- **measures**: expressions evaluated at the end of each run. **record**: series sampled every `recordEvery` ticks.
- **stop**: ends a run early when true.
- **strategies**: named param overrides, so a policy is a set of values.
- **targets**: `metric` is `mark:NAME` (time), `value:NAME` (mark value), `measure:NAME`, or `at:EXPR` with `at` = tick.
  `stat` is `median`, `mean`, `p10`, `p90`, `min`, `max` or `reached` (share of runs that reached a mark).
  `between` is the accepted range. A target can use its own `strategy` and `set`.

Expression language: numbers, names, `+ - * / % **`, comparisons, `&& || !`, `?:`, and the functions
`min max abs floor ceil round sqrt exp log pow clamp if rand randn`. There is no member access, indexing, strings or
`eval`; anything else is an error that names the expression. Division by zero, NaN or infinity stops the run with an
error naming the rule.

## Results

- Runs are seeded from (seed, run index). The same run index sees the same random stream in every strategy, so
  strategy comparisons are paired.
- Percentiles and means use only the runs that reached a mark. `reached` gives the share that did.
- `sweep` varies one param. `compare` gives each side's stats and the paired difference B minus A per run.
- `--html` writes one self-contained page: inline SVG, no script, no external files. All model text is escaped.

## CLI and MCP

```
balancebench validate|run|check|sweep|compare <model.json | model.mjs> [options]
```

`--runs`, `--seed`, `--strategy`, `--set k=v`, `--param`, `--values`, `--metric`, `--stat`, `--a`, `--b`,
`--seta`, `--setb`, `--html`, `--json`, `--force` (replace existing outputs). Run `--help` for the full list.

A `.mjs` model module (CLI only) default-exports `{ model, functions?, post? }`:
`functions` adds whitelisted expression functions; `post(run)` returns extra per-run measures, which targets can use
as `measure:NAME`. The MCP server never imports modules. See `examples/post-hook.mjs`.

MCP server: `node apps/balancebench/src/mcp.mjs` (stdio). Tools: `balancebench_validate`, `balancebench_simulate`,
`balancebench_check`, `balancebench_sweep`, `balancebench_compare`. Models come inline as `model` or as `modelPath`,
an absolute `.json` path. Outputs (`html`) must be absolute and are not overwritten unless `overwrite: true`.

```json
{ "mcpServers": { "balancebench": { "command": "node", "args": ["<repo>/apps/balancebench/src/mcp.mjs"] } } }
```

## Limits

Every call is bounded, so it returns in seconds:

| | MCP | CLI |
|---|---|---|
| runs per variant | 2,000 | 20,000 |
| ticks per run | 20,000 | 500,000 |
| total work (runs x ticks x variants) | 5,000,000 | 100,000,000 |
| recorded samples | 2,000,000 | 20,000,000 |
| wall-clock | 20 s | none |

Also: expressions are at most 400 characters and 40 levels deep, a model has at most 500 rules, a `repeat` is at most
10,000 per rule per tick, a model file is at most 2 MB over MCP, and a sweep takes at most 200 values. The wall-clock
deadline is checked between runs and every 256 ticks inside a run.

## What v1 leaves out

- No job ids or background runs. The budgets keep every call short, so a status tool is not needed yet.
- No replicated objects. A model with many identical units writes each one out as its own state and rules.
- No unit-level event lists or set-valued state; use a `.mjs` `post` hook on recorded series for those.
- No PNG charts. The HTML report and text tables are the output.
- No rival or ranking targets beyond the stats above. Compare two specs with `compare` instead.
- The `at:` metric evaluates an expression after the rules of one tick. Its tick is an index from 0, not a day.
