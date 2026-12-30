import type { PaperFindField } from "./paperEvents";
import type { PaperPart } from "./paperParts";
import type { ScanRow } from "./target";

import { foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";
import { byBox } from "./paperTables";

// The conditions a paper lists under its diagnoses, each in the paper's own words. One it says isn't there, only may
// be, is over, or is somebody else's gives no row. Nothing is explained, and no allergy is read here.

const NOT_THEIRS =
  /\b(?:no (?:sign|evidence|history|indication|acute|known)|without (?:any )?(?:evidence|signs?|indication)|negative for|denies|ruled?[- ]out|r\/o|vs|versus|possibl[ey]|probabl[ey]|suspect(?:ed|s)?|likely|presumed|maybe|may be|differential|family history|fam hx|fh|risk (?:of|for|factors?)|at risk|resolved|sin (?:signos?|evidencia|datos)|no se (?:encontr|observ)|descart\w*|posibles?|probables?|sospecha|presunt[oa]|antecedentes? (?:familiar(?:es)?|de famili)|riesgo|resuelt[oa]s?|aftercare|encounter for|screening|status post|s\/p)\b/iu;
/** "No diabetes", "Sin fractura": the paper says it isn't there. */
const DENIED = /^(?:no|not|sin)\s/iu;
/** What a condition is called by, though it looks like a code: a vitamin, a virus, a bone, a test, a gene, a stage. */
const NAMED = "(?!A1C|B12|B19|B27|G3[AB]|T1[0-2])";
const BARE = "[A-TV-Z]\\d[\\dAB]";
/**
 * A diagnosis' code beside its name: after "ICD", with a dot ("E11.9"), or one with none in brackets, first or last
 * ("(I10)").
 */
const CODES = [
  /[([]?\bicd[- ]?(?:9|10)?(?:-?cm)?\s*:?\s*(?:[A-Z]\d[\dA-Z]|\d{3})(?:\.[\dA-Z]{1,4})?\b[)\]]?/giu,
  /(?:^|\s)[([]?[A-TV-Z]\d[\dAB]\.[\dA-Z]{1,4}[)\]]?(?=\s|$|[-:,])/gu,
  new RegExp(`[([]${NAMED}${BARE}[)\\]]`, "gu"),
  new RegExp(`^${NAMED}${BARE}(?=\\s|[-:,])`, "gu"),
  new RegExp(`\\s${NAMED}${BARE}$`, "gu"),
];
const MARK = /^\s*(?:\d{1,2}[.)]|[-–•*·▪◦])\s*/u;
/** A line that ends in the middle of a phrase goes on in the next. */
const GOES_ON =
  /(?:,|\b(?:of|the|a|an|and|or|with|without|to|in|on|by|due|from|de|del|la|el|los|las|y|o|con|sin|por|en))$/iu;
const HEADINGS = new Set(
  "diagnosis diagnoses code codes icd icd10 description date status problem problems condition conditions name type primary secondary principal diagnostico diagnosticos codigo descripcion fecha estado".split(
    " ",
  ),
);
/** A line of more words is a sentence about it, not its name. */
const MOST_WORDS = 12;
const LONGEST = 200;

/**
 * A row for each condition listed under a heading of diagnoses, as printed. Behind an empty box it is none where the
 * paper ticks others; where it ticks none the boxes may be its bullets, so the row waits for a look.
 */
export function paperConditions(parts: readonly PaperPart[]): ScanRow<PaperFindField>[] {
  const lines: { text: string; empty: boolean; ticks: boolean }[] = [];
  for (const part of parts) {
    if (part.kind !== "diagnoses") continue;
    const empty = new Set(part.empty);
    let open = false;
    for (const row of pageRows(part.text)) {
      const own = row.text.trim();
      for (const [at, { ticked, text: said }] of byBox(own).entries()) {
        const text = said.trim();
        const before = lines.at(-1);
        // In a list with no capitals and no marks, a small letter starts the next condition as well.
        const wrapped =
          open &&
          at === 0 &&
          ticked === null &&
          !empty.has(own) &&
          /^\p{Ll}/u.test(text) &&
          (GOES_ON.test(before!.text) || !/^\p{Ll}/u.test(before!.text));
        if (wrapped) before!.text += ` ${text}`;
        else lines.push({ text, empty: ticked === false || empty.has(own), ticks: !!part.ticks });
        open = !/[.;]$/.test(text);
      }
    }
  }
  const seen = new Set<string>();
  return lines.flatMap(({ text: line, empty, ticks }) => {
    const own = line.replace(MARK, "").trim();
    if ((empty && ticks) || NOT_THEIRS.test(line) || DENIED.test(own)) return [];
    const name = CODES.reduce((said, code) => said.replace(code, " "), own)
      .replace(/\s+/g, " ")
      .replace(/ (?=[,;])/g, "")
      .replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, "");
    const folded = foldHead(name);
    const words = folded.split(" ").filter(Boolean);
    if (!/\p{L}{3}/u.test(name) || name.length > LONGEST || words.length > MOST_WORDS || seen.has(folded))
      return [];
    // "Patient: …", a phone or a date is a line of something else.
    if (words.every((word) => HEADINGS.has(word)) || /^[^(]{2,30}:\s|\d{3}[.-]\d{4}|\bpage \d/iu.test(name))
      return [];
    seen.add(folded);
    return [
      {
        reading: { values: { part: "condition", name }, unsure: [] },
        source: line,
        ...(empty && { doubt: "unsure" as const }),
      },
    ];
  });
}
