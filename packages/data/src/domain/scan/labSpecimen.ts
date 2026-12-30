import type { LabKey } from "./labRules";
import type { PageRow } from "./pageRows";

import { labTestOf, nearLabName, plainSpecimen, urineLabName } from "../labs/labTestLookup";
import { foldHead } from "./pageColumns";
import { specimenAskedOf } from "./specimenAsked";

// Whose a lab page's results are, urine's or blood's, where a test's printed name is both's ("Glucose"). Only what a
// row prints itself settles it, never a heading, but on a page whose rows are all urine's: the rest are parted into
// groups, and the review asks "Urine or blood?" once a group. A question too many is a small loss; a value under the other's name is
// the fault.

/** Words that say urine. */
const URINE = /\b(?:u a|ua|urine|urinary|urinalysis|orina|urinari[oa]|uroanalisis|urianalisis|ego)\b/;
/** Tests only a urinalysis has: a page with one is asked about, though it never says urine. */
const URINALYSIS =
  /^(?:specific gravity|gravedad especifica|densidad|leukocyte esterase|esterasa leucocitaria|nitrites?|nitritos?|urobilinogen|urobilinogeno)\b/;
/** What a urinalysis prints beside those, that no list has by that name: no sign of either. */
const BESIDE = /^(?:bacterias?|yeast|levaduras?|clarity|appearance|mucus|casts?|crystals?)\b/;
/** A table's own column names. */
const COLUMNS =
  /^(?:(?:tests?|names?|components?|analytes?|results?|values?|units?|flags?|status|range|reference|normal|interval|your|in|previous|current|date|and|lab|pruebas?|nombre|resultados?|valor|unidad(?:es)?|rango|referencia|de|estado|fecha|final)(?: |$))+$/;
/** A page's number, or a remark on the row over it. */
const ASIDE =
  /^(?:(?:page|pagina|pag) \d+ (?:of|de) \d+$|(?:comments?|notes?|footnotes?|comentarios?|notas?)\b)/;
/** How far a panel's report is, printed beside its heading ("Metabolic Panel | Final"): no result of a test. */
const STATUS =
  /^(?:final|finalizado|prelim\w*|parcial|completed?|complet[oa]|corrected|corregido|amended|reviewed|revisado|verified|status|estado|reported|resulted|collected|received|active)\b/;

type Read = { at: number; last: number; values: Partial<Record<LabKey, string>> };
type Group = { rows: Read[]; head: string; key: string };
/** What the report's own reader knows of a line. */
type Reader = {
  /** A footnote or a legend. */
  explains: (line: PageRow) => boolean;
  /** A text of dates alone. */
  isDates: (text: string) => boolean;
};

const nameOf = ({ values: { name = "" } }: Read) => nearLabName(name) ?? name;
/** Whether a row is no urine test by any of its names: a blood one's, or one nobody lists. */
const isOther = (row: Read) => {
  const name = nameOf(row);
  if (urineLabName(name)) return plainSpecimen(name, row.values) === "blood";
  if (URINALYSIS.test(foldHead(name)) || BESIDE.test(foldHead(name))) return false;
  const test = labTestOf(name);
  return !test || ![test.name, ...test.others].some((one) => URINE.test(foldHead(one)));
};
/** Whether a row read as a result may be a heading: a panel's status or a date for a value, or words by a name nobody lists. */
const mayHead = (row: Read, { isDates }: Reader) => {
  const { result = "" } = row.values;
  if (STATUS.test(foldHead(result)) || isDates(result)) return true;
  return !/\d/.test(result) && !labTestOf(nameOf(row)) && !urineLabName(nameOf(row));
};

/**
 * What each row of a page is marked with, by its place in `found`: `specimen` where a name both have is urine's by what
 * the row prints, `specimenAsked` where the person is asked, nothing on any other. A page that neither says urine nor
 * prints a urine test asks nothing, and nor does one all urine's: each of its rows may be (`isOther`), and each group
 * with a row in doubt holds one that surely is. No heading counts: "No urine received" says the word too.
 *
 * Any line no row was read from begins a new group, whatever it says, and so does a row that may be a heading
 * (`mayHead`). Only these don't: a remark, a page's number, dates or numbers under their row, and column names over the
 * group's first row.
 */
export function specimensOf(
  lines: readonly PageRow[],
  found: readonly Read[],
  reader: Reader,
): Partial<Record<"specimen" | "specimenAsked", string>>[] {
  const pageOf = (line: PageRow) => line.cells[0]?.page ?? 0;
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
      if (first.some((row) => mayHead(row, reader))) begin(text);
      const group = page.groups.at(-1)!;
      group.key ||= `${pageOf(line)}.${at}`;
      group.rows.push(...first);
      return;
    }
    const now = page.groups.at(-1)!;
    const isUnder = now.rows.length > 0;
    // A line in stars is a heading, whatever is in it.
    if (!/^\*.*\*$/.test(text)) {
      if (
        ASIDE.test(foldHead(text)) ||
        reader.explains(line) ||
        (isUnder && (reader.isDates(text) || !/\p{L}/u.test(text)))
      )
        return;
      if (line.cells.length > 1 && COLUMNS.test(foldHead(text))) return void (isUnder && begin(""));
    }
    if (isUnder) begin(text);
    // Of lines one under another the last heads the rows, but a date or a label's under one that does ("Collected:").
    else if (!now.head || !/[:\d]/.test(text)) now.head = text;
  });
  const marks = new Map<Read, Partial<Record<"specimen" | "specimenAsked", string>>>();
  for (const { groups, speaks } of pages.values()) {
    const ownOf = (row: Read) => plainSpecimen(nameOf(row), row.values);
    const isUrines = (row: Read) => ownOf(row) === "urine" || URINALYSIS.test(foldHead(nameOf(row)));
    if (!speaks && !groups.some(({ rows }) => rows.some(isUrines))) continue;
    const isOpen = (row: Read) => !!urineLabName(nameOf(row)) && !ownOf(row);
    const allUrine = groups.every(
      ({ rows }) => !rows.some(isOther) && (!rows.some(isOpen) || rows.some(isUrines)),
    );
    for (const { rows, head, key } of groups) {
      const likely = URINE.test(foldHead(head)) || rows.some(isUrines) ? "urine" : "blood";
      for (const row of rows) {
        const { name = "" } = row.values;
        if (!urineLabName(nameOf(row))) continue;
        const own = ownOf(row);
        if (own === "urine" || (allUrine && !own)) marks.set(row, { specimen: "urine" });
        else if (!own) marks.set(row, { specimenAsked: specimenAskedOf({ likely, group: key, name, head }) });
      }
    }
  }
  return found.map((row) => marks.get(row) ?? {});
}
