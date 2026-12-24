import type { CorpusPage, CorpusRow } from "./corpus.fixture";
import type { ListedField } from "./medicationListRules";
import type { ScanRow } from "./target";

import { scanTokens } from "./scanText";

// How right the list rules read a page of the corpus: four things a row (its name, its strength, its
// directions, whether it was stopped), one point each. A row the page doesn't have costs four, as a row
// it has and the rules missed does. For tests and for judging a change; the app never carries it.

export type PageScore = { id: string; right: number; of: number; sure: number; rows: number };

const said = (text: string | undefined) => scanTokens(text ?? "").join(" ");
const tight = (text: string | undefined) => said(text).replace(/\s+/g, "");
const names = (row: CorpusRow) => row.name.split("|").map((one) => one.replace(/^\?/, ""));

/** The points one read row gets against the row that is right. */
const points = (right: CorpusRow, { reading: { values }, doubt }: ScanRow<ListedField>) => {
  const name = right.name
    .split("|")
    .some((one) =>
      one.startsWith("?")
        ? !values.name && said(values.nameRead) === said(one.slice(1))
        : said(values.name) === said(one),
    );
  const strength =
    right.strength === "*" ? !!values.strength : tight(values.strength) === tight(right.strength);
  const directions = right.directions.split("||").some((one) => said(values.directions) === said(one));
  const stopped = (doubt === "stopped") === !!right.stopped;
  return [name, strength, directions, stopped].filter(Boolean).length;
};

export function scorePage(page: CorpusPage, read: readonly ScanRow<ListedField>[]): PageScore {
  const left = [...read];
  let right = 0;
  let sure = 0;
  for (const row of page.rows) {
    const at = left.findIndex(({ reading: { values } }) =>
      names(row).some((one) => said(one) === said(values.name) || said(one) === said(values.nameRead)),
    );
    if (at < 0) continue;
    const [found] = left.splice(at, 1);
    const got = points(row, found!);
    right += got;
    if (got === 4 && found!.doubt !== "unsure") sure++;
  }
  return { id: page.id, right, of: 4 * (page.rows.length + left.length), sure, rows: page.rows.length };
}

/** The scores as a table to read: a page a line, then the whole. */
export const scoreTable = (scores: readonly PageScore[]) => {
  const sum = (pick: (one: PageScore) => number) => scores.reduce((all, one) => all + pick(one), 0);
  const line = (id: string, right: number, of: number, sure: number, rows: number) =>
    `${id.padEnd(24)} ${String(right).padStart(3)}/${String(of).padEnd(3)} ${right === of ? "  " : "<-"} sure rows ${sure}/${rows}`;
  return [
    ...scores.map((one) => line(one.id, one.right, one.of, one.sure, one.rows)),
    line(
      "ALL",
      sum((one) => one.right),
      sum((one) => one.of),
      sum((one) => one.sure),
      sum((one) => one.rows),
    ),
  ].join("\n");
};
