// What check-body.sh's tests share: a copy of it and its failure reader, in a throwaway folder with no .loops/ and no
// file of the tool's, and a stub pnpm that stands in for every tool. A failing step fails the check and stops it; a
// failed test file is rerun alone, and a pass there is a flake. A test file that imports this gets its own folder.
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect } from "vitest";

export const HERE = new URL(".", import.meta.url).pathname;
export let root, bin, calls, state;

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
}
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

// What pnpm runs first. Each Node to start costs more than the rest of a call, so bash answers all it can:
// a call that isn't Vitest's, a listing of what a variable names, and a run no variable says anything of.
// The stub above takes the others.
const PNPM = `#!/usr/bin/env bash
set -f
stub() { exec node "\${BASH_SOURCE[0]%/*}/pnpm-stub.cjs" "$@"; }
[[ -n $STUB_ESLINT && $2 == eslint ]] && stub "$@"
line="" out="" messages=""
for a; do
  case $a in
    --reporter=*/check-failed.mjs) messages=$CARETOOK_CHECK_MESSAGES ;;
    --reporter=*) ;;
    --outputFile.json=*) out=\${a#*=} ;;
    *) line+="\${line:+ }$a" ;;
  esac
done
has() { [[ " $line " == *" $1 "* ]]; }
names() { local IFS=, f; for f in $2; do [[ -z $f ]] || printf '[%s] %s\\n' "$1" "$f"; done; }
if has list; then
  has web:components:ny && [[ -n $STUB_NY ]] && stub "$@"
  has integration && has --changed && [[ -n $STUB_PICKS ]] && stub "$@"
elif has vitest && [[ -n $STUB_TESTS$STUB_TIMES$STUB_UNHANDLED$STUB_TITLE ]]; then
  stub "$@"
fi
printf '%s\\n' "$line" >>"$STUB_CALLS" || exit 1
[[ -n $STUB_FAIL && $line == *"$STUB_FAIL"* ]] && exit 7
if has list; then
  if has integration; then
    if has --changed; then names integration "$STUB_RELATED"
    elif has --config; then names integration "$STUB_INT_WAS"
    else names integration "$STUB_INT_NOW"; fi
  elif has data:unit; then
    if has --changed; then names web:unit "$STUB_RELATED_UNIT"; else names web:unit "$STUB_UNITS"; fi
  elif has project:unit; then names project:unit "$STUB_SCRIPT_UNITS"
  elif has '!tooling:browser'; then names all "$STUB_ALL"; fi
elif [[ -n $out ]]; then
  for f in "$out" $messages; do echo '{"testResults":[]}' >"$f" || exit 1; done
fi
exit 0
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
  // The check-areas lint a slice or quick check runs with node: an empty script here, so no Node starts for it.
  mkdirSync(join(root, "scripts/project"), { recursive: true });
  writeFileSync(join(root, "scripts/project/check-areas.mjs"), "");
  writeFileSync(
    join(bin, "node"),
    `#!/usr/bin/env bash\n[[ $1 == scripts/project/check-areas.mjs ]] && exit 0\nexec "${process.execPath}" "$@"\n`,
  );
  chmodSync(join(bin, "node"), 0o755);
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

export const body = (args, fail = "", extra = {}, cwd = root) => {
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

export const TSC =
  "--filter ./apps/* --filter ./packages/* --no-bail --no-sort --no-reporter-hide-prefix exec tsc";
export const ESLINT = "exec eslint .";
export const PRETTIER = "exec prettier --write --list-different --cache .";
export const UNIT =
  "exec vitest run --project data:unit --project web:unit --project notifications:unit --project ui:unit --project server:unit --project project:unit";
export const ALL =
  "exec vitest run --project !tooling:browser --project !project:tooling --project !scan:sweep";
// A failed test's result, as Vitest's JSON report has it.
export const failedTest = (message) => ({ status: "failed", failureMessages: [message] });
export const REAL_GIT = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
/** The real git, in the throwaway folder. */
export const git = (...args) => {
  const r = spawnSync(
    REAL_GIT,
    ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "core.hooksPath=/dev/null", ...args],
    { cwd: root, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" } },
  );
  expect(r.status, r.stderr).toBe(0);
};
export const runs = (r) => r.ran.filter((c) => !c.startsWith("exec vitest list"));
export const lints = (r) => runs(r).filter((c) => c.startsWith("exec eslint"));
// The three static tools run side by side, so their order is free. A diff with no file to
// lint runs no ESLint.
export const afterStatic = (r) => {
  const ran = runs(r);
  const end = 3 + lints(r).length;
  expect(ran[0]).toBe("typegen");
  expect(lints(r).length).toBeLessThanOrEqual(1);
  expect(ran.slice(1, end).sort()).toEqual([TSC, PRETTIER, ...lints(r)].sort());
  return ran.slice(end);
};
