import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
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
//
// A topic's name ("tags-2") points at a plan too. The names are read when the
// guard runs: the hyphenated first-column names of the PRD table in
// plans/backlog.md and the topics of plans/<topic>-prd.md, -plan.md and
// -history.md, leaving out the area docs' names (docs/domain/<area>.md) and
// "quick-entry", the feature's name. A comment line holding one as a whole word
// (not next to a letter, digit, "-", "/" or ".", so a branch or a path passes)
// fails under a NAMED prefix, naming the row or file the name came from. SWEPT
// keeps the slice-and-PRD rule only, and so does the CUTOFF blame.

/** Lines last changed at or after this instant fail; earlier ones are counted only. */
const CUTOFF = new Date("2026-11-29T00:00:00-05:00");

/** Path prefixes whose comment lines naming a slice or a PRD fail whatever their date. */
const SWEPT = [
  "scripts/",
  "apps/",
  "packages/api/",
  "packages/auth/",
  "packages/notifications/",
  "packages/data/",
];

/** Path prefixes (or files) whose comment lines naming a slice, a PRD or a topic fail. */
const NAMED = [
  "scripts/",
  "apps/web/test/",
  "apps/web/app/entry.server.tsx",
  "apps/web/app/libLayout.test.ts",
  "apps/web/app/lib/",
  "apps/web/app/components/",
  "apps/web/app/routes/api/",
  "apps/web/app/routes/app/settings/",
  "apps/web/app/routes/connectors/",
  "apps/web/app/routes/dev/",
  "apps/web/app/routes/marketing/",
  "apps/web/app/routes/app/groups/timeline/",
  "apps/web/app/routes/app/groups/settings/",
];

/**
 * Files under SWEPT or NAMED left as they are: a running topic's hot file (`{ topic }`)
 * or a line that can't change without a code change (`{ why: "code" }`).
 * @type {Record<string, { topic: string } | { why: "code" }>}
 */
const LEFT = {
  "packages/api/src/callLimits.ts": { topic: "free-limits-2" },
  "packages/api/src/care-groups/groups.ts": { topic: "free-limits-2" },
  "packages/auth/src/limits.ts": { topic: "free-limits-2" },
  "packages/auth/src/tickets.ts": { topic: "free-limits-2" },
  "packages/data/src/db/schema/auth/legalAcceptance.ts": { topic: "free-limits-2" },
  "packages/data/src/db/schema/auth/oauth.ts": { topic: "free-limits-2" },
  "packages/data/src/db/schema/auth/user.ts": { topic: "free-limits-2" },
  "apps/web/app/lib/medications/medicationPasses.sync.test.ts": { topic: "med-intervals" },
  "apps/web/app/lib/medications/medicationPasses.sync.ts": { topic: "med-intervals" },
  "apps/web/app/lib/medications/medications.sync.ts": { topic: "med-intervals" },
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

/** Names that look like a topic's but name a part of the product. */
const NOT_TOPIC_NAMES = ["quick-entry"];
const HYPHENATED = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;
const PLAN_FILE = /^([a-z0-9]+(?:-[a-z0-9]+)+)-(?:prd|plan|history)\.md$/;
const BACKLOG_ROW = "the PRD table in plans/backlog.md";

/**
 * The topic names, each with where it came from: the hyphenated first-column
 * names of the PRD table (the table headed `| PRD |` under `## PRDs`) and the
 * topics of the plan files' names, less the area names and NOT_TOPIC_NAMES.
 * @param {string} backlogText plans/backlog.md
 * @param {string[]} planFiles the file names in plans/
 * @param {string[]} areas the area docs' names (docs/domain/<area>.md basenames, no extension)
 * @returns {Map<string, string>}
 */
const topicNames = (backlogText, planFiles, areas) => {
  const skip = new Set([...areas, ...NOT_TOPIC_NAMES]);
  const names = new Map();
  const add = (name, from) => {
    if (HYPHENATED.test(name) && !skip.has(name) && !names.has(name)) names.set(name, from);
  };
  let section = "";
  let inTable = false;
  for (const line of backlogText.split("\n")) {
    if (line.startsWith("## ")) section = line.slice(3).trim();
    const cells = line.startsWith("|") ? line.split("|").map((cell) => cell.trim()) : null;
    if (!cells) inTable = false;
    else if (!inTable) inTable = section === "PRDs" && cells[1] === "PRD";
    else if (!/^-+$/.test(cells[1] ?? "")) add((cells[1] ?? "").replace(/`/g, ""), BACKLOG_ROW);
  }
  for (const file of [...planFiles].sort()) {
    const topic = PLAN_FILE.exec(file)?.[1];
    if (topic) add(topic, `plans/${file}`);
  }
  return names;
};

const nameRegex = new WeakMap();
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The topic name a comment line holds as a whole word (not next to a letter,
 * digit, "-", "/" or "."), or null.
 * @param {string} line
 * @param {Map<string, string>} names from topicNames
 */
const namesTopic = (line, names) => {
  if (!COMMENT.test(line) || names.size === 0) return null;
  let regex = nameRegex.get(names);
  if (!regex) {
    const alternatives = [...names.keys()].sort((a, b) => b.length - a.length).map(escape);
    regex = new RegExp(`(?<![A-Za-z0-9./-])(${alternatives.join("|")})(?![A-Za-z0-9./-])`, "i");
    nameRegex.set(names, regex);
  }
  return regex.exec(line)?.[1]?.toLowerCase() ?? null;
};

/** A swept list's matcher for namesPlan: the failure's detail, or null for a passing line. */
const planMatcher = (line) => (namesPlan(line) ? "" : null);

/** A NAMED list's matcher: namesPlan, else namesTopic with the name's origin. */
const eitherMatcher = (names) => (line) => {
  if (namesPlan(line)) return "";
  const name = namesTopic(line, names);
  return name === null ? null : ` (the topic \`${name}\`, from ${names.get(name)})`;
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
 * The failures for plan-naming lines under a swept list's prefixes, in files not
 * left over. Each list brings its matcher: a line's failure detail, or null.
 * @param {Map<string, string>} sources each file's text
 * @param {{ prefixes: string[], match: (line: string) => string | null }[]} lists
 * @param {Record<string, unknown>} left the left-over files
 */
const sweptFailures = (sources, lists, left) =>
  [...sources].flatMap(([file, text]) => {
    if (Object.hasOwn(left, file)) return [];
    const matchers = lists.filter((list) => list.prefixes.some((p) => file.startsWith(p))).map((l) => l.match);
    if (matchers.length === 0) return [];
    return text.split("\n").flatMap((line, i) => {
      const detail = matchers.map((match) => match(line)).find((d) => d !== null);
      return detail === undefined
        ? []
        : [
            `${file}:${i + 1} names a plan (a slice, a PRD or a topic)${detail} in a swept folder: describe what the code does instead`,
          ];
    });
  });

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

/** Each tracked source file's text. */
let sourcesCache = null;
const repositorySources = () => {
  sourcesCache ??= new Map(
    [...tracked]
      .filter((file) => inScope(file) && existsSync(`${root}${file}`))
      .map((file) => [file, readFileSync(`${root}${file}`, "utf8")]),
  );
  return sourcesCache;
};

/** The repository's topic names. */
let namesCache = null;
const repositoryNames = () => {
  namesCache ??= topicNames(
    readFileSync(`${root}plans/backlog.md`, "utf8"),
    readdirSync(`${root}plans`),
    readdirSync(`${root}docs/domain`)
      .filter((file) => file.endsWith(".md"))
      .map((file) => file.slice(0, -3)),
  );
  return namesCache;
};

/** Each source file's line numbers that a matcher fails, for the files with any. */
const linesBy = (match) =>
  new Map(
    [...repositorySources()]
      .map(([file, text]) => [file, text.split("\n").flatMap((line, i) => (match(line) === null ? [] : [i + 1]))])
      .filter(([, numbers]) => numbers.length > 0),
  );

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
    const sources = new Map([
      ["scripts/a.mjs", "const a = 1;\n// slice 2 adds b\n"],
      ["apps/web/app/b.ts", "// slice 2\n"],
      ["scripts/left.mjs", "// slice 5\n"],
      ["apps/web/test/one.ts", "// the tags PRD\n"],
    ]);
    const lists = [{ prefixes: ["scripts/", "apps/web/test/one.ts"], match: planMatcher }];
    const left = { "scripts/left.mjs": { topic: "tags" }, "scripts/gone.mjs": { why: "code" } };
    expect(sweptFailures(sources, lists, left)).toEqual([
      "scripts/a.mjs:2 names a plan (a slice, a PRD or a topic) in a swept folder: describe what the code does instead",
      "apps/web/test/one.ts:1 names a plan (a slice, a PRD or a topic) in a swept folder: describe what the code does instead",
    ]);
    const found = new Map([
      ["scripts/a.mjs", [2]],
      ["scripts/left.mjs", [5]],
    ]);
    expect(staleLeft(found, left)).toEqual(["scripts/gone.mjs"]);
  });

  const backlog = [
    "## PRDs",
    "",
    "| PRD | Flags | After | Hot files | Doc and notes |",
    "| --- | ----- | ----- | --------- | ------------- |",
    "| `jot` | done | — | — | — |",
    "| `tags-2` | done | `tags` | — | — |",
    "| `app-shell` | done | — | — | — |",
    "| `quick-entry` | done | — | — | — |",
    "| `quick-entry-2` | — | — | — | — |",
    "",
    "## Summary",
    "",
    "| Id | Type | Status | PRD | Owner | Title |",
    "| -- | ---- | ------ | --- | ----- | ----- |",
    "| B-1117 | chore | open | code-health-13 | — | Comments that name a topic |",
    "",
    "## Items",
    "",
    "| Step | What |",
    "| ---- | ---- |",
    "| sync-safety | not a PRD row |",
  ].join("\n");
  const planFiles = [
    "appointments-2-prd.md",
    "appointments-2-plan.md",
    "tags-2-plan.md",
    "admin-prd.md",
    "care-periods-plan.md",
    "fixes-bug-history.md",
    "fixes-rules.md",
    "backlog.md",
  ];
  const names = topicNames(backlog, planFiles, ["app-shell", "care-periods", "tags"]);

  it("reads the hyphenated topic names from the PRD table and the plan files, not area names", () => {
    expect([...names]).toEqual([
      ["tags-2", "the PRD table in plans/backlog.md"],
      ["quick-entry-2", "the PRD table in plans/backlog.md"],
      ["appointments-2", "plans/appointments-2-plan.md"],
      ["fixes-bug", "plans/fixes-bug-history.md"],
    ]);
  });

  it("matches a comment holding a topic name as a whole word, not a branch, a path or code", () => {
    for (const line of ["// (appointments-2)", " * the tags-2 picker", "// Tags-2 adds this", "/* quick-entry-2 */"])
      expect(namesTopic(line, names), line).not.toBeNull();
    expect(namesTopic("// (appointments-2)", names)).toBe("appointments-2");
    for (const line of [
      "// prd/tags-2 lands",
      "// components/quick-entry/",
      "// app-shell's header",
      'const label = "(tags-2)";',
      "// see tags-2.md",
      "// the tags-20 list",
      "// care-periods-2 isn't a topic",
    ])
      expect(namesTopic(line, names), line).toBeNull();
  });

  it("fails a topic name only under NAMED, naming where the name came from", () => {
    const sources = new Map([
      ["scripts/a.mjs", "// the tags-2 picker\n// slice 3\n"],
      ["apps/web/app/b.ts", "// the tags-2 picker\n// slice 3\n"],
      ["apps/web/app/c.ts", "// (appointments-2)\n"],
    ]);
    const lists = [
      { prefixes: ["scripts/", "apps/"], match: planMatcher },
      { prefixes: ["scripts/", "apps/web/app/c.ts"], match: eitherMatcher(names) },
    ];
    expect(sweptFailures(sources, lists, {})).toEqual([
      "scripts/a.mjs:1 names a plan (a slice, a PRD or a topic) (the topic `tags-2`, from the PRD table in plans/backlog.md) in a swept folder: describe what the code does instead",
      "scripts/a.mjs:2 names a plan (a slice, a PRD or a topic) in a swept folder: describe what the code does instead",
      "apps/web/app/b.ts:2 names a plan (a slice, a PRD or a topic) in a swept folder: describe what the code does instead",
      "apps/web/app/c.ts:1 names a plan (a slice, a PRD or a topic) (the topic `appointments-2`, from plans/appointments-2-plan.md) in a swept folder: describe what the code does instead",
    ]);
  });

  it("has no comment naming a plan in a swept folder", () => {
    const lists = [
      { prefixes: SWEPT, match: planMatcher },
      { prefixes: NAMED, match: eitherMatcher(repositoryNames()) },
    ];
    expect(sweptFailures(repositorySources(), lists, LEFT)).toEqual([]);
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

  it("counts the comment lines naming a slice, a PRD or a topic", () => {
    const names = repositoryNames();
    const plans = linesBy(planMatcher);
    const topics = linesBy((line) => namesTopic(line, names));
    const either = linesBy(eitherMatcher(names));
    const count = (found, prefixes = null) =>
      [...found]
        .filter(([file]) => prefixes === null || prefixes.some((prefix) => file.startsWith(prefix)))
        .reduce((sum, [, numbers]) => sum + numbers.length, 0);
    const total = count(plans);
    const swept = count(plans, SWEPT);
    const stale = staleLeft(either, LEFT);
    console.log(
      `planRefs: ${total} comment lines name a slice or a PRD, ${swept} under swept prefixes; ` +
        `${count(topics)} name a topic (${names.size} names); ${count(either, NAMED)} name either under NAMED; ` +
        `${Object.keys(LEFT).length} files left over` +
        (stale.length > 0 ? ` (naming none any more: ${stale.join(", ")})` : ""),
    );
    expect(total).toBeGreaterThanOrEqual(0);
  });
});
