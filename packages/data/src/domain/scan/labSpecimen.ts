import type { LabKey } from "./labRules";
import type { PageRow } from "./pageRows";

import { foldHead } from "./pageColumns";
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

/** Words that say urine. */
const URINE = /\b(?:u a|ua|urine|urinary|urinalysis|orina|urinari[oa]|uroanalisis|urianalisis|ego)\b/;
/** What only a urinalysis has: a row of it proves the bare names beside it urine's. Never a name blood's panels print ("pH"). */
const URINALYSIS =
  /^(?:specific gravity|gravedad especifica|densidad|leukocyte esterase|esterasa leucocitaria|nitrites?|nitritos?|urobilinogen|urobilinogeno)\b/;
/** What a urinalysis prints beside those, that no list has by that name. */
const BESIDE = /^(?:bacterias?|yeast|levaduras?|clarity|appearance|mucus|casts?|crystals?)\b/;
/** A table's own column names. */
const COLUMNS =
  /^(?:(?:tests?|names?|components?|analytes?|results?|values?|units?|flags?|status|range|reference|normal|interval|your|in|previous|current|date|and|lab|pruebas?|nombre|resultados?|valor|unidad(?:es)?|rango|referencia|de|estado|fecha|final)(?: |$))+$/;
/** A page's number, or a remark on the row over it. */
const ASIDE =
  /^(?:(?:page|pagina|pag) \d+ (?:of|de) \d+$|(?:comments?|notes?|footnotes?|comentarios?|notas?)\b)/;
const MONTHS =
  /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/g;
/** Numbers alone, dates too: an earlier result's, printed under its row. */
const NUMBERS = (text: string) => /^[\d ]+$/.test(foldHead(text).replace(MONTHS, "").trim());

type Read = { at: number; last: number; values: Partial<Record<LabKey, string>> };
type Group = { rows: Read[]; head: string; key: string };

/** Whether a listed test has a name that says urine: a bare one ("pH") proves nothing either way. */
const mayBeUrines = (name: string) => {
  const test = labTestOf(name);
  return !!test && [test.name, ...test.others].some((one) => URINE.test(foldHead(one)));
};
/** The name a row is listed under, a letter off or not, where both urine and blood have a test of that name. */
const bothHave = (name = "") => urineLabName(nearLabName(name) ?? name) !== undefined;
const nameOf = ({ values: { name = "" } }: Read) => nearLabName(name) ?? name;
/** Whose a row is by what it prints itself; undefined where it could be either's, or nobody lists it. */
const ownOf = (row: Read): "urine" | "blood" | undefined => {
  const name = nameOf(row);
  if (bothHave(name)) return plainSpecimen(name, row.values);
  if (URINALYSIS.test(foldHead(name))) return "urine";
  return labTestOf(name) && !mayBeUrines(name) && !BESIDE.test(foldHead(name)) ? "blood" : undefined;
};
/** Whether nobody knows a row's name: it may be a heading read as a result. */
const isUnknown = (row: Read) => {
  const name = nameOf(row);
  return ![
    labTestOf(name),
    bothHave(name),
    URINALYSIS.test(foldHead(name)),
    BESIDE.test(foldHead(name)),
  ].some(Boolean);
};

/**
 * What each row of a page is marked with, by its place in `found`: `specimen` where a name both have is surely urine's,
 * `specimenAsked` where the person is asked, nothing on one that is blood's or that only one of the two has.
 *
 * - A page that nowhere speaks of urine is blood's, and nothing is asked.
 * - Any line no row was read from starts a new group, whatever it says: but a remark, a page's number, numbers under
 *   their row, and column names over the group's first row. So does a row nobody lists with no number for a result
 *   ("Basic Metabolic Panel | Final").
 * - A page is all urine's only where no row is blood's by itself or unknown, and each group that would be asked holds
 *   a row that is urine's by itself. No heading counts: "No urine received" says the word too.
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
    page.speaks ||= URINE.test(foldHead(line.text));
    const own = found.filter((row) => row.at <= at && at <= row.last);
    if (own.length) {
      if (own.some((row) => row.at === at && isUnknown(row) && !/\d/.test(row.values.result ?? ""))) {
        open = line.text.trim();
        page.groups.push({ rows: [], head: open, key: "" });
      }
      const group = page.groups.at(-1)!;
      group.key ||= `${pageOf(line)}.${at}`;
      group.rows.push(...own.filter((row) => row.at === at));
      return;
    }
    const now = page.groups.at(-1)!;
    const text = line.text.trim();
    const starred = /^\*.*\*$/.test(text);
    if (!starred && (ASIDE.test(foldHead(text)) || explains(line))) return;
    if (now.rows.length && NUMBERS(text)) return;
    if (!starred && line.cells.length > 1 && COLUMNS.test(foldHead(text))) {
      // Column names again begin another table, under no heading.
      if (now.rows.length) page.groups.push({ rows: [], head: (open = ""), key: "" });
      return;
    }
    // Of lines one under another the last heads the rows, but a date or a label's under one that does ("Collected:").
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
    const allUrine =
      !has(all, "blood") &&
      !all.some(isUnknown) &&
      full.every(({ rows }) => !rows.some(open) || has(rows, "urine"));
    for (const { rows, head, key } of full) {
      const likely =
        URINE.test(foldHead(head)) || (has(rows, "urine") && !has(rows, "blood")) ? "urine" : "blood";
      for (const row of rows)
        if (bothHave(row.values.name) && (ownOf(row) === "urine" || (allUrine && open(row))))
          marks.set(row, { specimen: "urine" });
        else if (open(row))
          marks.set(row, { specimenAsked: [likely, key, row.values.name, head].join("\n") });
    }
  }
  return found.map((row) => marks.get(row) ?? {});
}
