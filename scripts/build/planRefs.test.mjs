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
//
// A swept folder (SWEPT, path prefixes) has had its old lines rewritten, so
// there any such line fails whatever its date, which keeps it clean when an old
// comment is copied or moved in. A file on the left-over list (LEFT) is passed:
// one skipped because another running topic holds it ({ topic }), or one whose
// line can't change without a code change ({ why: "code" }). A left-over file
// that names none any more is printed with the count, never failed on, so a
// topic that rewrites its own file needn't edit this guard.

/** Lines last changed at or after this instant fail; earlier ones are counted only. */
const CUTOFF = new Date("2026-11-29T00:00:00-05:00");

/** Path prefixes whose comment lines naming a slice or a PRD fail whatever their date. */
const SWEPT = [
  "scripts/",
  "apps/web/test/",
  "apps/web/react-router.config.ts",
  "apps/web/app/routes/",
  "apps/web/app/root.tsx",
  "apps/web/app/root.browser.test.tsx",
  "apps/web/app/entry.server.tsx",
  "apps/web/app/.server/",
  "apps/web/app/libLayout.test.ts",
  "apps/web/app/components/",
  "apps/web/app/lib/",
  "packages/api/",
  "packages/auth/",
  "packages/notifications/",
  "packages/data/scripts/",
  "packages/data/src/constants/",
  "packages/data/src/domain/",
  "packages/data/src/errors/",
  "packages/data/src/google/",
  "packages/data/src/models/",
  "packages/data/src/permissions/",
  "packages/data/src/utils/",
  "packages/data/src/db/",
];

/**
 * Files under SWEPT left as they are: a running topic's hot file (`{ topic }`)
 * or a line that can't change without a code change (`{ why: "code" }`).
 * @type {Record<string, { topic: string } | { why: "code" }>}
 */
const LEFT = {
  "apps/web/app/components/entry/TimelineEntryRow.tsx": { topic: "fixes-ui" },
  "apps/web/app/components/entry/UpcomingEntryCard.tsx": { topic: "fixes-ui" },
  "apps/web/app/components/entry/plannerLook.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/components/medications/AllergiesRegion.tsx": { topic: "fixes-ui" },
  "apps/web/app/components/medications/ConditionsField.tsx": { topic: "fixes-ui" },
  "apps/web/app/components/medications/MedicationForm.tsx": { topic: "fixes-ui" },
  "apps/web/app/components/medications/medicationCard.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/lib/medications/medicationFormData.ts": { topic: "fixes-ui" },
  "apps/web/app/lib/medications/medicationList.ts": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/settings/symptoms/route.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/settings/tags/route.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/EasyNow.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/EasyTimeline.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/EasyTodos.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/removeLast.ts": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/SymptomGate.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineBlank.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineConditions.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineEasyLock.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineEasyNow.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineEasyTiles.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineEasyTodos.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/TimelineEntryList.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineHeader.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineQuickEntryTodos.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineRemembered.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineSearch.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineSymptomCatalog.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineSymptomFilter.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineSymptomGate.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineTagEdit.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineTagFilter.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/timelineTags.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/groups/timeline/todayCard.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/app/layout/signOut.browser.test.tsx": { topic: "fixes-ui" },
  "apps/web/app/routes/marketing/site/seo.test.ts": { topic: "fixes-ui" },
  "packages/api/src/callLimits.ts": { topic: "free-limits-2" },
  "packages/api/src/care-groups/groups.ts": { topic: "free-limits-2" },
  "packages/auth/src/limits.ts": { topic: "free-limits-2" },
  "packages/auth/src/tickets.ts": { topic: "free-limits-2" },
  "packages/data/src/db/schema/auth/legalAcceptance.ts": { topic: "free-limits-2" },
  "packages/data/src/db/schema/auth/oauth.ts": { topic: "free-limits-2" },
  "packages/data/src/db/schema/auth/user.ts": { topic: "free-limits-2" },
};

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

/**
 * The failures for plan-naming lines under a swept prefix, in files not left over.
 * @param {Map<string, number[]>} found each file's plan-naming line numbers
 * @param {string[]} swept path prefixes
 * @param {Record<string, unknown>} left the left-over files
 */
const sweptFailures = (found, swept, left) =>
  [...found].flatMap(([file, numbers]) =>
    swept.some((prefix) => file.startsWith(prefix)) && !Object.hasOwn(left, file)
      ? numbers.map((n) => `${file}:${n} names a slice or a PRD in a swept folder: describe what the code does instead`)
      : [],
  );

/** The left-over files that name no slice or PRD any more. */
const staleLeft = (found, left) => Object.keys(left).filter((file) => (found.get(file) ?? []).length === 0);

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

/** Each tracked source file's plan-naming line numbers, for the files with any. */
let foundCache = null;
const repositoryFound = () => {
  foundCache ??= new Map(
    [...tracked]
      .filter((file) => inScope(file) && existsSync(`${root}${file}`))
      .map((file) => [file, planRefLines(readFileSync(`${root}${file}`, "utf8"))])
      .filter(([, numbers]) => numbers.length > 0),
  );
  return foundCache;
};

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

  it("fails a swept file's line unless the file is left over, and lists stale left-over files", () => {
    const found = new Map([
      ["scripts/a.mjs", [3, 7]],
      ["apps/web/app/b.ts", [2]],
      ["scripts/left.mjs", [5]],
      ["apps/web/test/one.ts", [1]],
    ]);
    const swept = ["scripts/", "apps/web/test/one.ts"];
    const left = { "scripts/left.mjs": { topic: "tags" }, "scripts/gone.mjs": { why: "code" } };
    expect(sweptFailures(found, swept, left)).toEqual([
      "scripts/a.mjs:3 names a slice or a PRD in a swept folder: describe what the code does instead",
      "scripts/a.mjs:7 names a slice or a PRD in a swept folder: describe what the code does instead",
      "apps/web/test/one.ts:1 names a slice or a PRD in a swept folder: describe what the code does instead",
    ]);
    expect(staleLeft(found, left)).toEqual(["scripts/gone.mjs"]);
  });

  it("has no comment naming a slice or a PRD in a swept folder", () => {
    expect(sweptFailures(repositoryFound(), SWEPT, LEFT)).toEqual([]);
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
    const found = repositoryFound();
    const count = (files) => files.reduce((sum, [, numbers]) => sum + numbers.length, 0);
    const total = count([...found]);
    const swept = count([...found].filter(([file]) => SWEPT.some((prefix) => file.startsWith(prefix))));
    const stale = staleLeft(found, LEFT);
    console.log(
      `planRefs: ${total} comment lines name a slice or a PRD, ${swept} under swept prefixes; ${Object.keys(LEFT).length} files left over` +
        (stale.length > 0 ? ` (naming none any more: ${stale.join(", ")})` : ""),
    );
    expect(total).toBeGreaterThanOrEqual(0);
  });
});
