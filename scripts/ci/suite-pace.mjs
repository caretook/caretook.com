// A suite-wide change's pace, measured (B-2640): how much of its old time the component
// tier takes since a change that sped up most files at once. The refresh (shards.mjs)
// divides each shard by its files' median pace, which cancels such a change along with
// the runner's speed, so `refresh --pace <n> --change <commit>` multiplies it back in.
// This is what backs <n>, from whole-tier CI runs without the change and with it.
//
// Per shard it takes the median pace (what the refresh cancels) and Vitest's startup on
// that runner: the seconds from the test step's start to Vitest's RUN line. Runners
// differ far more than a change does (0.8× to 1.5×), and the startup tells a slow one
// before any test has run. Setup or import seconds would tell it better, but they don't
// qualify: two files share a runner, so faster tests crowd them and the change moves them.
// The slope of pace on startup is fitted on the runs before the change only. The startup
// is our code too (the config, the job's script), so it may only count against a gain:
// when correcting for it would show a bigger one than the paces alone, the paces alone
// stand. Else a change that slowed the startup would pass for slow runners.
//
// The bound is one-sided 95% (Student's t, on the smaller side's runs), rounded up to a
// hundredth, so every doubt books more seconds. Pure; Node's own modules only.

/** The fewest runs on each side of the change. */
export const MIN_RUNS = 5;

/** @typedef {{ pace: number, startup: number }} ShardSample a shard's median pace and Vitest's startup seconds */
/** @typedef {{ run: string, shards: ShardSample[] }} RunSample */

const mean = (/** @type {number[]} */ all) => all.reduce((sum, x) => sum + x, 0) / all.length;
const variance = (/** @type {number[]} */ all) => {
  const m = mean(all);
  return all.reduce((sum, x) => sum + (x - m) ** 2, 0) / (all.length - 1);
};

/** Student's t at one-sided 95% (Cornish-Fisher's expansion, within 0.005 from 4 degrees of freedom on). */
export const t95 = (/** @type {number} */ df) => {
  const z = 1.6449;
  return (
    z +
    (z ** 3 + z) / (4 * df) +
    (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2) +
    (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * df ** 3)
  );
};

/**
 * Vitest's startup seconds in a shard job's log: from its sharded test step's first line
 * to its RUN line. Null when either is missing.
 * @param {string} text
 */
export function startupSeconds(text) {
  let start = NaN;
  for (const raw of text.split("\n")) {
    const m = /^\uFEFF?(\d{4}-\d\d-\d\dT[\d:.]+Z) ?(.*)$/.exec(raw);
    if (!m) continue;
    if (/##\[group\]Run .*--shard=/.test(m[2])) start = Date.parse(m[1]);
    // eslint-disable-next-line no-control-regex -- the colours around Vitest's RUN
    else if (start && /^\s*RUN\s+v\d/.test(m[2].replace(/\x1b\[[0-9;]*m/g, "")))
      return (Date.parse(m[1]) - start) / 1000 || null;
  }
  return null;
}

/**
 * The suite's pace after a change over before it, its standard error and the pace the
 * runs back (`bound`: at 1 or more they show no gain). Each run counts once, as the mean
 * of its shards: a run's shards share its commit. `startup` is each side's mean, in seconds.
 * @param {RunSample[]} before @param {RunSample[]} after
 */
export function suitePace(before, after) {
  for (const [side, runs] of /** @type {const} */ ([
    ["before", before],
    ["after", after],
  ]))
    if (runs.length < MIN_RUNS)
      throw new Error(
        `the pace needs ${MIN_RUNS} whole-tier runs ${side} the change; there are ${runs.length}`,
      );
  const logs = before.flatMap((r) => r.shards.map((s) => ({ x: Math.log(s.startup), y: Math.log(s.pace) })));
  const [mx, my] = [mean(logs.map((l) => l.x)), mean(logs.map((l) => l.y))];
  const spread = mean(logs.map((l) => (l.x - mx) ** 2));
  const slope = spread > 0 ? mean(logs.map((l) => (l.x - mx) * (l.y - my))) / spread : 0;
  const level = (/** @type {RunSample} */ r) =>
    mean(r.shards.map((s) => Math.log(s.pace) - slope * (Math.log(s.startup) - mx)));
  const sides = { before: before.map(level), after: after.map(level) };
  const start = (/** @type {RunSample[]} */ runs) =>
    mean(runs.map((r) => mean(r.shards.map((s) => Math.log(s.startup)))));
  const slower = start(after) - start(before);
  const change = mean(sides.after) - mean(sides.before) + Math.max(0, slope * slower);
  // The slope's own error, by run (a run's shards aren't independent), over the startups' gap.
  const pulls = before.map((r) =>
    r.shards.reduce((sum, s) => {
      const x = Math.log(s.startup) - mx;
      return sum + x * (Math.log(s.pace) - my - slope * x);
    }, 0),
  );
  const slopeError =
    spread > 0 ? Math.sqrt(pulls.reduce((sum, p) => sum + p ** 2, 0)) / (spread * logs.length) : 0;
  const error = Math.sqrt(
    variance(sides.before) / before.length +
      variance(sides.after) / after.length +
      (slopeError * slower) ** 2,
  );
  const upper = Math.exp(change + t95(Math.min(before.length, after.length) - 1) * error);
  return {
    ratio: Math.exp(change),
    error,
    upper,
    // Rounded to a millionth first, so an exact 0.9 stays 0.9.
    bound: Math.ceil(Math.round(upper * 1e6) / 1e4) / 100,
    slope,
    startup: { before: Math.exp(start(before)), after: Math.exp(start(after)) },
    before: sides.before.map(Math.exp),
    after: sides.after.map(Math.exp),
  };
}
