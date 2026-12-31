// The test shards, balanced by past durations (B-772). Vitest's own shard step deals
// files out by count, so one shard took most of the 30–60 s timeline and planner
// files and ran minutes longer than the others. The sequencer (shard-sequencer.mjs)
// hands a shard's files to `shardSpecs`, which deals them out by `balanceShards`, whose seconds come from a committed
// table, component-durations.json: { "<project>": { "<file, from the project's root>": seconds } }.
// A file with no entry (a new one) goes by count. The table holds the unit shards'
// files too (B-863: with none they went by count, and the shard that drew the slow
// tooling files ran up to 28 s longer). It is refreshed from CI runs' unit, integration
// and component jobs, `node scripts/ci/shards.mjs refresh <run-id>…`: it reads each
// shard's test step from the job log (the default reporter's file lines name the
// project, which the JSON report doesn't), divides its files' seconds by the shard's
// pace against the table being replaced (refreshPace, printed per shard) and writes each
// file's median over the runs. A shard's runner sets the pace of every file on it (one
// run's shards ran 0.8× to 1.35× the table), so without that division a few slow runners
// raise the whole table. Still give it several runs (B-1037): the pace is an estimate, and
// a file's own time varies. What it can't tell from a runner's pace: a change that makes
// most files slower or faster at once stays out of the table, up to the pace's cap.
// `refresh --no-pace <run-id>…` is for that change: it takes every shard's pace as 1, so
// files are booked as measured. Give it several runs, all from after the change: slow
// runners then raise the table, and fast ones lower it (and the ceiling below, which
// never rises again), with only the median to even them out.
//
// `refresh --changed-since <commit> <run-id>…` books a prune (B-3052): the files whose tests
// changed since <commit> are left out of their shard's pace, so their speed-up isn't read as a
// fast runner's (which would raise every untouched file) and stays in their own seconds.
//
// `refresh --pace <n> --change <commit>` books such a change without the runners' noise
// (B-2640): the refresh as always, but <n>, the suite's pace since the change (0.95: 5%
// faster), isn't taken for the component shards' runners', so it stays in their seconds. The pace is measured, never chosen.
// It takes no run ids: it reads every green whole-tier CI run whose commit has the table
// being replaced, those without the change against those with it (suiteEvidence), prints
// them, their count and their spread, and refuses an <n> under what they back
// (suite-pace.mjs: the 95% bound, rounded up), or any when they show no gain. An <n> over
// it only books more seconds. A file that got slower than the rest still books slower.
// Only runs on the same table count, so a change can't be booked twice: once any refresh
// lands, no run without the change is left. It reads hundreds of logs: some minutes.
//
// A run older than a file's deletion still names it, so the refresh leaves out each file
// no longer in the tree (fileInTree) and logs which; it still counts towards its shard's pace.
// A slow tooling test every run left out (tooling-diff.mjs) keeps the entry it had.
//
// `refresh --tiers unit,integration <run-id>…` reads only those tiers' shards and keeps the
// other tiers' entries, and so their ceiling, as they are.
//
// The census, `node scripts/ci/shards.mjs census <run-id>…`, reads the same logs for
// the suite's size: per project, its files, tests (the reporter's run-time counts, so
// each case of an `.each` table counts) and file-seconds, and each run's queue wait
// (a job's created to started time) and its peak of jobs running at once. It prints
// JSON; scripts/ci/suite-baseline.json records it.
//
// The pace, `node scripts/ci/shards.mjs pace <run-id>…` or `pace --days <n> [--branch <b>]`,
// reads the same logs for each shard's runner pace (pace.mjs, as the time gate and the
// verdict's tierTime compute it): its files' measured seconds over the table's at the
// run's commit, both raw and capped, and over several runs each shard's slowest and
// median raw pace and the runs used.
//
// The refresh also ratchets the component tier's ceiling (ceilings.json, which the
// verdict judges the tier's total by), and the unit tier's by the same rule, which files no
// prune item: it lowers it to the new total of COMPONENT_PROJECTS
// plus 3%, rounded up to 10 s, when that is lower, and never raises it (raising it is
// the user's word, by hand). Both totals are the table's, not a run's measured one: the
// verdict books tabled files at table seconds too, so a refresh moves its booked total
// along with the ceiling, and a total booked from the old table says nothing about the
// new ceiling. When the total rose since the previous table and sits
// within 1% of the ceiling or over it, it files one triaged prune item (PRUNE_PRD), unless
// an open prune item there or any open item in PRUNE_BLOCKER already stands; a refused
// filing is reported on stderr and leaves the written table and ceiling as they are.
//
// Node's own modules only (and `gh` for the refresh, census and pace; `git` for the pace's table).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { MAX_PACE, paceSeconds, shardPace } from "./pace.mjs";
import { startupSeconds, suitePace } from "./suite-pace.mjs";
import { TIER_JOBS } from "./tiers.mjs";
import { SLOW_TOOLING } from "./tooling-diff.mjs";

export const DURATIONS_FILE = new URL("./component-durations.json", import.meta.url);
/** The tiers' ceilings in seconds, `{ "<project>": seconds }` (read by verdict.mjs too). */
export const CEILINGS_FILE = new URL("./ceilings.json", import.meta.url);
/** The ceiling's tier: its project in the table (the second zone's stays outside it). */
const CEILING_TIER = "web:components";
/** The projects whose files count towards it: the kit's component tests run in the same shards. */
export const COMPONENT_PROJECTS = [CEILING_TIER, "ui:components"];
/** The unit tier's key in the ceilings file, and the projects its shards run (ci.yml). */
export const UNIT_CEILING = "unit";
export const UNIT_PROJECTS = [
  "data:unit",
  "web:unit",
  "notifications:unit",
  "ui:unit",
  "server:unit",
  "project:unit",
  "project:tooling",
];
/** The prune item's topic and its title's start: an open item there with that title stops another. */
const PRUNE_PRD = "fixes-tooling";
const PRUNE_TITLE = "Prune the component tests";
/** A topic any of whose open items stops the prune item being filed. */
const PRUNE_BLOCKER = "test-budget";
/** The backlog's open statuses. */
const OPEN = new Set(["inbox", "triaged", "in-progress"]);
/** The jobs whose logs refresh the table: the unit, integration and components tiers' shards. */
export const SHARD_JOB = /^(?:unit|integration|components)-\d+$/;
const SHARD_TIERS = ["unit", "integration", "components"];
const COMPONENT_JOB = /^components-\d+$/;

/** Each test project's root from the repo's, as vitest.config.ts sets it (shards.test.mjs keeps them the same). */
export const PROJECT_ROOTS = /** @type {Record<string, string>} */ ({
  "data:unit": "packages/data",
  "web:unit": "apps/web",
  "scan:sweep": ".",
  "notifications:unit": "packages/notifications",
  "ui:unit": "packages/ui",
  "server:unit": ".",
  "project:unit": "scripts",
  "project:tooling": "scripts",
  "tooling:browser": "scripts",
  "web:components": "apps/web",
  "web:components:ny": "apps/web",
  "ui:components": "packages/ui",
  integration: ".",
});
const TOOLING_PROJECT = "project:tooling";
const REPO = fileURLToPath(new URL("../..", import.meta.url));

/** Whether a table file is in the tree, from its project's root; true when the project's root isn't known. */
export function fileInTree(/** @type {string} */ project, /** @type {string} */ file) {
  const root = Object.hasOwn(PROJECT_ROOTS, project) ? PROJECT_ROOTS[project] : null;
  return root === null || existsSync(join(REPO, root, file));
}

/** @typedef {Record<string, Record<string, number>>} Durations */

/** The committed table; {} when it's missing or broken (every file then goes by count). */
export function readDurations(/** @type {URL | string} */ file = DURATIONS_FILE) {
  try {
    return /** @type {Durations} */ (JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return {};
  }
}

/**
 * Deal items out to `count` shards. Items with seconds go first, longest first, each
 * to the shard with the least time so far (so the shards end at most the longest
 * item apart); items with none go after, each to the shard with the fewest items.
 * Ties go by key, then by the lower shard, so the same items give the same shards in
 * any order. `evenCount` holds each shard to its share of each `group`'s items (a group's
 * counts end at most one apart; with no groups, all are one): for files whose logged seconds
 * leave out a cost every file pays, such as the unit files' imports, which outweigh their tests,
 * so dealing by seconds alone would pile the near-zero files onto one shard. That cost differs
 * by project: with only the totals even, one shard had 351 web files and the other 103 (B-4909). `firstBusy` is the seconds
 * the first shard's job spends on steps of its own, dealt as if it had them already.
 * @param {{ key: string, seconds?: number, group?: string }[]} items @param {number} count
 * @param {{ evenCount?: boolean, firstBusy?: number }} [options]
 * @returns {string[][]} each shard's keys
 */
export function balanceShards(items, count, { evenCount = false, firstBusy = 0 } = {}) {
  if (!Number.isInteger(count) || count < 1) throw new Error(`shards: a count of at least 1, not ${count}`);
  const shards = Array.from({ length: count }, (_, i) => ({
    keys: /** @type {string[]} */ ([]),
    seconds: i === 0 ? firstBusy : 0,
  }));
  const byKey = (/** @type {{ key: string }} */ a, /** @type {{ key: string }} */ b) =>
    a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  const timed = items
    .filter((i) => Number.isFinite(i.seconds) && Number(i.seconds) >= 0)
    .sort((a, b) => Number(b.seconds) - Number(a.seconds) || byKey(a, b));
  const untimed = items.filter((i) => !timed.includes(i)).sort(byKey);
  // With evenCount, each shard takes floor(items / count) of a group's items, and only the
  // remainder's worth of shards one more, so its counts end at most one apart.
  /** @type {Map<string, { size: number, taken: number[] }>} */
  const groups = new Map();
  for (const { group = "" } of items) {
    const g = groups.get(group) ?? { size: 0, taken: shards.map(() => 0) };
    g.size += 1;
    groups.set(group, g);
  }
  const deal = (
    /** @type {{ key: string, seconds?: number, group?: string }} */ item,
    /** @type {(s: { keys: string[], seconds: number }) => number[]} */ rank,
  ) => {
    const { size, taken } = /** @type {{ size: number, taken: number[] }} */ (groups.get(item.group ?? ""));
    const fewest = Math.floor(size / count);
    const full = taken.filter((n) => n > fewest).length >= size % count;
    const hasRoom = (/** @type {number} */ i) =>
      !evenCount || taken[i] < fewest || (taken[i] === fewest && !full);
    const best = shards
      .map((s, i) => ({ s, i, by: rank(s) }))
      .filter(({ i }) => hasRoom(i))
      .reduce((a, b) => (b.by[0] < a.by[0] || (b.by[0] === a.by[0] && b.by[1] < a.by[1]) ? b : a));
    best.s.keys.push(item.key);
    taken[best.i] += 1;
    return best.s;
  };
  for (const item of timed) deal(item, (s) => [s.seconds, s.keys.length]).seconds += Number(item.seconds);
  for (const item of untimed) deal(item, (s) => [s.keys.length, s.seconds]);
  return shards.map((s) => s.keys);
}

/**
 * What the first integration job runs besides its shard (the browser tooling test and the quarantined tests), in
 * the table's seconds: about 28 s of a job in which three workers go through some 1.5 file-seconds each second.
 */
const FIRST_INTEGRATION_BUSY = 44;

/** A spec's key: its project and its file from the project's root. */
export const shardKey = (/** @type {string} */ project, /** @type {string} */ file) => `${project}\t${file}`;

/** Its seconds in the table, or undefined. */
export const durationOf = (
  /** @type {Durations} */ table,
  /** @type {string} */ project,
  /** @type {string} */ file,
) => table[project]?.[file];

/** A project's name in the table: a browser project's instance, " (chromium)", dropped, as the log prints it apart. */
const tableProject = (/** @type {string} */ name) => name.replace(/ \([\w-]+\)$/, "");

/**
 * Which of `specs` the shard `index` of `count` runs. Every project's files are dealt
 * out together, so the component tests' two zones share the shards. A run of Node
 * projects only (the unit shards) also keeps each shard's count of every project's files even: their
 * imports, left out of the logged seconds, cost more than their tests.
 * @template {{ moduleId: string, project: { name: string, config: { root: string, browser?: { enabled?: boolean } } } }} S
 * @param {S[]} specs @param {{ index: number, count: number }} shard
 * @param {Durations} table
 * @returns {S[]}
 */
export function shardSpecs(specs, { index, count }, table) {
  /** @type {Map<string, S>} */
  const byKey = new Map();
  const items = specs.map((spec) => {
    const file = relative(spec.project.config.root, spec.moduleId).split("\\").join("/");
    const key = shardKey(spec.project.name, file);
    byKey.set(key, spec);
    return {
      key,
      group: spec.project.name,
      seconds: durationOf(table, tableProject(spec.project.name), file),
    };
  });
  const evenCount = !specs.some((spec) => spec.project.config.browser?.enabled);
  const firstBusy = specs.some((spec) => spec.project.name === "integration") ? FIRST_INTEGRATION_BUSY : 0;
  const keys = balanceShards(items, count, { evenCount, firstBusy })[index - 1] ?? [];
  return keys.map((k) => /** @type {S} */ (byKey.get(k)));
}

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
// " ✓  web:components:ny (chromium)  app/…/x.browser.test.tsx (24 tests | 2 skipped) 31486ms"
// (a log line, after its timestamp); ❯ or × for a file with a failure.
const FILE_LINE =
  /^\s*[✓❯×↓]\s+\|?([\w:.-]+)\|?(?:\s+\(\w+\))?\s+(\S+\.test\.\w+)\s+\(([^)]*)\)\s+([\d.]+)(ms|s)\s*$/;
const STEP_START = /##\[group\]Run /;

/** @typedef {{ project: string, file: string, seconds: number, tests: number, skipped: number }} FileLine */

/**
 * Each file's line in a shard job's log: only its sharded test step (not the
 * quarantine step, which runs a few tests of other shards' files), and a file's
 * first line only (a rerun prints it again). Its tests are the reporter's count
 * ("24 tests | 2 skipped"), made at run time, so each case of an `.each` table counts.
 * @param {string} text @returns {FileLine[]}
 */
export function parseFileLines(text) {
  /** @type {Map<string, FileLine>} */
  const seen = new Map();
  let inStep = false;
  for (const raw of text.split("\n")) {
    const line = raw.replace(ANSI, "").replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z ?/, "");
    if (STEP_START.test(line)) {
      inStep = /--shard=/.test(line) && !/--quarantine/.test(line);
      continue;
    }
    if (!inStep) continue;
    const m = FILE_LINE.exec(line);
    if (!m) continue;
    const [, project, file, counts, n, unit] = m;
    const key = shardKey(project, file);
    if (seen.has(key)) continue;
    seen.set(key, {
      project,
      file,
      seconds: Number(n) / (unit === "ms" ? 1000 : 1),
      tests: Number(/(\d+) tests?/.exec(counts)?.[1] ?? 0),
      skipped: Number(/(\d+) skipped/.exec(counts)?.[1] ?? 0),
    });
  }
  return [...seen.values()];
}

/**
 * Each file's seconds in a shard job's log (parseFileLines, without the counts).
 * @param {string} text @returns {{ project: string, file: string, seconds: number }[]}
 */
export function parseShardLog(text) {
  return parseFileLines(text).map(({ project, file, seconds }) => ({ project, file, seconds }));
}

/** The table from parsed lines: sorted, to a tenth of a second, so a refresh diffs cleanly. */
export function durationsTable(/** @type {{ project: string, file: string, seconds: number }[]} */ rows) {
  /** @type {Durations} */
  const table = {};
  for (const r of [...rows].sort((a, b) =>
    shardKey(a.project, a.file).localeCompare(shardKey(b.project, b.file)),
  ))
    (table[r.project] ??= {})[r.file] = Math.round(r.seconds * 10) / 10;
  return sortedTable(table);
}
const sortedTable = (/** @type {Durations} */ table) =>
  Object.fromEntries(Object.entries(table).sort(([a], [b]) => a.localeCompare(b)));

/**
 * The shard job ids of a run, from `gh run view --json jobs`.
 * @param {string} json @returns {{ name: string, id: string }[]}
 */
export function shardJobs(json) {
  const jobs = /** @type {{ jobs?: { name: string, databaseId: number }[] }} */ (JSON.parse(json)).jobs ?? [];
  return jobs.filter((j) => SHARD_JOB.test(j.name)).map((j) => ({ name: j.name, id: String(j.databaseId) }));
}

/**
 * What a run's jobs (`gh run view --json jobs`) lack of a whole tier, the component one
 * unless named: each of its shard jobs (tiers.json's) that is missing or didn't succeed, as
 * "<name> <conclusion>". Empty when every shard ran to a pass, so its logs hold the
 * whole tier; a unit-only, narrowed (one components job) or failed run lacks some.
 * @param {string} json @param {string} [tier] @returns {string[]}
 */
export function tierShortfall(json, tier = "components") {
  const jobs =
    /** @type {{ jobs?: { name: string, conclusion?: string | null }[] }} */ (JSON.parse(json)).jobs ?? [];
  return /** @type {string[]} */ (TIER_JOBS[tier]).flatMap((name) => {
    const job = jobs.find((j) => j.name === name);
    return job?.conclusion === "success"
      ? []
      : [`${name} ${job ? job.conclusion || "unfinished" : "missing"}`];
  });
}

/**
 * Each file's median seconds over several runs' rows (a file a run lacks counts the
 * runs it was in), so no one runner's pace sets a file's entry.
 * @param {{ project: string, file: string, seconds: number }[][]} runs
 * @returns {{ project: string, file: string, seconds: number }[]}
 */
export function medianRows(runs) {
  /** @type {Map<string, { project: string, file: string, all: number[] }>} */
  const byKey = new Map();
  for (const rows of runs)
    for (const r of rows) {
      const key = shardKey(r.project, r.file);
      if (!byKey.has(key)) byKey.set(key, { project: r.project, file: r.file, all: [] });
      byKey.get(key)?.all.push(r.seconds);
    }
  return [...byKey.values()].map(({ project, file, all }) => {
    const sorted = [...all].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    const seconds = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    return { project, file, seconds };
  });
}

/** The fewest files a refresh's pace is read from: with fewer, one file's growth would set it. */
const MIN_PACE_FILES = 3;
/** A file booked under this many seconds is too short for its ratio to say anything. */
const MIN_PACE_SECONDS = 1;

/**
 * A shard's files' median pace: measured over table seconds, null when too few of them
 * are in the table to tell.
 * @param {{ project: string, file: string, seconds: number }[]} rows @param {Durations} table
 */
function medianPace(rows, table) {
  const ratios = rows.flatMap((r) => {
    const booked = Number(durationOf(table, r.project, r.file));
    return booked >= MIN_PACE_SECONDS ? [r.seconds / booked] : [];
  });
  return ratios.length < MIN_PACE_FILES ? null : medianOf(ratios);
}

/**
 * A shard's runner pace for the refresh: the median of its files' measured over table
 * seconds. Not the time gate's summed ratio (shardPace): there one long file's growth
 * raises the pace and so shrinks its own new entry, while a median barely moves. Nor
 * the gate's floor of 1: with only slow shards corrected, the fast ones would pull the
 * table down at each refresh. Capped to MAX_PACE either way, past which the change is
 * taken as the tests' own; 1 when too few files are in the table to tell. A suite-wide
 * change's pace (`suite`) is taken out before the cap, so only the runner's is capped.
 * @param {{ project: string, file: string, seconds: number }[]} rows @param {Durations} table
 */
export function refreshPace(rows, table, suite = 1) {
  return Math.min(MAX_PACE, Math.max(1 / MAX_PACE, (medianPace(rows, table) ?? suite) / suite));
}

/** A tier's total in a table: the sum of its projects' files' seconds, to a tenth. */
export function tierTotal(/** @type {Durations} */ table, projects = COMPONENT_PROJECTS) {
  const seconds = projects
    .flatMap((p) => Object.values(table[p] ?? {}))
    .reduce((sum, s) => sum + Number(s), 0);
  return Math.round(seconds * 10) / 10;
}

/**
 * The ceiling after a refresh: the new total plus 3%, rounded up to 10 s, when that is
 * lower than the ceiling, else the ceiling (never raised). `prune` asks for one prune
 * item: the total rose since the previous table (none: it didn't) and sits within 1%
 * of the (new) ceiling or over it.
 * @param {{ total: number, previousTotal?: number | null, ceiling: number }} at
 * @returns {{ ceiling: number, lowered: boolean, prune: boolean }}
 */
export function ratchetCeiling({ total, previousTotal = null, ceiling }) {
  // Rounded to a thousandth first, so 3560 × 1.03 is 3666.8, not 3666.8000000000002.
  const floor = Math.ceil(Math.round(total * 1.03 * 1000) / 1000 / 10) * 10;
  const next = Math.min(ceiling, floor);
  const rose = Number.isFinite(previousTotal) && total > Number(previousTotal);
  return { ceiling: next, lowered: next < ceiling, prune: rose && total >= next * 0.99 };
}

/**
 * The prune item's filer: through `risa`, it files one triaged item under the prune
 * topic only when no item of the blocking topic and no prune item there is open.
 * @param {(args: string[]) => string} risa runs `risa <args>`, returns its stdout
 * @returns {(at: { total: number, ceiling: number }) => boolean} whether it filed
 */
export function pruneFiler(risa) {
  return ({ total, ceiling }) => {
    const open = (/** @type {string} */ prd) =>
      /** @type {{ status?: string, title?: string }[]} */ (
        JSON.parse(risa(["backlog", "list", "--prd", prd, "--json"]) || "[]")
      ).filter((i) => OPEN.has(String(i.status)));
    if (open(PRUNE_BLOCKER).length) return false;
    if (open(PRUNE_PRD).some((i) => String(i.title).startsWith(PRUNE_TITLE))) return false;
    risa([
      "backlog",
      "add",
      "change",
      `${PRUNE_TITLE}: the ${CEILING_TIER} tier is at ${total} s of its ${ceiling} s ceiling`,
      "--prd",
      PRUNE_PRD,
      "--status",
      "triaged",
      "--anyway",
      "--note",
      `The table refresh found the tier's total rose to ${total} s, within 1% of its ${ceiling} s ceiling ` +
        "(scripts/ci/ceilings.json) or over it. Trim it: merge cases into a table (`it.each`), move detail " +
        "to a unit test where it has a home, and delete what another level already covers. Never raise the ceiling.",
    ]);
    return true;
  };
}

/** @typedef {{ gh: (args: string[]) => string, log: (line: string) => void }} GhIo */

/** Every run id is digits, and at least one. */
function checkRunIds(/** @type {string} */ cmd, /** @type {string | string[]} */ runIds) {
  const ids = [runIds].flat();
  if (!ids.length) throw new Error(`shards ${cmd}: at least one run id`);
  for (const runId of ids)
    if (!/^\d+$/.test(runId)) throw new Error(`shards ${cmd}: a run id, not ${JSON.stringify(runId)}`);
  return ids;
}

/** gh's arguments for a job's log. */
const jobLog = (/** @type {string | number} */ id) => [
  "api",
  "--allow-escape-sequences",
  `repos/{owner}/{repo}/actions/jobs/${id}/logs`,
];

/**
 * A run's shard jobs' logs (only the named tiers', given some), through gh, and what it
 * lacks of the component and unit tiers.
 * @param {string} cmd @param {string} runId @param {GhIo} io @param {string[] | null} [tiers]
 * @returns {{ logs: { name: string, text: string }[], shortfall: string[], unitShortfall: string[] }}
 */
function shardLogs(cmd, runId, io, tiers = null) {
  const json = io.gh(["run", "view", runId, "--json", "jobs"]);
  const jobs = shardJobs(json).filter((j) => !tiers || tiers.includes(j.name.replace(/-\d+$/, "")));
  if (!jobs.length)
    throw new Error(
      `shards ${cmd}: run ${runId} has no ${(tiers ?? SHARD_TIERS).map((t) => `${t}-N`).join(" or ")} jobs`,
    );
  const logs = jobs.map((j) => ({
    name: j.name,
    text: io.gh(jobLog(j.id)),
  }));
  return { logs, shortfall: tierShortfall(json), unitShortfall: tierShortfall(json, "unit") };
}

/**
 * @typedef {{
 *   previous: () => Durations,
 *   read: () => Record<string, number>,
 *   write: (text: string) => void,
 *   filePrune: (at: { total: number, ceiling: number }) => boolean,
 *   warn: (line: string) => void,
 * }} CeilingIo the table before the refresh, the ceilings file, the prune item's filer,
 *   and where a refused filing is reported (stderr)
 */

/**
 * The refresh's arguments: its run ids, `--tiers <tier>,…`, and `--no-pace` or `--changed-since <commit>`, or `--pace <n> --change <commit>`
 * alone (`change`: it finds its runs itself). Any other flag is refused.
 * @param {string[]} args
 * @returns {{ runIds: string[], noPace: boolean, change: { pace: number, commit: string } | null, changedSince: string | null, tiers: string[] | null }}
 */
export function refreshArgs(args) {
  /** @type {string[]} */ const runIds = [];
  /** @type {Record<string, string>} */ const given = {};
  let noPace = false;
  /** @type {string | null} */ let changedSince = null;
  /** @type {string[] | null} */ let tiers = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--no-pace") noPace = true;
    else if (args[i] === "--pace" || args[i] === "--change") given[args[i]] = args[++i] ?? "";
    else if (args[i] === "--changed-since") changedSince = args[++i] ?? "";
    else if (args[i] === "--tiers") tiers = (args[++i] ?? "").split(",");
    else if (args[i].startsWith("-"))
      throw new Error(
        `shards refresh: unknown flag ${args[i]} (it takes --tiers <tier>,…, --no-pace, --changed-since <commit>, or --pace <n> --change <commit>)`,
      );
    else runIds.push(args[i]);
  }
  const unknown = tiers?.filter((t) => !SHARD_TIERS.includes(t)) ?? [];
  if (unknown.length)
    throw new Error(
      `shards refresh: --tiers takes ${SHARD_TIERS.join(", ")}, not ${JSON.stringify(unknown.join(","))}`,
    );
  if (changedSince !== null) {
    if (noPace || Object.keys(given).length)
      throw new Error("shards refresh: --changed-since goes with run ids alone, not --no-pace or --pace");
    if (!/^[0-9a-f]{7,40}$/.test(changedSince))
      throw new Error(`shards refresh: --changed-since takes a commit, not ${JSON.stringify(changedSince)}`);
  }
  if (!Object.keys(given).length) return { runIds, noPace, change: null, changedSince, tiers };
  const { "--pace": pace, "--change": commit } = given;
  if (pace === undefined || commit === undefined)
    throw new Error("shards refresh: --pace <n> and --change <commit> go together");
  if (runIds.length || noPace || tiers)
    throw new Error(
      "shards refresh: --pace finds its own runs: no run ids and no --no-pace or --tiers with it",
    );
  if (!/^0?\.\d+$/.test(pace) || !(Number(pace) > 0))
    throw new Error(`shards refresh: --pace takes a number between 0 and 1, not ${JSON.stringify(pace)}`);
  if (!/^[0-9a-f]{7,40}$/.test(commit))
    throw new Error(`shards refresh: --change takes a commit, not ${JSON.stringify(commit)}`);
  return { runIds, noPace, change: { pace: Number(pace), commit }, changedSince, tiers };
}

/**
 * Refresh the table from runs' shard jobs: each file's median over the runs, its
 * seconds divided by its shard's pace against the table before (refreshPace; without
 * `io.ceiling` there's no table before, so every pace is 1; `noPace` takes every pace
 * as 1 too). A file `io.inTree` says is gone isn't written (without it, all are). With
 * `io.ceiling`, it then ratchets the tier's ceiling (ratchetCeiling) and files the
 * prune item it asks for, but only when every run ran the whole component tier
 * (tierShortfall): a partial run's low total would lower the ceiling for good.
 * `suite` is a suite-wide change's pace, kept in the component files' seconds rather
 * than taken for their runners'; only `refreshChange` gives it, once the runs back it.
 * @param {string | string[]} runIds
 * @param {GhIo & {
 *   write: (text: string) => void,
 *   inTree?: (project: string, file: string) => boolean,
 *   ceiling?: CeilingIo,
 * }} io
 * `paceSkip` names files left out of their shard's pace (`--changed-since`: those whose tests
 * changed since a commit, as a prune's): their own speed-up isn't the runner's, so it stays theirs.
 * `tiers` reads those tiers' shards alone and keeps every other project's entries.
 * @param {{ noPace?: boolean, suite?: number, paceSkip?: (project: string, file: string) => boolean, tiers?: string[] | null }} [options]
 */
export function refresh(runIds, io, { noPace = false, suite = 1, paceSkip, tiers = null } = {}) {
  const ids = checkRunIds("refresh", runIds);
  const previous = io.ceiling?.previous() ?? {};
  if (noPace) io.log("--no-pace: every shard's pace is taken as 1, so a slow or fast runner is booked too");
  /** @type {string[]} */ const partial = [];
  /** @type {string[]} */ const unitPartial = [];
  const runs = ids.map((runId) => {
    const { logs, shortfall, unitShortfall } = shardLogs("refresh", runId, io, tiers);
    if (unitShortfall.length) unitPartial.push(runId);
    if (shortfall.length) partial.push(`${runId} (${shortfall.join(", ")})`);
    const rows = logs.flatMap((j) => {
      const found = parseShardLog(j.text);
      const paced = paceSkip ? found.filter((r) => !paceSkip(r.project, r.file)) : found;
      const pace = noPace ? 1 : refreshPace(paced, previous, COMPONENT_JOB.test(j.name) ? suite : 1);
      io.log(
        `${runId} ${j.name}: ${found.length} files, ${Math.round(found.reduce((s, r) => s + r.seconds, 0))} s in all, pace ${thousandths(pace)}`,
      );
      return found.map((r) => ({ ...r, seconds: r.seconds / pace }));
    });
    if (!rows.length) throw new Error(`shards refresh: no file lines in run ${runId}'s shard logs`);
    return rows;
  });
  const all = medianRows(runs);
  const rows = io.inTree ? all.filter((r) => io.inTree?.(r.project, r.file)) : all;
  const gone = all.filter((r) => !rows.includes(r));
  if (gone.length)
    io.log(
      `skipped ${gone.length} file(s) no longer in the tree: ${gone.map((r) => `${r.project} ${r.file}`).join(", ")}`,
    );
  // A slow tooling test left out of every run keeps its entry, or its return would read as new
  // seconds. A refresh that reads no unit shard measures nothing of its project, which stays whole.
  const ran = new Set(rows.map((r) => shardKey(r.project, r.file)));
  const readsUnit = !tiers || tiers.includes("unit");
  const kept = (readsUnit ? SLOW_TOOLING : []).flatMap(({ file }) => {
    const seconds = durationOf(previous, TOOLING_PROJECT, file);
    const project = TOOLING_PROJECT;
    return seconds === undefined || ran.has(shardKey(project, file)) || io.inTree?.(project, file) === false
      ? []
      : [{ project, file, seconds }];
  });
  const measured = durationsTable([...rows, ...kept]);
  const table = tiers ? sortedTable({ ...previous, ...measured }) : measured;
  io.write(`${JSON.stringify(table, null, 2)}\n`);
  io.log(
    `wrote ${rows.length} files' median seconds, ${noPace ? "as measured" : "over their shards' pace"}${suite === 1 ? "" : ` (component files times ${suite}, the change's pace)`}, from ${ids.length} run(s) to scripts/ci/component-durations.json`,
  );
  if (io.ceiling && readsUnit && !unitPartial.length) ratchetUnit(table, io.ceiling, io.log);
  if (tiers && !tiers.includes("components")) return;
  if (io.ceiling && partial.length)
    io.log(
      `the ${CEILING_TIER} ceiling is left alone: not every run ran the whole component tier: ${partial.join("; ")}`,
    );
  else if (io.ceiling) ratchet(table, previous, io.ceiling, io.log);
}

/**
 * @typedef {{
 *   tableAt: (commit: string) => Durations | null,
 *   tableSince: () => string,
 *   hasChange: (commit: string, change: string) => boolean,
 * }} ChangeIo the table at a commit (null when git hasn't it), when the committed table
 *   was last changed (ISO), and whether a commit has the change in its history
 */

/** The most runs `gh run list` is asked for. */
const MAX_RUNS = 1000;

/**
 * Every green whole-tier CI run on the table being replaced, without the change and with
 * it, each shard's median pace and startup (suite-pace.mjs). Nobody picks the runs.
 * @param {string} change @param {Durations} table @param {GhIo & ChangeIo} io
 */
export function suiteEvidence(change, table, io) {
  const listed = /** @type {{ databaseId: number, headSha: string }[]} */ (
    JSON.parse(
      io.gh([
        ...["run", "list", "--workflow", "ci.yml", "--status", "success"],
        ...["--created", `>=${io.tableSince()}`, "--limit", String(MAX_RUNS), "--json", "databaseId,headSha"],
      ]),
    )
  );
  if (listed.length >= MAX_RUNS)
    throw new Error(`shards refresh: over ${MAX_RUNS} runs since the table changed; some would be left out`);
  const same = JSON.stringify(table);
  /** @type {import("./suite-pace.mjs").RunSample[]} */ const before = [];
  /** @type {import("./suite-pace.mjs").RunSample[]} */ const after = [];
  const leftOut = { table: 0, tier: 0 };
  for (const { databaseId, headSha } of listed) {
    const run = String(databaseId);
    const its = io.tableAt(headSha);
    if (!its) io.log(`${run}: left out, git hasn't its commit ${headSha.slice(0, 9)}`);
    if (!its) continue;
    if (JSON.stringify(its) !== same) {
      leftOut.table++;
      continue;
    }
    const json = io.gh(["run", "view", run, "--json", "jobs"]);
    if (tierShortfall(json).length) {
      leftOut.tier++;
      continue;
    }
    const shards = shardJobs(json)
      .filter((j) => COMPONENT_JOB.test(j.name))
      .map((j) => {
        const text = io.gh(jobLog(j.id));
        return { pace: medianPace(parseShardLog(text), table), startup: startupSeconds(text) };
      });
    const told = shards.flatMap(({ pace, startup }) => (pace && startup ? [{ pace, startup }] : []));
    if (told.length < shards.length) io.log(`${run}: left out, a shard's log has no pace or no startup`);
    else (io.hasChange(headSha, change) ? after : before).push({ run, shards: told });
  }
  io.log(
    `of ${listed.length} green runs since the table changed, left out ${leftOut.table} on another table ` +
      `and ${leftOut.tier} without the whole component tier`,
  );
  return { before, after };
}

/**
 * The refresh of a suite-wide change (`--pace <n> --change <commit>`): it measures the
 * change's pace (suiteEvidence), prints the evidence, refuses an <n> the runs don't
 * back, and refreshes from the runs that have the change.
 * @param {{ pace: number, commit: string }} change
 * @param {Parameters<typeof refresh>[1] & ChangeIo & { ceiling: CeilingIo }} io
 */
export function refreshChange({ pace, commit }, io) {
  // Booked on a branch without it, the new table would get runs without the change.
  if (!io.hasChange("HEAD", commit))
    throw new Error(`shards refresh: HEAD doesn't have the change ${commit}`);
  // The refresh reads the runs with the change again.
  /** @type {Map<string, string>} */ const read = new Map();
  const gh = (/** @type {string[]} */ args) => {
    const key = args.join(" ");
    const text = read.get(key) ?? io.gh(args);
    read.set(key, text);
    return text;
  };
  const { before, after } = suiteEvidence(commit, io.ceiling.previous(), { ...io, gh });
  const found = suitePace(before, after);
  for (const [side, runs, paces] of /** @type {const} */ ([
    ["without", before, found.before],
    ["with", after, found.after],
  ])) {
    const [low, high] = [Math.min(...paces), Math.max(...paces)].map(thousandths);
    io.log(`${runs.length} runs ${side} ${commit}, pace ${low} to ${high} at the same runner speed:`);
    io.log(`  ${runs.map((r, i) => `${r.run} ${thousandths(paces[i])}`).join(", ")}`);
  }
  io.log(
    `Vitest's startup, the runners' speed: ${thousandths(found.startup.before)} s without, ` +
      `${thousandths(found.startup.after)} s with (slope ${thousandths(found.slope)}; a slower one never adds to the gain)`,
  );
  io.log(
    `the change's pace: ${thousandths(found.ratio)}, standard error ${thousandths(found.error)}, ` +
      `at most ${thousandths(found.upper)} (one-sided 95%), so the runs back ${found.bound}`,
  );
  if (found.bound >= 1)
    throw new Error("shards refresh: the runs show no gain past their noise: nothing to book, prune instead");
  if (pace < found.bound)
    throw new Error(`shards refresh: the runs back a pace of ${found.bound}, not ${pace}: nothing written`);
  refresh(
    after.map((r) => r.run),
    { ...io, gh },
    { suite: pace },
  );
}

/** The refresh's step for the unit tier's ceiling: lower it by ratchetCeiling's rule, never raise it. */
function ratchetUnit(
  /** @type {Durations} */ table,
  /** @type {CeilingIo} */ io,
  /** @type {(line: string) => void} */ log,
) {
  const ceilings = io.read();
  const ceiling = ceilings[UNIT_CEILING];
  if (!Number.isFinite(ceiling)) return;
  const total = tierTotal(table, UNIT_PROJECTS);
  const next = ratchetCeiling({ total, ceiling });
  if (next.lowered) io.write(`${JSON.stringify({ ...ceilings, [UNIT_CEILING]: next.ceiling }, null, 2)}\n`);
  log(
    `${next.lowered ? `lowered the unit ceiling from ${ceiling} s to` : "the unit ceiling stays"} ${next.ceiling} s (the table's total is ${total} s)`,
  );
}

/** The refresh's ceiling step: lower the ceiling, file the prune item it asks for. */
function ratchet(
  /** @type {Durations} */ table,
  /** @type {Durations} */ previous,
  /** @type {CeilingIo} */ io,
  /** @type {(line: string) => void} */ log,
) {
  const ceilings = io.read();
  const ceiling = ceilings[CEILING_TIER];
  if (!Number.isFinite(ceiling)) return log(`no ${CEILING_TIER} ceiling in scripts/ci/ceilings.json`);
  const total = tierTotal(table);
  const previousTotal = previous[CEILING_TIER] ? tierTotal(previous) : null;
  const next = ratchetCeiling({ total, previousTotal, ceiling });
  const totals = `the table's total is ${total} s, was ${previousTotal === null ? "none" : `${previousTotal} s`}`;
  if (next.lowered) {
    io.write(`${JSON.stringify({ ...ceilings, [CEILING_TIER]: next.ceiling }, null, 2)}\n`);
    log(`lowered the ${CEILING_TIER} ceiling from ${ceiling} s to ${next.ceiling} s (${totals})`);
  } else log(`the ${CEILING_TIER} ceiling stays ${ceiling} s (${totals})`);
  log(
    "the verdict books tabled files at the table's seconds, so its next total falls or rises with this one; " +
      "a total an earlier run booked came from the old table",
  );
  if (!next.prune) return;
  // A refused filing is reported, not thrown: the table and ceiling are written by now.
  let filed;
  try {
    filed = io.filePrune({ total, ceiling: next.ceiling });
  } catch (e) {
    return io.warn(
      `a prune item is due, but filing it failed: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  log(
    filed
      ? `filed a prune item (prd=${PRUNE_PRD})`
      : `a prune item is due, but an open ${PRUNE_BLOCKER} item or ${PRUNE_PRD} prune item stands: none filed`,
  );
}

/** @typedef {{ project: string, files: number, tests: number, skipped: number, seconds: number }} CensusRow */

/**
 * The suite's size per project from a run's shard logs: its files, tests (run-time
 * counts) and file-seconds (to a tenth). A file two logs report counts once (its
 * first), as a file a log reports twice does. Sorted by project.
 * @param {string[]} logs @returns {CensusRow[]}
 */
export function censusRows(logs) {
  /** @type {Map<string, FileLine>} */
  const files = new Map();
  for (const text of logs)
    for (const f of parseFileLines(text)) {
      const key = shardKey(f.project, f.file);
      if (!files.has(key)) files.set(key, f);
    }
  /** @type {Map<string, CensusRow>} */
  const byProject = new Map();
  for (const f of files.values()) {
    const row = byProject.get(f.project) ?? {
      project: f.project,
      files: 0,
      tests: 0,
      skipped: 0,
      seconds: 0,
    };
    row.files += 1;
    row.tests += f.tests;
    row.skipped += f.skipped;
    row.seconds += f.seconds;
    byProject.set(f.project, row);
  }
  return [...byProject.values()]
    .map((r) => ({ ...r, seconds: Math.round(r.seconds * 10) / 10 }))
    .sort((a, b) => a.project.localeCompare(b.project));
}

/** @typedef {{ name: string, created_at?: string | null, started_at?: string | null, completed_at?: string | null, conclusion?: string | null }} RunJob */

/**
 * A run's queue wait and peak concurrency from its jobs (the REST API's, with
 * created, started and completed times). A skipped job, or one that never ran, is
 * left out. Each job's wait is created to started; the peak is the most jobs running
 * at once (a job ending as another starts doesn't overlap it).
 * @param {RunJob[]} jobs
 */
export function queueWait(jobs) {
  const ran = jobs
    .filter((j) => j.conclusion !== "skipped" && j.created_at && j.started_at && j.completed_at)
    .map((j) => ({
      name: j.name,
      created: Date.parse(String(j.created_at)),
      started: Date.parse(String(j.started_at)),
      completed: Date.parse(String(j.completed_at)),
    }))
    .filter((j) => j.completed >= j.started);
  const waits = ran
    .map((j) => ({ name: j.name, seconds: Math.max(0, (j.started - j.created) / 1000) }))
    .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
  const sorted = waits.map((w) => w.seconds).sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = !sorted.length ? 0 : sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  // Ends sort before starts at the same moment.
  const events = ran
    .flatMap((j) => [
      { at: j.started, step: 1 },
      { at: j.completed, step: -1 },
    ])
    .sort((a, b) => a.at - b.at || a.step - b.step);
  let running = 0;
  let peak = 0;
  for (const e of events) peak = Math.max(peak, (running += e.step));
  return {
    jobs: ran.length,
    medianWaitSeconds: median,
    maxWaitSeconds: sorted.at(-1) ?? 0,
    peakConcurrentJobs: peak,
    waits,
  };
}

/** NDJSON from `gh api --paginate --jq '.jobs[]'`: one job per line. */
function jobLines(/** @type {string} */ text) {
  return text
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => /** @type {RunJob} */ (JSON.parse(l)));
}

/**
 * The census of runs: each run's projects (censusRows) and queue wait (queueWait),
 * dated by its first job's creation.
 * @param {string | string[]} runIds @param {GhIo} io
 */
export function census(runIds, io) {
  return checkRunIds("census", runIds).map((runId) => {
    const logs = shardLogs("census", runId, io).logs.map((j) => j.text);
    const projects = censusRows(logs);
    if (!projects.length) throw new Error(`shards census: no file lines in run ${runId}'s shard logs`);
    const jobs = jobLines(
      io.gh([
        "api",
        "--paginate",
        `repos/{owner}/{repo}/actions/runs/${runId}/jobs?per_page=100`,
        "--jq",
        ".jobs[]",
      ]),
    );
    const created =
      jobs
        .map((j) => String(j.created_at ?? ""))
        .filter(Boolean)
        .sort()[0] ?? null;
    io.log(`${runId}: ${projects.length} projects, ${jobs.length} jobs`);
    return { run: runId, created, projects, queue: queueWait(jobs) };
  });
}

/** @typedef {{ job: string, files: number, measured: number, tabled: number, ratio: number | null, pace: number }} JobPace */

const thousandths = (/** @type {number} */ n) => Math.round(n * 1000) / 1000;

/**
 * A shard job's runner pace from its log's file lines: each file at its own project's
 * table seconds (else another of the job's projects'), a file two projects ran once at
 * its first line, as the time gate counts it. `ratio` is the raw measured over table
 * seconds (null with no tabled file); `pace` is shardPace's, capped to [1, MAX_PACE].
 * @param {string} job @param {FileLine[]} lines @param {Durations} durations @returns {JobPace}
 */
export function logPace(job, lines, durations) {
  const projects = [...new Set(lines.map((l) => l.project))];
  const fileTimes = lines.map((l) => ({ name: l.file, seconds: l.seconds }));
  /** @type {Record<string, number>} */ const table = {};
  /** @type {Set<string>} */ const seen = new Set();
  for (const l of lines) {
    if (seen.has(l.file)) continue;
    seen.add(l.file);
    const booked = [l.project, ...projects].map((p) => durations[p]?.[l.file]).find(Number.isFinite);
    if (booked !== undefined) table[l.file] = Number(booked);
  }
  const { files, measured, tabled } = paceSeconds(fileTimes, table);
  return {
    job,
    files,
    measured: Math.round(measured * 10) / 10,
    tabled: Math.round(tabled * 10) / 10,
    ratio: tabled > 0 ? thousandths(measured / tabled) : null,
    pace: thousandths(shardPace(fileTimes, table)),
  };
}

/** @typedef {{ run: string, created: string | null, commit: string | null, jobs: JobPace[] }} RunPace */

/** A median of numbers, null for none. */
const medianOf = (/** @type {number[]} */ all) => {
  const sorted = [...all].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  if (!sorted.length) return null;
  return sorted.length % 2 ? sorted[mid] : thousandths((sorted[mid - 1] + sorted[mid]) / 2);
};

/** Shard jobs in their tier's order: unit-2 before unit-10, components before unit. */
const byShard = (/** @type {string} */ a, /** @type {string} */ b) =>
  a.localeCompare(b, "en", { numeric: true });

/**
 * Several runs' paces summed up per shard job, and over all of them (`job: "all"`):
 * the slowest raw pace and its run, the median, and the runs used. A job with no
 * tabled file in a run (ratio null) leaves that run out.
 * @param {RunPace[]} runs
 */
export function paceWindow(runs) {
  /** @type {Map<string, { ratio: number, run: string }[]>} */ const byJob = new Map();
  for (const r of runs)
    for (const j of r.jobs) {
      if (j.ratio === null) continue;
      for (const key of [j.job, "all"]) {
        if (!byJob.has(key)) byJob.set(key, []);
        byJob.get(key)?.push({ ratio: j.ratio, run: r.run });
      }
    }
  return [...byJob.entries()]
    .sort(([a], [b]) => (a === "all" ? 1 : b === "all" ? -1 : byShard(a, b)))
    .map(([job, all]) => {
      const slowest = all.reduce((worst, x) => (x.ratio > worst.ratio ? x : worst));
      return {
        job,
        slowest: slowest.ratio,
        slowestRun: slowest.run,
        median: medianOf(all.map((x) => x.ratio)),
        runs: [...new Set(all.map((x) => x.run))],
      };
    });
}

/**
 * @typedef {GhIo & {
 *   tableAt: (commit: string) => Durations | null,
 *   table: () => Durations,
 *   now?: () => Date,
 * }} PaceIo the durations table at a commit (null when git hasn't it), and the working copy's
 */

/**
 * One run's shard paces, through gh: each shard job that ran to a pass or a fail and
 * logged file lines, against the table at the run's commit (the working copy's when
 * git hasn't that commit, said in the log).
 * @param {string} runId @param {PaceIo} io @returns {RunPace}
 */
export function runPace(runId, io) {
  const view =
    /** @type {{ jobs?: { name: string, databaseId: number, conclusion?: string | null }[], headSha?: string, createdAt?: string }} */ (
      JSON.parse(io.gh(["run", "view", runId, "--json", "jobs,headSha,createdAt"]))
    );
  const commit = view.headSha ?? null;
  let durations = commit ? io.tableAt(commit) : null;
  if (!durations) {
    io.log(`${runId}: no durations table at ${commit ?? "its commit"}; using the working copy's`);
    durations = io.table();
  }
  const jobs = (view.jobs ?? [])
    .filter((j) => SHARD_JOB.test(j.name) && (j.conclusion === "success" || j.conclusion === "failure"))
    .sort((a, b) => byShard(a.name, b.name))
    .flatMap((j) => {
      const text = io.gh(jobLog(j.databaseId));
      const lines = parseFileLines(text);
      return lines.length ? [logPace(j.name, lines, /** @type {Durations} */ (durations))] : [];
    });
  return { run: runId, created: view.createdAt ?? null, commit, jobs };
}

/**
 * The CI runs of the last `days` days (completed, newest first), through gh.
 * @param {number} days @param {string | null} branch @param {PaceIo} io @returns {string[]}
 */
export function recentRuns(days, branch, io) {
  if (!(days > 0)) throw new Error("shards pace: --days takes a positive number");
  const since = new Date((io.now?.() ?? new Date()).getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const json = io.gh([
    "run",
    "list",
    "--workflow",
    "ci.yml",
    "--status",
    "completed",
    "--created",
    `>=${since}`,
    "--limit",
    "1000",
    "--json",
    "databaseId",
    ...(branch ? ["--branch", branch] : []),
  ]);
  return /** @type {{ databaseId: number }[]} */ (JSON.parse(json)).map((r) => String(r.databaseId));
}

/** The pace's text: each run's shards, then the window's summary when there are several runs. */
export function paceText(/** @type {RunPace[]} */ runs) {
  /** @type {string[]} */ const lines = [];
  const capped = (/** @type {number | null} */ r) =>
    r !== null && r > MAX_PACE ? ` (over ${MAX_PACE})` : "";
  for (const r of runs) {
    lines.push(`run ${r.run} ${r.created?.slice(0, 10) ?? "?"} ${r.commit?.slice(0, 9) ?? "?"}`);
    if (!r.jobs.length) lines.push("  no shard job with file lines");
    for (const j of r.jobs)
      lines.push(
        `  ${j.job.padEnd(14)} pace ${j.pace}  raw ${j.ratio ?? "-"}${capped(j.ratio)}  ` +
          `(${j.files} tabled files: ${j.measured} s measured, ${j.tabled} s in the table)`,
      );
  }
  if (runs.length > 1) {
    const used = runs.filter((r) => r.jobs.length).length;
    lines.push("", `over ${used} of ${runs.length} runs (raw pace):`);
    for (const s of paceWindow(runs))
      lines.push(
        `  ${(s.job === "all" ? "all shards" : s.job).padEnd(14)} slowest ${s.slowest}${capped(s.slowest)} ` +
          `(run ${s.slowestRun})  median ${s.median}  runs ${s.runs.length}`,
      );
  }
  return lines.join("\n");
}

/**
 * The pace command: its runs (the ids given, or `--days <n>` and `--branch <b>`), each
 * one's shard paces, and the text.
 * @param {string[]} args @param {PaceIo} io
 */
export function pace(args, io) {
  /** @type {string[]} */ const ids = [];
  let days = null;
  let branch = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--days") days = Number(args[++i]);
    else if (args[i] === "--branch") branch = args[++i] ?? null;
    else ids.push(args[i]);
  }
  if (days !== null && ids.length) throw new Error("shards pace: run ids or --days, not both");
  const runIds = days !== null ? recentRuns(days, branch, io) : checkRunIds("pace", ids);
  if (!runIds.length) throw new Error(`shards pace: no completed CI runs in the last ${days} days`);
  const runs = runIds.map((id) => runPace(id, io));
  return { runs, text: paceText(runs) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [cmd, ...args] = process.argv.slice(2);
  if ((cmd !== "refresh" && cmd !== "census" && cmd !== "pace") || !args.length) {
    console.error(
      "usage: node scripts/ci/shards.mjs refresh [--tiers <tier>,…] [--no-pace] <run-id>… | refresh --pace <n> --change <commit> | census <run-id>… | pace <run-id>… | pace --days <n> [--branch <b>]",
    );
    process.exit(2);
  }
  const gh = (/** @type {string[]} */ args) =>
    execFileSync("gh", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const tableAt = (/** @type {string} */ commit) => {
    try {
      const text = execFileSync("git", ["show", `${commit}:scripts/ci/component-durations.json`], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: 64 * 1024 * 1024,
      });
      return /** @type {Durations} */ (JSON.parse(text));
    } catch {
      return null;
    }
  };
  if (cmd === "pace")
    console.log(
      pace(args, {
        gh,
        log: (line) => console.error(line),
        table: () => readDurations(DURATIONS_FILE),
        tableAt,
      }).text,
    );
  else if (cmd === "census")
    console.log(JSON.stringify(census(args, { gh, log: (line) => console.error(line) }), null, 2));
  else {
    const { runIds, noPace, change, changedSince, tiers } = refreshArgs(args);
    const io = {
      gh,
      write: (/** @type {string} */ text) => writeFileSync(DURATIONS_FILE, text),
      log: (/** @type {string} */ line) => console.log(line),
      inTree: fileInTree,
      ceiling: {
        previous: () => readDurations(DURATIONS_FILE),
        read: () => JSON.parse(readFileSync(CEILINGS_FILE, "utf8")),
        write: (/** @type {string} */ text) => writeFileSync(CEILINGS_FILE, text),
        filePrune: pruneFiler((args) => execFileSync("risa", args, { encoding: "utf8" })),
        warn: (/** @type {string} */ line) => console.error(line),
      },
    };
    const git = (/** @type {string[]} */ ...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
    if (changedSince) {
      // The test files changed since the commit, from the repo's root, as `git diff` names them.
      const changed = new Set(
        git("diff", "--name-only", `${changedSince}...HEAD`).split("\n").filter(Boolean),
      );
      const paceSkip = (/** @type {string} */ project, /** @type {string} */ file) =>
        changed.has(join(Object.hasOwn(PROJECT_ROOTS, project) ? PROJECT_ROOTS[project] : ".", file));
      io.log(
        `--changed-since ${changedSince}: ${changed.size} changed file(s) left out of their shards' pace`,
      );
      refresh(runIds, io, { paceSkip, tiers });
    } else if (!change) refresh(runIds, io, { noPace, tiers });
    else {
      git("rev-parse", "--verify", "--quiet", `${change.commit}^{commit}`); // an unknown commit stops it here
      refreshChange(change, {
        ...io,
        tableAt,
        tableSince: () =>
          new Date(Number(git("log", "-1", "--format=%ct", "--", fileURLToPath(DURATIONS_FILE))) * 1000)
            .toISOString()
            .replace(".000Z", "Z"),
        hasChange: (commit, changed) => git("merge-base", commit, changed) === git("rev-parse", changed),
      });
    }
  }
}
