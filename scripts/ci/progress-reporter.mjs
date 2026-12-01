// A Vitest reporter for CI test steps (test-job.mjs adds it): it records the files
// each run started and finished in <report>.progress.json beside the report, and
// a per-file watchdog (per project too: a file two projects run has one each) stops
// the run when one file runs past FILE_LIMIT_SECONDS (CARETOOK_CI_FILE_LIMIT
// overrides it), naming that file in `timedOut`, well before the job's own limit
// cancels it with nothing reported. verdict.mjs reads the file: the files a run
// left unfinished are its `hung` files, failed by name.
//
// It also records each failed test's message and stack (`failureDetails`): Vitest's
// JSON report keeps only the stack, which for a locator's action is a bare
// STACK_TRACE_ERROR.
//
// Off unless CARETOOK_CI_PROGRESS names the file. Imports only node built-ins.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, relative } from "node:path";

/** Past this a file is hung: the slowest component files take about a minute. */
export const FILE_LIMIT_SECONDS = 300;

/** Where a report's progress goes: beside it. */
export const progressFileOf = (/** @type {string} */ out) => out.replace(/\.json$/, ".progress.json");

/**
 * A failed test's first error, as Vitest gave it (colours and all).
 * @typedef {{ file: string, name: string, message: string, stack: string }} FailureDetail
 * @typedef {{ limitSeconds: number, started: string[], finished: string[], failed: string[], timedOut: string[], failureDetails: FailureDetail[] }} Progress
 * @typedef {{ name: string, parent: TestNode | { type: "module" }, type: string }} TestNode
 * @typedef {TestNode & { result: () => { state: string, errors?: readonly { message?: unknown, stack?: unknown }[] } }} TestCase
 * @typedef {{ moduleId: string, project: { name: string } }} ModuleRun
 */

/**
 * The files a run left hung: those its watchdog stopped, else those it started and
 * never finished (a run killed from outside). A file that two projects run is listed
 * per run, so it's hung until it has finished as often as it started. [] for a run that
 * ended, or no file.
 * @param {any} progress a parsed progress file, or null
 * @returns {string[]}
 */
export function hungFiles(progress) {
  if (!progress || !Array.isArray(progress.started)) return [];
  if (Array.isArray(progress.timedOut) && progress.timedOut.length) return [...progress.timedOut];
  /** @type {Map<string, number>} */ const running = new Map();
  const count = (/** @type {string} */ f, /** @type {number} */ by) =>
    running.set(f, (running.get(f) ?? 0) + by);
  for (const f of progress.started) count(f, 1);
  for (const f of Array.isArray(progress.finished) ? progress.finished : []) count(f, -1);
  return [...running].filter(([, n]) => n > 0).map(([f]) => f);
}

/**
 * @typedef {{ path?: string | null, limitSeconds?: number, root?: string,
 *   write?: (path: string, text: string) => void, log?: (line: string) => void,
 *   exit?: (code: number) => void,
 *   setTimer?: (fn: () => void, ms: number) => unknown, clearTimer?: (timer: unknown) => void }} ReporterIo
 */

const envLimit = () => {
  const n = Number(process.env.CARETOOK_CI_FILE_LIMIT);
  return Number.isFinite(n) && n > 0 ? n : FILE_LIMIT_SECONDS;
};

/** One project's run of a file: its watchdog's key (two projects can run one file). */
const runKey = (/** @type {ModuleRun} */ m) => JSON.stringify([m.project.name, m.moduleId]);

/** A test's name as the JSON report's `fullName` has it: its describes and title, spaced. */
function reportName(/** @type {TestNode} */ test) {
  /** @type {string[]} */ const names = [];
  for (let t = /** @type {any} */ (test); t && t.type !== "module"; t = t.parent) names.unshift(t.name);
  return names.join(" ").trim();
}

const text = (/** @type {unknown} */ v) => (typeof v === "string" ? v : "");

/** Each failed test's first error. @param {string} file @param {Iterable<TestCase>} tests @returns {FailureDetail[]} */
function failuresIn(file, tests) {
  return [...tests].flatMap((test) => {
    const { state, errors } = test.result();
    const error = state === "failed" && errors?.[0];
    return error
      ? [{ file, name: reportName(test), message: text(error.message), stack: text(error.stack) }]
      : [];
  });
}

export default class ProgressReporter {
  /** @param {ReporterIo} [io] */
  constructor(io = {}) {
    this.path = io.path === undefined ? (process.env.CARETOOK_CI_PROGRESS ?? null) : io.path;
    this.root = io.root ?? process.cwd();
    this.write =
      io.write ??
      ((/** @type {string} */ path, /** @type {string} */ text) => {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, text);
      });
    this.log = io.log ?? ((/** @type {string} */ line) => console.error(`progress: ${line}`));
    this.exit = io.exit ?? ((/** @type {number} */ code) => process.exit(code));
    this.setTimer =
      io.setTimer ??
      ((/** @type {() => void} */ fn, /** @type {number} */ ms) => {
        const t = setTimeout(fn, ms);
        t.unref();
        return t;
      });
    this.clearTimer =
      io.clearTimer ?? ((/** @type {unknown} */ t) => clearTimeout(/** @type {NodeJS.Timeout} */ (t)));
    /** @type {Progress} */
    this.progress = {
      limitSeconds: io.limitSeconds ?? envLimit(),
      started: [],
      finished: [],
      failed: [],
      timedOut: [],
      failureDetails: [],
    };
    /** @type {Map<string, unknown>} */ this.timers = new Map();
  }

  save() {
    if (this.path) this.write(this.path, `${JSON.stringify(this.progress, null, 2)}\n`);
  }

  onInit() {
    this.save();
  }

  /** @param {ModuleRun} testModule */
  onTestModuleStart(testModule) {
    if (!this.path) return;
    const file = relative(this.root, testModule.moduleId);
    this.progress.started.push(file);
    this.timers.set(
      runKey(testModule),
      this.setTimer(() => this.timeOut(file), this.progress.limitSeconds * 1000),
    );
    this.save();
  }

  /** @param {ModuleRun & { state: () => string, children: { allTests: () => Iterable<TestCase> } }} testModule */
  onTestModuleEnd(testModule) {
    if (!this.path) return;
    const file = relative(this.root, testModule.moduleId);
    const key = runKey(testModule);
    this.clearTimer(this.timers.get(key));
    this.timers.delete(key);
    this.progress.finished.push(file);
    if (testModule.state() === "failed") this.progress.failed.push(file);
    this.progress.failureDetails.push(...failuresIn(file, testModule.children.allTests()));
    this.save();
  }

  /** A file past its limit: name it, then stop the run before the job's limit does. */
  timeOut(/** @type {string} */ file) {
    this.progress.timedOut.push(file);
    this.save();
    this.log(`${file} has run past ${this.progress.limitSeconds} s: stopping the run (hung)`);
    this.exit(1);
  }
}
