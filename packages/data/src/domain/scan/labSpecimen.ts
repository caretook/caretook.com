import type { LabKey } from "./labRules";
import type { PageRow } from "./pageRows";

import { DIPSTICK, labTestOf, nearLabName, plainSpecimen, urineLabName } from "../labs/labTestLookup";
import { foldHead } from "./pageColumns";
import { specimenAskedOf } from "./specimenAsked";

// Whose a lab page's results are, urine's or blood's, where a test's printed name is both's ("Glucose"). Only what a
// row prints itself settles it, never a heading nor the rows beside it, on a urinalysis neither: the rest are parted
// into groups, and the review asks "Urine or blood?" once a group. A question too many is a small loss; a value under
// the other's name is the fault.

/** Words that say urine. */
const URINE = /\b(?:u a|ua|urine|urinary|urinalysis|orina|urinari[oa]|uroanalisis|urianalisis|ego)\b/;
/** Tests only a urinalysis has: a page with one is asked about, though it never says urine. */
const URINALYSIS =
  /^(?:specific gravity|gravedad especifica|densidad|leukocyte esterase|esterasa leucocitaria|nitrites?|nitritos?|urobilinogen|urobilinogeno)\b/;
/** A table's own column names. */
const COLUMNS =
  /^(?:(?:tests?|names?|components?|analytes?|results?|values?|units?|flags?|status|range|reference|normal|interval|your|in|previous|current|date|and|lab|pruebas?|nombre|resultados?|valor|unidad(?:es)?|rango|referencia|de|estado|fecha|final)(?: |$))+$/;
/** A result as a number or a range alone. */
const NUMBER = /^[<>≤≥=]*\s*\d[\d.,]*\s*(?:\+|[-–]\s*\d[\d.,]*)?$/;

type Read = { at: number; last: number; values: Partial<Record<LabKey, string>> };
type Group = { rows: Read[]; head: string; key: string };
const nameOf = ({ values: { name = "" } }: Read) => nearLabName(name) ?? name;
/**
 * What each row of a page is marked with, by its place in `found`: `specimen` where a name both have is urine's by what
 * the row prints, `specimenAsked` where the person is asked, nothing on any other. A page that neither says urine nor
 * prints a urine test asks nothing.
 *
 * In doubt a new group begins: at any line no row was read from, and at any row whose result is no number and no
 * urine's words, which may be a heading ("Creatinine | Final"), or that is of the other kind or a test
 * again (`isApart`). Only dates (`isDates`) or a number under a row, and
 * column names over the first, don't. A table parted in two is a tap more; two kinds under one question is the fault.
 */
export function specimensOf(
  lines: readonly PageRow[],
  found: readonly Read[],
  isDates: (text: string) => boolean,
): Partial<Record<"specimen" | "specimenAsked", string>>[] {
  const pageOf = (line: PageRow) => line.cells[0]?.page ?? 0;
  const ownOf = (row: Read) => plainSpecimen(nameOf(row), row.values);
  const isUrines = (row: Read) => ownOf(row) === "urine" || URINALYSIS.test(foldHead(nameOf(row)));
  /** Whose a row looks to be, its test's own names counted ("Color, Urine"): it parts and orders, and settles nothing. */
  const looks = (row: Read) => {
    const test = labTestOf(nameOf(row));
    if (isUrines(row)) return "urine";
    if (!test || urineLabName(nameOf(row))) return ownOf(row);
    return [test.name, ...test.others].some((name) => URINE.test(foldHead(name))) ? "urine" : "blood";
  };
  /** Whether a row is of another table than those over it: the other kind's, or a test they have already. */
  const isApart = (row: Read, over: readonly Read[]) =>
    over.some(
      (one) =>
        foldHead(nameOf(one)) === foldHead(nameOf(row)) ||
        (looks(row) && looks(one) && looks(one) !== looks(row)),
    );
  const isNumber = (text: string) => NUMBER.test(text) && !isDates(text);
  const pages = new Map<number, { groups: Group[]; speaks: boolean }>();
  lines.forEach((line, at) => {
    const page = pages.get(pageOf(line)) ?? { groups: [{ rows: [], head: "", key: "" }], speaks: false };
    pages.set(pageOf(line), page);
    page.speaks ||= URINE.test(foldHead(line.text));
    const text = line.text.trim();
    const begin = (head: string) => page.groups.push({ rows: [], head, key: "" });
    const own = found.filter((row) => row.at <= at && at <= row.last);
    if (own.length) {
      const first = own.filter((row) => row.at === at);
      const mayHead = ({ values: { result = "" } }: Read) => !isNumber(result) && !DIPSTICK.test(result);
      if (first.some(mayHead)) begin(text);
      else if (first.some((row) => isApart(row, page.groups.at(-1)!.rows))) begin("");
      const group = page.groups.at(-1)!;
      group.key ||= `${pageOf(line)}.${at}`;
      group.rows.push(...first);
      return;
    }
    const now = page.groups.at(-1)!;
    const isUnder = now.rows.length > 0;
    if (isUnder && (isDates(text) || isNumber(text)) && !text.startsWith("*")) return;
    if (line.cells.length > 1 && COLUMNS.test(foldHead(text))) return void (isUnder && begin(""));
    if (isUnder) begin(text);
    // Of lines one under another the last heads the rows, but a date or a label's under one that does ("Collected:").
    else if (!now.head || !/[:\d]/.test(text)) now.head = text;
  });
  const marks = new Map<Read, Partial<Record<"specimen" | "specimenAsked", string>>>();
  for (const { groups, speaks } of pages.values()) {
    if (!speaks && !groups.some(({ rows }) => rows.some(isUrines))) continue;
    for (const { rows, head, key } of groups) {
      const likely =
        URINE.test(foldHead(head)) || rows.some((row) => looks(row) === "urine") ? "urine" : "blood";
      for (const row of rows) {
        const { name = "" } = row.values;
        if (!urineLabName(nameOf(row))) continue;
        const own = ownOf(row);
        if (own === "urine") marks.set(row, { specimen: "urine" });
        else if (!own) marks.set(row, { specimenAsked: specimenAskedOf({ likely, group: key, name, head }) });
      }
    }
  }
  return found.map((row) => marks.get(row) ?? {});
}
