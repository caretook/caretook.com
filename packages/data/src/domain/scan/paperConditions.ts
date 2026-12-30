import type { PaperFindField } from "./paperEvents";
import type { PaperPart } from "./paperParts";
import type { ScanRow } from "./target";

import { foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";

// The conditions a paper lists under its diagnoses, each in the paper's own words. One it says isn't there, only may
// be, is over, or is somebody else's gives no row. Nothing is explained, and no allergy is read here.

const NOT_THEIRS =
  /\b(?:no (?:sign|evidence|history|indication|acute|known)|without|negative for|denies|ruled? out|r\/o|vs|versus|possibl[ey]|probabl[ey]|suspect(?:ed|s)?|likely|presumed|maybe|may be|rule-out|differential|family history|fam hx|fh|risk (?:of|for|factors?)|at risk|resolved|sin (?:signos?|evidencia|datos)|no se (?:encontr|observ)|descart\w*|posibles?|probables?|sospecha|presunt[oa]|antecedentes? (?:familiar(?:es)?|de famili)|riesgo|resuelt[oa]s?|aftercare|encounter for|screening|status post|s\/p)\b/iu;
/** A diagnosis' code beside its name ("I10", "E11.9", "(N20.1)"). */
const CODE =
  /(?:^|\s)[([]?(?:icd[- ]?(?:9|10)\w*\s*:?\s*)?[A-TV-Z]\d[\dA-Z](?:\.[\dA-Z]{1,4})?[)\]]?(?=\s|$|[-:,])/gu;
const MARK = /^\s*(?:\d{1,2}[.)]|[-–•*·▪◦☐☑✓])\s*/u;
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
      const wrapped = open && /^\p{Ll}/u.test(text.trim()) && !MARK.test(text);
      if (wrapped) lines[lines.length - 1] += ` ${text.trim()}`;
      else lines.push(text.trim());
      open = !/[.;]$/.test(text.trim());
    }
  }
  const seen = new Set<string>();
  return lines.flatMap((line) => {
    if (NOT_THEIRS.test(line)) return [];
    const name = line
      .replace(MARK, "")
      .replace(CODE, " ")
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
