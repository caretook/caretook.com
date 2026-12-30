import type { LabKey } from "./labRules";
import type { PageRow } from "./pageRows";

import { labTestOf, nearLabName, plainSpecimen, urineLabName } from "../labs/labTestLookup";

// Whose a lab page's results are, urine's or blood's, where a test's printed name is both's ("Glucose"). It
// settles nothing by a heading on a page that may hold both: it parts the rows into groups, and the review asks
// "Urine or blood?" once a group. A question too many is a small loss; a value under the other's name is the fault.

/** A group of results the review asks about: which answer is the likelier, and what tells the group from others. */
export type AskedSpecimen = {
  likely: "urine" | "blood";
  group: string;
  /** The row's name as printed. */
  name: string;
  /** The line over the group, as printed; "" with none. */
  head: string;
};

/** What a row in doubt carries (`specimenAsked`), read back. */
export const askedSpecimen = (asked: string | undefined): AskedSpecimen | null => {
  const [likely, group, name = "", head = ""] = asked?.split("\n") ?? [];
  return group && (likely === "urine" || likely === "blood") ? { likely, group, name, head } : null;
};

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Words that say urine. */
const URINE = /\b(?:u a|ua|urine|urinary|urinalysis|orina|urinari[oa]|uroanalisis|urianalisis|ego)\b/;
/** The listed tests only a urinalysis has, though no name of theirs says urine. */
const URINE_ONLY =
  /^(?:specific gravity|densidad(?: especifica)?|bacterias?|yeast|levaduras?|clarity|appearance|mucus|casts?|crystals?)$/;
/** A line that parts nothing: the table's own column names, a page's number, a remark on the row over it. */
const NO_BREAK =
  /^(?:(?:(?:tests?|names?|components?|analytes?|results?|values?|units?|flags?|status|range|reference|normal|interval|your|in|previous|current|date|and|lab|pruebas?|nombre|resultados?|valor|unidad(?:es)?|rango|referencia|de|estado|fecha|final)(?: |$))+|(?:page|pagina|pag) \d+ (?:of|de) \d+|(?:comments?|notes?|footnotes?|comentarios?|notas?)\b.*)$/;

type Read = { at: number; last: number; values: Partial<Record<LabKey, string>> };
type Group = { rows: Read[]; head: string; key: string };

/** Whether a listed test is urine's by its own names. */
const isUrinesOwn = (name: string) => {
  const test = labTestOf(name);
  return (
    URINE_ONLY.test(fold(name)) ||
    (!!test && [test.name, ...test.others].some((one) => URINE.test(fold(one))))
  );
};
/** The name a row is listed under, a letter off or not, where both urine and blood have a test of that name. */
const bothHave = (name = "") => urineLabName(nearLabName(name) ?? name) !== undefined;
/** Whose a row is by what it prints itself; undefined where it could be either's, or nobody lists it. */
const ownOf = ({ values }: Read): "urine" | "blood" | undefined => {
  const name = nearLabName(values.name ?? "") ?? values.name ?? "";
  if (bothHave(name)) return plainSpecimen(name, values);
  // A page that prints "Protein, Urine" may leave the word out of blood's: it is no sign of the rows beside it.
  if (URINE.test(fold(name))) return undefined;
  if (isUrinesOwn(name)) return "urine";
  return labTestOf(name) ? "blood" : undefined;
};

/**
 * What each row of a page is marked with, by its place in `found`: `specimen` where a name both have is surely urine's,
 * `specimenAsked` where the person is asked, nothing on one that is blood's or that only one of the two has.
 *
 * - A page that nowhere speaks of urine is blood's, and nothing is asked.
 * - Any line no row was read from starts a new group, but one known to part nothing (`NO_BREAK`): whatever it says.
 * - A page is all urine's only where no row is blood's by itself, and each group that would be asked holds a row
 *   that is urine's by itself. No heading counts: "No urine received" says the word too.
 * - Else each row a test of both's, that doesn't tell by its own unit, range or words, is asked about with its group.
 */
export function specimensOf(
  lines: readonly PageRow[],
  found: readonly Read[],
  explains: (line: PageRow) => boolean,
): Partial<Record<"specimen" | "specimenAsked", string>>[] {
  const pageOf = (line: PageRow) => line.cells[0]?.page ?? 0;
  const pages = new Map<number, { groups: Group[]; speaks: boolean }>();
  let open = "";
  lines.forEach((line, at) => {
    const page = pages.get(pageOf(line)) ?? {
      groups: [{ rows: [], head: (open = ""), key: "" }],
      speaks: false,
    };
    pages.set(pageOf(line), page);
    page.speaks ||= URINE.test(fold(line.text));
    const own = found.filter((row) => row.at <= at && at <= row.last);
    if (own.length) {
      const group = page.groups.at(-1)!;
      group.key ||= `${pageOf(line)}.${at}`;
      group.rows.push(...own.filter((row) => row.at === at));
      return;
    }
    if (NO_BREAK.test(fold(line.text)) || explains(line)) return;
    // Of lines one under another the last heads the rows, but a date or a label's under one that does ("Collected:").
    const now = page.groups.at(-1)!;
    const text = line.text.trim();
    open = !now.rows.length && now.head && /[:\d]/.test(text) ? now.head : text;
    if (now.rows.length) page.groups.push({ rows: [], head: open, key: "" });
    else now.head = open;
  });
  const marks = new Map<Read, Partial<Record<"specimen" | "specimenAsked", string>>>();
  for (const { groups, speaks } of pages.values()) {
    const full = groups.filter(({ rows }) => rows.length);
    const has = (rows: readonly Read[], whose: "urine" | "blood") => rows.some((row) => ownOf(row) === whose);
    const all = full.flatMap(({ rows }) => rows);
    if (!speaks && !has(all, "urine")) continue;
    const open = (row: Read) => bothHave(row.values.name) && !ownOf(row);
    const allUrine = !has(all, "blood") && full.every(({ rows }) => !rows.some(open) || has(rows, "urine"));
    for (const { rows, head, key } of full) {
      const likely =
        URINE.test(fold(head)) || (has(rows, "urine") && !has(rows, "blood")) ? "urine" : "blood";
      for (const row of rows)
        if (bothHave(row.values.name) && (ownOf(row) === "urine" || (allUrine && open(row))))
          marks.set(row, { specimen: "urine" });
        else if (open(row))
          marks.set(row, { specimenAsked: [likely, key, row.values.name, head].join("\n") });
    }
  }
  return found.map((row) => marks.get(row) ?? {});
}
