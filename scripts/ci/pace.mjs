// A runner's pace on a shard: how much slower it ran the files the durations table
// knows than the table books them. Measured seconds over table seconds for the files
// in both, at least 1 (a fast runner changes nothing) and at most MAX_PACE (a runner
// slower than that is taken as the tests' own growth, not the runner's). A file the
// report lists twice (two projects run it) counts once, at its first line.
// Pure; Node's own modules only.

/** The slowest pace forgiven as the runner's. */
export const MAX_PACE = 1.35;

/**
 * @param {{ name: string, seconds: number }[]} fileTimes each file's measured seconds
 * @param {Record<string, number>} table each file's table seconds
 */
export function shardPace(fileTimes, table) {
  /** @type {Set<string>} */ const seen = new Set();
  let measured = 0;
  let tabled = 0;
  for (const { name, seconds } of fileTimes) {
    if (seen.has(name)) continue;
    seen.add(name);
    const booked = table[name];
    if (!Number.isFinite(booked) || !Number.isFinite(seconds)) continue;
    measured += seconds;
    tabled += booked;
  }
  if (!(tabled > 0)) return 1;
  return Math.min(MAX_PACE, Math.max(1, measured / tabled));
}
