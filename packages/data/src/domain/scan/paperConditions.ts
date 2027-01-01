import type { PaperFindField } from "./paperEvents";
import type { PaperPart } from "./paperParts";
import type { ScanRow } from "./target";

import { foldHead } from "./pageColumns";
import { pageRows } from "./pageRows";
import { isStamp, withoutSigner } from "./paperStamps";
import { byBox } from "./paperTables";

// The conditions a paper lists under its diagnoses, each in the paper's own words. One it says isn't there, only may
// be, is over, or is somebody else's gives no row. Nothing is explained, and no allergy is read here.

const NOT_THEIRS =
  /\b(?:no (?:sign|evidence|history|indication|acute|known)|without (?:any )?(?:evidence|signs?|indication)|negative for|denies|ruled?[- ]out|r\/o|vs|versus|possibl[ey]|probabl[ey]|suspect(?:ed|s)?|likely|presumed|maybe|may be|differential|family history|fam hx|fh|risk (?:of|for|factors?)|at risk|resolved|sin (?:signos?|evidencia|datos)|no se (?:encontr|observ)|descart\w*|posibles?|probables?|sospecha|presunt[oa]|antecedentes? (?:familiar(?:es)?|de famili)|riesgo|resuelt[oa]s?|aftercare|encounter for|encounters for|pdf|screening|status post|s\/p)\b/iu;
/** "No diabetes", "Sin fractura": the paper says it isn't there. */
const DENIED = /^(?:no|not|sin)\s/iu;
/** "Left wrist - no fracture" says so too, but "Diabetes - no retinopathy" doesn't: which it is waits for a look. */
const DENIES_AFTER = /(?::|\s[-–—])\s*(?:no|sin)\s/iu;
/** What a condition is called by, though it looks like a code: a vitamin, a virus, a bone, a test, a gene, a stage. */
const NAMED = "(?!A1C|B12|B19|B27|G3[AB]|T1[0-2])";
const BARE = "[A-TV-Z]\\d[\\dAB]";
/** Right after one of these a code is what the name ends in ("Lesion at T10.5"). */
const LEADS_ON = /\b(?:of|at|in|on|to|from|near|between|above|below|de|del|en|al|desde|entre|sobre)\s*$/iu;
/**
 * A diagnosis' code beside its name: after "ICD", with a dot ("E11.9"), or one with none in brackets, first or last
 * ("(I10)"). `alone`: nothing but its place says that it is a code.
 */
const CODES: readonly { code: RegExp; alone?: true }[] = [
  {
    code: /[([]?\bicd[- ]?(?:9|10)?(?:-?cm)?\s*:?\s*(?:[A-Z]\d[\dA-Z]|\d{3})(?:\.[\dA-Z]{1,4})?\b[)\]]?/giu,
  },
  { code: /(?:^|\s)[([]?[A-TV-Z]\d[\dAB]\.[\dA-Z]{1,4}[)\]]?(?=\s|$|[-:,])/gu },
  { code: new RegExp(`[([]${NAMED}${BARE}[)\\]]`, "gu") },
  // The older codes, in brackets and with their dot: "(844.9)".
  { code: /[([]\d{3}\.\d{1,2}[)\]]/gu },
  { code: new RegExp(`^${NAMED}${BARE}(?=\\s|[-:,])`, "gu"), alone: true },
  { code: new RegExp(`\\s${NAMED}${BARE}(?=$|[,;])`, "gu"), alone: true },
];
/** A line without its codes. `unsure`: what was taken, or left standing, may be a code or a part of the name. */
const withoutCodes = (line: string) => {
  let unsure = false;
  const text = CODES.reduce(
    (said, { code, alone }) =>
      said.replace(code, (found: string, at: number) => {
        const kept = !/[([]|icd/iu.test(found) && LEADS_ON.test(said.slice(0, at));
        if (kept || alone) unsure = true;
        return kept ? found : " ";
      }),
    line,
  );
  return { text, unsure };
};
/** A month from a date column, alone on its line: "Jun-2030". */
const MONTH_ALONE =
  /^(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec|ene|abr|ago|set|dic)\p{L}*\.?[-\s/]+\d{4}$/iu;
const hasCode = (line: string) => withoutCodes(line).text !== line;
/** A provider column's cell with no letters: "Okafor, Lena", or with the first name wrapped under it, "Okafor Varga,". */
const PROVIDER_CELL = /^\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)?,(?: (\p{Lu}[\p{L}'’-]+)(?: \p{Lu}\.?)?)?$/u;
/** One with the letters of a title, and the first name to come: "Ostrow, ARNP". */
const LETTERED_CELL = /^\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)?, ?(?:\p{Lu}[\p{Lu}.-]{1,7}|PhD|PharmD)$/u;
const MARK = /^\s*(?:\d{1,2}[.)]|[-–•*·▪◦])\s*/u;
/** A line that ends in the middle of a phrase goes on in the next. */
const JOINS =
  /\b(?:of|the|a|an|and|or|with|without|to|in|on|by|due|from|de|del|la|el|los|las|y|o|con|sin|por|en)$/iu;
/** But "a" before a code is the last of a name ("hepatitis a, B15.9"). */
const NAME_ENDS = /\ba$/iu;
const HEADINGS = new Set(
  "diagnosis diagnoses code codes icd icd10 description date status problem problems condition conditions name type primary secondary principal diagnostico diagnosticos codigo descripcion fecha estado".split(
    " ",
  ),
);
const isDenied = (line: string) => NOT_THEIRS.test(line) || DENIED.test(line.replace(MARK, "").trim());
/** A line of more words is a sentence about it, not its name. */
const MOST_WORDS = 12;
const LONGEST = 200;

/**
 * A row for each condition listed under a heading of diagnoses, as printed. Behind an empty box it is none where the
 * paper ticks others; where it ticks none the boxes may be its bullets, so the row waits for a look.
 */
export function paperConditions(parts: readonly PaperPart[]): ScanRow<PaperFindField>[] {
  const lines: { text: string; empty: boolean; ticks: boolean; unsure?: true }[] = [];
  /** The first names of the providers printed beside the conditions: one may stand alone, wrapped under its cell. */
  const firsts = new Set<string>();
  for (const part of parts) {
    if (part.kind !== "diagnoses") continue;
    const empty = new Set(part.empty);
    let open = false;
    /** Where a provider's cell stands whose first name is to come, wrapped under it. */
    let wrapped: number | undefined;
    for (const row of pageRows(part.text)) {
      const own = row.text.trim();
      const [left, right, ...more] = row.cells;
      if (
        wrapped !== undefined &&
        !right &&
        left?.box &&
        left.box.x >= wrapped &&
        /^\p{Lu}[\p{L}'’.-]+$/u.test(own)
      ) {
        wrapped = undefined;
        continue;
      }
      // Beside a condition with its code, another column's "Okafor, Lena" is who wrote it down.
      const provider =
        left && right && !more.length && hasCode(left.text) ? PROVIDER_CELL.exec(right.text.trim()) : null;
      const isLettered = !!left && !!right && !more.length && LETTERED_CELL.test(right.text.trim());
      if (provider || isLettered)
        wrapped = provider?.[1] && !isLettered ? undefined : right?.box && right.box.x - right.box.height;
      const line = provider ? left!.text.trim() : own;
      for (const [at, { ticked, text: said }] of byBox(line).entries()) {
        const { text, first, unsure: signed } = withoutSigner(said.trim());
        if (first) firsts.add(first);
        if (!text || isStamp(said) || MONTH_ALONE.test(text)) continue;
        const before = lines.at(-1);
        // Small letters after an unfinished line go on from it, or in a list with no capitals start the next
        // condition: only a line that can't end where it does says which, so any other waits for a look.
        // Two lines with a code each are two conditions, but where the first ends in a joining word: a comma between
        // them only parts them.
        const ends = before ? [before.text, withoutCodes(before.text).text.trim()] : [];
        const comma = ends.some((one) => one.endsWith(","));
        const coded = !!before && hasCode(before.text) && hasCode(text);
        const joins = ends
          .map((one) => one.replace(/[\s,]+$/u, ""))
          .some((one) => JOINS.test(one) && !(coded && NAME_ENDS.test(one)));
        const unfinished = joins || (comma && !coded);
        const after =
          open &&
          at === 0 &&
          ticked === null &&
          !empty.has(own) &&
          /^\p{Ll}/u.test(text) &&
          (unfinished || !coded || (comma && (!!before.unsure || isDenied(before.text))));
        const goesOn = after && unfinished;
        // What a comma follows on from something denied may be denied with it, a code of its own or not.
        const unsure = after && !goesOn && { unsure: true as const };
        if (goesOn || (after && !coded && !/^\p{Ll}/u.test(before!.text)))
          Object.assign(before!, {
            text: `${before!.text} ${text}`,
            ...unsure,
            ...(signed && { unsure: true as const }),
          });
        else
          lines.push({
            text,
            empty: ticked === false || empty.has(own),
            ticks: !!part.ticks,
            ...unsure,
            ...(signed && { unsure: true as const }),
          });
        open = !/[.;]$/.test(text);
      }
    }
  }
  const seen = new Set<string>();
  return lines.flatMap(({ text: line, empty, ticks, unsure }) => {
    const own = line.replace(MARK, "").trim();
    if ((empty && ticks) || isDenied(line) || firsts.has(own)) return [];
    const { text: bare, unsure: maybeCode } = withoutCodes(own);
    const name = bare
      .replace(/\s+/g, " ")
      .replace(/ (?=[,;])/g, "")
      .replace(/([,;])[,;]+/g, "$1")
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
        ...((empty || unsure || maybeCode || DENIES_AFTER.test(own)) && { doubt: "unsure" as const }),
      },
    ];
  });
}
