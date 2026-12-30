import type { PaperFindField } from "./paperEvents";
import type { PaperPart } from "./paperParts";
import type { ScanRow } from "./target";

import { foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";

// The conditions a paper lists under its diagnoses, each in the paper's own words. One it says isn't there, only may
// be, is over, or is somebody else's gives no row. Nothing is explained, and no allergy is read here.

const NOT_THEIRS =
  /\b(?:no (?:sign|evidence|history|indication|acute|known)|without (?:any )?(?:evidence|signs?|indication)|negative for|denies|ruled? out|r\/o|vs|versus|possibl[ey]|probabl[ey]|suspect(?:ed|s)?|likely|presumed|maybe|may be|rule-out|differential|family history|fam hx|fh|risk (?:of|for|factors?)|at risk|resolved|sin (?:signos?|evidencia|datos)|no se (?:encontr|observ)|descart\w*|posibles?|probables?|sospecha|presunt[oa]|antecedentes? (?:familiar(?:es)?|de famili)|riesgo|resuelt[oa]s?|aftercare|encounter for|screening|status post|s\/p)\b/iu;
/**
 * A diagnosis' code beside its name: after "ICD", with a dot ("E11.9"), or one with none in brackets, first or last
 * ("(I10)"). Never what a condition is called by: a vitamin (B12), a bone of the back (T12), a test (A1C) or a gene (B27).
 */
const CODES = [
  /[([]?\bicd[- ]?(?:9|10)?(?:-?cm)?\s*:?\s*[A-Z]?\d[\dA-Z]{1,2}(?:\.[\dA-Z]{1,4})?\b[)\]]?/giu,
  /(?:^|\s)[([]?[A-TV-Z]\d[\dAB]\.[\dA-Z]{1,4}[)\]]?(?=\s|$|[-:,])/gu,
  /[([](?!A1C|B12|B27|T1[0-2])[A-TV-Z]\d[\dAB][)\]]/gu,
  /^(?!A1C|B12|B27|T1[0-2])[A-TV-Z]\d[\dAB](?=\s|[-:,])/gu,
  /\s(?!A1C|B12|B27|T1[0-2])[A-TV-Z]\d[\dAB]$/gu,
];
const MARK = /^\s*(?:\d{1,2}[.)]|[-–•*·▪◦☐☑✓])\s*/u;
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

/** A row for each condition listed under a heading of diagnoses, as printed. */
export function paperConditions(parts: readonly PaperPart[]): ScanRow<PaperFindField>[] {
  const lines: string[] = [];
  for (const part of parts) {
    if (part.kind !== "diagnoses") continue;
    let open = false;
    for (const { text } of pageRows(part.text)) {
      const before = lines.at(-1) ?? "";
      // In a list with no capitals and no marks, a small letter starts the next condition as well.
      const wrapped =
        open &&
        /^\p{Ll}/u.test(text.trim()) &&
        !MARK.test(text) &&
        (GOES_ON.test(before) || !/^\p{Ll}/u.test(before));
      if (wrapped) lines[lines.length - 1] += ` ${text.trim()}`;
      else lines.push(text.trim());
      open = !/[.;]$/.test(text.trim());
    }
  }
  const seen = new Set<string>();
  return lines.flatMap((line) => {
    if (NOT_THEIRS.test(line)) return [];
    const name = CODES.reduce((said, code) => said.replace(code, " "), line.replace(MARK, "").trim())
      .replace(/\s+/g, " ")
      .replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, "");
    const folded = foldHead(name);
    const words = folded.split(" ").filter(Boolean);
    if (!/\p{L}{3}/u.test(name) || name.length > LONGEST || words.length > MOST_WORDS || seen.has(folded))
      return [];
    // "Patient: …", a phone or a date is a line of something else.
    if (words.every((word) => HEADINGS.has(word)) || /^[^(]{2,30}:\s|\d{3}[.-]\d{4}|\bpage \d/iu.test(name))
      return [];
    seen.add(folded);
    return [{ reading: { values: { part: "condition", name }, unsure: [] }, source: line }];
  });
}
