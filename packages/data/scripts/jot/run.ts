import type { Combo, Sizes, Violation } from "./combos";
import type { JotList } from "./phrases";
import type { LineResult, PinResult, Problem, Rate, Reader, Summary } from "./score";

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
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
import { castBrief, formatBrief, loadLists, loadPinned } from "./phrases";
import { jotReader } from "./reader";
import { scorePhrase, summarize } from "./score";

// pnpm test:jot: how often Jot reads the made-up lines in lists/ right, per
// list and per field, on their own and several to a line, with the failures
// grouped into problems. No database.

const USAGE = `Usage: pnpm test:jot [--list <name>] [--bare] [--seed <n>] [--brief]

Reads every line of packages/data/scripts/jot/lists/ with Jot's parser and prints how many were read right. Then
it reads lines of two, three and four doses and symptoms: a fixed set, with the combinations in pinned.json, and
a random set that counts towards nothing.

  --list <name>  only that list, its lines on their own
  --bare         no combined lines
  --seed <n>     draw the random set a run printed this seed for
  --brief        print the cast and the format in plain words, for whoever writes a list, and stop

The whole run, every failure included, is written to ci-results/jot-report.json.`;

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const REPORT = "ci-results/jot-report.json";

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
const percent = ({ right, of }: Rate) =>
  `${of ? (Math.floor((1000 * right) / of) / 10).toFixed(1) : "–"}% (${right}/${of})`;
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

const summaryText = (summary: Summary, combined: Combined | null) => {
  const { lists, sets, problems, fixed, questions } = summary;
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
  console.log(summaryText(summary, combined));

  const { problems, randomProblems, ...rates } = summary;
  const report = {
    commit: execFileSync("git", ["-C", ROOT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    date: new Date().toISOString(),
    seeds: combined && { fixed: FIXED.seed, random: combined.seed },
    lists: Object.fromEntries(lists.map((l) => [l.name, l.version])),
    summary: rates,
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
