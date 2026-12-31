// The tap checks' numbers, as one row a tap, and their limits (tap-speed.spec.mjs, tap-speed-app.mjs).
import { readFileSync } from "node:fs";

const { taps: LIMITS } = JSON.parse(readFileSync(new URL("./tap-limits.json", import.meta.url), "utf8"));

export const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const stat = (list) =>
  list.length ? { median: Math.round(median(list)), min: Math.min(...list), max: Math.max(...list) } : null;

/** A tap's runs (`window.__tap.result()`) as its row. */
export function summary(name, runs) {
  const of = (pick) => stat(runs.map(pick).filter((n) => n !== undefined));
  // Those looked for, seen or not: a keyboard that never came up must show too.
  const marks = [...new Set(runs.flatMap((run) => run.wanted ?? []))];
  return {
    name,
    response: of((run) => run.response),
    settled: of((run) => run.settled),
    settledRuns: runs.map((run) => run.settled).filter((n) => n !== undefined),
    gap: of((run) => run.gap),
    marks: Object.fromEntries(
      marks.map((key) => {
        const times = runs.map((run) => run.marks?.[key]).filter((n) => n !== undefined);
        return [key, { ...stat(times), times, seen: times.length, runs: runs.length }];
      }),
    ),
  };
}

const cell = (s) =>
  s?.median !== undefined ? `${s.median} (${Math.round(s.min)}-${Math.round(s.max)})` : "none";

/**
 * How far past its row's fastest run a run counts as a stall, ms: no busy moment, but something waited
 * out (B-3261). Not past the median: once most runs stall, that is a stall too.
 */
const STALL = 500;

/**
 * The rows with stalled runs, as sentences: a median hides them. The settled time and each mark (a
 * filter's url) on its own. Printed, not failed: a busy machine can do it.
 */
export const stalls = (rows) =>
  rows.flatMap(({ name, settledRuns, marks }) =>
    [["", settledRuns], ...Object.entries(marks).map(([key, { times }]) => [`${key}, `, times])].flatMap(
      ([what, times]) => {
        const fastest = Math.min(...times);
        const slow = times.filter((ms) => ms - fastest > STALL);
        if (!slow.length) return [];
        return [
          `${name}: ${what}${slow.length} of ${times.length} runs stalled, up to ${Math.round(Math.max(...slow))} ms; the fastest took ${Math.round(fastest)}`,
        ];
      },
    ),
  );

/** The rows as a Markdown table: medians, with the range, in ms. */
export function table(engine, rows, load) {
  const lines = rows.map((row) => {
    const more = Object.entries(row.marks).map(
      // A keyboard that didn't come up each time must show.
      ([key, s]) => `${key} ${cell(s)}${s.seen < s.runs ? `, only ${s.seen} of ${s.runs} times` : ""}`,
    );
    return `| ${row.name} | ${cell(row.response)} | ${cell(row.settled)} | ${cell(row.gap)} | ${more.join("; ")} |`;
  });
  return [
    `${engine}, load ${load.toFixed(1)}; ms, median (range)`,
    "| tap | response, from the press | settled, from the release | longest gap | also |",
    "|---|---|---|---|---|",
    ...lines,
  ].join("\n");
}

/** What a row's medians are over (`tap-limits.json`), as sentences; empty when it keeps its limits. */
export function overLimits(row) {
  const limits = LIMITS[row.name];
  if (!limits) return [`${row.name}: no limit in tap-limits.json`];
  return [
    ...Object.entries(limits)
      .filter(([key, limit]) => !row[key] || row[key].median > limit)
      .map(([key, limit]) => `${row.name}: ${key} ${row[key]?.median ?? "never"} ms, over ${limit}`),
    // The keyboard must come up by itself every time.
    ...Object.entries(row.marks)
      .filter(([, mark]) => mark.seen < mark.runs)
      .map(([key, mark]) => `${row.name}: ${key} only ${mark.seen} of ${mark.runs} times`),
  ];
}
