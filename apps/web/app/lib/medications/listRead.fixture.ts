import {
  genericOfDrug,
  matchDrug,
  medicationListTarget,
  nearDrug,
  nearestDrugs,
} from "@caretook/data/domain";
import { readFileSync } from "node:fs";
import { askOf } from "../scan/asideRows";
import { listedNames, nameLists } from "./drugNames";

const { names } = nameLists(
  listedNames(readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8")),
);
const lists = {
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
  nearName: (text: string) => nearDrug(text, names),
  passes: [],
  now: () => new Date("2026-12-26T18:00:00Z"),
};
/** The list's reader with the names the app has, and the one that asks the list's one question. */
export const today = medicationListTarget(lists);
export const asking = medicationListTarget({ ...lists, ask: true });

/** Each entry a page's lines. */
export const read = (target: typeof asking, ...pages: string[][]) =>
  target.readRows({
    lines: pages.flatMap((lines, page) => lines.map((text) => ({ text, page }))),
    barcodes: [],
  });
type Rows = ReturnType<typeof read>;
export const nameOf = ({ reading }: Rows[number]) => reading.values.name ?? reading.values.nameRead;
/** The names of the rows that open ticked, and of those a "No" to the list's question would tick. */
export const ticked = (rows: Rows) => {
  const ids = askOf(rows)?.ids ?? [];
  return rows.filter(({ doubt }, id) => !doubt || ids.includes(id)).map(nameOf);
};
