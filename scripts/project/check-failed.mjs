// What a Vitest run failed, read from its JSON report (check-body.sh uses it to
// rerun only those files, skip the rerun of a file that failed as a whole, name
// the step, and keep what a flake's first run said) and its slowest files (for the
// time gate). Pure functions, the flake log's writer, plus a small CLI:
//   node check-failed.mjs <report.json>   the failed test files, one per line,
//                                         relative to the current directory
//   node check-failed.mjs --step <file>…  the step those files belong to
//   node check-failed.mjs --slowest <report.json>
//                                         its ten slowest files, `<seconds> <file>`
//                                         lines, slowest first
//   node check-failed.mjs --whole <messages.json>
//                                         from the reporter below, the component files whose tests all failed
//                                         the same way, one per line
//   node check-failed.mjs --flaky <step> <report.json> <messages.json> <file>…
//                                         what those files failed on in the first run: each
//                                         failed test's name and first message, printed, and
//                                         (but in CI) kept as one JSON line per file in the main
//                                         checkout's .loops/.check-flakes.log, past the worktree:
//                                         { time, branch, step, file, tests: [{ name, message }] }.
//                                         A full log becomes .check-flakes.log.<ms>-<pid>; the
//                                         last KEEP records stay. A failed write only warns
//   node check-failed.mjs --unhandled <log>
//                                         exits 0 when the run's output reports an
//                                         unhandled error, else 1
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative } from "node:path";

/**
 * @param {string} text the JSON report; anything unreadable has no failed files
 * @param {string} cwd
 * @returns {string[]} sorted, relative to cwd
 */
export function failedFiles(text, cwd) {
  let report;
  try {
    report = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(report?.testResults)) return [];
  const names = report.testResults
    .filter((r) => r?.status === "failed" && typeof r.name === "string")
    .map((r) => (isAbsolute(r.name) ? relative(cwd, r.name) : r.name));
  return [...new Set(names)].sort();
}

/** How many tests of a file must have run before all failing alike says it is no flake. */
export const WHOLE = 3;

/** @param {string} text */
// eslint-disable-next-line no-control-regex -- the colour codes themselves
const plainText = (text) => text.replace(/\x1b\[[0-9;]*m/g, "");

/**
 * What identifies a failed test's first message, colours stripped: the line that
 * names its locator, else its first line. "" when that says no cause: a timeout (load
 * makes those), or a matcher's `expect(element)…`, which names no locator.
 * @param {unknown} message
 */
export function failureKey(message) {
  if (typeof message !== "string") return "";
  const lines = plainText(message)
    .split("\n")
    .map((l) => l.trim());
  const locator = lines.find((l) =>
    /^(Error: )?Cannot find element with locator: |^- waiting for (locator\(|getBy)/.test(l),
  );
  if (locator) return locator;
  return /timed out in |Timeout \d+ms exceeded|(didn't resolve|did not succeed) in time|^(Error: )?expect\(element\)|STACK_TRACE_ERROR/i.test(
    lines[0],
  )
    ? ""
    : lines[0];
}

/**
 * The component files that failed as a whole: at least WHOLE tests ran, every one
 * that ran failed (a skipped or todo one didn't run), all with the same failureKey
 * of their first failure message. Read from MessageReporter's report. A file's results in several projects count
 * together; one that failed outside its tests (an import, a hook) rules it out.
 * @param {string} text the JSON report; anything unreadable has none
 * @param {string} cwd
 * @returns {string[]} sorted, relative to cwd
 */
export function wholeFailures(text, cwd) {
  let report;
  try {
    report = JSON.parse(text);
  } catch {
    return [];
  }
  return failedFiles(text, cwd).filter((file) => {
    if (!file.endsWith(".browser.test.tsx")) return false;
    const ran = [];
    for (const r of report.testResults) {
      if (typeof r?.name !== "string" || (isAbsolute(r.name) ? relative(cwd, r.name) : r.name) !== file)
        continue;
      const tests = Array.isArray(r.assertionResults) ? r.assertionResults : [];
      if (r.status === "failed" && !tests.some((t) => t?.status === "failed")) return false;
      ran.push(...tests.filter((t) => t?.status === "failed" || t?.status === "passed"));
    }
    if (ran.length < WHOLE || ran.some((t) => t.status !== "failed")) return false;
    const keys = ran.map((t) => failureKey(t.failureMessages?.[0]));
    return keys[0] !== "" && keys.every((k) => k === keys[0]);
  });
}

/** How long a kept failure message may be. */
export const MESSAGE_MAX = 600;

/** A message to keep: colours and the runner's own stack frames gone, cut to MESSAGE_MAX. */
function keptMessage(message) {
  const text = plainText(typeof message === "string" ? message : "")
    .split("\n")
    .filter((l) => !/^\s+at (.*node_modules|new Promise \(<anonymous>\))/.test(l))
    .join("\n")
    .trim();
  if (!text) return "(no message)";
  return text.length > MESSAGE_MAX ? `${text.slice(0, MESSAGE_MAX)}…` : text;
}

/**
 * What each of some files failed on: every failed test's full name and first message,
 * and a failed hook's, under its describe's name. A failure of the file itself (an
 * import, a hook outside any describe) has a null name.
 * @param {string} text the JSON report
 * @param {string} messages MessageReporter's report, for what the JSON one leaves out: a
 *   describe's failed hook, and the message behind a STACK_TRACE_ERROR
 * @param {string} cwd
 * @param {string[]} files relative to cwd
 * @returns {{ file: string, tests: { name: string | null, message: string }[] }[]} one per file
 */
export function flakedTests(text, messages, cwd, files) {
  const failed = (json) => {
    try {
      const results = JSON.parse(json)?.testResults;
      return Array.isArray(results) ? results.filter((r) => r?.status === "failed") : [];
    } catch {
      return [];
    }
  };
  const list = (value) => (Array.isArray(value) ? value : []);
  const report = failed(text);
  const extra = failed(messages);
  return files.map((file) => {
    const ofFile = (r) =>
      typeof r.name === "string" && (isAbsolute(r.name) ? relative(cwd, r.name) : r.name) === file;
    const more = extra.filter(ofFile);
    const found = [];
    for (const r of report.filter(ofFile)) {
      for (const t of list(r.assertionResults).filter((t) => t?.status === "failed")) {
        const name = [...list(t.ancestorTitles), t.title ?? t.fullName].join(" > ");
        let message = t.failureMessages?.[0];
        if (/^(Error: )?STACK_TRACE_ERROR/.test(message ?? ""))
          message =
            more
              .flatMap((m) => list(m.assertionResults))
              .find((m) => m?.status === "failed" && m.fullName === name)?.failureMessages?.[0] ?? message;
        found.push({ name, message: keptMessage(message) });
      }
      if (r.message) found.push({ name: null, message: keptMessage(r.message) });
    }
    for (const s of more.flatMap((m) => list(m.suites)))
      found.push({ name: s.fullName, message: keptMessage(s.message) });
    if (!found.length) found.push({ name: null, message: keptMessage("") });
    // A component file can fail the same way in both of its zones.
    const seen = new Set(found.map((t) => JSON.stringify(t)));
    return { file, tests: [...seen].map((t) => JSON.parse(t)) };
  });
}

/** How many of the last flake records are kept, at least; at most about twice as many. */
export const KEEP = 200;

/**
 * Appends records to a JSON-lines log, one write each, then rotates it. Checks in other
 * worktrees may be writing too, so no file is ever rewritten: a log of `keep` records is
 * renamed, to a name no other writer uses (a line written meanwhile goes with it), and an
 * older one is deleted only once the newer ones hold `keep` records.
 * @param {string} log
 * @param {object[]} records
 * @param {number} [keep]
 */
export function appendRecords(log, records, keep = KEEP) {
  if (records.length) mkdirSync(dirname(log), { recursive: true }); // a fresh clone has no .loops/
  for (const r of records) appendFileSync(log, `${JSON.stringify(r)}\n`);
  const gone = (error) => {
    if (error.code !== "ENOENT") throw error; // else another writer moved or deleted it first
  };
  const count = (file) => {
    try {
      return readFileSync(file, "utf8").split("\n").length - 1;
    } catch (error) {
      gone(error);
      return 0;
    }
  };
  if (count(log) < keep) return;
  try {
    renameSync(log, `${log}.${Date.now()}-${process.pid}`);
  } catch (error) {
    gone(error);
  }
  let newer = 0;
  const old = readdirSync(dirname(log)).filter((f) => f.startsWith(`${basename(log)}.`));
  for (const f of old.sort().reverse()) {
    const file = join(dirname(log), f);
    if (newer >= keep) rmSync(file, { force: true });
    else newer += count(file);
  }
}

/**
 * A Vitest reporter writing to $CARETOOK_CHECK_MESSAGES, in the JSON report's shape,
 * the component files' results and any failed file's, with what the JSON report leaves
 * out: each error's message (it gives the stack instead, which for a locator's action is
 * a bare STACK_TRACE_ERROR) and, as `suites`, the describes whose hooks failed.
 */
export default class MessageReporter {
  onTestRunEnd(modules) {
    const file = process.env.CARETOOK_CHECK_MESSAGES;
    if (!file) return;
    const testResults = modules
      .filter((m) => m.moduleId.endsWith(".browser.test.tsx") || m.state() === "failed")
      .map((m) => ({
        name: m.moduleId,
        status: m.state(),
        assertionResults: [...m.children.allTests()].map((t) => {
          const { state, errors } = t.result();
          return {
            fullName: t.fullName,
            status: state,
            failureMessages: (errors ?? []).map((e) => e.message),
          };
        }),
        suites: [...m.children.allSuites()].flatMap((s) =>
          s.errors().map((e) => ({ fullName: s.fullName, message: e.message })),
        ),
      }));
    writeFileSync(file, JSON.stringify({ testResults }));
  }
}

/** How many slowest files a report gives. */
export const SLOWEST = 10;

/**
 * A report's slowest test files, by each file's start and end time.
 * @param {string} text the JSON report; anything unreadable has none
 * @param {string} cwd
 * @param {number} [n]
 * @returns {{ name: string, seconds: number }[]} slowest first, names relative to cwd
 */
export function slowestFiles(text, cwd, n = SLOWEST) {
  let report;
  try {
    report = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(report?.testResults)) return [];
  return report.testResults
    .filter(
      (r) =>
        typeof r?.name === "string" &&
        Number.isFinite(r.startTime) &&
        Number.isFinite(r.endTime) &&
        r.endTime >= r.startTime,
    )
    .map((r) => ({
      name: isAbsolute(r.name) ? relative(cwd, r.name) : r.name,
      seconds: Math.round((r.endTime - r.startTime) / 100) / 10,
    }))
    .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name))
    .slice(0, n);
}

/**
 * Whether a Vitest run's output reports an unhandled error: only the runner's own
 * report line (`Vitest caught N unhandled error(s) during the test run`, or a
 * collection's `There were unhandled errors during test collection`), at a line's
 * start, colours stripped, so a test's title that says "unhandled error" (a `✓`
 * line, its file and describe first) never counts.
 * @param {string} text
 * @returns {boolean}
 */
export function unhandledError(text) {
  return /^(Vitest caught \d+ unhandled errors? during the test run|There were unhandled errors during test collection)/m.test(
    plainText(text),
  );
}

/** The step a mixed test run's failures count under: the cheapest kind that failed. */
export function stepOf(files) {
  if (files.some((f) => !/\.(int\.test\.ts|browser\.test\.tsx)$/.test(f))) return "unit";
  if (files.some((f) => f.endsWith(".int.test.ts"))) return "integration";
  return files.length ? "components" : "unit";
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const report = (file) => {
    try {
      return readFileSync(file, "utf8");
    } catch {
      return ""; // no report: the run died before writing one, so no file is named
    }
  };
  if (args[0] === "--step") {
    console.log(stepOf(args.slice(1)));
  } else if (args[0] === "--unhandled") {
    process.exitCode = unhandledError(report(args[1])) ? 0 : 1;
  } else if (args[0] === "--whole") {
    for (const f of wholeFailures(report(args[1]), process.cwd())) console.log(f);
  } else if (args[0] === "--flaky") {
    const [step, json, messages, ...files] = args.slice(1);
    const flaked = flakedTests(report(json), report(messages), process.cwd(), files);
    for (const { file, tests } of flaked)
      for (const { name, message } of tests)
        console.log(`  ${file}: ${name ?? "the file itself"}\n${message.replace(/^/gm, "    ")}`);
    if (!process.env.CI) {
      try {
        const git = (...a) => execFileSync("git", ["rev-parse", ...a], { encoding: "utf8" }).trim();
        const time = new Date().toISOString();
        const branch = git("--abbrev-ref", "HEAD");
        const main = dirname(git("--path-format=absolute", "--git-common-dir"));
        appendRecords(
          join(main, ".loops/.check-flakes.log"),
          flaked.map((f) => ({ time, branch, step, ...f })),
        );
      } catch (error) {
        console.error(`The flake log wasn't written: ${error.message}`);
      }
    }
  } else if (args[0] === "--slowest") {
    for (const f of slowestFiles(report(args[1]), process.cwd())) console.log(`${f.seconds} ${f.name}`);
  } else {
    for (const f of failedFiles(report(args[0]), process.cwd())) console.log(f);
  }
}
