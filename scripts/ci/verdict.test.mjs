// The verdict's kinds: what blocks, what is filed, what is a flake, for any tier;
// the jobs each tier waits for, and a job's Vitest reports summarized.
import { readFileSync, readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MAX_PACE, shardPace } from "./pace.mjs";
import { jobsFor } from "./tiers.mjs";
import {
  MAX_MESSAGE,
  VERDICT_VERSION,
  buildVerdict,
  failureMessage,
  mergeSummaries,
  readCeiling,
  summarizeJob,
  summarizeVitest,
  tierTime,
  unitTierTime,
} from "./verdict.mjs";

// Risa's CI folder: its package exports tier-data.mjs, and its reader and fixtures sit beside it.
const RISA_CI = new URL("./", import.meta.resolve("risa/ci/tier-data.mjs"));
/** @type {{ VERDICT_VERSION: number }} */
const { VERDICT_VERSION: READER_VERSION } = await import(new URL("./ci-runs.mjs", RISA_CI).href);

const ok = { result: "success" };
const base = { commit: "c".repeat(40), runId: "1" };
const brakes = ["packages/api/src/sync*.test.ts"];
const unitNeeds = (/** @type {object} */ unit) => ({
  plan: ok,
  static: ok,
  lint: ok,
  "lint-2": ok,
  build: ok,
  "unit-1": unit,
  "unit-2": ok,
});
const failing = (/** @type {object} */ summary) => ({
  result: "failure",
  outputs: {
    failures: JSON.stringify({
      reported: true,
      total: 5,
      files: [],
      tests: [],
      truncated: false,
      ...summary,
    }),
  },
});
const test = (/** @type {string} */ file, name = "breaks") => ({ file, name });
const unitVerdict = (/** @type {object} */ unit, extra = {}) =>
  buildVerdict({ ...base, tier: "unit", needs: unitNeeds(unit), brakes, ...extra });

describe("the verdict's kinds", () => {
  it.each(["static", "lint", "lint-2", "build"])("a failed %s job past its setup is a brake", (job) => {
    const needs = {
      plan: ok,
      static: ok,
      lint: ok,
      "lint-2": ok,
      "unit-2": ok,
      "unit-1": ok,
      "integration-1": ok,
      "integration-2": ok,
      "integration-3": ok,
      "integration-4": ok,
      "components-1": ok,
      "components-2": ok,
      "components-3": ok,
      "components-4": ok,
      "components-5": ok,
      "components-6": ok,
      "components-7": ok,
      "components-8": ok,
      "components-9": ok,
      build: ok,
      [job]: { result: "failure", outputs: { started: "true" } },
    };
    for (const tier of ["static", "unit", "integration", "components", "full"])
      expect(buildVerdict({ ...base, tier, needs }), tier).toMatchObject({
        kind: "brake",
        brake: { jobs: [job] },
      });
  });

  it("a static job that died in its setup is infra", () => {
    const needs = { plan: ok, build: ok, lint: ok, "lint-2": ok, static: { result: "failure" } };
    expect(buildVerdict({ ...base, tier: "static", needs })).toMatchObject({
      kind: "infra",
      infra: { jobs: ["static"] },
    });
  });

  it("a test job that failed before any test ran is infra", () => {
    expect(unitVerdict(failing({ reported: false, total: 0 })).kind).toBe("infra");
    expect(unitVerdict(failing({ total: 0 })).kind).toBe("infra");
    expect(unitVerdict({ result: "failure" }).kind).toBe("infra");
  });

  it("a failed plan is infra", () => {
    expect(buildVerdict({ ...base, tier: "static", needs: { plan: { result: "failure" } } }).kind).toBe(
      "infra",
    );
  });

  it("a job that failed with tests run and none named is file", () => {
    expect(unitVerdict(failing({})).kind).toBe("file");
  });

  it("a failing test on the brake list is a brake, even beside a file failure", () => {
    const tests = [test("packages/api/src/syncTodos.int.test.ts"), test("a.test.ts")];
    const v = unitVerdict(failing({ files: tests.map((t) => t.file), tests }));
    expect(v.kind).toBe("brake");
    expect(v.brake.tests.map((t) => t.file)).toEqual(["packages/api/src/syncTodos.int.test.ts"]);
  });

  it("a brake outranks infra, and infra outranks file: the run is partial", () => {
    const needs = {
      plan: ok,
      build: ok,
      static: { result: "failure", outputs: { started: "true" } },
      "unit-2": ok,
      "unit-1": { result: "failure" },
    };
    expect(buildVerdict({ ...base, tier: "unit", needs }).kind).toBe("brake");
    const partial = {
      plan: ok,
      build: ok,
      static: ok,
      lint: ok,
      "lint-2": ok,
      "unit-2": ok,
      "unit-1": failing({ files: ["a.test.ts"], tests: [test("a.test.ts")] }),
      "integration-1": ok,
      "integration-2": { result: "failure" },
      "integration-3": ok,
      "integration-4": ok,
    };
    expect(buildVerdict({ ...base, tier: "integration", needs: partial }).kind).toBe("infra");
  });

  it("a failure that passes on the rerun is a flake", () => {
    const v = unitVerdict({
      result: "success",
      outputs: failing({
        files: ["a.test.ts"],
        tests: [test("a.test.ts")],
        rerun: { files: [], tests: [] },
      }).outputs,
    });
    expect(v.kind).toBe("flake");
    expect(v.flaky).toEqual([{ job: "unit-1", file: "a.test.ts", name: "breaks", brake: false }]);
    expect(v.afterRerun).toEqual({ files: [], tests: [] });
  });

  it("a flake on the brake list stays a flake, marked so it is never quarantined", () => {
    const file = "packages/api/src/syncTodos.int.test.ts";
    const v = unitVerdict({
      result: "success",
      outputs: failing({ files: [file], tests: [test(file)], rerun: { files: [], tests: [] } }).outputs,
    });
    expect(v.kind).toBe("flake");
    expect(v.flaky[0]?.brake).toBe(true);
  });

  it("an unarmed breach only lists its warning, and a step under its aim nothing", () => {
    const warned = { measure: "components", seconds: 400, verdict: "warn", armed: false };
    const ok = { measure: "unit", seconds: 100, verdict: "ok", armed: false };
    const v = unitVerdict({ result: "success", outputs: failing({ time: [warned, ok] }).outputs });
    expect(v.kind).toBe("green");
    expect(v.time).toEqual({ jobs: [], breaches: [{ job: "unit-1", ...warned }] });
  });

  it("a mix of flake and file is file, naming each", () => {
    const v = unitVerdict(
      failing({
        files: ["a.test.ts", "b.test.ts"],
        tests: [test("a.test.ts"), test("b.test.ts")],
        rerun: { files: ["b.test.ts"], tests: [test("b.test.ts")] },
      }),
    );
    expect(v.kind).toBe("file");
    expect(v.flaky.map((t) => t.file)).toEqual(["a.test.ts"]);
    expect(v.afterRerun?.tests).toEqual([{ job: "unit-1", file: "b.test.ts", name: "breaks" }]);
    expect(v.failed.files).toEqual(["a.test.ts", "b.test.ts"]);
  });

  it("a quarantined failure leaves the verdict green", () => {
    const quarantine = [{ file: "q.test.ts", name: "breaks", item: "B-1" }];
    const v = unitVerdict(failing({ files: ["q.test.ts"], tests: [test("q.test.ts")] }), { quarantine });
    expect(v.kind).toBe("green");
    expect(v.quarantined).toEqual([{ job: "unit-1", file: "q.test.ts", name: "breaks", status: "failed" }]);
  });

  it("carries the quarantine step's results and stays green", () => {
    const quarantined = [{ file: "q.test.ts", name: "breaks", status: "failed" }];
    const v = unitVerdict({
      result: "success",
      outputs: { failures: JSON.stringify({ reported: true, total: 1, files: [], tests: [], quarantined }) },
    });
    expect(v.kind).toBe("green");
    expect(v.quarantined).toEqual([{ job: "unit-1", ...quarantined[0] }]);
  });

  it("names the tier, and a unit run with no integration job is not infra", () => {
    const v = buildVerdict({
      ...base,
      tier: "unit",
      needs: {
        plan: ok,
        build: ok,
        static: ok,
        lint: ok,
        "lint-2": ok,
        "unit-2": ok,
        "unit-1": ok,
        integration: { result: "skipped" },
      },
    });
    expect(v).toMatchObject({ kind: "green", tier: "unit", ranTier: "unit" });
  });

  it("a narrowed verdict is marked, names its files and target, and needs only their jobs", () => {
    const target = "d".repeat(40);
    const files = ["a.test.ts", "packages/x/b.int.test.ts"];
    const v = buildVerdict({
      ...base,
      tier: "integration",
      needs: { plan: ok, static: { result: "skipped" }, "unit-2": ok, "unit-1": ok, "integration-1": ok },
      narrowed: { target, files },
    });
    expect(v).toMatchObject({ kind: "green", narrowed: true, narrowedFiles: files, target });
    expect(v.commit).toBe(base.commit);
  });

  it("names every failing file and test", () => {
    const tests = [test("a.test.ts", "one"), test("a.test.ts", "two"), test("b.test.ts", "three")];
    const v = unitVerdict(failing({ files: ["a.test.ts", "b.test.ts", "import.test.ts"], tests }));
    expect(v.failed.files).toEqual(["a.test.ts", "b.test.ts", "import.test.ts"]);
    expect(v.failed.tests.map((t) => t.name)).toEqual(["one", "two", "three"]);
  });
});

describe("a hung shard", () => {
  const COMP = "apps/web/app/components/x/stuck.browser.test.tsx";
  const DONE = "apps/web/app/components/x/done.browser.test.tsx";
  const reads = (/** @type {Record<string, unknown>} */ files) => (/** @type {string} */ p) =>
    files[p] ?? null;
  const progress = (/** @type {object} */ o) => ({
    limitSeconds: 300,
    started: [DONE, COMP],
    finished: [DONE],
    failed: [],
    timedOut: [],
    ...o,
  });

  it("names the file its watchdog stopped, as a failed file, with no report", () => {
    const s = summarizeJob(
      ["r/c.json"],
      "/w",
      reads({ "r/c.progress.json": progress({ timedOut: [COMP] }) }),
    );
    expect(s.hung).toEqual([COMP]);
    expect(s.files).toEqual([COMP]);
  });

  it("names a started-but-unfinished file when the run was killed from outside", () => {
    const s = summarizeJob(["r/c.json"], "/w", reads({ "r/c.progress.json": progress({}) }));
    expect(s.hung).toEqual([COMP]);
  });

  it("keeps the files the stopped run finished failed", () => {
    const s = summarizeJob(
      ["r/c.json"],
      "/w",
      reads({ "r/c.progress.json": progress({ failed: [DONE], timedOut: [COMP] }) }),
    );
    expect(s.files).toEqual([DONE, COMP]);
  });

  it("a finished shard names none", () => {
    const report = {
      testResults: [{ name: `/w/${DONE}`, status: "passed", assertionResults: [{ status: "passed" }] }],
    };
    const s = summarizeJob(
      ["r/c.json"],
      "/w",
      reads({ "r/c.json": report, "r/c.progress.json": progress({ started: [DONE], finished: [DONE] }) }),
    );
    expect(s.hung).toEqual([]);
    expect(s.files).toEqual([]);
    const v = buildVerdict({
      ...base,
      tier: "unit",
      needs: unitNeeds({ result: "success", outputs: { failures: JSON.stringify(s) } }),
    });
    expect(v.failed).not.toHaveProperty("hung");
  });

  it("is a file verdict naming the hung file, not unknown infra", () => {
    const s = summarizeJob(
      ["r/c.json"],
      "/w",
      reads({ "r/c.progress.json": progress({ timedOut: [COMP] }) }),
    );
    const v = unitVerdict({ result: "failure", outputs: { failures: JSON.stringify(s) } });
    expect(v.kind).toBe("file");
    expect(v.failed.hung).toEqual([COMP]);
    expect(v.failed.files).toEqual([COMP]);
    expect(v.infra.jobs).toEqual([]);
  });
});

describe("a job's summary", () => {
  const report = (/** @type {string} */ status, names = { breaks: status }) => ({
    testResults: [
      {
        name: "/w/a.test.ts",
        status,
        assertionResults: Object.entries(names).map(([fullName, s]) => ({ fullName, status: s })),
      },
    ],
  });
  const reads = (/** @type {Record<string, unknown>} */ files) => (/** @type {string} */ p) =>
    files[p] ?? null;

  it("reads a rerun that passed as nothing still failing", () => {
    const s = summarizeJob(
      ["r/u.json"],
      "/w",
      reads({ "r/u.json": report("failed"), "r/u.rerun.json": report("passed") }),
    );
    expect(s.rerun).toEqual({ files: [], tests: [] });
  });

  it("keeps a failure that a dead rerun can't speak for", () => {
    const s = summarizeJob(
      ["r/u.json"],
      "/w",
      reads({ "r/u.json": report("failed"), "r/u.rerun.json": { testResults: [] } }),
    );
    expect(s.rerun?.files).toEqual(["a.test.ts"]);
    expect(s.rerun?.tests).toEqual([{ file: "a.test.ts", name: "breaks" }]);
  });

  it("keeps the failures of a report with no rerun beside one that reran", () => {
    const other = {
      testResults: [
        { name: "/w/b.test.ts", status: "failed", assertionResults: [{ fullName: "b", status: "failed" }] },
      ],
    };
    const s = summarizeJob(
      ["r/u.json", "r/v.json"],
      "/w",
      reads({ "r/u.json": report("failed"), "r/u.rerun.json": report("passed"), "r/v.json": other }),
    );
    expect(s.rerun?.files).toEqual(["b.test.ts"]);
  });

  it("is null for the rerun when nothing reran, and lists the quarantine step's tests", () => {
    const q = report("failed", { breaks: "failed", other: "skipped" });
    const s = summarizeJob(
      ["r/u.json"],
      "/w",
      reads({ "r/u.json": report("passed"), "r/u.quarantine.json": q }),
    );
    expect(s.rerun).toBeNull();
    expect(s.quarantined).toEqual([{ file: "a.test.ts", name: "breaks", status: "failed" }]);
    expect(s.time).toEqual([]);
  });

  it("carries a timed step's gate result, kept small", () => {
    const gate = {
      measure: "unit",
      seconds: 330,
      aim: 300,
      cutoff: 360,
      armed: false,
      verdict: "warn",
      lines: ["x"],
    };
    const s = summarizeJob(
      ["r/u.json"],
      "/w",
      reads({ "r/u.json": report("passed"), "r/u.time.json": gate }),
    );
    expect(s.time).toEqual([{ measure: "unit", seconds: 330, verdict: "warn", armed: false }]);
  });
});

describe("the verdict", () => {
  it("is green only when every job of the tier passed", () => {
    const v = buildVerdict({
      ...base,
      tier: "unit",
      needs: {
        plan: ok,
        build: ok,
        static: ok,
        lint: ok,
        "lint-2": ok,
        "unit-2": ok,
        "unit-1": ok,
        integration: { result: "skipped" },
      },
    });
    expect(v).toMatchObject({ version: 1, kind: "green", tier: "unit", ranTier: "unit", narrowed: false });
  });

  it("is file for a failed test job, naming the tests", () => {
    const failures = JSON.stringify({
      files: ["a.test.ts"],
      tests: [{ file: "a.test.ts", name: "breaks" }],
      truncated: false,
    });
    const v = buildVerdict({
      ...base,
      tier: "unit",
      needs: {
        plan: ok,
        build: ok,
        static: ok,
        lint: ok,
        "lint-2": ok,
        "unit-2": ok,
        "unit-1": { result: "failure", outputs: { failures } },
      },
    });
    expect(v.kind).toBe("file");
    expect(v.failed).toEqual({
      jobs: ["unit-1"],
      files: ["a.test.ts"],
      tests: [{ job: "unit-1", file: "a.test.ts", name: "breaks" }],
      truncated: false,
      unnamedJobs: [],
    });
    expect(
      buildVerdict({
        ...base,
        tier: "unit",
        needs: {
          plan: ok,
          build: ok,
          static: ok,
          lint: ok,
          "lint-2": ok,
          "unit-2": ok,
          "unit-1": { result: "skipped" },
        },
      }).kind,
    ).toBe("infra");
    expect(
      buildVerdict({ ...base, tier: "static", needs: { plan: { result: "failure" } } }).failed.jobs,
    ).toEqual(["plan", "static", "lint", "lint-2", "build"]);
  });

  it("waits for every job the tier ran: a full run needs its components and build", () => {
    const needs = {
      plan: ok,
      static: ok,
      lint: ok,
      "lint-2": ok,
      "unit-2": ok,
      "unit-1": ok,
      "integration-1": ok,
      "integration-2": ok,
      "integration-3": ok,
      "integration-4": ok,
      "components-1": ok,
      "components-2": ok,
      "components-3": ok,
      "components-4": ok,
      "components-5": ok,
      "components-6": ok,
      "components-7": ok,
      "components-8": ok,
      "components-9": ok,
      build: ok,
    };
    expect(buildVerdict({ ...base, tier: "full", needs })).toMatchObject({
      kind: "green",
      tier: "full",
      ranTier: "full",
    });
    const noBuild = buildVerdict({
      ...base,
      tier: "full",
      needs: { ...needs, build: { result: "failure", outputs: { started: "true" } } },
    });
    expect(noBuild).toMatchObject({ kind: "brake", failed: { jobs: ["build"] } });
    const oneShard = { ...needs, "components-2": { result: "failure" } };
    expect(buildVerdict({ ...base, tier: "components", needs: oneShard })).toMatchObject({
      kind: "infra",
      failed: { jobs: ["components-2"] },
    });
    const skipped = { ...needs, build: { result: "skipped" } };
    for (const tier of ["static", "unit", "integration", "components", "full"])
      expect(buildVerdict({ ...base, tier, needs: skipped }), tier).toMatchObject({
        kind: "infra",
        infra: { jobs: ["build"] },
      });
    // A narrowed run starts no build and waits for none.
    const narrowed = { target: base.commit, files: ["apps/web/app/x.browser.test.tsx"] };
    const one = { plan: ok, "components-1": ok, build: { result: "skipped" } };
    expect(buildVerdict({ ...base, tier: "components", needs: one, narrowed }).kind).toBe("green");
  });

  it("read a browser suite that failed as file, and one that never started as infra", () => {
    const needs = Object.fromEntries(
      ["plan", ...jobsFor("candidate").jobs].map((job) => [job, { result: "success" }]),
    );
    const run = { ...base, tier: "candidate" };
    expect(buildVerdict({ ...run, needs }).kind).toBe("green");
    const failed = (outputs) => ({ ...needs, browser: { result: "failure", outputs } });
    const ran = buildVerdict({ ...run, needs: failed({ started: "true" }) });
    expect(ran).toMatchObject({ kind: "file", failed: { jobs: ["browser"], unnamedJobs: ["browser"] } });
    expect(buildVerdict({ ...run, needs: failed({}) }).kind).toBe("infra");
  });

  it("summarizes a Vitest report, an import failure included", () => {
    const summary = summarizeVitest(
      {
        testResults: [
          {
            name: "/w/a.test.ts",
            status: "failed",
            assertionResults: [
              { status: "failed", fullName: " a breaks " },
              { status: "passed", fullName: "a works" },
            ],
          },
          { name: "/w/b.test.ts", status: "failed", assertionResults: [] },
          { name: "/w/c.test.ts", status: "passed", assertionResults: [{ status: "passed", fullName: "c" }] },
        ],
      },
      "/w",
    );
    expect(summary).toEqual({
      reported: true,
      total: 3,
      files: ["a.test.ts", "b.test.ts"],
      tests: [{ file: "a.test.ts", name: "a breaks" }],
      truncated: false,
    });
    expect(summarizeVitest(null, "/w").reported).toBe(false);
  });
});

describe("a failed test's message", () => {
  const report = (/** @type {object[]} */ assertionResults) => ({
    testResults: [{ name: "/w/a.test.ts", status: "failed", assertionResults }],
  });

  it("keeps the first message, ANSI stripped and trimmed", () => {
    const s = summarizeVitest(
      report([
        {
          status: "failed",
          fullName: "search is fast",
          failureMessages: [
            "  \x1b[31mAssertionError: expected 812 to be below 500\x1b[39m\n  at x  ",
            "second",
          ],
        },
      ]),
      "/w",
    );
    expect(s.tests).toEqual([
      {
        file: "a.test.ts",
        name: "search is fast",
        message: "AssertionError: expected 812 to be below 500\n  at x",
      },
    ]);
  });

  it("caps a long message", () => {
    const message = failureMessage(["x".repeat(MAX_MESSAGE * 3)]);
    expect(message).toHaveLength(MAX_MESSAGE);
    expect(message?.endsWith("…")).toBe(true);
  });

  it("is absent when Vitest gave none, and a passing run carries none", () => {
    expect(failureMessage(undefined)).toBeNull();
    expect(failureMessage(["", "  "])).toBeNull();
    const none = summarizeVitest(report([{ status: "failed", fullName: "t", failureMessages: [] }]), "/w");
    expect(none.tests).toEqual([{ file: "a.test.ts", name: "t" }]);
    const passed = summarizeVitest(
      {
        testResults: [
          {
            name: "/w/a.test.ts",
            status: "passed",
            assertionResults: [{ status: "passed", fullName: "t", failureMessages: ["stale"] }],
          },
        ],
      },
      "/w",
    );
    expect(passed.tests).toEqual([]);
    expect(JSON.stringify(unitVerdict(ok))).not.toContain("message");
  });

  const A = "a.test.ts";
  const STACK = "Error: STACK_TRACE_ERROR\n    at new m (locators.js:1:1748)";
  const failed = (fullName = "taps", stack = STACK) =>
    report([{ status: "failed", fullName, failureMessages: [stack] }]);
  const detail = (message = "locator.click: Timeout", stack = STACK, name = "taps") => ({
    file: A,
    name,
    message,
    stack,
  });

  it("is the detail's message, then its stack, ANSI stripped", () => {
    const failureDetails = [detail("\x1b[2mlocator.click: Timeout 300ms exceeded.\x1b[22m\n")];
    expect(summarizeVitest(failed(), "/w", { failureDetails }).tests).toEqual([
      { file: A, name: "taps", message: `locator.click: Timeout 300ms exceeded.\n${STACK}` },
    ]);
  });

  it("says a message its stack opens with once, keeping the error's name", () => {
    const stack = "AssertionError: \x1b[31mexpected 1 to be 2\x1b[39m\n    at x.ts:1:1";
    expect(failureMessage([stack], detail("expected 1 to be 2", stack))).toBe(
      "expected 1 to be 2\nAssertionError\n    at x.ts:1:1",
    );
    // A frame that happens to hold the message isn't its opening.
    expect(failureMessage([STACK], detail("locators.js"))).toBe(`locators.js\n${STACK}`);
    expect(failureMessage(["thrown"], detail("thrown", ""))).toBe("thrown");
  });

  it("caps the message and stack together, cutting the stack first", () => {
    const message = "m".repeat(MAX_MESSAGE - 20);
    const both = failureMessage([STACK], detail(message, STACK.repeat(20)));
    expect(both).toHaveLength(MAX_MESSAGE);
    expect(both?.startsWith(`${message}\nError: `)).toBe(true);
    const full = "m".repeat(MAX_MESSAGE);
    expect(failureMessage([], detail(full, `TimeoutError: ${full}\n at x`))).toBe(full);
    expect(failureMessage([], detail(`${full}m`))).toBe(`${"m".repeat(MAX_MESSAGE - 1)}…`);
  });

  it("without a detail of the test's, or of a message, is Vitest's", () => {
    const of = (/** @type {any} */ progress) => summarizeVitest(failed(), "/w", progress).tests[0]?.message;
    const others = [detail("no", STACK, "other"), { ...detail("no"), file: "b.test.ts" }];
    for (const progress of [undefined, null, {}, { failureDetails: "x" }, { failureDetails: others }])
      expect(of(progress)).toBe(STACK);
    expect(of({ failureDetails: [detail("  ")] })).toBe(STACK);
  });

  it("is its own project's, where two projects ran the file", () => {
    const failureDetails = [detail("ours", "Error: one"), detail("theirs", "Error: two")];
    const message = (/** @type {string} */ stack) =>
      summarizeVitest(failed("taps", stack), "/w", { failureDetails }).tests[0]?.message;
    expect(message("Error: two")).toBe("theirs\nError: two");
    expect(message("Error: one")).toBe("ours\nError: one");
    expect(message("Error: neither")).toBe("ours\nError: one");
  });

  it("comes from the progress file beside the report, before and after the rerun", () => {
    /** @type {Record<string, unknown>} */ const files = {
      "r/c.json": failed(),
      "r/c.progress.json": { failureDetails: [detail("first")] },
      "r/c.rerun.json": failed(),
      "r/c.rerun.progress.json": { failureDetails: [detail("again")] },
    };
    const s = summarizeJob(["r/c.json"], "/w", (p) => files[p] ?? null);
    const test = { file: A, name: "taps", message: `first\n${STACK}` };
    expect(s.tests).toEqual([test]);
    expect(s.rerun?.tests).toEqual([test]);
  });

  it("reaches the verdict's failures, what still failed after the rerun, and its flakes", () => {
    const one = { file: "a.test.ts", name: "breaks", message: "expected 812 to be below 500" };
    const two = { file: "b.test.ts", name: "breaks", message: "timed out in 5000ms" };
    const v = unitVerdict(
      failing({
        files: ["a.test.ts", "b.test.ts"],
        tests: [one, two],
        rerun: { files: ["a.test.ts"], tests: [one] },
      }),
    );
    expect(v.failed.tests).toEqual([
      { job: "unit-1", ...one },
      { job: "unit-1", ...two },
    ]);
    expect(v.afterRerun?.tests).toEqual([{ job: "unit-1", ...one }]);
    expect(v.flaky).toEqual([{ job: "unit-1", ...two, brake: false }]);
  });
});

describe("a job's reports", () => {
  const one = (/** @type {string} */ file) => ({
    reported: true,
    total: 1,
    files: [file],
    tests: [{ file, name: "breaks" }],
    truncated: false,
  });

  it("merge into one summary", () => {
    expect(mergeSummaries([one("a"), one("b")])).toEqual({
      reported: true,
      total: 2,
      files: ["a", "b"],
      tests: [
        { file: "a", name: "breaks" },
        { file: "b", name: "breaks" },
      ],
      truncated: false,
    });
  });

  it("say so when one is missing", () => {
    expect(mergeSummaries([one("a"), summarizeVitest(null, "/w")]).reported).toBe(false);
  });
});

// Risa reads these files (ci-runs.mjs's isVerdict, blame, promote) through its own
// fixtures; this ties those fixtures and both version constants to what buildVerdict writes.
describe("the verdict fixtures", () => {
  const FIXTURES = new URL("./verdict.fixtures/", RISA_CI);
  const fixture = (/** @type {string} */ name) => JSON.parse(readFileSync(new URL(name, FIXTURES), "utf8"));
  /** Every key, nested objects walked (arrays and nulls kept as leaves). @returns {string[]} */
  const keysOf = (/** @type {unknown} */ v, prefix = "") =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.entries(v).flatMap(([k, x]) => [`${prefix}${k}`, ...keysOf(x, `${prefix}${k}.`)])
      : [];
  /** Every job of the tier passed. */
  const green = (/** @type {string} */ tier, /** @type {string} */ commit, /** @type {string} */ runId) =>
    buildVerdict({
      commit,
      runId,
      tier,
      needs: Object.fromEntries(["plan", ...jobsFor(tier).jobs].map((j) => [j, ok])),
    });

  it("carry the version buildVerdict writes, which the core's reader knows", () => {
    expect(green("unit", base.commit, "1").version).toBe(VERDICT_VERSION);
    expect(READER_VERSION).toBe(VERDICT_VERSION);
    for (const name of readdirSync(FIXTURES).filter((f) => f.endsWith(".json")))
      expect(fixture(name).version, name).toBe(VERDICT_VERSION);
  });

  it("have buildVerdict's fields, no more and no fewer", () => {
    const built = new Set(keysOf(green("candidate", base.commit, "1")));
    const optional = (/** @type {string} */ k) => /^(afterRerun|browser|secondZone)\./.test(k);
    for (const name of readdirSync(FIXTURES).filter((f) => f.endsWith(".json"))) {
      const have = keysOf(fixture(name)).filter((k) => !optional(k));
      expect(have.sort(), name).toEqual([...built].filter((k) => !optional(k)).sort());
    }
  });

  it.each([
    ["candidate-green.json", "candidate"],
    ["release-green.json", "release"],
  ])("%s is what a green %s run builds", (name, tier) => {
    const want = fixture(name);
    expect(green(tier, want.commit, want.runId)).toEqual(want);
  });
});

describe("the component tier's ceiling", () => {
  const SHARDS = jobsFor("components").jobs.filter((j) => j.startsWith("components-"));
  const durations = {
    "web:components": {
      "app/a.browser.test.tsx": 100,
      "app/b.browser.test.tsx": 50,
      "app/ny.browser.test.tsx": 10,
    },
    "web:components:ny": { "app/ny.browser.test.tsx": 9 },
    "ui:components": { "src/kit.browser.test.tsx": 20 },
  };
  /** A Vitest report of files, each [path under apps/web, seconds, tests]. */
  const report = (/** @type {[string, number, number][]} */ files) => ({
    testResults: files.map(([file, seconds, tests]) => ({
      name: `/w/apps/web/${file}`,
      status: "passed",
      startTime: 1000,
      endTime: 1000 + seconds * 1000,
      assertionResults: Array.from({ length: tests }, (_, i) => ({ fullName: `t${i}`, status: "passed" })),
    })),
  });
  /** A component shard's summary, as its job summarizes it. */
  const shard = (/** @type {[string, number, number][]} */ files) =>
    summarizeJob(
      ["r/components-1.json"],
      "/w",
      (p) => (p === "r/components-1.json" ? report(files) : null),
      (reports) => tierTime(reports, "/w", durations),
    );
  const passed = (/** @type {object} */ summary) => ({
    result: "success",
    outputs: { failures: JSON.stringify(summary) },
  });
  /** A components run: the first shard's files as given, the others empty. */
  const run = (
    /** @type {object} */ first,
    /** @type {Record<string, object>} */ more = {},
    /** @type {number} */ ceiling = 150,
  ) => {
    const needs = /** @type {Record<string, any>} */ ({
      plan: ok,
      static: ok,
      lint: ok,
      "lint-2": ok,
      build: ok,
      "unit-1": ok,
      "unit-2": ok,
      "integration-1": ok,
      "integration-2": ok,
      "integration-3": ok,
      "integration-4": ok,
      ...Object.fromEntries(SHARDS.map((j) => [j, passed(shard([]))])),
      "components-1": first,
      ...more,
    });
    /** @type {string[]} */ const texts = [];
    const v = buildVerdict({
      ...base,
      tier: "components",
      needs,
      ceiling,
      summary: (t) => texts.push(t),
    });
    return { v, text: texts.join("\n") };
  };
  const ceilingBreach = (/** @type {any} */ v) =>
    v.time.breaches.find((/** @type {{ job: string }} */ b) => b.job === "components");
  /** The booked total, from the run summary's text. */
  const booked = (/** @type {string} */ text) => Number(/([\d.]+) s booked/.exec(text)?.[1]);

  it("refuses a run over the ceiling that adds a file: time, components in time.jobs, an armed breach, the file named", () => {
    const { v, text } = run(
      passed(
        shard([
          ["app/a.browser.test.tsx", 100, 4],
          ["app/b.browser.test.tsx", 50, 2],
          ["app/new.browser.test.tsx", 12, 7],
        ]),
      ),
    );
    expect(v.kind).toBe("time");
    expect(v.time.jobs).toEqual(["components"]);
    expect(ceilingBreach(v)).toEqual({
      job: "components",
      measure: expect.stringContaining("ceiling 150 s, booked"),
      seconds: 162,
      verdict: "fail",
      armed: true,
    });
    expect(text).toContain("apps/web/app/new.browser.test.tsx");
    expect(text).toContain("7 tests");
    expect(v.failed.jobs).not.toContain("components");
  });

  it("books the kit's component tests at their own table's seconds, as files it knows", () => {
    const { v, text } = run(
      passed(
        shard([
          ["app/a.browser.test.tsx", 100, 4],
          ["app/b.browser.test.tsx", 50, 2],
          ["../../packages/ui/src/kit.browser.test.tsx", 20, 3],
        ]),
      ),
    );
    expect(ceilingBreach(v)).toMatchObject({ seconds: 170, verdict: "warn" });
    expect(text).not.toContain("kit.browser.test.tsx");
  });

  it("only warns over the ceiling when the run added nothing", () => {
    const { v } = run(
      passed(
        shard([
          ["app/a.browser.test.tsx", 110, 4],
          ["app/b.browser.test.tsx", 55, 2],
          ["app/ny.browser.test.tsx", 11, 1],
        ]),
      ),
    );
    expect(v.kind).toBe("green");
    expect(v.time.jobs).toEqual([]);
    expect(ceilingBreach(v)).toMatchObject({ seconds: 160, verdict: "warn", armed: true });
  });

  it("refuses a run over the ceiling whose tabled files ran slower than the pace cap forgives", () => {
    const { v } = run(
      passed(
        shard([
          ["app/a.browser.test.tsx", 200, 4],
          ["app/b.browser.test.tsx", 100, 2],
          ["app/ny.browser.test.tsx", 20, 1],
        ]),
      ),
    );
    expect(ceilingBreach(v)).toMatchObject({ verdict: "fail" });
    expect(v.kind).toBe("time");
  });

  it("keeps a worse kind: a failed unit test stays a file failure", () => {
    const first = passed(
      shard([
        ["app/a.browser.test.tsx", 100, 4],
        ["app/b.browser.test.tsx", 50, 2],
        ["app/new.browser.test.tsx", 12, 7],
      ]),
    );
    const { v } = run(first, { "unit-1": failing({ files: ["x.test.ts"], tests: [test("x.test.ts")] }) });
    expect(v.kind).toBe("file");
    expect(ceilingBreach(v)?.verdict).toBe("fail");
  });

  // 2% of 1690 s is 33.8 s: the tier warns from 1656.2 s.
  it.each([
    { total: 1563.1, warns: false },
    { total: 1656.1, warns: false },
    { total: 1656.2, warns: true },
  ])("at $total s of a 1690 s ceiling, warns: $warns, and always writes its text", ({ total, warns }) => {
    const { v, text } = run(
      passed(
        shard([
          ["app/a.browser.test.tsx", 100, 4],
          ["app/new.browser.test.tsx", total - 100, 3],
        ]),
      ),
      {},
      1690,
    );
    const breach = {
      job: "components",
      measure: expect.stringContaining("ceiling 1690 s, booked"),
      seconds: total,
      verdict: "warn",
      armed: true,
    };
    expect(v.time).toEqual({ jobs: [], breaches: warns ? [breach] : [] });
    expect(v.kind).toBe("green");
    expect(booked(text)).toBe(total);
    expect(text).toMatch(/Measured this run/);
    expect(text).toMatch(/new\.browser\.test\.tsx`: [\d.]+ s, 3 tests/);
    expect(text).toMatch(/ s under the ceiling/);
    expect(text.includes("(warn)")).toBe(warns);
    expect(text.includes("neither report it nor trim")).toBe(warns);
  });

  it("names the booked and measured totals, hinting a table refresh only when measured is well under booked", () => {
    // Tabled 150 s ran 120: the booked total stays 150, measured is 120 (pace stays 1).
    const fast = run(
      passed(
        shard([
          ["app/a.browser.test.tsx", 80, 1],
          ["app/b.browser.test.tsx", 40, 1],
        ]),
      ),
    );
    expect(ceilingBreach(fast.v)?.seconds).toBe(150);
    expect(fast.text).toMatch(/150 s booked/);
    expect(fast.text).toMatch(/Measured[^\n]*120 s, 30 s under/);
    expect(fast.text).toContain("shards.mjs refresh");
    // 2% under: both totals, no hint.
    const near = run(
      passed(
        shard([
          ["app/a.browser.test.tsx", 98, 1],
          ["app/b.browser.test.tsx", 49, 1],
        ]),
      ),
    );
    expect(near.text).toMatch(/Measured[^\n]*147 s, 3 s under/);
    expect(near.text).not.toContain("shards.mjs refresh");
  });

  it("judges nothing with a shard missing or a test failed", () => {
    const first = passed(
      shard([
        ["app/a.browser.test.tsx", 100, 4],
        ["app/new.browser.test.tsx", 99, 1],
      ]),
    );
    expect(ceilingBreach(run(first, { "components-9": { result: "failure" } }).v)).toBeUndefined();
    const broken = failing({
      ...shard([["app/new.browser.test.tsx", 99, 1]]),
      files: ["apps/web/app/new.browser.test.tsx"],
      tests: [test("apps/web/app/new.browser.test.tsx")],
    });
    const { v, text } = run(first, { "components-2": broken });
    expect(ceilingBreach(v)).toBeUndefined();
    expect(text).toBe("");
  });

  it("counts a new file on a slow shard at its pace, capped at MAX_PACE", () => {
    // Tabled 100 s ran 120: pace 1.2, so the new file's 24 s count 20.
    const slow = run(
      passed(
        shard([
          ["app/a.browser.test.tsx", 120, 1],
          ["app/new.browser.test.tsx", 24, 1],
        ]),
      ),
    );
    expect(booked(slow.text)).toBe(120);
    // Tabled 100 s ran 200: the pace stops at 1.35.
    const slower = run(
      passed(
        shard([
          ["app/a.browser.test.tsx", 200, 1],
          ["app/new.browser.test.tsx", 27, 1],
        ]),
      ),
    );
    expect(booked(slower.text)).toBe(120);
  });

  it("counts a second-zone file once, whichever shards run it", () => {
    const ny = passed(shard([["app/ny.browser.test.tsx", 9, 1]]));
    const { text } = run(
      passed(
        shard([
          ["app/a.browser.test.tsx", 100, 1],
          ["app/ny.browser.test.tsx", 10, 1],
        ]),
      ),
      { "components-2": ny },
    );
    expect(booked(text)).toBe(110);
  });

  it("judges nothing on a narrowed run or with no ceiling", () => {
    const needs = Object.fromEntries(["plan", ...jobsFor("components").jobs].map((j) => [j, ok]));
    for (const j of SHARDS) needs[j] = passed(shard([["app/new.browser.test.tsx", 999, 1]]));
    const narrowed = { target: base.commit, files: ["apps/web/app/new.browser.test.tsx"] };
    expect(buildVerdict({ ...base, tier: "components", needs, narrowed, ceiling: 1 }).time.breaches).toEqual(
      [],
    );
    expect(buildVerdict({ ...base, tier: "components", needs, ceiling: null }).time.breaches).toEqual([]);
  });

  it("reads its ceiling from ceilings.json", () => {
    expect(readCeiling()).toBeGreaterThan(0);
  });
});

describe("a shard's pace", () => {
  it("is measured over table seconds for the files in both, at least 1 and at most MAX_PACE", () => {
    const table = { a: 10, b: 10 };
    expect(
      shardPace(
        [
          { name: "a", seconds: 12 },
          { name: "b", seconds: 12 },
          { name: "new", seconds: 50 },
        ],
        table,
      ),
    ).toBe(1.2);
    expect(shardPace([{ name: "a", seconds: 5 }], table)).toBe(1);
    expect(shardPace([{ name: "a", seconds: 50 }], table)).toBe(MAX_PACE);
    expect(shardPace([{ name: "new", seconds: 50 }], table)).toBe(1);
  });

  it("counts a file reported twice once", () => {
    expect(
      shardPace(
        [
          { name: "a", seconds: 12 },
          { name: "a", seconds: 30 },
          { name: "b", seconds: 12 },
        ],
        { a: 10, b: 10 },
      ),
    ).toBe(1.2);
  });
});

describe("the unit tier's ceiling", () => {
  // Fictional files. The slow tooling test is one tooling-diff.mjs names.
  const SLOW = "project/check-body.test.mjs";
  const durations = {
    "data:unit": { "src/a.test.ts": 60 },
    "web:unit": { "app/b.test.ts": 30 },
    "project:tooling": { [SLOW]: 50 },
  };
  /** A unit shard's job, from [path from the root, seconds] files and what the run left out. */
  const shard = (/** @type {[string, number][]} */ files, /** @type {string[]} */ skipped = []) => ({
    result: "success",
    outputs: {
      failures: JSON.stringify(
        summarizeJob(
          ["r/unit-1.json"],
          "/w",
          (p) =>
            p === "r/unit-1.json"
              ? {
                  testResults: files.map(([file, seconds]) => ({
                    name: `/w/${file}`,
                    status: "passed",
                    startTime: 1000,
                    endTime: 1000 + seconds * 1000,
                    assertionResults: [{ fullName: "t", status: "passed" }],
                  })),
                }
              : null,
          (reports) => unitTierTime(reports, "/w", durations, skipped),
        ),
      ),
    },
  });
  const run = (/** @type {object} */ first, /** @type {object} */ second, unitCeiling = 145) => {
    /** @type {string[]} */ const texts = [];
    const needs = { ...unitNeeds(first), "unit-2": second };
    const summary = (/** @type {string} */ t) => texts.push(t);
    return {
      v: buildVerdict({ ...base, tier: "unit", needs, unitCeiling, summary }),
      text: texts.join("\n"),
    };
  };
  const A = "packages/data/src/a.test.ts";
  const B = "apps/web/app/b.test.ts";
  const TOOL = `scripts/${SLOW}`;

  it("books table seconds, whatever the runner's speed, and refuses nothing under it", () => {
    for (const pace of [0.7, 1, 1.9]) {
      const { v, text } = run(
        shard([
          [A, 60 * pace],
          [TOOL, 50 * pace],
        ]),
        shard([[B, 30 * pace]]),
      );
      expect(v.kind).toBe("green");
      expect(text).toContain("Unit tests: 140 s booked");
    }
  });

  it("is a time verdict once a new file takes it over, naming the file", () => {
    const { v, text } = run(
      shard([[A, 60]]),
      shard([
        [B, 30],
        [TOOL, 50],
        ["apps/web/app/new.test.ts", 9],
      ]),
    );
    expect(v.kind).toBe("time");
    expect(v.time).toEqual({
      jobs: ["unit"],
      breaches: [
        {
          job: "unit",
          measure: expect.stringContaining("ceiling 145 s, booked"),
          seconds: 149,
          verdict: "fail",
          armed: true,
        },
      ],
    });
    expect(text).toContain("apps/web/app/new.test.ts");
  });

  it("stays a flake over the ceiling, which can refuse a landing, and lists the breach too", () => {
    const over = shard([
      [B, 30],
      [TOOL, 50],
      ["apps/web/app/new.test.ts", 9],
    ]);
    const flaked = JSON.parse(over.outputs.failures);
    Object.assign(flaked, { files: [B], tests: [test(B)], rerun: { files: [], tests: [] } });
    const { v } = run(shard([[A, 60]]), {
      ...over,
      outputs: { ...over.outputs, failures: JSON.stringify(flaked) },
    });
    expect(v.kind).toBe("flake");
    expect(v.time).toMatchObject({ jobs: ["unit"], breaches: [{ job: "unit", verdict: "fail" }] });
  });

  it("counts a tooling test the run left out once, so its absence makes no room", () => {
    const { v, text } = run(
      shard([[A, 60]], [SLOW]),
      shard(
        [
          [B, 30],
          ["apps/web/app/new.test.ts", 9],
        ],
        [SLOW],
      ),
    );
    expect(text).toContain("149 s booked");
    expect(v.kind).toBe("time");
  });

  it("judges nothing with a shard failed or no ceiling", () => {
    const over = shard([["apps/web/app/new.test.ts", 999]]);
    expect(run(over, { result: "failure" }).v.time.breaches).toEqual([]);
    expect(run(over, shard([]), /** @type {any} */ (null)).v.time.breaches).toEqual([]);
  });
});

describe("a tier's split jobs", () => {
  const needs = Object.fromEntries(["plan", ...jobsFor("components").jobs].map((j) => [j, ok]));

  it.each(jobsFor("components").jobs)(
    "a run whose %s failed, was skipped, cancelled or is missing isn't green",
    (job) => {
      expect(buildVerdict({ ...base, tier: "components", needs }).kind).toBe("green");
      for (const result of ["failure", "skipped", "cancelled"])
        expect(
          buildVerdict({ ...base, tier: "components", needs: { ...needs, [job]: { result } } }),
          result,
        ).toMatchObject({
          kind: "infra",
          failed: { jobs: [job] },
        });
      const { [job]: _, ...without } = needs;
      expect(buildVerdict({ ...base, tier: "components", needs: without }).kind).toBe("infra");
    },
  );
});
