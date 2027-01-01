import type { PaperField, PaperLists } from "./paperMedicines";
import type { PaperSaid } from "./paperParts";
import type { ScanLine, ScanText } from "./scanText";
import type { ScanRow } from "./target";

import { medicineKey } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";

// A patient portal's lines of what was prescribed, each opening with what was done, said twice, the second time
// with no space before the name: "Rx New NewSertraline 50 mg Tab 1 tablet orally daily #30 tablet RFx1". They stand
// anywhere in a visit's note, under whatever heading.

const OPENS =
  /^\s*Rx\s+(?:(New)\s*New|(D\/C|Discontinued?)\s*Discontinued?|(Refill|Renew)\s*(?:Refill|Renew))\s*(?=[\p{Lu}\d])/u;
/** How many were given out and how many refills: nothing of how it is taken. */
const GIVEN_OUT = /\s*#\s?\d[\d.,]*(?:\s+\p{L}+)?|\s*\bRFx?\s?\d+\b/giu;
const ENDS = /\bRFx?\s?\d+\s*$/iu;
/** The most printed lines one of them runs over. */
const MOST_LINES = 4;

export type Prescribed = {
  rows: ScanRow<PaperField>[];
  /** The paper without these lines. */
  rest: ScanText;
};

/** The medicines a paper's portal lines start, stop and refill, each with its printed lines. */
export function prescribed(text: ScanText, lists: PaperLists): Prescribed {
  const rows: ScanRow<PaperField>[] = [];
  const rest: ScanLine[] = [];
  const target = medicationListTarget(lists);
  for (let at = 0; at < text.lines.length; at++) {
    const line = text.lines[at]!;
    const opens = OPENS.exec(line.text);
    if (!opens) {
      rest.push(line);
      continue;
    }
    const own = [line.text.trim()];
    while (!ENDS.test(own.at(-1)!) && own.length < MOST_LINES) {
      const next = text.lines[at + 1]?.text.trim() ?? "";
      // A wrapped line goes on in small letters or with a number, and a new one opens anew.
      if (!/^[\p{Ll}\d#(]|^RFx?\s?\d/u.test(next) || OPENS.test(next)) break;
      own.push(next);
      at++;
    }
    const said: PaperSaid = opens[1] ? "new" : opens[2] ? "stop" : "continue";
    const plain = own.join(" ").slice(opens[0].length).replace(GIVEN_OUT, "").trim();
    const [row] = target
      .readRows({ lines: [{ ...line, text: plain }], barcodes: [] })
      .filter(({ doubt, reading: { values } }) => doubt !== "missed" && (values.name || values.nameRead));
    if (!row) {
      rest.push(...text.lines.slice(at - own.length + 1, at + 1));
      continue;
    }
    const { byField: _, ...read } = row;
    rows.push({
      ...(said === "stop" ? read : row),
      reading: { ...row.reading, values: { ...row.reading.values, part: "home", said } },
      source: own.join("\n"),
      ...(said === "stop" && { doubt: "stopped" as const }),
    });
  }
  return { rows, rest: rows.length ? { ...text, lines: rest } : text };
}

/**
 * A paper's rows with those of its portal lines: what such a line did stands over what the paper's own words say of
 * the same medicine, but another strength of it is a row of its own.
 */
export function withPrescribed(
  rows: readonly ScanRow<PaperField>[],
  lines: readonly ScanRow<PaperField>[],
  lists: PaperLists,
): ScanRow<PaperField>[] {
  const keyOf = ({ reading: { values } }: ScanRow<PaperField>) => {
    const name = values.name ?? values.nameRead;
    return name ? medicineKey(name, lists.genericOf) : null;
  };
  const tight = (strength: string | undefined) => strength?.replace(/\s+/g, "").toLowerCase();
  const isSaid = (row: ScanRow<PaperField>) =>
    row.reading.values.part === "home" &&
    lines.some(
      (one) =>
        keyOf(one) === keyOf(row) &&
        (!row.reading.values.strength ||
          tight(one.reading.values.strength) === tight(row.reading.values.strength)),
    );
  return [...rows.filter((row) => !isSaid(row)), ...lines];
}
