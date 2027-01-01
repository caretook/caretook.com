import type { PaperFindField } from "./paperEvents";
import type { PaperPart } from "./paperParts";
import type { ScanRow } from "./target";

import { foldHead } from "./pageColumns";
import { paperMoment } from "./paperMoment";
import { isStamp, providerCell } from "./paperStamps";

// A chart's export prints its planned encounters a column at a time, a cell a line: first what each visit is, then,
// often under another heading, when each is. So no line holds a visit: the nth day goes with the nth visit.

const PLANNED = /^planned (?:encounters?|visits?|appointments?)$/;
const ANY_PLANNED = /^planned \p{L}+$/u;
/** A visit's first cell: its kind, then its type and length ("Medical; New Patient - 20 Min -"). */
const WHAT = /^\p{L}[\p{L} ]{2,24};\s*(?=\p{L})/u;
const LENGTH = /\s*-\s*\d{1,3}\s*min(?:utes?)?\.?(?:\s*-)?\s*/iu;
const START = /^start\s*:\s*(.+)$/iu;
/** A clock with its zone glued on, alone: the hour where the visit is. */
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)(?::\d{2})?\s*(?:[-+]\d{2}:?\d{2}|Z)$/u;
const REQUEST = /^appointment request$/;
/** How many lines under its day a visit's clock may stand. */
const CLOCK_UNDER = 2;
const PLACE = /\b(?:clinic|center|centre|hospital|practice|associates|office|building|cl[ií]nica|centro)\b/iu;

/** The visits such an export plans, each with its day and hour; none where the paper has no such table. */
export function plannedVisits(parts: readonly PaperPart[]): ScanRow<PaperFindField>[] {
  const lines = parts
    .flatMap(({ heading, text }) => [heading, ...text.lines.map((line) => line.text)])
    .map((line) => line.trim())
    .filter((line) => line && !isStamp(line) && !/^https?:/i.test(line));
  const from = lines.findIndex((line) => PLANNED.test(foldHead(line)));
  if (from < 0) return [];
  const whats: string[][] = [];
  const whens: { when: string; who?: string; source: string[] }[] = [];
  let open = true;
  for (let at = from + 1; at < lines.length; at++) {
    const line = lines[at]!;
    const start = START.exec(line)?.[1];
    if (start) {
      open = false;
      const { day } = paperMoment(start);
      const under = lines
        .slice(at + 1, at + 1 + CLOCK_UNDER)
        .findIndex((one, i, all) => CLOCK.test(one) && all.slice(0, i).every((other) => !START.test(other)));
      if (!day || under < 0) continue;
      const clock = CLOCK.exec(lines[at + 1 + under]!)!;
      const who = providerCell(lines[at + 2 + under] ?? "");
      whens.push({
        when: `${day}T${clock[1]}:${clock[2]}`,
        ...(who && { who }),
        source: lines.slice(at, at + 2 + under + (who ? 1 : 0)),
      });
      at += 1 + under;
    } else if (ANY_PLANNED.test(foldHead(line))) open = PLANNED.test(foldHead(line));
    else if (open && WHAT.test(line)) whats.push([line]);
    else if (open && whats.length && !REQUEST.test(foldHead(line))) whats.at(-1)!.push(line);
  }
  // With more of one than of the other nobody can tell whose day is whose.
  const paired = whats.length === whens.length;
  return whens.map(({ when, who, source }, i) => {
    const [first = "", ...more] = paired ? whats[i]! : [];
    const where = more.length && PLACE.test(more.at(-1)!) ? more.at(-1) : undefined;
    const why = (where ? more.slice(0, -1) : more).join(" ");
    const kind = first.replace(WHAT, "").replace(LENGTH, " ").trim();
    const name = [kind, why].filter(Boolean).join(" - ").slice(0, 200) || who;
    return {
      reading: {
        values: {
          part: "visit",
          ...(name && { name }),
          when,
          ...(who && { who }),
          ...(where && { where }),
        },
        unsure: [],
      },
      source: [...(paired ? whats[i]! : []), ...source].join("\n"),
      ...((!paired || whens.length > 1) && { doubt: "unsure" as const }),
    };
  });
}
