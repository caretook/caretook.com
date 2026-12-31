// check-body.sh, Caretook's check (risa.json's check hook): a failing step fails
// the check and stops it; a failed test file is rerun alone, and a pass there is a
// flake. It runs alone: a copy of it and its failure reader, in a throwaway folder
// with no .loops/ and no file of the tool's. A stub pnpm stands in for every tool.
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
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

const HERE = new URL(".", import.meta.url).pathname;
let root, bin, calls, state;

// The stub: log the arguments; fail when they contain $STUB_FAIL. A vitest run
// reads $STUB_TESTS, "<file>:<times it fails>" pairs: a listed file still failing
// goes in the JSON report and fails the run. $STUB_TIMES, "<file>:<seconds>"
// pairs, are the passing files a first run reports with their times, each in its
// project's run (integration for .int.test.ts, components for .browser.test.tsx).
// $STUB_RESULTS, a JSON object of files to their tests' results, adds those to a
// failed file's report (a string is the file's own message, with no test run); a
// failing .browser.test.tsx fails only in a components run.
// $STUB_CODE is a failed first run's exit code (default 1).
// $STUB_NY, comma-separated files, stands in for web:components:ny's include list.
// $STUB_RELATED, comma-separated files, are what an integration `--changed` listing names;
// with $STUB_PICKS, a JSON object of changed files to the test each picks, it names those of the
// files changed (the run's own vcsProvider says which, else $STUB_DIFF) instead.
// $STUB_RELATED_UNIT what a unit one names, $STUB_UNITS what a listing of every unit test
// does (none unless set, so the check can't pick and runs them all). $STUB_SCRIPT_UNITS: what a listing of
// project:unit alone names.
// $STUB_ALL, comma-separated files, are what a listing of every Node and browser test names.
// $STUB_INT_NOW what a listing of the integration project alone names, $STUB_INT_WAS the
// same with a --config (the config as it was at BASE).
const STUB = `
const fs = require("node:fs");
const args = process.argv.slice(2);
const line = args.filter((a) => !a.startsWith("--reporter=") && !a.startsWith("--outputFile.json=")).join(" ");
fs.appendFileSync(process.env.STUB_CALLS, line + "\\n");
if (process.env.STUB_FAIL && line.includes(process.env.STUB_FAIL)) process.exit(7);
// With $STUB_ESLINT, ESLint's own script, a lint runs for real.
if (process.env.STUB_ESLINT && args[1] === "eslint")
  process.exit(require("node:child_process").spawnSync(process.execPath, [process.env.STUB_ESLINT, ...args.slice(2)], { stdio: "inherit" }).status);
// A listing of web:components:ny names the files in $STUB_NY (its include list) that
// a filter matches, by substring as Vitest's do.
if (args.includes("list") && args.includes("web:components:ny"))
  for (const file of (process.env.STUB_NY || "").split(",").filter(Boolean))
    if (args.some((a) => file.includes(a))) console.log("[web:components:ny (chromium)] " + file);
const picks = JSON.parse(process.env.STUB_PICKS || "null");
if (picks && args.includes("list") && args.includes("--changed") && args.includes("integration")) {
  const provider = args.find((a) => a.startsWith("--experimental.vcsProvider="))?.split("=")[1];
  const ask = "const { default: p } = await import(process.argv[1]); console.log(p.findChangedFiles({ root: process.cwd(), changedSince: 'base' }).join());";
  const changed = provider
    ? require("node:child_process").execFileSync(process.execPath, ["--input-type=module", "-e", ask, provider], { encoding: "utf8" })
    : process.env.STUB_DIFF;
  for (const file of changed.trim().split(",")) if (picks[file]) console.log("[integration] " + picks[file]);
} else if (args.includes("list") && args.includes("--changed") && args.includes("integration"))
  for (const file of (process.env.STUB_RELATED || "").split(",").filter(Boolean)) console.log("[integration] " + file);
if (args.includes("list") && args.includes("--changed") && args.includes("data:unit"))
  for (const file of (process.env.STUB_RELATED_UNIT || "").split(",").filter(Boolean)) console.log("[web:unit] " + file);
if (args.includes("list") && !args.includes("--changed") && args.includes("data:unit"))
  for (const file of (process.env.STUB_UNITS || "").split(",").filter(Boolean)) console.log("[web:unit] " + file);
if (args.includes("list") && args.includes("project:unit") && !args.includes("data:unit"))
  for (const file of (process.env.STUB_SCRIPT_UNITS || "").split(",").filter(Boolean)) console.log("[project:unit] " + file);
if (args.includes("list") && args.includes("integration") && !args.includes("--changed"))
  for (const file of ((args.includes("--config") ? process.env.STUB_INT_WAS : process.env.STUB_INT_NOW) || "").split(",").filter(Boolean))
    console.log("[integration] " + file);
if (args.includes("list") && args.includes("!tooling:browser"))
  for (const file of (process.env.STUB_ALL || "").split(",").filter(Boolean)) console.log("[all] " + file);
const out = args.find((a) => a.startsWith("--outputFile.json="))?.split("=")[1];
if (!out) process.exit(0);
const unhandled =
  process.env.STUB_UNHANDLED === "components" ? args.includes("web:components") : !!process.env.STUB_UNHANDLED;
if (unhandled) console.log("Vitest caught 1 unhandled error during the test run");
if (process.env.STUB_TITLE) console.log(" \u2713 scripts/x.test.mjs > the check > " + process.env.STUB_TITLE + " 12ms");
const seen = process.env.STUB_CALLS + ".seen";
const counts = fs.existsSync(seen) ? JSON.parse(fs.readFileSync(seen, "utf8")) : {};
const rerun = args.includes("--no-file-parallelism");
const failed = [];
for (const pair of (process.env.STUB_TESTS || "").split(",").filter(Boolean)) {
  const [file, times] = pair.split(":");
  if (rerun && !args.includes(file)) continue;
  if (file.endsWith(".browser.test.tsx") && !args.includes("web:components")) continue;
  counts[file] = (counts[file] || 0) + 1;
  if (counts[file] <= Number(times)) failed.push(file);
}
fs.writeFileSync(seen, JSON.stringify(counts));
const tests = JSON.parse(process.env.STUB_RESULTS || "{}");
const results = failed.map((name) => ({
  name: process.cwd() + "/" + name,
  status: "failed",
  ...(typeof tests[name] === "string" ? { message: tests[name], assertionResults: [] } : { assertionResults: tests[name] }),
}));
const project = args.includes("integration") ? "int" : args.includes("web:components") ? "browser" : "unit";
for (const pair of rerun ? [] : (process.env.STUB_TIMES || "").split(",").filter(Boolean)) {
  const [file, secs] = pair.split(":");
  const kind = file.endsWith(".int.test.ts") ? "int" : file.endsWith(".browser.test.tsx") ? "browser" : "unit";
  if (kind === project && !failed.includes(file))
    results.push({ name: process.cwd() + "/" + file, status: "passed", startTime: 5000, endTime: 5000 + Number(secs) * 1000 });
}
fs.writeFileSync(out, JSON.stringify({ testResults: results }));
if (!rerun && args.some((a) => a.startsWith("--reporter=") && a.endsWith("/check-failed.mjs")))
  fs.writeFileSync(process.env.CARETOOK_CHECK_MESSAGES, JSON.stringify({ testResults: results }));
process.exit(failed.length || unhandled ? (rerun ? 1 : Number(process.env.STUB_CODE || 1)) : 0);
`;

// What pnpm runs first: a call that isn't Vitest's only logs its line, with no Node to start (most calls, some 1,000 in all).
const PNPM = `#!/usr/bin/env bash
if [[ "$*" != *vitest* && -z $STUB_ESLINT ]]; then
  printf '%s\\n' "$*" >>"$STUB_CALLS" || exit 1
  [[ -n $STUB_FAIL && "$*" == *"$STUB_FAIL"* ]] && exit 7
  exit 0
fi
exec node "\${BASH_SOURCE[0]%/*}/pnpm-stub.cjs" "$@"
`;

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "check-body-")));
  bin = join(root, "bin");
  calls = join(root, "calls");
  state = join(root, "state");
  mkdirSync(bin);
  writeFileSync(join(bin, "pnpm"), PNPM);
  writeFileSync(join(bin, "pnpm-stub.cjs"), STUB);
  chmodSync(join(bin, "pnpm"), 0o755);
  // The stub git: `git diff` lists $STUB_DIFF's comma-separated paths, or fails when it is "!";
  // with $STUB_GIT set it runs that git instead.
  writeFileSync(
    join(bin, "git"),
    `#!/usr/bin/env bash\n[[ -n $STUB_GIT ]] && exec "$STUB_GIT" "$@"\n[[ $STUB_DIFF == "!" ]] && exit 128\nprintf '%s\\n' "$STUB_DIFF" | tr , '\\n'\n`,
  );
  chmodSync(join(bin, "git"), 0o755);
  // The check-areas lint a slice or quick check runs with node: an empty script here.
  mkdirSync(join(root, "scripts/project"), { recursive: true });
  writeFileSync(join(root, "scripts/project/check-areas.mjs"), "");
  for (const f of [
    "check-body.sh",
    "bundle-path.sh",
    "check-failed.mjs",
    "check-companions.mjs",
    "catalog-reach.mjs",
    "index-reach.mjs",
    "lint-reach.mjs",
    "same-code.mjs",
    "changed-files.mjs",
    "int-bound.mjs",
    "unit-pick.mjs",
    "rerun-triggers.mjs",
    "package-diff.mjs",
  ])
    copyFileSync(join(HERE, f), join(root, "scripts/project", f));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const body = (args, fail = "", extra = {}, cwd = root) => {
  writeFileSync(calls, "");
  rmSync(`${calls}.seen`, { force: true });
  rmSync(state, { recursive: true, force: true });
  mkdirSync(state);
  const r = spawnSync("bash", [join(root, "scripts/project/check-body.sh"), ...args], {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      // A hook's GIT_DIR would name the real repository, so its flake log; CI keeps none.
      GIT_DIR: undefined,
      GIT_COMMON_DIR: undefined,
      CI: "",
      PATH: `${bin}:${process.env.PATH}`,
      STUB_CALLS: calls,
      STUB_FAIL: fail,
      STUB_TESTS: "",
      STUB_TIMES: "",
      STUB_UNHANDLED: "",
      STUB_TITLE: "",
      STUB_NY: "",
      STUB_RELATED: "",
      STUB_PICKS: "",
      STUB_RELATED_UNIT: "",
      STUB_UNITS: "",
      STUB_SCRIPT_UNITS: "",
      STUB_ALL: "",
      STUB_INT_NOW: "",
      STUB_INT_WAS: "",
      STUB_RESULTS: "",
      STUB_CODE: "",
      STUB_DIFF: "ops/x.sh",
      STUB_GIT: "",
      STUB_ESLINT: "",
      RISA_CHECK_STATE: state,
      RISA_CHECK_COUNTS: "",
      ...extra,
    },
  });
  const read = (name) =>
    existsSync(join(state, name))
      ? readFileSync(join(state, name), "utf8").trim().split("\n").filter(Boolean)
      : [];
  return {
    status: r.status,
    out: r.stdout,
    err: r.stderr,
    ran: readFileSync(calls, "utf8").trimEnd().split("\n").filter(Boolean),
    step: read("step")[0],
    failed: read("failed"),
    flaky: read("flaky"),
    times: read("times"),
    slowest: read("slowest"),
  };
};

const TSC = "--filter ./apps/* --filter ./packages/* --no-bail --no-sort --no-reporter-hide-prefix exec tsc";
const ESLINT = "exec eslint .";
const PRETTIER = "exec prettier --write --list-different --cache .";
const UNIT =
  "exec vitest run --project data:unit --project web:unit --project notifications:unit --project ui:unit --project server:unit --project project:unit";
const ALL = "exec vitest run --project !tooling:browser --project !project:tooling --project !scan:sweep";
// A failed test's result, as Vitest's JSON report has it.
const failedTest = (message) => ({ status: "failed", failureMessages: [message] });
const REAL_GIT = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
/** The real git, in the throwaway folder. */
const git = (...args) => {
  const r = spawnSync(
    REAL_GIT,
    ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "core.hooksPath=/dev/null", ...args],
    { cwd: root, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" } },
  );
  expect(r.status, r.stderr).toBe(0);
};
const runs = (r) => r.ran.filter((c) => !c.startsWith("exec vitest list"));
const lints = (r) => runs(r).filter((c) => c.startsWith("exec eslint"));
// The three static tools run side by side, so their order is free. A diff with no file to
// lint runs no ESLint.
const afterStatic = (r) => {
  const ran = runs(r);
  const end = 3 + lints(r).length;
  expect(ran[0]).toBe("typegen");
  expect(lints(r).length).toBeLessThanOrEqual(1);
  expect(ran.slice(1, end).sort()).toEqual([TSC, PRETTIER, ...lints(r)].sort());
  return ran.slice(end);
};

describe("check-body.sh", () => {
  it("runs alone, with no .loops/ and no file of the tool's beside it", () => {
    expect(existsSync(join(root, ".loops"))).toBe(false);
    expect(readdirSync(join(root, "scripts"))).toEqual(["project"]);
    const r = body(["slice", "base0123456789"]);
    expect(r.status).toBe(0);
    expect(r.out).toMatch(/^Slice check against base012: typecheck, lint, format, every unit test/);
  });

  it("runs one typegen", () => {
    const r = body(["slice", "base"]);
    expect(r.ran.filter((c) => c === "typegen")).toHaveLength(1);
  });

  it("fails at a failing static step, names it and runs no test", () => {
    for (const [tool, step] of [
      ["exec tsc", "typecheck"],
      ["exec eslint", "lint"],
      ["exec prettier", "format"],
    ]) {
      const r = body(["quick", "base"], tool, { STUB_DIFF: "eslint.config.js" });
      expect(r.status).toBe(7);
      expect(r.step).toBe(step);
      expect(afterStatic(r)).toEqual([]);
    }
  });

  it("the typecheck asks for every package, whichever fails, and names each (B-1335)", () => {
    const tsc = body(["slice", "base"]).ran.filter((c) => c.endsWith("exec tsc"));
    expect(tsc).toEqual([TSC]);
    for (const flag of [
      "--filter ./apps/*",
      "--filter ./packages/*",
      "--no-bail",
      "--no-sort",
      "--no-reporter-hide-prefix",
    ])
      expect(tsc[0]).toContain(flag);
    const pkg = JSON.parse(readFileSync(join(HERE, "../../package.json"), "utf8"));
    expect(pkg.scripts.typecheck).toBe("pnpm -r --no-bail --no-sort typecheck");
  });

  it("fails at a failing typegen and runs nothing after it", () => {
    const r = body(["full", "base"], "typegen");
    expect(r.status).toBe(7);
    expect(r.step).toBe("typecheck");
    expect(r.ran).toEqual(["typegen"]);
  });

  it("passes a full check when every command passes, and runs no tooling test (the tool runs those)", () => {
    const r = body(["full", "base"]);
    expect(r.status).toBe(0);
    expect(afterStatic(r)).toEqual([ALL, "docs:budget", "build:budget"]);
    expect(lints(r)).toEqual([ESLINT]);
  });

  it("a full check runs what pnpm check runs", () => {
    const pkg = JSON.parse(readFileSync(join(HERE, "../../package.json"), "utf8"));
    expect(pkg.scripts.check).toBe(
      "pnpm format:fix && pnpm lint && pnpm typecheck && pnpm test && pnpm docs:budget",
    );
    expect(pkg.scripts.test).toBe(
      "vitest run --project '!tooling:browser' --project '!project:tooling' --project '!scan:sweep'",
    );
  });

  it("fails a full check at a failing test and names the step", () => {
    const r = body(["full", "base"], "", { STUB_TESTS: "scripts/loops/x.test.mjs:9" });
    expect(r.status).not.toBe(0);
    expect(r.step).toBe("unit");
  });

  it("a slice check that can't list the unit tests runs every one, and only the diff's own test files that still exist", () => {
    writeFileSync(join(root, "a.int.test.ts"), "");
    writeFileSync(join(root, "b.browser.test.tsx"), "");
    const r = body(["slice", "base", "a.int.test.ts", "b.browser.test.tsx", "gone.int.test.ts"]);
    expect(r.status).toBe(0);
    expect(afterStatic(r)).toEqual([
      UNIT,
      "exec vitest run --project integration a.int.test.ts",
      "exec vitest run --project web:components --project ui:components b.browser.test.tsx",
      "docs:budget",
    ]);
  });

  it("a slice check runs its own component files that web:components:ny includes in both zones (B-757)", () => {
    const today = "apps/web/app/routes/app/groups/timeline/todayCard.browser.test.tsx";
    mkdirSync(join(root, "apps/web/app/routes/app/groups/timeline"), { recursive: true });
    writeFileSync(join(root, today), "");
    writeFileSync(join(root, "b.browser.test.tsx"), "");
    const ny = { STUB_NY: today };
    const both = body(["slice", "base", today, "b.browser.test.tsx"], "", ny);
    expect(both.status).toBe(0);
    expect(both.ran).toContain(
      `exec vitest list --filesOnly --project web:components:ny ${today} b.browser.test.tsx`,
    );
    expect(afterStatic(both)).toEqual([
      UNIT,
      `exec vitest run --project web:components --project ui:components --project web:components:ny ${today} b.browser.test.tsx`,
      "docs:budget",
    ]);
    const la = body(["slice", "base", "b.browser.test.tsx"], "", ny);
    expect(la.status).toBe(0);
    expect(afterStatic(la)).toEqual([
      UNIT,
      "exec vitest run --project web:components --project ui:components b.browser.test.tsx",
      "docs:budget",
    ]);
  });

  it("an own file whose name only a longer included path contains runs in one zone", () => {
    writeFileSync(join(root, "b.browser.test.tsx"), "");
    const r = body(["slice", "base", "b.browser.test.tsx"], "", { STUB_NY: "xb.browser.test.tsx" });
    expect(afterStatic(r)).toContain(
      "exec vitest run --project web:components --project ui:components b.browser.test.tsx",
    );
  });

  it("a slice check adds the tests check-companions.mjs names for the diff, once (B-1805)", () => {
    const readTools = "packages/api/src/connectors/readTools.int.test.ts";
    mkdirSync(join(root, "packages/api/src/connectors"), { recursive: true });
    writeFileSync(join(root, readTools), "");
    try {
      const diff = { STUB_DIFF: "packages/api/src/connectors/tools/index.ts" };
      for (const own of [[], [readTools]])
        expect(afterStatic(body(["slice", "base", ...own], "", diff))).toEqual([
          UNIT,
          `exec vitest run --project integration ${readTools}`,
          "docs:budget",
          "build:budget",
        ]);
      expect(afterStatic(body(["slice", "base"]))).toEqual([UNIT, "docs:budget"]);
      // A diff git can't list runs every integration test, companions among them.
      const unlisted = body(["slice", "base"], "", { STUB_DIFF: "!" });
      expect(unlisted.status).toBe(0);
      expect(afterStatic(unlisted)).toContain("exec vitest run --project integration");
    } finally {
      rmSync(join(root, "packages"), { recursive: true, force: true });
    }
  });

  it("a slice check runs the integration tests related to the diff with its own and companion files, each once in one run (B-1813)", () => {
    const readTools = "packages/api/src/connectors/readTools.int.test.ts";
    const related = "packages/data/src/conditionChange.int.test.ts";
    mkdirSync(join(root, "packages/api/src/connectors"), { recursive: true });
    writeFileSync(join(root, readTools), "");
    writeFileSync(join(root, "a.int.test.ts"), "");
    const counts = join(root, "counts");
    try {
      const r = body(["slice", "base", "a.int.test.ts"], "", {
        STUB_DIFF: "packages/api/src/connectors/tools/index.ts,packages/data/src/conditions.ts",
        STUB_RELATED: `a.int.test.ts,${readTools},${related}`,
        RISA_CHECK_COUNTS: counts,
      });
      expect(r.status).toBe(0);
      expect(r.ran).toContain("exec vitest list --filesOnly --project integration --changed base");
      expect(afterStatic(r)).toEqual([
        UNIT,
        `exec vitest run --project integration a.int.test.ts ${readTools} ${related}`,
        "docs:budget",
        "build:budget",
      ]);
      expect(readFileSync(counts, "utf8").split(" ")[0]).toBe("3");
      expect(r.out).toMatch(/slice check: 3 of .*related/);
    } finally {
      rmSync(join(root, "packages"), { recursive: true, force: true });
      rmSync(counts, { force: true });
    }
  });

  it("a slice check whose related tests can't be listed runs every integration test and says so", () => {
    writeFileSync(join(root, "a.int.test.ts"), "");
    for (const [fail, extra] of [
      ["", { STUB_DIFF: "!" }],
      ["--changed", {}],
    ]) {
      const r = body(["slice", "base", "a.int.test.ts"], fail, extra);
      expect(r.status).toBe(0);
      expect(afterStatic(r)).toContain("exec vitest run --project integration");
      expect(r.out).toMatch(/every integration test/);
    }
  });

  it("a slice check with no test files of its own runs only the unit tests", () => {
    const r = body(["slice", "base"]);
    expect(r.status).toBe(0);
    expect(afterStatic(r)).toEqual([UNIT, "docs:budget"]);
  });

  it("a quick check adds the integration tests related to the diff, and no other component test", () => {
    const r = body(["quick", "base", "a.int.test.ts", "b.browser.test.tsx"]);
    expect(r.status).toBe(0);
    expect(afterStatic(r)).toEqual([
      UNIT,
      "exec vitest run --changed base --passWithNoTests --project integration",
      "exec vitest run --project web:components --project ui:components b.browser.test.tsx",
      "docs:budget",
    ]);
  });

  it("a quick check whose related tests can't be listed runs every integration test and says so", () => {
    writeFileSync(join(root, "a.int.test.ts"), "");
    const r = body(["quick", "base", "a.int.test.ts"], "--changed");
    expect(r.status).toBe(0);
    expect(afterStatic(r)).toContain("exec vitest run --project integration");
    expect(afterStatic(r).join("\n")).not.toMatch(/--changed/);
    expect(r.err).toMatch(/Can't list the integration tests related to the diff against base: running every/);
    expect(r.out).toMatch(/the diff couldn't be listed/);
  });

  it("a quick check adds the companions its --changed run doesn't reach, after it (B-1820)", () => {
    const limits = "packages/api/src/callLimits.int.test.ts";
    const shape = "apps/web/test/fixtureShape.browser.test.tsx";
    mkdirSync(join(root, "packages/api/src"), { recursive: true });
    mkdirSync(join(root, "apps/web/test"), { recursive: true });
    writeFileSync(join(root, limits), "");
    writeFileSync(join(root, shape), "");
    writeFileSync(join(root, "a.int.test.ts"), "");
    const counts = join(root, "counts");
    const diff = "packages/api/src/router.ts,apps/web/app/lib/sync/schema.ts,a.int.test.ts";
    try {
      const r = body(["quick", "base", "a.int.test.ts"], "", {
        STUB_DIFF: diff,
        STUB_RELATED: "a.int.test.ts",
        RISA_CHECK_COUNTS: counts,
      });
      expect(r.status).toBe(0);
      expect(afterStatic(r)).toEqual([
        UNIT,
        "exec vitest run --changed base --passWithNoTests --project integration",
        `exec vitest run --project integration ${limits}`,
        `exec vitest run --project web:components --project ui:components ${shape}`,
        "docs:budget",
        "build:budget",
      ]);
      expect(readFileSync(counts, "utf8").split(" ")[0]).toBe("3");
      expect(r.out).toMatch(/quick check: 3 of .*companion/);
      // A companion the --changed run already reaches runs there only.
      const reached = body(["quick", "base"], "", {
        STUB_DIFF: diff,
        STUB_RELATED: `a.int.test.ts,${limits}`,
      });
      expect(afterStatic(reached)).not.toContain(`exec vitest run --project integration ${limits}`);
    } finally {
      rmSync(join(root, "packages"), { recursive: true, force: true });
      rmSync(join(root, "apps"), { recursive: true, force: true });
      rmSync(counts, { force: true });
    }
  });

  describe("a diff that is only Markdown (B-2033)", () => {
    it("a slice or quick check runs Prettier on its files, the Markdown guards, the lint and the docs budget, no more", () => {
      mkdirSync(join(root, "ops"), { recursive: true });
      writeFileSync(join(root, "ops/drill.md"), "");
      try {
        for (const mode of ["slice", "quick"]) {
          const r = body([mode, "base"], "", { STUB_DIFF: "ops/drill.md,ops/gone.md" });
          expect(r.status).toBe(0);
          expect(r.ran).toEqual([
            "exec prettier --write --list-different ops/drill.md",
            "exec vitest run --project project:unit scripts/build/planRefs.test.mjs",
            "docs:budget",
          ]);
          expect(r.out.split("\n")[0]).toMatch(/only Markdown/);
        }
        const failed = body(["slice", "base"], "exec prettier", { STUB_DIFF: "ops/drill.md" });
        expect(failed.status).toBe(7);
        expect(failed.step).toBe("format");
      } finally {
        rmSync(join(root, "ops"), { recursive: true, force: true });
      }
    });

    it("Markdown beside any other file, or a full check, runs the whole check", () => {
      const mixed = body(["slice", "base"], "", { STUB_DIFF: "ops/drill.md,ops/drill.sh" });
      expect(afterStatic(mixed)).toEqual([UNIT, "docs:budget"]);
      expect(afterStatic(body(["full", "base"], "", { STUB_DIFF: "ops/drill.md" }))).toEqual([
        ALL,
        "docs:budget",
        "build:budget",
      ]);
    });
  });

  it("a slice or quick check whose diff is only scripts/ runs project:unit's tests and the unit tests importing a change, never every unit test (B-2053)", () => {
    // The screenshot generator's change: it imports app modules, which makes no app test related.
    const diff = {
      STUB_DIFF:
        "scripts/browser-checks/marketing-screenshots.mjs,scripts/project/screenshots-upload.mjs,scripts/project/screenshots-upload.test.mjs,docs/x.md",
      STUB_SCRIPT_UNITS: "scripts/ci/lists.test.mjs,scripts/build/pins.test.mjs",
      STUB_RELATED_UNIT: "apps/web/app/routes.test.ts,scripts/ci/lists.test.mjs",
    };
    const narrowed = `${UNIT} apps/web/app/routes.test.ts scripts/build/pins.test.mjs scripts/ci/lists.test.mjs`;
    const counts = join(root, "counts");
    try {
      for (const mode of ["slice", "quick"]) {
        const r = body([mode, "base"], "", { ...diff, RISA_CHECK_COUNTS: counts });
        expect(r.status).toBe(0);
        expect(r.ran).toContain(
          "exec vitest list --filesOnly " + UNIT.slice("exec vitest run ".length) + " --changed base",
        );
        expect(afterStatic(r)[0]).toBe(narrowed);
        expect(afterStatic(r)).not.toContain(UNIT);
        expect(readFileSync(counts, "utf8").split(" ")[0]).toBe("3");
        expect(r.out.split("\n")[0]).toMatch(/only scripts\//);
      }
      // An app file beside the scripts keeps every unit test.
      const app = body(["slice", "base"], "", { ...diff, STUB_DIFF: `${diff.STUB_DIFF},apps/web/app/x.ts` });
      expect(afterStatic(app)[0]).toBe(UNIT);
      // A listing that fails runs every unit test and says so.
      const unlisted = body(["quick", "base"], "--changed", diff);
      expect(unlisted.status).toBe(0);
      expect(afterStatic(unlisted)[0]).toBe(UNIT);
      expect(unlisted.err).toMatch(/Every unit test: Vitest couldn't list/);
    } finally {
      rmSync(counts, { force: true });
    }
  });

  it("a check whose related integration tests are half of them or more says so, naming the changed modules (B-2042)", () => {
    const ALL_FILES = "a.int.test.ts,b.int.test.ts,c.int.test.ts,d.int.test.ts,x.test.ts";
    const diff = "packages/data/src/models/index.ts,packages/data/src/models/x.int.test.ts,docs/x.md";
    for (const mode of ["slice", "quick"]) {
      const wide = body([mode, "base"], "", {
        STUB_DIFF: diff,
        STUB_RELATED: "a.int.test.ts,b.int.test.ts",
        STUB_ALL: ALL_FILES,
      });
      expect(wide.status).toBe(0);
      // Which changed modules it names: "check-body.sh names the cause of a long integration step".
      expect(wide.out).toMatch(/reaches 2 of the 4 integration tests through what it changes/);
      const narrow = body([mode, "base"], "", {
        STUB_DIFF: diff,
        STUB_RELATED: "a.int.test.ts",
        STUB_ALL: ALL_FILES,
      });
      expect(narrow.out).not.toMatch(/integration tests through what it changes/);
    }
  });

  describe("a diff whose only package changes are i18n catalogs (B-1834)", () => {
    const CATALOG = "packages/data/src/i18n/en/profilePages.ts";
    const kept = "packages/data/src/services/profile.int.test.ts";
    // The module graph's verdict, faked: $STUB_REACH is what it prints for the listing.
    const fake = () =>
      writeFileSync(
        join(root, "scripts/project/catalog-reach.mjs"),
        `if (process.argv[2] === "--probe") process.exit(0);\nconsole.log(process.env.STUB_REACH);\n`,
      );
    const real = () =>
      copyFileSync(join(HERE, "catalog-reach.mjs"), join(root, "scripts/project/catalog-reach.mjs"));

    it("a quick check runs only the related integration tests the catalogs reach, and its opening line says how many", () => {
      fake();
      try {
        const r = body(["quick", "base"], "", {
          STUB_DIFF: `${CATALOG},docs/x.md`,
          STUB_RELATED: `${kept},packages/api/src/auth.int.test.ts,packages/api/src/todos.int.test.ts`,
          STUB_REACH: `narrowed 1 3\n${kept}`,
        });
        expect(r.status).toBe(0);
        expect(r.ran).toContain("exec vitest list --filesOnly --project integration --changed base");
        expect(afterStatic(r)).toEqual([
          UNIT,
          `exec vitest run --project integration ${kept}`,
          "docs:budget",
          "build:budget",
        ]);
        expect(r.out.split("\n")[0]).toMatch(
          /of the 3 integration tests related to the diff the 1 .*narrowed/,
        );
      } finally {
        real();
      }
    });

    it("a slice check runs the kept tests with its own files, in one run", () => {
      fake();
      writeFileSync(join(root, "a.int.test.ts"), "");
      try {
        const r = body(["slice", "base", "a.int.test.ts"], "", {
          STUB_DIFF: `${CATALOG},a.int.test.ts`,
          STUB_RELATED: `${kept},packages/api/src/auth.int.test.ts`,
          STUB_REACH: `narrowed 1 2\n${kept}`,
        });
        expect(r.status).toBe(0);
        expect(afterStatic(r)).toContain(`exec vitest run --project integration a.int.test.ts ${kept}`);
        expect(r.out.split("\n")[0]).toMatch(/narrowed/);
      } finally {
        real();
      }
    });

    it("a check the module graph can't be sure of runs today's selection and says why", () => {
      fake();
      try {
        const r = body(["quick", "base"], "", {
          STUB_DIFF: CATALOG,
          STUB_RELATED: kept,
          STUB_REACH: "whole the module graph can't be sure: a require() import in x.ts",
        });
        expect(r.status).toBe(0);
        expect(afterStatic(r)).toContain(
          "exec vitest run --changed base --passWithNoTests --project integration",
        );
        expect(r.out.split("\n")[0]).not.toMatch(/narrowed/);
        expect(r.err).toMatch(/Not narrowed .*a require\(\) import in x\.ts/);
      } finally {
        real();
      }
    });
  });
});

describe("check-body.sh takes the help site's .mdx pages as Markdown (B-2181)", () => {
  const PAGE = "apps/docs/src/content/docs/start/welcome.mdx";
  const GUARD = "scripts/build/planRefs.test.mjs";
  const HELP_TESTS =
    "apps/docs/src/lib/links.test.mjs apps/web/app/lib/app-shell/helpPages.test.ts apps/web/app/lib/app-shell/helpWords.test.ts";
  beforeAll(() => {
    mkdirSync(join(root, "apps/docs/src/content/docs/start"), { recursive: true });
    writeFileSync(join(root, PAGE), "");
  });
  afterAll(() => rmSync(join(root, "apps"), { recursive: true, force: true }));

  it("a diff of apps/docs pages, Markdown beside them or not, runs Prettier on them, the guards, the tests that read the pages, the lint and the docs budget (B-2877)", () => {
    for (const mode of ["slice", "quick"]) {
      const r = body([mode, "base"], "", {
        STUB_DIFF: `${PAGE},apps/docs/src/content/docs/start/gone.mdx,docs/x.md`,
      });
      expect(r.status).toBe(0);
      expect(r.ran).toEqual([
        `exec prettier --write --list-different ${PAGE}`,
        `exec vitest run --project project:unit --project server:unit --project web:unit ${GUARD} ${HELP_TESTS}`,
        "docs:budget",
      ]);
    }
  });

  it("a deleted page alone runs the tests that read the pages; a diff of .md files alone doesn't", () => {
    const gone = body(["slice", "base"], "", { STUB_DIFF: "apps/docs/src/content/docs/start/gone.mdx" });
    expect(gone.ran.join("\n")).toContain(HELP_TESTS);
    const prose = body(["slice", "base"], "", { STUB_DIFF: "docs/x.md" });
    expect(prose.ran).toContain(`exec vitest run --project project:unit ${GUARD}`);
  });

  it("an .mdx page beside code, or an .mdx outside apps/docs, runs the whole check", () => {
    expect(afterStatic(body(["slice", "base"], "", { STUB_DIFF: `${PAGE},ops/x.ts` }))).toEqual([
      UNIT,
      "docs:budget",
    ]);
    expect(afterStatic(body(["slice", "base"], "", { STUB_DIFF: "ops/page.mdx" }))).toEqual([
      UNIT,
      "docs:budget",
    ]);
  });
});

describe("check-body.sh picks no test for a package file whose comments alone changed (B-2115)", () => {
  const TABLE = "packages/data/src/db/schema/notes/note.ts";
  const RULES = "packages/data/src/domain/rules.ts";
  const APP = "apps/server/cron.ts";
  const EXPORT = "packages/data/src/services/accountExport.int.test.ts";
  const PICKS = {
    STUB_GIT: REAL_GIT,
    STUB_PICKS: JSON.stringify({
      [TABLE]: "table.int.test.ts",
      [RULES]: "rules.int.test.ts",
      [APP]: "app.int.test.ts",
    }),
  };
  const write = (file, text) => {
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  const commit = (message) => {
    git("add", "packages", "apps");
    git("commit", "-q", "--no-gpg-sign", "-m", message);
  };
  const integration = (r) => runs(r).filter((c) => c.includes("--project integration"));
  beforeEach(() => {
    mkdirSync(join(root, "node_modules"));
    symlinkSync(join(HERE, "../../node_modules/typescript"), join(root, "node_modules/typescript"));
    for (const file of [TABLE, RULES, APP]) write(file, "// One.\nexport const A = 1;\n");
    write(EXPORT, "");
    git("init", "-q");
    commit("base");
    git("tag", "base");
  });
  afterEach(() => {
    for (const f of [".git", "apps", "packages", "node_modules"])
      rmSync(join(root, f), { recursive: true, force: true });
  });

  it("a comment-only diff runs no related test, nor the companions its path would add", () => {
    write(TABLE, "// Two.\nexport const A = 1;\n");
    commit("comment");
    for (const mode of ["slice", "quick"]) {
      const r = body([mode, "base"], "", PICKS);
      expect(r.status).toBe(0);
      expect(integration(r)).toEqual([]);
      expect(r.out.split("\n")[0]).toMatch(/the 0 integration tests .*1 file\(s\) under packages\//);
    }
  });

  it("a comment beside a code change runs the tests that change picks, and an app file's", () => {
    write(TABLE, "// Two.\nexport const A = 1;\n");
    write(RULES, "// One.\nexport const A = 2;\n");
    write(APP, "// Two.\nexport const A = 1;\n");
    commit("both");
    for (const mode of ["slice", "quick"])
      // The fixture has no vitest.config.ts, so the module graph can't be sure: all the tests picked run.
      expect(integration(body([mode, "base"], "", PICKS))).toEqual([
        "exec vitest run --project integration app.int.test.ts rules.int.test.ts",
      ]);
  });

  it("a directive comment is code", () => {
    write(TABLE, "// One.\n// @ts-expect-error\nexport const A = 1;\n");
    commit("directive");
    const r = body(["slice", "base"], "", { ...PICKS, STUB_DIFF: TABLE });
    expect(integration(r)).toEqual([`exec vitest run --project integration ${EXPORT} table.int.test.ts`]);
  });
});

describe("check-body.sh narrows a package change to the tests that use it (B-2115)", () => {
  const RULES = "packages/data/src/domain/rules.ts";
  const reader = () => join(root, "scripts/project/index-reach.mjs");
  // The reader's verdict, faked; it passes on the tests Vitest names for the files it leaves.
  beforeEach(() =>
    writeFileSync(
      reader(),
      `import { readFileSync } from "node:fs";
const [mode, , rest] = process.argv.slice(2);
if (mode === "--rest") console.log("apps/server/cron.ts");
else if (mode !== "--probe") console.log(process.env.STUB_REACH + readFileSync(rest, "utf8"));
`,
    ),
  );
  afterEach(() => copyFileSync(join(HERE, "index-reach.mjs"), reader()));

  it("runs the kept tests alone, and its opening line says how many", () => {
    for (const mode of ["slice", "quick"]) {
      const r = body([mode, "base"], "", {
        STUB_DIFF: `${RULES},apps/server/cron.ts`,
        STUB_RELATED: "app.int.test.ts",
        STUB_REACH: "narrowed 2 211\nrules.int.test.ts\n",
      });
      expect(r.status).toBe(0);
      expect(runs(r).filter((c) => c.includes("--project integration"))).toEqual([
        `exec vitest run --project integration rules.int.test.ts app.int.test.ts`,
      ]);
      expect(r.out.split("\n")[0]).toMatch(
        /of the 211 integration tests related to the diff the 2 .*narrowed/,
      );
    }
  });

  it("runs today's selection and says why when the graph can't be sure", () => {
    const r = body(["quick", "base"], "", {
      STUB_DIFF: RULES,
      STUB_REACH: "whole the module graph can't be sure: a require() import in x.ts",
    });
    expect(r.status).toBe(0);
    expect(afterStatic(r)).toContain(
      "exec vitest run --changed base --passWithNoTests --project integration",
    );
    expect(r.err).toMatch(/Not narrowed .*a require\(\) import in x\.ts/);
  });
});

describe("check-body.sh bounds the related integration tests, nearest the change first (B-2317)", () => {
  const LIB = "apps/web/app/lib";
  const DIFF = `${LIB}/rules.ts,${LIB}/x.int.test.ts`;
  const RELATED = [
    "apps/server/a.int.test.ts",
    `${LIB}/rules.int.test.ts`,
    `${LIB}/x.int.test.ts`,
    "apps/server/b.int.test.ts",
  ].join();
  const integration = (r) => runs(r).filter((c) => c.includes("--project integration"));

  it("a quick check past the bound runs the changed test and the nearest by name, and names the rest", () => {
    const r = body(["quick", "base"], "", {
      STUB_DIFF: DIFF,
      STUB_RELATED: RELATED,
      CARETOOK_CHECK_INT_BOUND: "2",
    });
    expect(r.status).toBe(0);
    expect(integration(r)).toEqual([
      `exec vitest run --project integration ${LIB}/x.int.test.ts ${LIB}/rules.int.test.ts`,
    ]);
    expect(r.out).toMatch(/relates 4 integration tests, past the bound of 2 .*runs 2 of them/);
    expect(r.out).toMatch(
      /leaves these 2 to the landing's CI tier:\n {2}apps\/server\/a\.int\.test\.ts\n {2}apps\/server\/b\.int\.test\.ts\n/,
    );
  });

  it("a slice check past the bound runs the kept ones with its own files, in one run", () => {
    const r = body(["slice", "base"], "", {
      STUB_DIFF: DIFF,
      STUB_RELATED: RELATED,
      CARETOOK_CHECK_INT_BOUND: "2",
    });
    expect(r.status).toBe(0);
    expect(integration(r)).toEqual([
      `exec vitest run --project integration ${LIB}/x.int.test.ts ${LIB}/rules.int.test.ts`,
    ]);
    expect(r.out).toMatch(/leaves these 2/);
  });

  it("never drops a changed test file, even past a bound of 0", () => {
    const r = body(["quick", "base"], "", {
      STUB_DIFF: DIFF,
      STUB_RELATED: RELATED,
      CARETOOK_CHECK_INT_BOUND: "0",
    });
    expect(integration(r)).toEqual([`exec vitest run --project integration ${LIB}/x.int.test.ts`]);
    expect(r.out).toMatch(/leaves these 3/);
  });

  it("within the bound, the check runs as it did and says nothing of it", () => {
    const r = body(["quick", "base"], "", { STUB_DIFF: DIFF, STUB_RELATED: RELATED });
    expect(integration(r)).toEqual([
      "exec vitest run --changed base --passWithNoTests --project integration",
    ]);
    expect(r.out).not.toMatch(/past the bound/);
  });
});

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

describe("check-body.sh runs the unit tests near the diff", () => {
  const LIB = "near/lib";
  const READER = "near/guard.test.ts";
  const UNITS = [
    `${LIB}/rules.test.ts`,
    `${LIB}/x.test.ts`,
    `${LIB}/far.test.ts`,
    "near/other.test.ts",
    READER,
  ];
  const env = {
    STUB_DIFF: `${LIB}/rules.ts,${LIB}/x.test.ts`,
    STUB_UNITS: UNITS.join(),
    STUB_RELATED_UNIT: [`${LIB}/far.test.ts`, `${LIB}/rules.test.ts`].join(),
  };
  beforeAll(() => {
    mkdirSync(join(root, LIB), { recursive: true });
    for (const f of UNITS) writeFileSync(join(root, f), "");
    writeFileSync(join(root, READER), 'import { readFileSync } from "node:fs";\n');
  });
  afterAll(() => rmSync(join(root, "near"), { recursive: true, force: true }));
  const unit = (r) => afterStatic(r)[0];

  it("runs the diff's own, the related and the reading ones, and counts them", () => {
    const counts = join(root, "counts");
    for (const mode of ["slice", "quick"]) {
      const r = body([mode, "base"], "", { ...env, RISA_CHECK_COUNTS: counts });
      expect(r.status).toBe(0);
      expect(unit(r)).toBe(
        `${UNIT} ${[READER, `${LIB}/far.test.ts`, `${LIB}/rules.test.ts`, `${LIB}/x.test.ts`].join(" ")}`,
      );
      expect(readFileSync(counts, "utf8").split(" ")[0]).toBe("4");
      expect(r.out.split("\n")[0]).toContain("the 4 unit tests near the diff or that read files");
    }
    rmSync(counts, { force: true });
  });

  it("past the bound keeps the own and reading ones and the nearest, and counts the rest", () => {
    const r = body(["slice", "base"], "", { ...env, CARETOOK_CHECK_UNIT_BOUND: "2" });
    expect(unit(r)).toBe(`${UNIT} ${[READER, `${LIB}/rules.test.ts`, `${LIB}/x.test.ts`].join(" ")}`);
    expect(r.out).toMatch(/\(1 more it relates, past the bound of 2, are left to the landing's CI tier\)/);
  });

  it("runs every unit test, and says so, when the diff or the related ones can't be listed", () => {
    for (const [fail, extra] of [
      ["", { STUB_DIFF: "!" }],
      ["--changed", {}],
    ]) {
      const r = body(["slice", "base"], fail, { ...env, ...extra });
      expect(r.status).toBe(0);
      expect(unit(r)).toBe(UNIT);
      expect(r.err).toMatch(/Every unit test: /);
    }
  });

  it("a full check still runs every test", () => {
    expect(afterStatic(body(["full", "base"], "", env))[0]).toBe(ALL);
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

describe("check-body.sh leaves out a rerun trigger no test can tell (B-2182)", () => {
  const CONFIG = (lists, workers = 3) =>
    `const integrationProject = () => ({ test: { setupFiles: ["./packages/data/test/setup.ts"], maxWorkers: ${workers} } });\n` +
    `export default { test: { projects: [{ test: { name: "server:unit", include: ${lists} } }, integrationProject()] } };\n`;
  const PKG = (scripts, deps) => JSON.stringify({ name: "x", scripts, dependencies: deps }, null, 2);
  const EVERY = "every.int.test.ts"; // what Vitest's rerun of every test stands for here
  // The diff, for a `--changed` listing without the vcsProvider (when nothing is left out).
  const PICKS = (diff) => ({
    STUB_GIT: REAL_GIT,
    STUB_DIFF: diff,
    STUB_PICKS: JSON.stringify({ "package.json": EVERY, "vitest.config.ts": EVERY }),
  });
  const write = (file, text) => {
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  const commit = (message) => {
    git("add", "package.json", "vitest.config.ts", "packages", "apps");
    git("commit", "-q", "--no-gpg-sign", "-m", message);
  };
  const integration = (r) => runs(r).filter((c) => c.includes("--project integration"));
  beforeEach(() => {
    mkdirSync(join(root, "node_modules"));
    symlinkSync(join(HERE, "../../node_modules/typescript"), join(root, "node_modules/typescript"));
    write("package.json", PKG({ test: "vitest" }, { zod: "4.0.0" }));
    write("vitest.config.ts", CONFIG(`["packages/api/src/**/*.test.ts"]`));
    write("packages/data/test/setup.ts", "");
    write("apps/docs/src/lib/device.mjs", "export const a = 1;\n");
    git("init", "-q");
    commit("base");
    git("tag", "base");
  });
  afterEach(() => {
    for (const f of [".git", "apps", "packages", "node_modules", "package.json", "vitest.config.ts"])
      rmSync(join(root, f), { recursive: true, force: true });
  });

  it("a package.json whose scripts alone changed picks no integration test; a dependency keeps every one", () => {
    write("package.json", PKG({ test: "vitest", "test:jot": "tsx run.ts" }, { zod: "4.0.0" }));
    commit("scripts");
    const r = body(["slice", "base"], "", PICKS("package.json"));
    expect(r.status).toBe(0);
    expect(integration(r)).toEqual([]);
    expect(r.err).toMatch(/Left out of the related tests: package\.json \(it changes only its scripts\)/);
    // A quick check's `--changed` run leaves it out the same way, through the vcsProvider.
    expect(integration(body(["quick", "base"], "", PICKS("package.json")))[0]).toMatch(
      /--experimental\.vcsProvider=/,
    );

    write("package.json", PKG({ test: "vitest", "test:jot": "tsx run.ts" }, { zod: "4.1.0" }));
    commit("dependency");
    const dep = body(["slice", "base"], "", PICKS("package.json"));
    expect(integration(dep)).toEqual([`exec vitest run --project integration ${EVERY}`]);
    expect(dep.err).toMatch(/Every test related: package\.json .*more than its scripts/);
  });

  it("a config whose project lists alone changed runs only the integration tests they take in, listed with the config as it was", () => {
    write(
      "vitest.config.ts",
      `// The lists.\n${CONFIG(`["packages/api/src/**/*.test.ts", "apps/docs/**/*.test.mjs"]`)}`,
    );
    write("packages/data/src/new.int.test.ts", "");
    commit("lists");
    const lists = {
      ...PICKS("vitest.config.ts"),
      STUB_INT_WAS: "old.int.test.ts",
      STUB_INT_NOW: "old.int.test.ts,packages/data/src/new.int.test.ts",
    };
    const r = body(["slice", "base"], "", lists);
    expect(r.status).toBe(0);
    expect(integration(r)).toEqual([
      "exec vitest run --project integration packages/data/src/new.int.test.ts",
    ]);
    expect(r.ran).toContainEqual(
      expect.stringMatching(/^exec vitest list --filesOnly --config \S+ --project integration$/),
    );
    expect(readdirSync(root).filter((f) => f.startsWith(".check-base."))).toEqual([]);
    const quick = integration(body(["quick", "base"], "", lists));
    expect(quick.at(-1)).toBe("exec vitest run --project integration packages/data/src/new.int.test.ts");
    // Unlisted, the config as it was can't say what the lists took in: every test.
    const unlisted = body(["slice", "base"], "--config", lists);
    expect(integration(unlisted)).toEqual([`exec vitest run --project integration ${EVERY}`]);
    expect(unlisted.err).toMatch(/Every test related: vitest\.config\.ts .*couldn't list/);
  });

  it("any other config change keeps every test, and the digest names it rather than an unreached module", () => {
    write("vitest.config.ts", CONFIG(`["packages/api/src/**/*.test.ts"]`, 4));
    write("apps/docs/src/lib/device.mjs", "export const a = 2;\n");
    commit("workers");
    const r = body(["slice", "base"], "", {
      ...PICKS("vitest.config.ts,apps/docs/src/lib/device.mjs"),
      STUB_ALL: `${EVERY},b.int.test.ts`,
    });
    expect(integration(r)).toEqual([`exec vitest run --project integration ${EVERY}`]);
    expect(r.err).toMatch(
      /Every test related: vitest\.config\.ts .*more than its projects' include and exclude lists/,
    );
    expect(r.out).toMatch(
      /reaches 1 of the 2 integration tests: vitest\.config\.ts makes Vitest rerun every test/,
    );
    expect(r.out).not.toMatch(/device\.mjs/);
  });

  it("the digest names the changed modules the related tests reach by the module graph, and no other", () => {
    write("apps/web/app/lib/shared.ts", "export const s = 2;\n");
    write("apps/docs/src/lib/device.mjs", "export const a = 2;\n");
    write(
      "packages/data/src/a.int.test.ts",
      `import { s } from "../../../apps/web/app/lib/shared.ts";\nexport { s };\n`,
    );
    const r = body(["slice", "base"], "", {
      STUB_DIFF: "apps/web/app/lib/shared.ts,apps/docs/src/lib/device.mjs",
      STUB_RELATED: "packages/data/src/a.int.test.ts",
      STUB_ALL: "packages/data/src/a.int.test.ts,b.int.test.ts",
    });
    expect(r.status).toBe(0);
    expect(r.out).toMatch(
      /reaches 1 of the 2 integration tests through what it changes \(apps\/web\/app\/lib\/shared\.ts\):/,
    );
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
