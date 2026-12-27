import type { PaperField, PaperLists } from "./paperMedicines";
import type { FixturePaper } from "./papers.fixture";
import type { ScanRow } from "./target";

import { medicineKey } from "./drugMatch";
import { dosesOf, homeMedicines } from "./paperMedicines";
import { paperOf } from "./paperTarget";
import { paperParts } from "./paperParts";
import { level, scanTokens } from "./scanText";

// How right a paper's medicines for home are read: four things a row (its name, its strength, its directions,
// what the paper says to do), a point each. A row the paper doesn't have costs four, as one it has and the
// rules missed does. For tests and for judging a change; the app never carries it.

export type PaperScore = {
  id: string;
  right: number;
  of: number;
  /** Medicines the paper stops or holds that were read with no doubt: they would open ticked as current. */
  stoppedSure: string[];
  misses: string[];
};

const said = (text: string | undefined) => scanTokens(text ?? "").join(" ");
const tight = (text: string | undefined) => said(text).replace(/\s+/g, "");

export const homeRows = (paper: FixturePaper, lists: PaperLists): ScanRow<PaperField>[] =>
  homeMedicines(paperParts({ lines: level(paper.lines), barcodes: [] }), lists);

export function scoreHome(
  paper: FixturePaper,
  read: readonly ScanRow<PaperField>[],
  lists: PaperLists,
): PaperScore {
  // One medicine by any of its names: a salt or a brand printed with it is still it.
  const one = (name: string | undefined) => (name ? medicineKey(name, lists.genericOf) : "");
  const left = read.filter(({ doubt }) => doubt !== "missed");
  const misses: string[] = [];
  const stoppedSure: string[] = [];
  let right = 0;
  for (const row of paper.home) {
    const at = left.findIndex(({ reading: { values } }) => one(values.name) === one(row.name));
    if (at < 0) {
      misses.push(`missed ${JSON.stringify(row)}`);
      continue;
    }
    const [found] = left.splice(at, 1);
    const { values } = found!.reading;
    const got = {
      name: true,
      strength: tight(values.strength) === tight(row.strength),
      directions: row.directions === undefined || said(values.directions) === said(row.directions),
      said: values.said === row.said && tight(values.was) === tight(row.was),
    };
    if (row.said === "stop" && !found!.doubt) stoppedSure.push(row.name);
    const wrong = Object.entries(got).flatMap(([key, ok]) => (ok ? [] : [key]));
    right += 4 - wrong.length;
    if (wrong.length)
      misses.push(`wrong ${wrong.join(",")}: want ${JSON.stringify(row)} got ${JSON.stringify(values)}`);
  }
  for (const extra of left) {
    misses.push(`invented ${JSON.stringify(extra.reading.values)} from ${JSON.stringify(extra.source)}`);
    if (
      !extra.doubt &&
      paper.home.some((row) => row.said === "stop" && one(row.name) === one(extra.reading.values.name))
    )
      stoppedSure.push(extra.reading.values.name!);
  }
  return { id: paper.id, right, of: 4 * (paper.home.length + left.length), stoppedSure, misses };
}

export const givenRows = (paper: FixturePaper, lists: PaperLists): ScanRow<PaperField>[] =>
  paperOf({ lines: level(paper.lines), barcodes: [] }, lists).rows.filter(
    ({ reading }) => reading.values.part === "given",
  );

/** What is wrong in how a paper's given medicines were read: nothing, where all is right. */
export function givenMisses(
  paper: FixturePaper,
  read: readonly ScanRow<PaperField>[],
  lists: PaperLists,
): string[] {
  const one = (name: string | undefined) => (name ? medicineKey(name, lists.genericOf) : "");
  const left = [...read];
  const misses: string[] = [];
  for (const row of paper.given) {
    const at = left.findIndex(({ reading: { values } }) => one(values.name) === one(row.name));
    if (at < 0) {
      misses.push(`missed ${JSON.stringify(row)}`);
      continue;
    }
    const [found] = left.splice(at, 1);
    const doses = dosesOf(found!.reading);
    const wrong = [
      ...(tight(found!.reading.values.amount) === tight(row.amount) ? [] : ["amount"]),
      ...(JSON.stringify(doses) === JSON.stringify([...row.doses].sort()) ? [] : ["doses"]),
      ...(!!found!.doubt === !!row.doubt ? [] : ["doubt"]),
    ];
    if (wrong.length)
      misses.push(
        `wrong ${wrong.join(",")}: want ${JSON.stringify(row)} got ${JSON.stringify(found!.reading.values)} ${JSON.stringify(doses)} ${found!.doubt ?? ""}`,
      );
  }
  for (const extra of left) misses.push(`invented ${JSON.stringify(extra.reading.values)}`);
  return misses;
}
