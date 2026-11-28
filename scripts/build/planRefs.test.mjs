import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Comments say what the code does. A comment naming a slice ("slice 3") or a
// PRD ("the tags PRD") points at a plan instead, and goes stale when the plan
// does. This guard fails on such a comment line last changed after CUTOFF (or
// not committed yet), naming the file and line; older ones pass, so a sync of
// the trunk never brings in a failure. It blames only the files changed against
// the merge base with `dev` and the uncommitted ones, and prints the total count
// of such lines across the repository, which the sweep of old ones lowers.

/** Lines last changed at or after this instant fail; earlier ones are counted only. */
const CUTOFF = new Date("2026-11-29T00:00:00-05:00");

const root = fileURLToPath(new URL("../../", import.meta.url));
const SELF = "scripts/build/planRefs.test.mjs";
const SOURCE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

const COMMENT = /^\s*(?:\/\/|\/\*|\*)/;
const SLICE = /\bslices? \d/i;
const PRD = /\b([a-z][a-z0-9]*(?:-[a-z0-9]+)*) PRDs?\b/gi;
/** Words before "PRD" that aren't a topic's name. */
const NOT_TOPICS = new Set(
  "a an the this that these those each every any one its our their which whose another other same own new next later prior previous earlier first last".split(
    " ",
  ),
);

/** Whether a source line is a comment naming a slice or a PRD. */
const namesPlan = (line) => {
  if (!COMMENT.test(line)) return false;
  if (SLICE.test(line)) return true;
  return [...line.matchAll(PRD)].some((m) => !NOT_TOPICS.has((m[1] ?? "").toLowerCase()));
};

/** The 1-based numbers of a source's lines that are comments naming a slice or a PRD. */
const planRefLines = (source) =>
  source.split("\n").flatMap((line, i) => (namesPlan(line) ? [i + 1] : []));

/**
 * `git blame --line-porcelain` read into each final line's commit time (ms), or
 * null for a line not committed yet. Index 0 is line 1.
 */
const blameTimes = (porcelain) => {
  const times = [];
  let uncommitted = false;
  let time = null;
  for (const line of porcelain.split("\n")) {
    const header = /^([0-9a-f]{40}) \d+ (\d+)/.exec(line);
    if (header) {
      uncommitted = /^0+$/.test(header[1] ?? "");
      time = null;
      continue;
    }
    const committed = /^committer-time (\d+)$/.exec(line);
    if (committed) time = Number(committed[1]) * 1000;
    else if (line.startsWith("\t")) times.push(uncommitted ? null : time);
  }
  return times;
};

/** The failures for one file's plan-naming lines: those changed at or after the cutoff, or uncommitted. */
const newPlanRefs = (file, lines, times, cutoff) =>
  lines
    .filter((n) => {
      const time = times[n - 1];
      return time === null || time === undefined || time >= cutoff.getTime();
    })
    .map((n) => `${file}:${n} names a slice or a PRD: describe what the code does instead`);

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const tryGit = (...args) => {
  try {
    return git(...args).trim();
  } catch {
    return null;
  }
};

const inScope = (file) => /^(?:apps|packages|scripts)\//.test(file) && SOURCE.test(file) && file !== SELF;
const lines = (out) => (out ? out.split("\n").filter(Boolean) : []);

/** Why the blame can't run here, or null when it can. */
const noHistory = () => {
  if (tryGit("rev-parse", "--is-shallow-repository") !== "false") return "a shallow clone or no git";
  return null;
};

const mergeBase = () => {
  for (const ref of ["dev", "origin/dev"]) {
    const base = tryGit("merge-base", "HEAD", ref);
    if (base) return base;
  }
  return null;
};

/** The source files changed against the merge base with `dev`, plus the uncommitted and untracked ones. */
const changedFiles = (base) => {
  const files = new Set([
    ...(base ? lines(git("diff", "--name-only", "--diff-filter=d", base)) : []),
    ...lines(git("diff", "--name-only", "--diff-filter=d", "HEAD")),
    ...lines(git("ls-files", "--others", "--exclude-standard")),
  ]);
  return [...files].filter(inScope).sort();
};

const tracked = new Set(lines(git("ls-files")));

const blameOf = (file) =>
  tracked.has(file) ? blameTimes(git("blame", "--line-porcelain", "--", file)) : [];

describe("comments naming a slice or a PRD", () => {
  it("matches a comment naming a slice or a PRD, not code, a string or 'sliced'", () => {
    for (const line of [
      "// added in slice 3",
      "  * Slice 12 moves this.",
      "/* the tags PRD's rule */",
      "  // until the code-health-3 PRD lands",
      "// see the Invites PRD",
    ])
      expect(namesPlan(line), line).toBe(true);
    for (const line of [
      "const rows = list.slice(3);",
      'const label = "slice 3";',
      "throw new Error(`the tags PRD`);",
      "// the list is sliced 3 ways",
      "// a prd/<topic> branch lands through a PR",
      "// the PRD's orchestrator runs it",
      "// later PRDs empty the list",
    ])
      expect(namesPlan(line), line).toBe(false);
    expect(planRefLines("const a = 1;\n// slice 2 adds b\nconst b = 2;\n * the admin PRD\n")).toEqual([2, 4]);
  });

  it("fails a line changed at or after the cutoff or not committed, and passes an older one", () => {
    const cutoff = new Date("2026-11-29T00:00:00Z");
    const before = Math.floor(cutoff.getTime() / 1000) - 60;
    const after = Math.floor(cutoff.getTime() / 1000) + 60;
    const sha = (c) => c.repeat(40);
    const entry = (hash, n, time) =>
      `${hash} ${n} ${n} 1\nauthor X\n${time === null ? "" : `committer-time ${time}\n`}summary s\nfilename f.ts\n\t// slice ${n}`;
    const porcelain = [entry(sha("a"), 1, before), entry(sha("b"), 2, after), entry(sha("0"), 3, after)].join("\n");
    const times = blameTimes(porcelain);
    expect(times).toEqual([before * 1000, after * 1000, null]);
    expect(newPlanRefs("f.ts", [1, 2, 3], times, cutoff)).toEqual([
      "f.ts:2 names a slice or a PRD: describe what the code does instead",
      "f.ts:3 names a slice or a PRD: describe what the code does instead",
    ]);
  });

  const why = noHistory();
  it.skipIf(why !== null)("has no new comment naming a slice or a PRD in the changed files", () => {
    const failures = changedFiles(mergeBase()).flatMap((file) => {
      const found = planRefLines(readFileSync(`${root}${file}`, "utf8"));
      return found.length === 0 ? [] : newPlanRefs(file, found, blameOf(file), CUTOFF);
    });
    expect(failures).toEqual([]);
  });
  if (why !== null) console.log(`planRefs: skipped the blame (${why})`);

  it("counts the comment lines naming a slice or a PRD", () => {
    const total = [...tracked]
      .filter((file) => inScope(file) && existsSync(`${root}${file}`))
      .reduce((sum, file) => sum + planRefLines(readFileSync(`${root}${file}`, "utf8")).length, 0);
    console.log(`planRefs: ${total} comment lines name a slice or a PRD`);
    expect(total).toBeGreaterThanOrEqual(0);
  });
});
