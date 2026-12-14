import type { JotList } from "./phrases";
import type { Rate, Summary } from "./score";

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parseQuickEntry } from "../../src/db/schema/assistant/quickEntry";
import { CAST_CONTEXT, castBrief, formatBrief, loadLists } from "./phrases";
import { entriesOf, scorePhrase, summarize } from "./score";

// pnpm test:jot: how often Jot reads the made-up lines in lists/ right, per
// list and per field, with the failures grouped into problems. No database.

const USAGE = `Usage: pnpm test:jot [--list <name>] [--brief]

Reads every line of packages/data/scripts/jot/lists/ with Jot's parser and prints how many were read right.

  --list <name>  only that list
  --brief        print the cast and the format in plain words, for whoever writes a list, and stop

The whole run, every failure included, is written to ci-results/jot-report.json.`;

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const REPORT = "ci-results/jot-report.json";

const readArgs = () => {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== "--"),
    options: { list: { type: "string" }, brief: { type: "boolean" }, help: { type: "boolean", short: "h" } },
  });
  return values;
};

/** Rounded down, so only a rate with nothing wrong reads 100.0%. */
const percent = ({ right, of }: Rate) =>
  `${of ? (Math.floor((1000 * right) / of) / 10).toFixed(1) : "–"}% (${right}/${of})`;
const shown = (value: unknown) => (value === undefined ? "nothing" : JSON.stringify(value));

const summaryText = ({ lists, problems, fixed, questions }: Summary) => {
  const lines: string[] = ["Read right"];
  for (const l of lists) {
    lines.push(`  ${l.list} (${l.voice}, version ${l.version}), ${l.pass}: ${percent(l.lines)}`);
    for (const [field, rate] of Object.entries(l.fields)) lines.push(`    ${field}: ${percent(rate)}`);
  }
  if (fixed.length) {
    lines.push("", "Fixed: sorted as a bug, read right now (take the mark off)");
    for (const f of fixed) lines.push(`  ${f.item} ${f.id}: ${f.line}`);
  }
  const fresh = problems.filter((p) => p.status === "new").length;
  lines.push("", `Problems: ${fresh} new, ${problems.length - fresh} sorted`);
  for (const p of problems) {
    const items = p.items.length ? ` (${p.items.join(", ")})` : "";
    lines.push(`  ${p.status === "new" ? "NEW " : ""}${p.signature}: ${p.count}${items}`);
    for (const e of p.examples)
      lines.push(`    ${e.id}: ${e.line}`, `      expected ${shown(e.expected)}, read ${shown(e.read)}`);
  }
  if (questions.length) {
    lines.push("", "Questions waiting for an answer (each counts as wrong)");
    for (const q of questions) lines.push(`  ${q.id}: ${q.line}`, `    ${q.ask}`);
  }
  return lines.join("\n");
};

const pickLists = (name: string | undefined): JotList[] => {
  const lists = loadLists();
  if (name === undefined) return lists;
  const picked = lists.filter((l) => l.name === name);
  if (!picked.length) throw new Error(`No list "${name}": there is ${lists.map((l) => l.name).join(", ")}`);
  return picked;
};

const main = () => {
  const args = readArgs();
  if (args.help) return console.log(USAGE);
  if (args.brief) return console.log(`${castBrief()}\n\n${formatBrief()}`);

  const lists = pickLists(args.list);
  const results = lists.flatMap((list) =>
    list.phrases.map((phrase) =>
      scorePhrase(list, phrase, (line) => entriesOf(parseQuickEntry(line, CAST_CONTEXT))),
    ),
  );
  const { problems, ...summary } = summarize(lists, results);
  console.log(summaryText({ ...summary, problems }));

  const report = {
    commit: execFileSync("git", ["-C", ROOT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    date: new Date().toISOString(),
    lists: Object.fromEntries(lists.map((l) => [l.name, l.version])),
    summary,
    failures: results.filter((r) => !r.right),
    problems,
  };
  mkdirSync(`${ROOT}ci-results`, { recursive: true });
  writeFileSync(`${ROOT}${REPORT}`, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nReport: ${REPORT}`);
};

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
