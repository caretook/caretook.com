// check-body.sh: its reruns and flakes, its times, the build budget and the lint (check-body.test.mjs has the steps).
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  HERE,
  root,
  body,
  ESLINT,
  failedTest,
  REAL_GIT,
  git,
  runs,
  lints,
  afterStatic,
} from "./check-body-world.mjs";
import {
  appendRecords,
  failedFiles,
  failureKey,
  flakedTests,
  slowestFiles,
  stepOf,
  unhandledError,
  wholeFailures,
} from "./check-failed.mjs";

describe("check-body.sh runs the build budget when the diff can change the bundle (B-1614)", () => {
  const runsBudget = (r) => {
    expect(r.status).toBe(0);
    expect(afterStatic(r).slice(-2)).toEqual(["docs:budget", "build:budget"]);
    expect(r.out.split("\n")[0]).toMatch(/build budget/);
  };
  // Both modes and the failing budget, for a path under a folder and a nested package.json.
  it.each(["apps/web/app/root.tsx", "apps/server/package.json"])(
    "a slice or quick check whose diff touches %s runs it last, as the step build",
    (path) => {
      for (const mode of ["slice", "quick"])
        runsBudget(body([mode, "base"], "", { STUB_DIFF: `docs/x.md,${path}` }));
      const failed = body(["slice", "base"], "build:budget", { STUB_DIFF: path });
      expect(failed.status).not.toBe(0);
      expect(failed.step).toBe("build");
    },
  );
  // The other path kinds: one slice run each, as the modes share the rule.
  it.each([
    "packages/data/src/schema.ts",
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "scripts/build/chunks.mjs",
  ])("a slice check whose diff touches %s runs it", (path) =>
    runsBudget(body(["slice", "base"], "", { STUB_DIFF: `docs/x.md,${path}` })),
  );

  it("a Markdown, scripts or tooling diff skips it and says so", () => {
    for (const mode of ["slice", "quick"]) {
      const r = body([mode, "base"], "", {
        STUB_DIFF: "AGENTS.md,scripts/project/check-body.sh,.githooks/commit-msg,risa.json,apps/README.md",
      });
      expect(r.status).toBe(0);
      expect(r.ran).not.toContain("build:budget");
      expect(r.out.split("\n")[0]).not.toMatch(/build budget/);
      expect(r.out).toMatch(/No build budget/);
    }
  });

  it("runs it when git can't list the diff", () => {
    const r = body(["slice", "base"], "", { STUB_DIFF: "!" });
    expect(afterStatic(r).at(-1)).toBe("build:budget");
  });

  it("runs it for a committed move of a file out of the app, which git's rename detection lists only by its new path", () => {
    try {
      mkdirSync(join(root, "apps/web/app"), { recursive: true });
      writeFileSync(join(root, "apps/web/app/moved.ts"), "export const moved = 1;\n");
      git("init", "-q");
      git("add", "apps/web/app/moved.ts");
      git("commit", "-q", "--no-gpg-sign", "-m", "base");
      git("tag", "base");
      git("mv", "apps/web/app/moved.ts", "scripts/moved.ts");
      git("commit", "-q", "--no-gpg-sign", "-m", "move");
      const r = body(["slice", "base"], "", { STUB_GIT: REAL_GIT });
      expect(r.status).toBe(0);
      expect(afterStatic(r).at(-1)).toBe("build:budget");
    } finally {
      for (const f of [".git", "apps", "scripts/moved.ts"])
        rmSync(join(root, f), { recursive: true, force: true });
    }
  });
});

describe("check-body.sh step times and slowest files", () => {
  const steps = (r) =>
    r.times.map((l) => {
      expect(l).toMatch(/^\d+ [a-z]+$/);
      return l.split(" ")[1];
    });
  const TIMES = [
    "u1.test.ts:3",
    "u2.test.ts:12.5",
    ...Array.from({ length: 11 }, (_, i) => `n${i}.test.ts:${i / 10}`),
    "a.int.test.ts:40",
    "b.browser.test.tsx:7",
  ].join(",");

  it("a slice check writes each step's seconds and its test steps' slowest files", () => {
    writeFileSync(join(root, "a.int.test.ts"), "");
    writeFileSync(join(root, "b.browser.test.tsx"), "");
    const r = body(["slice", "base", "a.int.test.ts", "b.browser.test.tsx"], "", { STUB_TIMES: TIMES });
    expect(r.status).toBe(0);
    expect(steps(r)).toEqual([
      "typegen",
      "static",
      "count",
      "unit",
      "integration",
      "components",
      "lint",
      "docs",
    ]);
    // Ten from the unit run, slowest first, then the one file of each of the others.
    expect(r.slowest).toHaveLength(12);
    expect(r.slowest.slice(0, 3)).toEqual(["12.5 u2.test.ts", "3 u1.test.ts", "1 n10.test.ts"]);
    expect(r.slowest.slice(10)).toEqual(["40 a.int.test.ts", "7 b.browser.test.tsx"]);
  });

  it("a quick check times its integration step too", () => {
    const r = body(["quick", "base"], "", { STUB_TIMES: TIMES });
    expect(r.status).toBe(0);
    expect(steps(r)).toEqual(["typegen", "static", "count", "unit", "integration", "lint", "docs"]);
    expect(r.slowest).toContain("40 a.int.test.ts");
  });

  it("a failed check times the steps it ran, the failing one last", () => {
    const r = body(["slice", "base"], "", { STUB_TESTS: "u1.test.ts:2" });
    expect(r.status).toBe(1);
    expect(steps(r)).toEqual(["typegen", "static", "count", "unit"]);
    expect(r.slowest).toEqual([]);
  });
});

describe("check-body.sh reruns a failed test file", () => {
  const rerun = (...files) =>
    `exec vitest run --no-file-parallelism --project data:unit --project web:unit --project notifications:unit --project ui:unit --project server:unit --project project:unit ${files.join(" ")}`;

  it("a file that passes alone passes the check and is reported as a flake", () => {
    const r = body(["slice", "base"], "", { STUB_TESTS: "a.test.ts:1,ok.test.ts:0" });
    expect(r.status).toBe(0);
    expect(r.flaky).toEqual(["a.test.ts"]);
    expect(r.failed).toEqual([]);
    expect(runs(r)).toContain(rerun("a.test.ts"));
    expect(runs(r).at(-1)).toBe("docs:budget");
  });

  it("a file that fails twice fails the check, and the rerun names only the failed files", () => {
    const r = body(["slice", "base"], "", { STUB_TESTS: "a.test.ts:2,b.test.ts:1,ok.test.ts:0" });
    expect(r.status).toBe(1);
    expect(r.step).toBe("unit");
    expect(r.failed).toEqual(["a.test.ts"]);
    expect(r.flaky).toEqual(["b.test.ts"]);
    expect(runs(r)).toContain(rerun("a.test.ts", "b.test.ts"));
    expect(runs(r)).not.toContain("docs:budget");
  });

  it("doesn't rerun after an unhandled error", () => {
    const r = body(["slice", "base"], "", { STUB_TESTS: "a.test.ts:1", STUB_UNHANDLED: "1" });
    expect(r.status).toBe(1);
    expect(r.failed).toEqual(["a.test.ts"]);
    expect(r.ran.some((c) => c.includes("--no-file-parallelism"))).toBe(false);
  });

  it("reruns when only a passing test's title says unhandled error (B-623, B-860)", () => {
    const r = body(["slice", "base"], "", {
      STUB_TESTS: "a.test.ts:1",
      STUB_TITLE: "doesn't rerun after an Unhandled Error or an unhandled error",
    });
    expect(r.status).toBe(0);
    expect(r.flaky).toEqual(["a.test.ts"]);
    expect(r.out).not.toContain("an unhandled error, so no rerun");
    expect(r.ran.some((c) => c.includes("--no-file-parallelism"))).toBe(true);
  });

  it("doesn't rerun past the limit of failed files", () => {
    const r = body(["slice", "base"], "", {
      STUB_TESTS: "a.test.ts:1,b.test.ts:1",
      CARETOOK_CHECK_RERUN_MAX: "1",
    });
    expect(r.status).toBe(1);
    expect(r.failed).toEqual(["a.test.ts", "b.test.ts"]);
    expect(r.ran.some((c) => c.includes("--no-file-parallelism"))).toBe(false);
  });

  describe("but not a component file whose tests all failed the same way (B-1336)", () => {
    const whole = [failedTest("no element"), failedTest("no element"), failedTest("no element")];
    const onePassed = [...whole, { status: "passed", failureMessages: [] }];
    const check = (files, results, extra = {}) => {
      const names = files.map((f) => f.split(":")[0]);
      for (const f of names) writeFileSync(join(root, f), "");
      return body(["slice", "base", ...names], "", {
        STUB_TESTS: files.join(","),
        STUB_RESULTS: JSON.stringify(results),
        STUB_CODE: "3",
        ...extra,
      });
    };
    const vitest = (r) =>
      r.ran.filter((c) => c.startsWith("exec vitest run") && c.includes("web:components"));
    const alone = (...files) =>
      `exec vitest run --no-file-parallelism --project web:components --project ui:components ${files.join(" ")}`;

    it("runs it once and fails with the first run's code", () => {
      const r = check(["w.browser.test.tsx:1"], { "w.browser.test.tsx": whole });
      expect(r.status).toBe(3);
      expect(r.step).toBe("components");
      expect(r.failed).toEqual(["w.browser.test.tsx"]);
      expect(r.flaky).toEqual([]);
      expect(vitest(r)).toEqual([
        "exec vitest run --project web:components --project ui:components w.browser.test.tsx",
      ]);
      expect(r.out).toContain("all its tests failed the same way, so no rerun: w.browser.test.tsx");
    });

    it("reruns only the other failed files, and fails even when they pass alone", () => {
      const r = check(["w.browser.test.tsx:1", "o.browser.test.tsx:1"], { "w.browser.test.tsx": whole });
      expect(r.status).toBe(3);
      expect(r.failed).toEqual(["w.browser.test.tsx"]);
      expect(r.flaky).toEqual(["o.browser.test.tsx"]);
      expect(vitest(r).slice(1)).toEqual([alone("o.browser.test.tsx")]);
    });

    it("records both when the other file fails again", () => {
      const r = check(["w.browser.test.tsx:1", "o.browser.test.tsx:2"], { "w.browser.test.tsx": whole });
      expect(r.status).toBe(3);
      expect(r.failed).toEqual(["w.browser.test.tsx", "o.browser.test.tsx"]);
      expect(r.flaky).toEqual([]);
    });

    it("reruns a file where one test passed", () => {
      const r = check(["w.browser.test.tsx:1"], { "w.browser.test.tsx": onePassed });
      expect(r.status).toBe(0);
      expect(r.flaky).toEqual(["w.browser.test.tsx"]);
      expect(vitest(r).slice(1)).toEqual([alone("w.browser.test.tsx")]);
    });

    it("reruns a file whose tests all timed out", () => {
      const timeout = failedTest("Test timed out in 2000ms.\nIf this is a long-running test");
      const r = check(["w.browser.test.tsx:1"], { "w.browser.test.tsx": [timeout, timeout, timeout] });
      expect(r.status).toBe(0);
      expect(r.flaky).toEqual(["w.browser.test.tsx"]);
    });

    it("leaves an unhandled error first", () => {
      // A unit run would fail on it too, so only the components run reports it.
      const r = check(
        ["w.browser.test.tsx:1", "o.browser.test.tsx:1"],
        { "w.browser.test.tsx": whole },
        { STUB_UNHANDLED: "components" },
      );
      expect(r.status).toBe(3);
      expect(r.out).toContain("components: an unhandled error, so no rerun");
      expect(r.out).not.toContain("all its tests failed the same way");
      expect(r.failed).toEqual(["o.browser.test.tsx", "w.browser.test.tsx"]);
      expect(r.flaky).toEqual([]);
      expect(vitest(r)).toHaveLength(1);
    });

    it("leaves the rerun limit first", () => {
      const files = ["w.browser.test.tsx:1", "o.browser.test.tsx:1"];
      const r = check(files, { "w.browser.test.tsx": whole }, { CARETOOK_CHECK_RERUN_MAX: "1" });
      expect(r.out).toContain("2 files failed, so no rerun");
      expect(r.out).not.toContain("all its tests failed the same way");
      expect(r.failed).toEqual(["o.browser.test.tsx", "w.browser.test.tsx"]);
    });
  });
});

describe("check-body.sh keeps what a flaked test said (B-2120)", () => {
  let wt, log;
  const test = (title, message) => ({ ...failedTest(message), ancestorTitles: ["notes"], title });
  const RESULTS = {
    "a.test.ts": [
      test("saves", "\x1b[31mError: late row\x1b[39m\n    at a.test.ts:3:1"),
      test("loads", "Error: gone"),
    ],
    "b.test.ts": [test("breaks", "Error: really broken")],
  };
  const check = (tests, extra = {}) =>
    body(
      ["slice", "base"],
      "",
      { STUB_GIT: REAL_GIT, STUB_TESTS: tests, STUB_RESULTS: JSON.stringify(RESULTS), ...extra },
      wt,
    );
  const kept = () =>
    readFileSync(log, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
  const A = {
    file: "a.test.ts",
    tests: [
      { name: "notes > saves", message: "Error: late row\n    at a.test.ts:3:1" },
      { name: "notes > loads", message: "Error: gone" },
    ],
  };
  beforeEach(() => {
    git("init", "-q");
    git("add", "scripts");
    git("commit", "-q", "--no-gpg-sign", "-m", "base");
    git("tag", "base");
    wt = join(root, ".loops/topic-1");
    log = join(root, ".loops/.check-flakes.log");
    git("worktree", "add", "-q", "-b", "slice/topic/1", wt);
  });
  afterEach(() => {
    for (const f of [".git", ".loops", "other-wt"]) rmSync(join(root, f), { recursive: true, force: true });
  });

  it("prints each failed test and keeps them in the main checkout, not the worktree", () => {
    const r = check("a.test.ts:1");
    expect(r.status).toBe(0);
    expect(r.flaky).toEqual(["a.test.ts"]);
    for (const { name, message } of A.tests) {
      expect(r.out).toContain(`a.test.ts: ${name}`);
      expect(r.out).toContain(message.split("\n")[0]);
    }
    expect(kept()).toEqual([{ time: expect.any(String), branch: "slice/topic/1", step: "unit", ...A }]);
    expect(existsSync(join(wt, ".loops"))).toBe(false);
  });

  it("keeps no file that fails again, beside one that passed", () => {
    const r = check("a.test.ts:1,b.test.ts:2");
    expect(r.status).toBe(1);
    expect(kept()).toEqual([expect.objectContaining(A)]);
    expect(r.out).not.toContain("b.test.ts: notes > breaks");
  });

  it("keeps the file's own message when no test ran", () => {
    const r = check("i.test.ts:1", {
      STUB_RESULTS: JSON.stringify({ "i.test.ts": "Cannot find module './x'" }),
    });
    expect(r.out).toContain("Cannot find module './x'");
    expect(kept()[0].tests).toEqual([{ name: null, message: "Cannot find module './x'" }]);
  });

  it("passes, with a warning, when the record can't be written", () => {
    mkdirSync(log);
    const r = check("a.test.ts:1");
    expect(r.status).toBe(0);
    expect(r.flaky).toEqual(["a.test.ts"]);
    expect(r.out).toContain("notes > saves");
    expect(r.err).toContain("The flake log wasn't written");
  });

  it("writes the record, and warns of nothing, in a checkout with no .loops/ folder", () => {
    git("worktree", "remove", "--force", wt);
    rmSync(join(root, ".loops"), { recursive: true, force: true });
    wt = join(root, "other-wt");
    git("worktree", "add", "-q", "-b", "slice/topic/2", wt);
    const r = check("a.test.ts:1");
    expect(r.status).toBe(0);
    expect(r.err).not.toContain("The flake log wasn't written");
    expect(kept()).toEqual([expect.objectContaining(A)]);
  });

  it("prints but keeps nothing in CI", () => {
    const r = check("a.test.ts:1", { CI: "true" });
    expect(r.status).toBe(0);
    expect(r.out).toContain("notes > saves");
    expect(existsSync(log)).toBe(false);
  });

  it("a full log is set aside whole, and deleted once newer ones hold enough", () => {
    const dir = join(root, ".loops");
    const all = () =>
      readdirSync(dir)
        .filter((f) => f.startsWith(".check-flakes.log"))
        .flatMap((f) => readFileSync(join(dir, f), "utf8").trim().split("\n"))
        .map((l) => JSON.parse(l).n)
        .sort((a, b) => a - b);
    // Two fuller logs, the older one past need; a writer that lost the race to set one aside left a short one.
    const line = (n) => `${JSON.stringify({ n })}\n`;
    writeFileSync(`${log}.1000000000001-7`, line(1) + line(2) + line(3));
    writeFileSync(`${log}.1000000000002-7`, line(4) + line(5) + line(6));
    writeFileSync(`${log}.1000000000003-8`, line(7));
    appendRecords(log, [{ n: 8 }], 3);
    expect(all()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    appendRecords(log, [{ n: 9 }, { n: 10 }], 3);
    expect(existsSync(log)).toBe(false);
    expect(all()).toEqual([8, 9, 10]);
  });
});

describe("check-failed.mjs", () => {
  it("takes from the reporter's messages what the JSON report leaves out of a flake", () => {
    const FILE = "w.browser.test.tsx";
    const report = (result) =>
      JSON.stringify({ testResults: [{ name: `/r/${FILE}`, status: "failed", ...result }] });
    const json = report({
      message: "",
      assertionResults: [
        {
          status: "failed",
          ancestorTitles: ["menu"],
          title: "opens",
          failureMessages: ["Error: STACK_TRACE_ERROR\n    at x"],
        },
        { status: "skipped", ancestorTitles: ["sheet"], title: "closes", failureMessages: [] },
      ],
    });
    const messages = report({
      assertionResults: [
        { status: "failed", fullName: "menu > opens", failureMessages: ["Cannot find element"] },
      ],
      suites: [{ fullName: "sheet", message: "Hook timed out" }],
    });
    expect(flakedTests(json, messages, "/r", [FILE])).toEqual([
      {
        file: FILE,
        tests: [
          { name: "menu > opens", message: "Cannot find element" },
          { name: "sheet", message: "Hook timed out" },
        ],
      },
    ]);
    const [broken] = flakedTests("not json", "", "/r", [FILE]);
    expect(broken).toEqual({ file: FILE, tests: [{ name: null, message: expect.any(String) }] });
  });

  it("finds an unhandled error only in Vitest's own report line, never in a test's title", () => {
    expect(unhandledError("\nVitest caught 1 unhandled error during the test run.\nThis might cause")).toBe(
      true,
    );
    expect(unhandledError("\x1b[31m\x1b[1m\nVitest caught 2 unhandled errors during the test run.")).toBe(
      true,
    );
    expect(unhandledError("x\n\x1b[31mVitest caught 1 unhandled error during the test run.")).toBe(true);
    expect(unhandledError("There were unhandled errors during test collection\n")).toBe(true);
    expect(
      unhandledError(
        " ✓ scripts/x.test.ts > the check > doesn't rerun after an unhandled error 12ms\n" +
          " ✓ scripts/x.test.ts > Unhandled Error and Unhandled Rejection are named 3ms\n" +
          " ✓ a > says Vitest caught 1 unhandled error during the test run 1ms\n",
      ),
    ).toBe(false);
  });

  it("names the failed files relative to the directory, and nothing from a broken report", () => {
    const report = JSON.stringify({
      testResults: [
        { name: "/r/b.test.ts", status: "failed" },
        { name: "/r/a.test.ts", status: "failed" },
        { name: "/r/ok.test.ts", status: "passed" },
      ],
    });
    expect(failedFiles(report, "/r")).toEqual(["a.test.ts", "b.test.ts"]);
    expect(failedFiles("not json", "/r")).toEqual([]);
    expect(failedFiles("{}", "/r")).toEqual([]);
  });

  describe("failureKey, from the messages real component runs give", () => {
    const click = (name, ms) =>
      `locator.click: Timeout ${ms}ms exceeded.\nCall log:\n\x1b[2m  - waiting for locator('[data-vitest="true"]').contentFrame().getByRole('button', { name: '${name}', exact: true })\x1b[22m\n`;
    const missing = (name, html) =>
      `Cannot find element with locator: getByRole('button', { name: '${name}' })\n\nARIA tree:\n\n\nHTML:\n${html}`;

    it("is the line that names the locator, whatever the page or the time left", () => {
      expect(failureKey(click("Gone", 14898))).toContain("name: 'Gone'");
      expect(failureKey(click("Gone", 14898))).toBe(failureKey(click("Gone", 14899)));
      expect(failureKey(click("Gone1", 14899))).not.toBe(failureKey(click("Gone2", 14899)));
      expect(failureKey(missing("Gone", "<p>1</p>"))).toBe(failureKey(missing("Gone", "<p>2</p>")));
      expect(failureKey(missing("Gone1", ""))).not.toBe(failureKey(missing("Gone2", "")));
    });

    it.each([
      'Test timed out in 2000ms.\nIf this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout".',
      'Hook timed out in 2000ms.\nIf this is a long-running hook, pass a timeout value as the last argument or configure it globally with "hookTimeout".',
      "expect.poll() function didn't resolve in time.",
      "Timed out in waitFor!",
      "locator.click: Timeout 700ms exceeded.",
      "\x1b[2mexpect(\x1b[22m\x1b[31melement\x1b[39m\x1b[2m).toBeVisible()\x1b[22m\n\nReceived element is not visible:",
      "Error: STACK_TRACE_ERROR\n    at new m",
    ])("is nothing for a message with no cause or locator: %j", (message) => {
      expect(failureKey(message)).toBe("");
    });

    it("is the first line of any other message", () => {
      expect(failureKey("expected 1 to be 9 // Object.is equality\nmore")).toBe(
        "expected 1 to be 9 // Object.is equality",
      );
    });
  });

  describe("wholeFailures", () => {
    const FILE = "w.browser.test.tsx";
    const bad = (line = "Error: no element", rest = "at a") => failedTest(`${line}\n${rest}`);
    const ok = { status: "passed", failureMessages: [] };
    const result = (assertionResults, extra = {}) => ({
      name: `/r/${FILE}`,
      status: "failed",
      assertionResults,
      ...extra,
    });
    const of = (...testResults) => wholeFailures(JSON.stringify({ testResults }), "/r");

    it("names a component file whose tests all failed with the same first line", () => {
      expect(of(result([bad(), bad(undefined, "at b"), bad()]))).toEqual([FILE]);
      expect(of(result([bad("\x1b[31mError: no element\x1b[39m"), bad(), bad()]))).toEqual([FILE]);
    });

    it("counts no skipped, pending or todo test", () => {
      const idle = ["skipped", "pending", "todo"].map((status) => ({ status, failureMessages: [] }));
      expect(of(result([bad(), bad(), bad(), ...idle]))).toEqual([FILE]);
      expect(of(result([bad(), bad(), ...idle]))).toEqual([]);
    });

    it("counts a file's results in both zones together", () => {
      const three = [bad(), bad(), bad()];
      expect(of(result(three), result(three))).toEqual([FILE]);
      expect(of(result([bad(), bad()]), result([bad()]))).toEqual([FILE]);
      expect(of(result(three), result([ok, ok, ok], { status: "passed" }))).toEqual([]);
      expect(of(result(three), result([bad("Error: other")]))).toEqual([]);
      expect(of(result(three), result([]))).toEqual([]);
    });

    it("leaves a file to its rerun when a test passed, messages differ, few ran or none is named", () => {
      expect(of(result([bad(), bad(), bad(), ok]))).toEqual([]);
      expect(of(result([bad(), bad(), bad("Error: other")]))).toEqual([]);
      expect(of(result([bad()]))).toEqual([]);
      expect(of(result([bad(), bad()]))).toEqual([]);
      expect(of(result([]))).toEqual([]);
      expect(of(result(undefined))).toEqual([]);
      const silent = { status: "failed", failureMessages: [] };
      expect(of(result([silent, silent, silent]))).toEqual([]);
    });

    it("leaves unit and integration files, and a broken report", () => {
      const three = [bad(), bad(), bad()];
      expect(of(result(three, { name: "/r/a.test.ts" }))).toEqual([]);
      expect(of(result(three, { name: "/r/a.int.test.ts" }))).toEqual([]);
      expect(wholeFailures("not json", "/r")).toEqual([]);
      expect(wholeFailures("{}", "/r")).toEqual([]);
    });
  });

  it("names a report's ten slowest files, slowest first, and none from a broken report", () => {
    const at = (name, secs, extra = {}) => ({
      name,
      status: "passed",
      startTime: 1e12,
      endTime: 1e12 + secs * 1000,
      ...extra,
    });
    const report = JSON.stringify({
      testResults: [
        at("/r/a.test.ts", 1.04),
        at("/r/b.test.ts", 30),
        at("/r/c.test.ts", 2, { status: "failed" }),
        { name: "/r/untimed.test.ts", status: "passed" },
        ...Array.from({ length: 10 }, (_, i) => at(`/r/n${i}.test.ts`, 0.5)),
      ],
    });
    const top = slowestFiles(report, "/r");
    expect(top).toHaveLength(10);
    expect(top.slice(0, 3)).toEqual([
      { name: "b.test.ts", seconds: 30 },
      { name: "c.test.ts", seconds: 2 },
      { name: "a.test.ts", seconds: 1 },
    ]);
    expect(top.map((f) => f.name)).not.toContain("untimed.test.ts");
    expect(slowestFiles("not json", "/r")).toEqual([]);
    expect(slowestFiles("{}", "/r")).toEqual([]);
  });

  it("names a mixed run's step from its files", () => {
    expect(stepOf(["a.test.ts", "b.int.test.ts"])).toBe("unit");
    expect(stepOf(["b.int.test.ts", "c.browser.test.tsx"])).toBe("integration");
    expect(stepOf(["c.browser.test.tsx"])).toBe("components");
  });
});

describe("the lint of a slice or quick check", () => {
  const LIB = "apps/web/app/lib.ts";
  const USER = "apps/web/app/user.ts";
  const write = (file, text) => {
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  const commit = (message) => {
    git("add", "-A", "apps", "eslint.config.js", "tsconfig.json");
    git("commit", "-q", "--no-gpg-sign", "-m", message);
  };
  const REAL = { STUB_GIT: REAL_GIT };
  beforeAll(() => {
    symlinkSync(join(HERE, "../../node_modules"), join(root, "node_modules"));
    write(
      "eslint.config.js",
      `import tseslint from "typescript-eslint";
export default tseslint.config({
  files: ["apps/**/*.ts"],
  languageOptions: { parser: tseslint.parser, parserOptions: { project: ["./tsconfig.json"], tsconfigRootDir: import.meta.dirname } },
  plugins: { "@typescript-eslint": tseslint.plugin },
  rules: { "@typescript-eslint/no-floating-promises": "error" },
});
`,
    );
    write(
      "tsconfig.json",
      JSON.stringify({ compilerOptions: { strict: true, target: "es2022", types: [] }, include: ["apps"] }),
    );
    write(LIB, "export const save = () => 1;\n");
    write(USER, `import { save } from "./lib";\nsave();\n`);
    write("apps/web/app/other.ts", "export const other = 1;\n");
    git("init", "-q");
    commit("base");
    git("tag", "base");
  });
  beforeEach(() => {
    git("reset", "-q", "--hard", "base");
  });
  afterAll(() => {
    for (const f of [".git", "apps", "node_modules", "eslint.config.js", "tsconfig.json"])
      rmSync(join(root, f), { recursive: true, force: true });
  });

  it("lints the diff's files and their importers, and no deleted file; a full check lints everything", () => {
    write(LIB, "export const save = () => 2;\n");
    rmSync(join(root, "apps/web/app/other.ts"));
    commit("change");
    for (const mode of ["slice", "quick"]) {
      const r = body([mode, "base"], "", REAL);
      expect(r.status).toBe(0);
      expect(lints(r)).toEqual([`exec eslint --no-warn-ignored ${LIB} ${USER}`]);
      expect(r.out).toMatch(/Linting the 1 file\(s\) the diff changes and the 1 that import/);
    }
    expect(lints(body(["full", "base"], "", REAL))).toEqual([ESLINT]);
  });

  it("lints everything, saying why, when the diff can't be listed, touches the config or the reader fails", () => {
    const unlisted = body(["slice", "base"], "", { STUB_DIFF: "!" });
    expect(lints(unlisted)).toEqual([ESLINT]);
    expect(unlisted.out).toMatch(/Linting every file: git couldn't list the diff/);

    const config = body(["slice", "base"], "", { STUB_DIFF: `${LIB},tsconfig.json` });
    expect(lints(config)).toEqual([ESLINT]);
    expect(config.out).toMatch(/Linting every file: the diff touches tsconfig\.json/);

    const reader = join(root, "scripts/project/lint-reach.mjs");
    writeFileSync(reader, "process.exit(1);\n");
    const failed = body(["slice", "base"], "", { STUB_DIFF: LIB });
    copyFileSync(join(HERE, "lint-reach.mjs"), reader);
    expect(lints(failed)).toEqual([ESLINT]);
    expect(failed.out).toMatch(/Linting every file: lint-reach\.mjs failed/);
  });

  it("fails at lint on an error in a changed file, and on one its new type causes in an importer", () => {
    const real = { ...REAL, STUB_ESLINT: join(HERE, "../../node_modules/eslint/bin/eslint.js") };
    write(LIB, "export const save = () => 1;\nPromise.resolve(1);\n");
    commit("own");
    const own = body(["slice", "base"], "", real);
    expect([own.status, own.step]).toEqual([1, "lint"]);
    expect(own.out).toMatch(/lib\.ts\s+2:1\s+error .*no-floating-promises/);

    write(LIB, "export const save = () => Promise.resolve(1);\n");
    commit("type");
    const importer = body(["slice", "base"], "", real);
    expect([importer.status, importer.step]).toEqual([1, "lint"]);
    expect(importer.out).toMatch(/user\.ts\s+2:1\s+error .*no-floating-promises/);
  }, 60_000);
});
