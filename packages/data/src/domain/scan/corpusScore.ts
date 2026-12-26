import type { CorpusPage, CorpusRow } from "./corpus.fixture";
import type { ListLists } from "./medicationListRules";
import type { ListedField } from "./medicationListRules";
import type { ScanRow } from "./target";

import { medicationListTarget } from "./medicationListTarget";
import { level, scanTokens } from "./scanText";

export { CORPUS } from "./corpus.fixture";
export { FRESH } from "./fresh.fixture";
export { HELDOUT } from "./heldout.fixture";

// How right the list rules read a page of the corpus: four things a row (its name, its strength, its
// directions, whether it was stopped), one point each. A row the page doesn't have costs four, as a row
// it has and the rules missed does. For tests and for judging a change; the app never carries it.

export type PageScore = {
  id: string;
  right: number;
  of: number;
  sure: number;
  rows: number;
  /** The rows the page says were stopped that were read with no doubt of any kind: they would open ticked as current. */
  stoppedSure: string[];
  /** Rows read wrong in some value and in no doubt: they would open ticked, wrong. */
  wrongSure: string[];
  /** What is wrong, a line a row: for the person changing a rule. */
  misses: string[];
};

const said = (text: string | undefined) => scanTokens(text ?? "").join(" ");
const tight = (text: string | undefined) => said(text).replace(/\s+/g, "");
const names = (row: CorpusRow) => row.name.split("|").map((one) => one.replace(/^\?/, ""));

/** Which of the four things one read row has right. */
const points = (right: CorpusRow, { reading: { values }, doubt }: ScanRow<ListedField>) => ({
  name: right.name
    .split("|")
    .some((one) =>
      one.startsWith("?")
        ? !values.name && said(values.nameRead) === said(one.slice(1))
        : said(values.name) === said(one),
    ),
  strength: right.strength === "*" ? !!values.strength : tight(values.strength) === tight(right.strength),
  directions: right.directions.split("||").some((one) => said(values.directions) === said(one)),
  stopped: (doubt === "stopped") === !!right.stopped,
});

export function scorePage(page: CorpusPage, read: readonly ScanRow<ListedField>[]): PageScore {
  // A line offered as not read is no row the rules read: it finds no medicine and invents none.
  const left = read.filter(({ doubt }) => doubt !== "missed");
  const misses: string[] = [];
  let right = 0;
  let sure = 0;
  const stoppedSure: string[] = [];
  const wrongSure: string[] = [];
  for (const row of page.rows) {
    const at = left.findIndex(({ reading: { values } }) =>
      names(row).some((one) => said(one) === said(values.name) || said(one) === said(values.nameRead)),
    );
    if (at < 0) {
      misses.push(`missed ${JSON.stringify(row)}`);
      continue;
    }
    const [found] = left.splice(at, 1);
    const got = points(row, found!);
    if (row.stopped && !found!.doubt) stoppedSure.push(row.name);
    const wrong = Object.entries(got).flatMap(([key, ok]) => (ok ? [] : [key]));
    right += 4 - wrong.length;
    if (wrong.length && !found!.doubt) wrongSure.push(`${row.name} (${wrong.join(",")})`);
    if (!wrong.length && found!.doubt !== "unsure" && found!.doubt !== "page") sure++;
    if (wrong.length)
      misses.push(
        `wrong ${wrong.join(",")}: want ${JSON.stringify(row)} got ${JSON.stringify(found!.reading.values)} ${found!.doubt ?? ""}`,
      );
  }
  for (const extra of left) misses.push(`invented ${JSON.stringify(extra.reading.values)}`);
  return {
    id: page.id,
    right,
    of: 4 * (page.rows.length + left.length),
    sure,
    rows: page.rows.length,
    stoppedSure,
    wrongSure,
    misses,
  };
}

/** Every page of a set read with these names, and scored. */
export const scorePages = (pages: readonly CorpusPage[], lists: ListLists): PageScore[] => {
  const target = medicationListTarget({ ...lists, passes: [], now: () => new Date("2026-12-23T18:00:00Z") });
  return pages.map((page) => scorePage(page, target.readRows({ lines: level(page.lines), barcodes: [] })));
};

/** The scores as a table to read: a page a line, then the whole. */
export const scoreTable = (scores: readonly PageScore[], misses = false) => {
  const sum = (pick: (one: PageScore) => number) => scores.reduce((all, one) => all + pick(one), 0);
  const line = (id: string, right: number, of: number, sure: number, rows: number) =>
    `${id.padEnd(24)} ${String(right).padStart(3)}/${String(of).padEnd(3)} ${right === of ? "  " : "<-"} sure rows ${sure}/${rows}`;
  return [
    ...scores.flatMap((one) => [
      line(one.id, one.right, one.of, one.sure, one.rows),
      ...(misses ? one.misses.map((miss) => `    ${miss}`) : []),
    ]),
    line(
      "ALL",
      sum((one) => one.right),
      sum((one) => one.of),
      sum((one) => one.sure),
      sum((one) => one.rows),
    ),
  ].join("\n");
};
