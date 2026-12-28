import type { Combo, Sizes, Violation } from "./combos";
import type { JotList } from "./phrases";
import type { LineResult, PinResult, Problem, Rate, Reader, Summary } from "./score";

import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  checkInvariants,
  CHECKS,
  drawCombos,
  lineOf,
  poolOf,
  reversed,
  scoreCombo,
  scorePin,
} from "./combos";
import type { Comparison, RateSets } from "./floors";
import { castBrief, formatBrief, loadLists, loadPinned } from "./phrases";
import { compareFloors, percentOf, raiseFloors } from "./floors";
import { jotReader } from "./reader";
import { scorePhrase, summarize } from "./score";

// pnpm test:jot: how often Jot reads the made-up lines in lists/ right, per
// list and per field, on their own and several to a line, with the failures
// grouped into problems. No database.

const USAGE = `Usage: pnpm test:jot [--list <name>] [--bare] [--seed <n>] [--brief] [--raise] [--if-changed <branch>]

Reads every line of packages/data/scripts/jot/lists/ with Jot's parser and prints how many were read right. Then
it reads lines of two, three and four doses and symptoms: a fixed set, with the combinations in pinned.json, and
a random set that counts towards nothing.

  --list <name>  only that list, its lines on their own
  --bare         no combined lines
  --seed <n>     draw the random set a run printed this seed for
  --brief        print the cast and the format in plain words, for whoever writes a list, and stop
  --raise        lift the recorded rates in floors.json to this run's, never lowering one
  --if-changed <branch>
                 run only when Jot's files differ from origin/<branch> (in a shallow checkout, as CI's is,
                 the branch is fetched first)

The run exits 1 when a rate is under its recorded rate, or a reviewed phrase fails that isn't sorted as a bug.
With GITHUB_STEP_SUMMARY set, the summary is added to that file too.

The whole run, every failure included, is written to ci-results/jot-report.json.`;

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const REPORT = "ci-results/jot-report.json";
const FLOORS = fileURLToPath(new URL("floors.json", import.meta.url));

/**
 * What a reading depends on, from the repo's root. The suite also loads table and role files a reading takes
 * nothing from; those aren't here. A new import in the parser or the suite that shapes a reading is added by hand.
 */
const JOT_PATHS = [
  "packages/data/scripts/jot",
  "packages/data/src/db/schema/assistant",
  "packages/data/src/db/schema/core/timeZone.ts",
  "packages/data/src/db/schema/medications/medication.ts",
  "packages/data/src/db/schema/providers/provider.ts",
  "packages/data/src/db/schema/timeline",
  "packages/data/src/db/schema/todos/todo.ts",
  "packages/data/src/domain/appointments/repeatRule.ts",
  "packages/data/src/domain/assistant",
  "packages/data/src/domain/core",
  "packages/data/src/domain/labs",
  "packages/data/src/domain/search",
  "packages/data/src/domain/todos/todoRules.ts",
  "packages/data/src/i18n/en/labels/assistant.ts",
  "packages/data/src/i18n/en/labels/vitals.ts",
  "packages/data/src/i18n/words.ts",
];

/** Combinations for each voice. The fixed set is read reversed too. */
const FIXED = { seed: 1190, sizes: { 2: 2000, 3: 1000, 4: 500 } satisfies Sizes };
const RANDOM_SIZES: Sizes = { 2: 300, 3: 300, 4: 300 };
const SEEDS = 1_000_000;

const readArgs = () => {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== "--"),
    options: {
      list: { type: "string" },
      bare: { type: "boolean" },
      seed: { type: "string" },
      brief: { type: "boolean" },
      raise: { type: "boolean" },
      "if-changed": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.seed !== undefined) {
    if (!/^\d{1,9}$/.test(values.seed)) throw new Error("--seed takes the number a run printed");
    if (values.bare || values.list !== undefined)
      throw new Error("--seed draws combined lines, which --bare and --list leave out");
  }
  return values;
};

/** JSON with a line for each row of a list: thousands of failures, indented, would be twice the size. */
const reportJson = (report: Record<string, unknown>) =>
  `{\n${Object.entries(report)
    .map(([key, value]) => {
      const rows = Array.isArray(value) ? value.map((row) => JSON.stringify(row)) : null;
      return `${JSON.stringify(key)}: ${rows ? `[\n${rows.join(",\n")}\n]` : JSON.stringify(value, null, 2)}`;
    })
    .join(",\n")}\n}\n`;

/** Rounded down, so only a rate with nothing wrong reads 100.0%. */
const percent = (rate: Rate) => `${percentOf(rate)?.toFixed(1) ?? "–"}% (${rate.right}/${rate.of})`;
const shown = (value: unknown) => (value === undefined ? "nothing" : JSON.stringify(value));

const oneLine = (line: string) => line.replaceAll("\n", " / ");

/** How a combination broke a check, with the line. */
type Broken = Violation & { line: string };
/** What the run drew: nothing with `--bare` or `--list`. */
type Combined = { results: LineResult[]; pins: PinResult[]; seed: number; broken: Broken[] };

const problemLines = (problems: readonly Problem[]) =>
  problems.flatMap((p) => {
    const items = p.items.length ? ` (${p.items.join(", ")})` : "";
    return [
      `  ${p.status === "new" ? "NEW " : ""}${p.signature}: ${p.count}${items}`,
      ...p.examples.flatMap((e) => [
        `    ${e.id}: ${oneLine(e.line)}`,
        `      expected ${shown(e.expected)}, read ${shown(e.read)}`,
      ]),
    ];
  });

const fieldLines = (fields: Record<string, Rate>) =>
  Object.entries(fields).map(([field, rate]) => `    ${field}: ${percent(rate)}`);

const setLines = (sets: Summary["sets"], pass: "fixed" | "random") =>
  sets
    .filter((set) => set.pass === pass)
    .flatMap((set) => [
      ...Object.entries(set.sizes).map(
        ([size, rate]) => `  ${set.voice}, ${size} to a line: ${percent(rate)}`,
      ),
      `    lines wrong in a way none of their phrases is alone: ${set.joining}`,
      ...fieldLines(set.fields),
    ]);

const randomLines = ({ randomProblems, problems, sets }: Summary, { seed, broken }: Combined) => {
  const lines = ["", `Random set, which counts towards nothing: repeat it with --seed ${seed}`];
  lines.push(...setLines(sets, "random"), "  Lines that");
  for (const [check, what] of Object.entries(CHECKS)) {
    const mine = broken.filter((b) => b.check === check);
    lines.push(`    ${what}: ${mine.length}`);
    for (const b of mine.slice(0, 3)) lines.push(`      ${oneLine(b.line)}`, `        ${oneLine(b.detail)}`);
  }
  // One the rest of the run shows as new is there already.
  const shownAbove = new Set(problems.filter((p) => p.status === "new").map((p) => p.signature));
  const fresh = randomProblems.filter((p) => p.status === "new" && !shownAbove.has(p.signature));
  lines.push(`  Problems only the random set has: ${fresh.length}`, ...problemLines(fresh));
  return lines;
};

/** Each list's bare rate, and each voice's fixed-set rates with the share of lines whose joining is right. */
const ratesOf = ({ lists, sets }: Summary, all: readonly JotList[]): RateSets => {
  const rates: RateSets = {};
  for (const l of lists) {
    const bare = percentOf(l.lines);
    if (bare !== undefined) rates[l.list] = { version: l.version, bare };
  }
  for (const set of sets.filter((s) => s.pass === "fixed")) {
    const versions = Object.fromEntries(
      all.filter((l) => l.voice === set.voice).map((l) => [l.name, l.version]),
    );
    const entry: Record<string, number | Record<string, number>> = { versions };
    for (const [size, rate] of Object.entries(set.sizes)) {
      const percent = percentOf(rate);
      if (percent !== undefined) entry[size] = percent;
    }
    const lines = Object.values(set.sizes).reduce((sum, rate) => sum + rate.of, 0);
    const joining = percentOf({ right: lines - set.joining, of: lines });
    if (joining !== undefined) entry.joining = joining;
    rates[set.voice] = entry;
  }
  return rates;
};

const readFloors = (): RateSets => JSON.parse(readFileSync(FLOORS, "utf8")) as RateSets;

const floorLines = (rows: readonly Comparison[]) => [
  "",
  "Recorded rates (floor, change since)",
  ...rows.map((r) => {
    const change = r.change ?? 0;
    const against =
      r.floor === undefined
        ? "new"
        : `floor ${r.floor.toFixed(1)}%, ${change > 0 ? "+" : ""}${change.toFixed(1)}${r.under ? ", UNDER" : ""}`;
    return `  ${r.set} ${r.metric}: ${r.rate.toFixed(1)}% (${against})`;
  }),
];

/** The reviewed phrases that fail and aren't sorted as a known bug. */
const reviewedFailures = (lists: readonly JotList[], results: readonly LineResult[]) => {
  const reviewed = new Set(
    lists.flatMap((l) => l.phrases.filter((p) => p.reviewed).map((p) => `${l.name}/${p.id}`)),
  );
  return results.filter((r) => reviewed.has(`${r.list}/${r.id}`) && !r.right && r.sorted?.as !== "bug");
};

/** A git command from the repo's root; the script's own folder is a package, where root paths match nothing. */
const git = (...args: string[]) =>
  execFileSync("git", ["-C", repoRoot(), ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const repoRoot = () =>
  execFileSync("git", ["-C", ROOT, "rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();

/** Prints `text`, and adds `summary`, its Markdown, to the CI run's page when there is one. */
const publish = (text: string, summary: string) => {
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
};

/** What git said on stderr, else the error's own message. */
const gitMessage = (error: unknown) => {
  const stderr =
    error instanceof Error && "stderr" in error && typeof error.stderr === "string"
      ? error.stderr.trim()
      : "";
  return stderr || (error instanceof Error ? error.message : String(error));
};

/**
 * Whether Jot's files differ from the branch. Anything that stops the
 * comparison is printed, and counts as a difference. Only a shallow checkout
 * fetches: a shallow fetch in a full one would cut the history its worktrees
 * share.
 */
const changedFrom = (branch: string): boolean => {
  try {
    let base = `origin/${branch}`;
    if (git("rev-parse", "--is-shallow-repository") === "true") {
      git("fetch", "--no-tags", "--depth=1", "origin", branch);
      base = "FETCH_HEAD";
    }
    return git("diff", "--name-only", base, "HEAD", "--", ...JOT_PATHS).length > 0;
  } catch (error) {
    const what = `Couldn't compare with ${branch}, so the suite runs anyway. Git said:`;
    const said = gitMessage(error);
    publish(`${what}\n${said}\n`, `${what}\n\n\`\`\`\n${said}\n\`\`\`\n`);
    return true;
  }
};

const summaryText = (summary: Summary, combined: Combined | null) => {
  const { lists, sets, problems, fixed, unreached, questions } = summary;
  const lines: string[] = ["Read right"];
  for (const l of lists)
    lines.push(
      `  ${l.list} (${l.voice}, version ${l.version}): ${percent(l.lines)}`,
      ...fieldLines(l.fields),
    );
  if (combined)
    lines.push(
      "",
      ...(combined.results.length
        ? ["Read right, combined", ...setLines(sets, "fixed")]
        : ["Combined lines: none, as no two doses or symptoms of one voice can be combined yet"]),
    );
  if (fixed.length) {
    lines.push("", "Fixed: sorted as wrong, read right now (take the mark off)");
    for (const f of fixed) {
      const pin = f.pinned ? " (joining them breaks nothing; its phrases may still fail alone)" : "";
      lines.push(`  ${f.item ? `${f.item} ` : ""}${f.id}: ${oneLine(f.line)}${pin}`);
    }
  }
  if (unreached.length) {
    lines.push("", "Read right alone, still wrong combined (keep the mark)");
    for (const u of unreached)
      lines.push(
        `  ${u.item} ${u.id}: ${oneLine(u.line)}`,
        `    in ${u.lines} combined line${u.lines === 1 ? "" : "s"}, as in: ${oneLine(u.example)}`,
      );
  }
  const fresh = problems.filter((p) => p.status === "new").length;
  lines.push("", `Problems: ${fresh} new, ${problems.length - fresh} sorted`, ...problemLines(problems));
  if (questions.length) {
    lines.push("", "Questions waiting for an answer (each counts as wrong)");
    for (const q of questions) lines.push(`  ${q.id}: ${oneLine(q.line)}`, `    ${q.ask}`);
  }
  if (combined?.results.length) lines.push(...randomLines(summary, combined));
  return lines.join("\n");
};

const pickLists = (lists: JotList[], name: string | undefined): JotList[] => {
  if (name === undefined) return lists;
  const picked = lists.filter((l) => l.name === name);
  if (!picked.length) throw new Error(`No list "${name}": there is ${lists.map((l) => l.name).join(", ")}`);
  return picked;
};

/** The combinations of a run. */
type Drawn = { fixed: Combo[]; random: Combo[]; seed: number };
const drawAll = (lists: readonly JotList[], seed: number): Drawn => {
  const pool = poolOf(lists);
  return {
    fixed: drawCombos(pool, FIXED.seed, FIXED.sizes),
    random: drawCombos(pool, seed, RANDOM_SIZES),
    seed,
  };
};

const runCombined = (lists: readonly JotList[], drawn: Drawn, read: Reader): Combined => {
  const pinned = loadPinned(lists);
  const fixed = drawn.fixed.flatMap((combo) => [
    scoreCombo(combo, read, { pass: "fixed", order: "forward" }, pinned),
    scoreCombo(reversed(combo), read, { pass: "fixed", order: "reversed" }, pinned),
  ]);
  return {
    results: [
      ...fixed,
      ...drawn.random.map((combo) => scoreCombo(combo, read, { pass: "random", order: "forward" }, pinned)),
    ],
    pins: pinned.map((pin) => scorePin(pin, read)),
    seed: drawn.seed,
    broken: drawn.random.flatMap((combo) =>
      checkInvariants(combo, read).map((v) => ({ ...v, line: lineOf(combo) })),
    ),
  };
};

const main = async () => {
  const args = readArgs();
  if (args.help) return console.log(USAGE);
  if (args.brief) return console.log(`${castBrief()}\n\n${formatBrief()}`);
  if (args["if-changed"] !== undefined && !changedFrom(args["if-changed"]))
    return console.log(`Jot is unchanged from ${args["if-changed"]}: nothing to run.`);

  const all = loadLists();
  const lists = pickLists(all, args.list);
  const seed = args.seed === undefined ? Math.floor(Math.random() * SEEDS) : Number(args.seed);
  const drawn = args.bare || args.list !== undefined ? null : drawAll(all, seed);
  const read = await jotReader([
    ...lists.flatMap((list) => list.phrases.map((phrase) => phrase.line)),
    ...[...(drawn?.fixed ?? []), ...(drawn?.random ?? [])].flatMap((c) => [lineOf(c), lineOf(reversed(c))]),
  ]);
  const combined = drawn && runCombined(all, drawn, read);
  const results = [
    ...lists.flatMap((list) => list.phrases.map((phrase) => scorePhrase(list, phrase, read))),
    ...(combined?.results ?? []),
  ];
  const summary = summarize(lists, results, combined?.pins);
  const rates = ratesOf(summary, all);
  const floors = readFloors();
  const rows = compareFloors(rates, floors);
  const under = rows.filter((r) => r.under);
  const failing = reviewedFailures(lists, results);
  const text = [
    summaryText(summary, combined),
    ...floorLines(rows),
    ...(under.length
      ? [
          "",
          "Under the recorded rate",
          ...under.map((r) => `  ${r.set} ${r.metric}: ${r.rate.toFixed(1)}% under ${r.floor?.toFixed(1)}%`),
        ]
      : []),
    ...(failing.length
      ? ["", "Reviewed phrases failing", ...failing.map((r) => `  ${r.list}/${r.id}: ${oneLine(r.line)}`)]
      : []),
  ].join("\n");
  publish(text, `## Jot phrase rates\n\n\`\`\`\n${text}\n\`\`\``);
  if (args.raise) {
    writeFileSync(FLOORS, `${JSON.stringify(raiseFloors(rates, floors), null, 2)}\n`);
    console.log("\nRecorded rates raised in floors.json");
  }
  if (under.length || failing.length) process.exitCode = 1;

  const { problems, randomProblems, ...summaryRates } = summary;
  const report = {
    commit: execFileSync("git", ["-C", ROOT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    date: new Date().toISOString(),
    seeds: combined && { fixed: FIXED.seed, random: combined.seed },
    lists: Object.fromEntries(lists.map((l) => [l.name, l.version])),
    summary: summaryRates,
    failures: [...results, ...(combined?.pins ?? [])].filter((r) => !r.right),
    problems,
    random: combined && { problems: randomProblems, checks: combined.broken },
  };
  mkdirSync(`${ROOT}ci-results`, { recursive: true });
  writeFileSync(`${ROOT}${REPORT}`, reportJson(report));
  console.log(`\nReport: ${REPORT}`);
};

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
