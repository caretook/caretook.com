// A CI run's verdict: one small JSON file, version 1, uploaded as the `verdict`
// artifact and read on the Mac by `risa ci`, which reads it only as a file,
// with its own reader: a change to the file's shape bumps VERDICT_VERSION. Pure
// except for the CLI at the bottom, and it imports only its own modules: the
// verdict job runs with no install.
//
// The component tier's ceiling (ceilings.json): each component shard's summary
// carries its files' seconds (`tierTime`: the tabled files at table and measured
// seconds, its pace, and the files new to the table), and when every shard reported
// and passed, the verdict sums the tier: tabled files at table seconds, new ones at
// their measured seconds over their shard's pace (pace.mjs). A total within 2% of the
// ceiling, or over it, is one more time breach, job `components`, measure
// `ceiling <N> s, booked (<what it asks for>)`: `fail` only when the total is over the ceiling and the run added
// seconds, else `warn`; a fail is a `time` verdict when nothing worse applies. With more
// room than 2% there is no breach. The full text goes to the verdict job's summary either way:
// the booked total (which moves only when the table is refreshed), beside this run's
// measured total at its shards' pace, and a hint to refresh the table when measured
// runs 3% or more under booked. The unit tier has the same ceiling (`unit` in ceilings.json,
// B-4688), over its shards' projects together: the tests' booked seconds decide, so a slow
// runner excuses no growth and refuses none. A slow tooling test the run left out
// (tooling-diff.mjs) counts at its table seconds, so its absence makes no room.
//
// The kinds, worst first: `brake` (static, the two lint jobs, build, or a test on the brake list
// still failing after its rerun), `infra` (a job that died before any test, or
// never ran), `file` (any other real failure), `flake` (passed on the rerun), `time`
// (the component or unit tier over its ceiling with seconds added; never blamed on a
// commit), `green`. Infra outranks file and flake: with a job missing, the rest is partial.
// A `time` lands with a warning, while a flake in a file the branch touched refuses, so
// flake outranks it; the breach is listed under `time` either way. `time` lists
// every timed step past its aim: test-job.mjs's <report>.time.json only warns.
// A browser check is named by its spec's path, as a file with no test name: one
// that failed its rerun is a failure, one that passed it a flake, and one that
// never ran (the job's time ran out) infra. On `release` the three suite runs read
// as one (release-jobs.mjs), and the second zone only reports unless its setting is `block`.
// Each failed test carries its first failure (`message`: its message, then its
// stack, ANSI stripped, capped at MAX_MESSAGE together), absent when Vitest gave
// none: blame and filing print it. Vitest's report has only the stack, so the
// message comes from the progress file's `failureDetails`.
// A hung file (one a test step's watchdog stopped, or left unfinished when the
// step was killed: progress-reporter.mjs's <report>.progress.json) is a failed
// file, listed in `failed.hung` too (absent with none); with no report, the files the run finished
// failed still count.
//
//   node scripts/ci/verdict.mjs summarize <vitest.json>…   prints `failures=<json>`
//     for $GITHUB_OUTPUT: each report with its .rerun.json, .quarantine.json and .time.json,
//     capped to fit a job output; a component or unit shard's (components-<n>.json) adds `tierTime`
//   node scripts/ci/verdict.mjs write <out.json>   from CI_NEEDS (toJSON(needs)),
//     CI_TIER, CI_COMMIT, CI_RUN_ID, the two lists, .ci-narrowed.json and ceilings.json;
//     the ceiling's text goes to $GITHUB_STEP_SUMMARY
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, posix, relative } from "node:path";

import { isBrake, isQuarantined, readLists } from "./lists.mjs";
import { shardPace } from "./pace.mjs";
import { hungFiles, progressFileOf } from "./progress-reporter.mjs";
import { BROWSER_RUNS, ZONE_JOBS, combineRepeats, summarizeZone } from "./release-jobs.mjs";
import {
  CEILINGS_FILE,
  COMPONENT_PROJECTS,
  PROJECT_ROOTS,
  UNIT_CEILING,
  UNIT_PROJECTS,
  readDurations,
} from "./shards.mjs";
import { FORCED_FLAKE_FILE, NARROWED_FILE, TIER_JOBS, jobsFor, narrowedJobs } from "./tiers.mjs";
import { skippedTooling } from "./tooling-diff.mjs";
import { SECOND_ZONE, SECOND_ZONE_MODE } from "./zones.mjs";

export const VERDICT_VERSION = 1;
/** Kept in a job output: GitHub limits them, and the verdict needs names, not logs. */
export const MAX_TESTS = 100;
const MAX_NAME = 300;
/** A failure message's cap: enough for an assertion's numbers, small enough for a job output. */
export const MAX_MESSAGE = 500;

/** @param {string} text */
// eslint-disable-next-line no-control-regex -- the colour codes themselves
const plainText = (text) => text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").trim();

const capped = (/** @type {string} */ text) =>
  text.length > MAX_MESSAGE ? `${text.slice(0, MAX_MESSAGE - 1)}…` : text;

/**
 * An error's message, then its stack. A stack that opens with the message (after
 * the error's name) keeps the name and the frames: the message isn't said twice.
 * @param {string} message @param {string} stack both plain
 */
function messageThenStack(message, stack) {
  const at = stack.indexOf(message);
  const name = at < 0 ? null : stack.slice(0, at);
  const rest =
    name !== null && /^(\S+: )?$/.test(name)
      ? `${name.replace(/: $/, "")}${stack.slice(at + message.length)}`.trim()
      : stack;
  // A message that fills the cap takes it all: the stack's `…` would cost its last character.
  return rest && message.length < MAX_MESSAGE ? `${message}\n${rest}` : message;
}

/**
 * A failed test's first failure, ANSI codes stripped and trimmed, or null: its
 * detail's message and stack, or without a detail's message Vitest's first message.
 * @param {unknown} messages Vitest's `failureMessages`
 * @param {{ message: string, stack: string }} [detail]
 */
export function failureMessage(messages, detail) {
  const message = plainText(detail?.message ?? "");
  if (detail && message) return capped(messageThenStack(message, plainText(detail.stack)));
  const first = Array.isArray(messages) ? messages.find((m) => typeof m === "string" && m.trim()) : null;
  if (typeof first !== "string") return null;
  return capped(plainText(first));
}

/**
 * A report's failed test's detail: among those of its name (a file two projects run
 * has one each), the one whose stack the report gives, else the first.
 * @param {import("./progress-reporter.mjs").FailureDetail[]} details
 * @param {string} file
 * @param {{ fullName?: string, title?: string, failureMessages?: unknown }} a
 */
function detailOf(details, file, a) {
  const name = (a.fullName || a.title || "").trim();
  const named = details.filter((d) => d.file === file && d.name === name);
  const first = Array.isArray(a.failureMessages) ? a.failureMessages[0] : undefined;
  return named.find((d) => (d.stack || d.message) === first) ?? named[0];
}

/** A failed test as the verdict keeps it: its message only when it has one. */
const failedTest = (
  /** @type {string} */ file,
  /** @type {{ fullName?: string, title?: string, failureMessages?: unknown }} */ a,
  /** @type {import("./progress-reporter.mjs").FailureDetail[]} */ details,
) => {
  const message = failureMessage(a.failureMessages, detailOf(details, file, a));
  return {
    file,
    name: (a.fullName || a.title || "(unnamed)").trim().slice(0, MAX_NAME),
    ...(message ? { message } : {}),
  };
};

/**
 * The failed files and tests in a Vitest JSON report. A file that failed with
 * no failed test (an import error) is still listed.
 * @param {{ testResults?: { name: string, status?: string, assertionResults?: { status: string, fullName?: string, title?: string, failureMessages?: unknown }[] }[] } | null} report
 * @param {string} root paths are made relative to it
 * @param {any} [progress] the run's parsed progress file: its failed tests' messages
 */
export function summarizeVitest(report, root, progress) {
  if (!report?.testResults) return { reported: false, total: 0, files: [], tests: [], truncated: false };
  const details = Array.isArray(progress?.failureDetails) ? progress.failureDetails : [];
  let total = 0;
  /** @type {string[]} */ const files = [];
  /** @type {{ file: string, name: string, message?: string }[]} */ const tests = [];
  for (const result of report.testResults) {
    const file = relative(root, result.name);
    total += result.assertionResults?.length ?? 0;
    const failed = (result.assertionResults ?? []).filter((a) => a.status === "failed");
    if (result.status === "failed" || failed.length) files.push(file);
    for (const a of failed) tests.push(failedTest(file, a, details));
  }
  return {
    reported: true,
    total,
    files: files.slice(0, MAX_TESTS),
    tests: tests.slice(0, MAX_TESTS),
    truncated: files.length > MAX_TESTS || tests.length > MAX_TESTS,
  };
}

/**
 * One job's reports as one summary. A missing report leaves it unreported.
 * @param {ReturnType<typeof summarizeVitest>[]} summaries
 */
export function mergeSummaries(summaries) {
  const files = summaries.flatMap((s) => s.files);
  const tests = summaries.flatMap((s) => s.tests);
  return {
    reported: summaries.every((s) => s.reported),
    total: summaries.reduce((sum, s) => sum + s.total, 0),
    files: files.slice(0, MAX_TESTS),
    tests: tests.slice(0, MAX_TESTS),
    truncated: summaries.some((s) => s.truncated) || files.length > MAX_TESTS || tests.length > MAX_TESTS,
  };
}

/**
 * What still fails after a report's rerun. A file counts as passed only when the
 * rerun's report shows it passed: a rerun that died proves nothing.
 * @param {ReturnType<typeof summarizeVitest>} first
 * @param {any} rerun the rerun's Vitest report, or null
 * @param {string} root
 */
export function stillFailing(first, rerun, root) {
  if (!rerun?.testResults) return { files: first.files, tests: first.tests };
  const results = new Map(rerun.testResults.map((/** @type {any} */ r) => [relative(root, r.name), r]));
  const passed = (/** @type {string} */ file) => {
    const r = /** @type {any} */ (results.get(file));
    return r?.status === "passed";
  };
  return {
    files: first.files.filter((f) => !passed(f)),
    tests: first.tests.filter((t) => {
      if (passed(t.file)) return false;
      const r = /** @type {any} */ (results.get(t.file));
      const after = r?.assertionResults?.find(
        (/** @type {any} */ a) => (a.fullName || a.title || "(unnamed)").trim().slice(0, MAX_NAME) === t.name,
      );
      return after?.status !== "passed";
    }),
  };
}

/**
 * The quarantined tests a quarantine step ran.
 * @param {any} report
 * @param {string} root
 */
export function quarantineResults(report, root) {
  /** @type {{ file: string, name: string, status: string }[]} */ const out = [];
  for (const result of report?.testResults ?? [])
    for (const a of result.assertionResults ?? [])
      if (a.status === "passed" || a.status === "failed")
        out.push({
          file: relative(root, result.name),
          name: (a.fullName || a.title || "(unnamed)").trim().slice(0, MAX_NAME),
          status: a.status,
        });
  return out.slice(0, MAX_TESTS);
}

/**
 * A timed step's gate result (test-job.mjs's <report>.time.json), kept small, or null.
 * @param {any} result
 * @returns {{ measure: string, seconds: number, verdict: string, armed: boolean } | null}
 */
export function timeResult(result) {
  if (!result || typeof result.verdict !== "string" || typeof result.measure !== "string") return null;
  return {
    measure: result.measure,
    seconds: Number(result.seconds) || 0,
    verdict: result.verdict,
    armed: result.armed === true,
  };
}

/** The ceiling's tier: its name in the ceilings file, and its first project in the durations table. */
export const CEILING_TIER = "web:components";
/** The second zone's project: it runs a few of the tier's files again, which count once. */
const SECOND_ZONE_PROJECT = "web:components:ny";

const tenths = (/** @type {number} */ n) => Math.round(n * 10) / 10;

/**
 * @typedef {{ file: string, seconds: number, tests: number }} AddedFile
 * @typedef {{ tabled: { files: number, table: number, measured: number }, shared: Record<string, number>, pace: number, added: AddedFile[] }} TierTime
 */

/**
 * A component shard's seconds for the tier's ceiling, from its reports: the files
 * the table knows at table and measured seconds, its pace, and the files new to the
 * table with their measured seconds and tests. A file both projects run is listed
 * once; the second zone's files (which another shard may run again) go to `shared`
 * at their table seconds, outside the totals, so the verdict counts them once.
 * @param {any[]} reports Vitest JSON reports
 * @param {string} root the repo's root
 * @param {import("./shards.mjs").Durations} durations
 * @returns {TierTime}
 */
export function tierTime(reports, root, durations) {
  const table = pathTable(durations, COMPONENT_PROJECTS);
  const twice = pathTable(durations, [SECOND_ZONE_PROJECT]);
  /** @type {Map<string, { name: string, seconds: number, tests: number }>} */
  const files = new Map();
  for (const report of reports)
    for (const r of report?.testResults ?? []) {
      if (!Number.isFinite(r.startTime) || !Number.isFinite(r.endTime)) continue;
      const name = relative(root, r.name).split("\\").join("/");
      if (files.has(name)) continue;
      const seconds = (Number(r.endTime) - Number(r.startTime)) / 1000;
      files.set(name, { name, seconds, tests: r.assertionResults?.length ?? 0 });
    }
  const all = [...files.values()];
  const tabled = all.filter((f) => Number.isFinite(table[f.name]));
  const own = tabled.filter((f) => !(f.name in twice));
  /** @type {AddedFile[]} */ const added = all
    .filter((f) => !Number.isFinite(table[f.name]))
    .map((f) => ({ file: f.name, seconds: tenths(f.seconds), tests: f.tests }));
  return {
    tabled: {
      files: own.length,
      table: tenths(own.reduce((sum, f) => sum + table[f.name], 0)),
      measured: tenths(own.reduce((sum, f) => sum + f.seconds, 0)),
    },
    shared: Object.fromEntries(tabled.filter((f) => f.name in twice).map((f) => [f.name, table[f.name]])),
    pace: Math.round(shardPace(all, table) * 1000) / 1000,
    added: added.slice(0, MAX_TESTS),
  };
}

/** Some projects' tables as one, each file by its path from the repo's root. */
function pathTable(
  /** @type {import("./shards.mjs").Durations} */ durations,
  /** @type {string[]} */ projects,
) {
  /** @type {Record<string, number>} */ const out = {};
  for (const project of projects)
    for (const [file, seconds] of Object.entries(durations[project] ?? {}))
      out[posix.join(PROJECT_ROOTS[project], file)] = seconds;
  return out;
}

/**
 * A unit shard's seconds for the unit ceiling, as `tierTime` gives a component shard's.
 * `shared` holds the slow tooling tests the run left out: every shard names them, and the
 * verdict counts each once, at its table seconds.
 * @param {any[]} reports Vitest JSON reports
 * @param {string} root the repo's root
 * @param {import("./shards.mjs").Durations} durations
 * @param {string[]} [skipped] from scripts/, as tooling-diff.mjs names them
 * @returns {TierTime}
 */
export function unitTierTime(reports, root, durations, skipped = []) {
  const table = pathTable(durations, UNIT_PROJECTS);
  const files = reports
    .flatMap((report) => report?.testResults ?? [])
    .filter((r) => Number.isFinite(r.startTime) && Number.isFinite(r.endTime))
    .map((r) => ({
      name: relative(root, r.name).split("\\").join("/"),
      seconds: (Number(r.endTime) - Number(r.startTime)) / 1000,
      tests: r.assertionResults?.length ?? 0,
    }));
  const tabled = files.filter((f) => Number.isFinite(table[f.name]));
  const added = files.filter((f) => !Number.isFinite(table[f.name]));
  const out = skipped.map((f) => posix.join("scripts", f)).filter((f) => Number.isFinite(table[f]));
  return {
    tabled: {
      files: tabled.length,
      table: tenths(tabled.reduce((sum, f) => sum + table[f.name], 0)),
      measured: tenths(tabled.reduce((sum, f) => sum + f.seconds, 0)),
    },
    shared: Object.fromEntries(out.map((f) => [f, table[f]])),
    pace: Math.round(shardPace(files, table) * 1000) / 1000,
    added: added
      .map((f) => ({ file: f.name, seconds: tenths(f.seconds), tests: f.tests }))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, MAX_TESTS),
  };
}

/** A tier's ceiling in seconds, or null when the file is missing or has none. */
export function readCeiling(/** @type {URL | string} */ file = CEILINGS_FILE, tier = CEILING_TIER) {
  try {
    const seconds = JSON.parse(readFileSync(file, "utf8"))[tier];
    return Number.isFinite(seconds) ? Number(seconds) : null;
  } catch {
    return null;
  }
}

/** How far under the booked total a run's measured total goes before its text says to refresh the table. */
const REFRESH_GAP = 0.03;

/**
 * The share of the ceiling left as room at which the tier starts to warn. A table
 * refresh that lowers the ceiling leaves 3% of room (shards.mjs), so this stays under
 * that: the fresh table is quiet, and a warning means the tier has grown since.
 */
const WARN_ROOM = 0.02;

/**
 * Said with every breach, in its measure too, which the landing prints: the ceiling only warns, by decision,
 * and one open item holds the numbers, so a landing that meets it owes nothing.
 */
const KNOWN = "known: no report or trim needed";
const KNOWN_TEXT =
  "Known: this only warns, so neither report it nor trim for it. An open backlog item holds the numbers. " +
  "Never raise the ceiling.";

/**
 * The tier's total against its ceiling, from every component shard's `tierTime`:
 * tabled files at table seconds, new ones at measured seconds over their shard's
 * pace, each file once. `fail` only when the total is over the ceiling and the run
 * added seconds (a new file, or tabled files slower than their shards' pace
 * forgives); over it with nothing added, or under it by WARN_ROOM or less, `warn`;
 * with more room, no breach (null). The text is always given.
 * @param {TierTime[]} summaries @param {number} ceiling
 * @param {{ job: string, title: string }} [tier] the breach's job and the text's name for it
 */
export function tierCeiling(summaries, ceiling, tier = { job: "components", title: "Component tests" }) {
  /** @type {Map<string, number>} */ const shared = new Map();
  /** @type {Map<string, AddedFile & { atPace: number }>} */ const added = new Map();
  let table = 0;
  let atPace = 0;
  for (const s of summaries) {
    const pace = Number(s.pace) >= 1 ? Number(s.pace) : 1;
    table += Number(s.tabled?.table) || 0;
    atPace += (Number(s.tabled?.measured) || 0) / pace;
    for (const [file, seconds] of Object.entries(s.shared ?? {}))
      if (!shared.has(file)) shared.set(file, Number(seconds) || 0);
    for (const f of s.added ?? [])
      if (!added.has(f.file)) added.set(f.file, { ...f, atPace: (Number(f.seconds) || 0) / pace });
  }
  const news = [...added.values()];
  const newSeconds = tenths(news.reduce((sum, f) => sum + f.atPace, 0));
  const grew = tenths(atPace) > tenths(table);
  const tabledSeconds = table + [...shared.values()].reduce((sum, n) => sum + n, 0);
  const total = tenths(tabledSeconds + newSeconds);
  const over = total > ceiling;
  const addedSeconds = newSeconds > 0 || grew;
  const near = tenths(ceiling - total) <= tenths(ceiling * WARN_ROOM);
  const verdict = over && addedSeconds ? "fail" : near ? "warn" : null;
  // This run's own total at its shards' pace: the second zone's files, and the tooling
  // tests left out of a unit run, have no measured seconds of their own here, so they keep their table seconds.
  const sharedSeconds = tabledSeconds - table;
  const measured = tenths(atPace + sharedSeconds + newSeconds);
  const diff = tenths(measured - total);
  const lines = [
    `### ${tier.title}: ${total} s booked from the durations table, of a ${ceiling} s ceiling${verdict ? ` (${verdict})` : ""}`,
    "",
    `Booked: ${tenths(tabledSeconds)} s at table seconds for files in the durations table, plus ${newSeconds} s at their shard's pace for files new to it. The booked total moves only when the table is refreshed.`,
    "",
    `Measured this run at its shards' pace: ${measured} s, ${diff === 0 ? "the same as" : `${Math.abs(diff)} s ${diff < 0 ? "under" : "over"}`} the booked total.`,
  ];
  if (measured <= total * (1 - REFRESH_GAP))
    lines.push(
      "",
      "To bank it, refresh the table: `node scripts/ci/shards.mjs refresh <run-id>…` (this run's id among them).",
    );
  if (grew)
    lines.push(
      "",
      `The tabled files ran ${tenths(atPace)} s at their shards' pace, over the ${tenths(table)} s the table books.`,
    );
  if (news.length) {
    lines.push("", "New files (seconds at pace, tests):", "");
    for (const f of news.sort((a, b) => b.atPace - a.atPace))
      lines.push(`- \`${f.file}\`: ${tenths(f.atPace)} s, ${f.tests} tests`);
  }
  lines.push(
    "",
    over
      ? addedSeconds
        ? `Over the ceiling by ${tenths(total - ceiling)} s, and this run added seconds. The landing goes on with a warning.`
        : `Over the ceiling by ${tenths(total - ceiling)} s, but this run added nothing.`
      : `${tenths(ceiling - total)} s under the ceiling.`,
  );
  if (verdict) lines.push("", KNOWN_TEXT);
  return {
    breach: verdict && {
      job: tier.job,
      measure: `ceiling ${ceiling} s, booked (${KNOWN})`,
      seconds: total,
      verdict,
      armed: true,
    },
    text: lines.join("\n"),
  };
}

/**
 * A report's hung files and, when the report is missing (a stopped run writes
 * none), the files its run finished failed: both from its progress file.
 * @param {ReturnType<typeof summarizeVitest>} first
 * @param {any} progress
 */
function progressFailures(first, progress) {
  const hung = hungFiles(progress);
  /** @type {string[]} */ const failed =
    !first.reported && Array.isArray(progress?.failed) ? progress.failed : [];
  return { hung, files: [...failed, ...hung] };
}

/**
 * One job's output: its first reports, what still failed after each rerun (null
 * when nothing reran), the quarantine step's results, each timed step's gate, and
 * the files a stopped run hung on (`hung`, also in `files`). Given `timeOf` (a component
 * or unit shard's), its files' seconds for the tier's ceiling (`tierTime`).
 * @param {string[]} paths
 * @param {string} root
 * @param {(path: string) => any} readReport null for a missing file
 * @param {((reports: any[]) => TierTime) | null} [timeOf]
 */
export function summarizeJob(paths, root, readReport, timeOf = null) {
  const firsts = paths.map((p) => {
    const progress = readReport(progressFileOf(p));
    const first = summarizeVitest(readReport(p), root, progress);
    const extra = progressFailures(first, progress);
    const files = [...new Set([...first.files, ...extra.files])];
    return {
      ...first,
      files: files.slice(0, MAX_TESTS),
      truncated: first.truncated || files.length > MAX_TESTS,
      hung: extra.hung,
    };
  });
  const reruns = paths.map((p) => readReport(p.replace(/\.json$/, ".rerun.json")));
  const after = firsts.map((first, i) => stillFailing(first, reruns[i], root));
  return {
    ...mergeSummaries(firsts),
    hung: firsts.flatMap((f) => f.hung).slice(0, MAX_TESTS),
    rerun: reruns.some(Boolean)
      ? { files: after.flatMap((a) => a.files), tests: after.flatMap((a) => a.tests) }
      : null,
    quarantined: paths.flatMap((p) =>
      quarantineResults(readReport(p.replace(/\.json$/, ".quarantine.json")), root),
    ),
    time: paths.flatMap((p) => timeResult(readReport(p.replace(/\.json$/, ".time.json"))) ?? []),
    ...(timeOf ? { tierTime: timeOf(paths.map(readReport)) } : {}),
  };
}

const parseFailures = (/** @type {string | undefined} */ text) => {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** Jobs that aren't test jobs: any failure past their setup is a brake. */
const CHECK_JOBS = new Set(["static", "lint", "lint-2", "build"]);

/**
 * @typedef {{ result?: string, outputs?: Record<string, string> }} NeededJob
 * @typedef {{ file: string, name: string, item?: string }} Listed
 * @param {{ commit: string, runId: string, tier: string, needs: Record<string, NeededJob>, brakes?: string[], quarantine?: Listed[], narrowed?: { target: string, files: string[] } | null, forcedFlake?: string | null, zoneMode?: string, ceiling?: number | null, unitCeiling?: number | null, summary?: (text: string) => void }} run
 *   ceiling, unitCeiling: the component and unit tiers' (ceilings.json); summary: takes each ceiling's text for the run page
 */
export function buildVerdict({
  commit,
  runId,
  tier,
  needs,
  brakes = [],
  quarantine = [],
  narrowed = null,
  forcedFlake = null,
  zoneMode = SECOND_ZONE_MODE,
  ceiling = readCeiling(),
  unitCeiling = readCeiling(CEILINGS_FILE, UNIT_CEILING),
  summary: writeSummary = () => {},
}) {
  const { ranTier, jobs: tierJobs } = jobsFor(tier);
  const entries = /** @type {import("./lists.mjs").QuarantineEntry[]} */ (quarantine);
  const release = ranTier === "release" && !narrowed;
  const secondZone = release
    ? summarizeZone(needs, { zone: SECOND_ZONE, mode: zoneMode, quarantine: entries })
    : null;
  const skipped = /** @type {string[]} */ ([
    ...(release ? BROWSER_RUNS.slice(1) : []),
    ...(release && zoneMode !== "block" ? ZONE_JOBS : []),
  ]);
  // Two tiers can name the same job (tiers.mjs): it is read once.
  const jobs = [...new Set(narrowed ? narrowedJobs(narrowed.files) : tierJobs)].filter(
    (j) => !skipped.includes(j),
  );
  const read = release ? { ...needs, browser: combineRepeats(needs) } : needs;

  /** @type {Set<string>} */ const failedJobs = new Set();
  /** @type {string[]} */ const infraJobs = [];
  /** @type {string[]} */ const brakeJobs = [];
  /** @type {string[]} */ const files = [];
  /** @type {string[]} */ const hung = [];
  /** @typedef {{ job: string, file: string, name: string, message?: string }} JobTest */
  /** @type {JobTest[]} */ const tests = [];
  /** @type {string[]} */ const afterFiles = [];
  /** @type {JobTest[]} */ const afterTests = [];
  /** @type {{ job: string, file: string, name: string | null, brake: boolean, message?: string }[]} */
  const flaky = [];
  /** @type {{ job: string, file: string, name: string, status: string }[]} */ const quarantined = [];
  let truncated = false;
  let reran = false;
  /** @type {string[]} */ const unnamedJobs = [];
  /** @type {{ check: string, result: string }[] | null} */ let browser = null;
  /** @type {string[]} */ const notRun = [];
  /** @type {string[]} */ const timeJobs = [];
  /** @type {{ job: string, measure: string, seconds: number, verdict: string, armed: boolean }[]} */
  const breaches = [];
  /** @type {Map<string, TierTime>} each component and unit shard's seconds, when its tests passed */
  const tierTimes = new Map();

  if (needs.plan?.result !== "success") {
    failedJobs.add("plan");
    infraJobs.push("plan");
  }

  for (const job of jobs) {
    const need = read[job];
    const summary = parseFailures(need?.outputs?.failures);
    if (need?.outputs?.failures && !summary) truncated = true;
    truncated ||= !!summary?.truncated;
    for (const q of summary?.quarantined ?? []) quarantined.push({ job, ...q });
    if (job === "browser" && Array.isArray(summary?.checks)) browser = summary.checks;
    /** @type {{ measure: string, seconds: number, verdict: string, armed: boolean }[]} */
    const times = Array.isArray(summary?.time) ? summary.time : [];
    for (const t of times) if (t.verdict === "warn" || t.verdict === "fail") breaches.push({ job, ...t });

    const listed = (/** @type {{ file: string, name: string }} */ t) =>
      isQuarantined(entries, t.file, t.name);
    /** @type {{ file: string, name: string, message?: string }[]} */ const before = summary?.tests ?? [];
    for (const t of before.filter(listed))
      quarantined.push({ job, file: t.file, name: t.name, status: "failed" });
    const beforeTests = before.filter((t) => !listed(t));
    // A file whose only failures are quarantined tests isn't a failure.
    const onlyListed = (/** @type {string} */ f) =>
      before.some((t) => t.file === f) && !beforeTests.some((t) => t.file === f);
    /** @type {string[]} */ const beforeFiles = (summary?.files ?? []).filter(
      (/** @type {string} */ f) => !onlyListed(f),
    );
    const hadQuarantined = before.length > beforeTests.length;

    files.push(...beforeFiles);
    if (Array.isArray(summary?.hung)) hung.push(...summary.hung);
    tests.push(...beforeTests.map((t) => ({ job, ...t })));

    const rerun = summary?.rerun ?? null;
    reran ||= !!rerun;
    const stillTests = rerun
      ? beforeTests.filter((t) =>
          rerun.tests.some(
            (/** @type {{ file: string, name: string }} */ a) => a.file === t.file && a.name === t.name,
          ),
        )
      : beforeTests;
    const stillFiles = rerun ? beforeFiles.filter((f) => rerun.files.includes(f)) : beforeFiles;
    afterTests.push(...stillTests.map((t) => ({ job, ...t })));
    afterFiles.push(...stillFiles);
    if (
      summary?.reported &&
      summary.tierTime &&
      !stillTests.length &&
      !stillFiles.length &&
      !summary.hung?.length
    )
      tierTimes.set(job, summary.tierTime);

    if (rerun) {
      for (const t of beforeTests)
        if (!stillTests.includes(t))
          flaky.push({
            job,
            file: t.file,
            name: t.name,
            brake: isBrake(t.file, brakes),
            ...(t.message ? { message: t.message } : {}),
          });
      for (const f of beforeFiles)
        if (!stillFiles.includes(f) && !beforeTests.some((t) => t.file === f))
          flaky.push({ job, file: f, name: null, brake: isBrake(f, brakes) });
    }
    if (beforeFiles.length || beforeTests.length) failedJobs.add(job);

    if (need?.result === "success") continue;
    // Checks the job never reached prove nothing, whatever the others did.
    if (summary?.notRun?.length) {
      notRun.push(...summary.notRun);
      failedJobs.add(job);
      infraJobs.push(job);
      continue;
    }
    if (stillTests.length || stillFiles.length) continue;
    // The browser suite ran and failed with no check named: its report is missing.
    if (job === "browser" && need?.outputs?.started === "true") {
      failedJobs.add(job);
      unnamedJobs.push(job);
      continue;
    }
    if (CHECK_JOBS.has(job)) {
      failedJobs.add(job);
      if (need?.outputs?.started === "true") brakeJobs.push(job);
      else infraJobs.push(job);
      continue;
    }
    // Failed, but only on tests the quarantine covers.
    if (hadQuarantined && summary?.reported) continue;
    failedJobs.add(job);
    if (summary?.reported && summary.total > 0) unnamedJobs.push(job);
    else infraJobs.push(job);
  }

  // Each tier's ceiling, judged only on a whole run whose every shard of it passed.
  for (const [tier, limit, title] of /** @type {const} */ ([
    ["components", ceiling, "Component tests"],
    ["unit", unitCeiling, "Unit tests"],
  ])) {
    const shards = TIER_JOBS[tier] ?? [];
    const judged =
      !narrowed &&
      limit !== null &&
      shards.length > 0 &&
      shards.every(
        (j) => jobs.includes(j) && tierTimes.has(j) && !infraJobs.includes(j) && !unnamedJobs.includes(j),
      );
    if (!judged) continue;
    const { breach, text } = tierCeiling(
      shards.map((j) => /** @type {TierTime} */ (tierTimes.get(j))),
      limit,
      { job: tier, title },
    );
    if (breach) breaches.push(breach);
    if (breach?.verdict === "fail") timeJobs.push(breach.job);
    writeSummary(text);
  }

  const brakeTests = afterTests.filter((t) => isBrake(t.file, brakes));
  const brakeFiles = afterFiles.filter((f) => isBrake(f, brakes));
  const kind =
    brakeJobs.length || brakeTests.length || brakeFiles.length
      ? "brake"
      : infraJobs.length
        ? "infra"
        : afterTests.length || afterFiles.length || unnamedJobs.length
          ? "file"
          : flaky.length
            ? "flake"
            : timeJobs.length
              ? "time"
              : "green";

  return {
    version: VERDICT_VERSION,
    commit,
    target: narrowed?.target ?? commit,
    runId,
    tier,
    ranTier,
    narrowed: !!narrowed,
    narrowedFiles: narrowed?.files ?? [],
    // A proof run's forced check: this verdict never passes a gate.
    forcedFlake,
    kind,
    // `hung` (only when some): the files a stopped test step was stuck on, among `files`.
    failed: {
      jobs: [...failedJobs],
      files: [...new Set(files)],
      tests,
      truncated,
      unnamedJobs,
      ...(hung.length ? { hung: [...new Set(hung)] } : {}),
    },
    afterRerun: reran ? { files: [...new Set(afterFiles)], tests: afterTests } : null,
    flaky,
    brake: { jobs: brakeJobs, tests: brakeTests, files: [...new Set(brakeFiles)] },
    infra: { jobs: infraJobs, notRun },
    // The timed steps past their aim; `jobs` are those the tier's ceiling failed.
    time: { jobs: timeJobs, breaches },
    // Each browser check by name: pass, flake, fail or not-run. Null with no browser report.
    browser,
    // The release tier's second zone: its mode, failing files and jobs that proved nothing.
    secondZone,
    quarantined,
    // What this commit skips: blame can't read a skipped test as passing.
    quarantineList: entries.map(({ file, name }) => ({ file, name })),
  };
}

/** What a shard's report adds to its summary: its files' seconds for its tier's ceiling, or null. */
function timeOfReport(/** @type {string} */ path) {
  const root = process.cwd();
  if (/^components-\d+\.json$/.test(basename(path)))
    return (/** @type {any[]} */ reports) => tierTime(reports, root, readDurations());
  if (/^unit-\d+\.json$/.test(basename(path)))
    return (/** @type {any[]} */ reports) => unitTierTime(reports, root, readDurations(), skippedTooling());
  return null;
}

async function cli(/** @type {string[]} */ [command, path, ...more]) {
  if (command === "summarize" && path) {
    const readReport = (/** @type {string} */ p) => {
      if (!existsSync(p)) return null;
      try {
        return JSON.parse(readFileSync(p, "utf8"));
      } catch {
        return null;
      }
    };
    const summary = summarizeJob([path, ...more], process.cwd(), readReport, timeOfReport(path));
    console.log(`failures=${JSON.stringify(summary)}`);
    return;
  }
  if (command === "write" && path) {
    const { CI_NEEDS, CI_TIER, CI_COMMIT, CI_RUN_ID } = process.env;
    if (!CI_TIER || !CI_COMMIT || !CI_RUN_ID) throw new Error("CI_TIER, CI_COMMIT and CI_RUN_ID are needed");
    const verdict = buildVerdict({
      commit: CI_COMMIT,
      runId: CI_RUN_ID,
      tier: CI_TIER,
      needs: JSON.parse(CI_NEEDS || "{}"),
      ...(await readLists()),
      narrowed: existsSync(NARROWED_FILE) ? JSON.parse(readFileSync(NARROWED_FILE, "utf8")) : null,
      forcedFlake: existsSync(FORCED_FLAKE_FILE)
        ? String(JSON.parse(readFileSync(FORCED_FLAKE_FILE, "utf8")).check)
        : null,
      ceiling: readCeiling(),
      summary: (text) => {
        const out = process.env.GITHUB_STEP_SUMMARY;
        if (out) appendFileSync(out, `${text}\n`);
        else console.log(text);
      },
    });
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(verdict, null, 2)}\n`);
    console.log(`verdict: ${verdict.kind} (${verdict.tier})`);
    return;
  }
  throw new Error("usage: verdict.mjs summarize <vitest.json>… | write <out.json>");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    await cli(process.argv.slice(2));
  } catch (e) {
    console.error(/** @type {Error} */ (e).message);
    process.exit(1);
  }
}
