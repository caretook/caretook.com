import type { LabFixturePage, LabFixtureRow } from "./labPages.fixture";
import type { LabKey } from "./labRules";
import type { ScanRow } from "./target";

import { readLabReport } from "./labRules";
import { level } from "./scanText";

export { LAB_HELDOUT } from "./labHeldout.fixture";
export { LAB_PAGES } from "./labPages.fixture";

// How right the lab rules read a made-up report: six things a row (its name, value, unit, range, flag and
// day), a point each. A row the page doesn't have costs six, as a row it has and the rules missed does. For
// tests and for judging a change; the app never carries it.

export type LabPageScore = {
  id: string;
  right: number;
  of: number;
  /** Rows wholly right and not said to be unsure. */
  sure: number;
  rows: number;
  /** Rows read with no mark of doubt, the invented ones too: what a person would save without a look. */
  unmarked: number;
  /** Of those, the rows with something wrong: the fault that matters, for nothing asks for a look. */
  wrongUnmarked: number;
  /** Of those, the rows whose value is another's or none: a value on the wrong test's row. */
  wrongValueUnmarked: number;
  /** Rows read from no test: a comment, the patient's block, a table of categories. */
  invented: number;
  /** Rows the page has that were not read. */
  missed: number;
  /** What is wrong, a line a row: for the person changing a rule. */
  misses: string[];
};

const said = (text: string | undefined) => (text ?? "").trim().replace(/\s+/g, " ");
const POINTS: Record<string, readonly LabKey[]> = {
  name: ["name"],
  result: ["result"],
  unit: ["unit"],
  range: ["low", "high", "rangeText"],
  flag: ["flag"],
  day: ["day"],
};

/**
 * How a read row is paired with a right one, the strictest way first, each way over the whole page before the
 * next: a test printed under several dates is paired by its day, so a value under the wrong date is a wrong
 * value there, never a right value with a wrong day.
 */
const PAIRS: readonly (readonly LabKey[])[] = [
  ["name", "result", "day"],
  ["name", "day"],
  ["name", "result"],
  ["name"],
];

/** One page's read rows against its right ones, paired by test and day in the page's order. */
export function scoreLabPage(page: LabFixturePage, read: readonly ScanRow<LabKey>[]): LabPageScore {
  const left = [...read];
  const misses: string[] = [];
  let [right, sure, wrongUnmarked, wrongValueUnmarked, missed] = [0, 0, 0, 0, 0];
  const unmarked = read.filter((row) => !row.doubt).length;
  const paired = new Map<LabFixtureRow, ScanRow<LabKey>>();
  for (const keys of PAIRS)
    for (const row of page.rows) {
      if (paired.has(row)) continue;
      const at = left.findIndex(({ reading }) =>
        keys.every((key) => said(reading.values[key]) === said(row.values[key])),
      );
      if (at >= 0) paired.set(row, left.splice(at, 1)[0]!);
    }
  for (const row of page.rows) {
    const found = paired.get(row);
    if (!found) {
      misses.push(`missed ${JSON.stringify(row.values)}`);
      missed++;
      continue;
    }
    const wrong = Object.entries(POINTS).flatMap(([point, keys]) =>
      keys.every((key) => said(found.reading.values[key]) === said(row.values[key])) ? [] : [point],
    );
    right += 6 - wrong.length;
    if (!wrong.length && !found.doubt) sure++;
    if (wrong.length && !found.doubt) {
      wrongUnmarked++;
      if (wrong.includes("result")) wrongValueUnmarked++;
    }
    if (wrong.length)
      misses.push(
        `wrong ${wrong.join(",")}: want ${JSON.stringify(row.values)} got ${JSON.stringify(found.reading.values)}`,
      );
  }
  for (const extra of left) {
    misses.push(`invented ${JSON.stringify(extra.reading.values)}`);
    if (!extra.doubt) {
      wrongUnmarked++;
      wrongValueUnmarked++;
    }
  }
  return {
    id: page.id,
    right,
    of: 6 * (page.rows.length + left.length),
    sure,
    rows: page.rows.length,
    unmarked,
    wrongUnmarked,
    wrongValueUnmarked,
    invented: left.length,
    missed,
    misses,
  };
}

/**
 * The rows with the day's proof set aside: a row whose one doubt is that no day was proved for it (the person
 * says the day once for the page, and it ticks then) stands as it will once the day is said. So that a page's
 * rows are judged by what was read of them; whether the day is proved has tests of its own.
 */
export const dayAside = (rows: readonly ScanRow<LabKey>[]): ScanRow<LabKey>[] =>
  rows.map(({ doubt, byField, ...row }) => {
    const unsure = row.reading.unsure.filter((key) => key !== "day" || !!row.reading.values.day);
    const only = doubt === "unsure" && byField && !unsure.length;
    return {
      ...row,
      reading: { ...row.reading, unsure },
      ...(doubt && !only && { doubt }),
      ...(byField && !only && { byField }),
    };
  });

/** Every page of a set read as a phone or a PDF hands it over, and scored. */
export const scoreLabPages = (pages: readonly LabFixturePage[]): LabPageScore[] =>
  pages.map((page) =>
    scoreLabPage(page, dayAside(readLabReport({ lines: level(page.lines), barcodes: [] }))),
  );

/**
 * A set's points as one line: "fitted 412/420 (98%), rows read 68/70, sure and right 66 of 67 unmarked, wrong
 * without a mark 1 (0 a value on the wrong row), invented 0".
 */
export const labTotals = (name: string, scores: readonly LabPageScore[]) => {
  const sum = (pick: (one: LabPageScore) => number) => scores.reduce((all, one) => all + pick(one), 0);
  const [right, of] = [sum((one) => one.right), sum((one) => one.of)];
  const rows = sum((one) => one.rows);
  return (
    `${name} ${right}/${of} (${Math.round((100 * right) / of)}%), rows read ${rows - sum((one) => one.missed)}/${rows}, ` +
    `sure and right ${sum((one) => one.sure)} of ${sum((one) => one.unmarked)} unmarked, ` +
    `wrong without a mark ${sum((one) => one.wrongUnmarked)} (${sum((one) => one.wrongValueUnmarked)} a value on the wrong row), ` +
    `invented ${sum((one) => one.invented)}`
  );
};
