import type { ListedField } from "./medicationListRules";
import type { ScannedMedication } from "./medicationTarget";
import type { PaperField, PaperLists } from "./paperMedicines";
import type { PaperStay } from "./paperMoment";
import type { PaperSaid } from "./paperParts";
import type { ScanText } from "./scanText";
import type { Reading, ScanField, ScanListTarget, ScanRow } from "./target";

import { medicineKey } from "./drugMatch";
import { markTold } from "./plainOrder";
import { paperConditions } from "./paperConditions";
import { type PaperFindField, paperEvents } from "./paperEvents";
import { gated } from "./paperGate";
import { isFoodLine } from "./paperFood";
import { isLabResult } from "./paperSure";
import { mayBeDayFirst } from "./labRules";
import { askNearTimes, medicationListTarget } from "./medicationListTarget";
import {
  dosesOf,
  givenMedicines,
  homeMedicines,
  isNobodysLine,
  notTurned,
  restOf,
  withoutTheirs,
} from "./paperMedicines";
import { prescribed, withPrescribed } from "./paperPrescribed";
import { paperDates, paperStay } from "./paperMoment";
import { joinListRows } from "./paperJoin";
import { readable } from "./paperLines";
import { paperParts } from "./paperParts";
import { pageRows } from "./pageRows";
import { mixesPapers } from "./paperWhose";

/** One row of a paper as a draft: the medicine, what the paper says to do with it, and the doses it prints. */
export type ScannedPaperRow = {
  part: "home" | "given";
  said: PaperSaid | null;
  /** The dose it had before, as printed. */
  was: string | null;
  medication: ScannedMedication;
  amount: string | null;
  route: string | null;
  every: string | null;
  /** The moments to log, each as "2026-12-18T21:00" in the paper's own clock: only those it prints. */
  doses: readonly string[];
};

/**
 * What a paper holds beside its rows. `title`: its own heading. `stay`: the days it says the stay ran. `finds`: what it
 * says that is no medicine: the stay, its conditions, the visits it prints and what is to be booked.
 */
export type PaperRead = {
  title: string | null;
  stay: PaperStay;
  rows: readonly ScanRow<PaperField>[];
  finds: readonly ScanRow<PaperFindField>[];
};

/** The days a stay ran where they are more than most run, else none. */
const longStay = ({ from, to }: PaperStay) => {
  const days = from && to ? (Date.parse(to) - Date.parse(from)) / 86_400_000 : 0;
  return days < 0 || days > 45 ? Infinity : 0;
};

/** A whole paper read: parted by its headings, each part by the reader that knows it. */
export function paperOf(printed: ScanText, lists: PaperLists): PaperRead {
  const { text: lines, asPrinted } = readable(printed, lists);
  // A portal's lines say by themselves what was done with each medicine: no heading and no reader of lists does.
  const { rows: portal, rest: text } = prescribed(lines, lists);
  const parts = paperParts(text);
  const order = paperDates(text.lines, mayBeDayFirst(text));
  // Months in hospital that are a few days with the day written first: nobody can tell which.
  const foreign = order || longStay(paperStay(parts)) > longStay(paperStay(parts, "dayFirst"));
  const stay = paperStay(parts, foreign);
  const home = homeMedicines(parts, lists);
  const given = givenMedicines(parts, lists, { stay, foreign });
  const held = new Set(
    parts.flatMap((part) => [
      part.heading,
      `${part.heading}:`,
      ...part.text.lines.map((line) => line.text.trim()),
    ]),
  );
  const keyOf = (name: string) => medicineKey(name, lists.genericOf);
  const read = joinListRows(
    withPrescribed([...home, ...restOf(parts, [...home, ...given], lists), ...given], portal, lists),
    medicationListTarget(lists)
      .readRows(text)
      .filter(({ source }) => !isNobodysLine(source))
      .map((row) => withoutTheirs(row, lists)),
    parts,
    (one, other) => keyOf(one) === keyOf(other),
  );
  // A lab's result is no medicine to take and no dose, though it names the medicine it measures.
  // A label and what it says may stand in two cells of one row.
  const mixed = mixesPapers([
    ...text.lines.map((line) => line.text),
    ...pageRows(text).flatMap(({ cells, text: row }) => (cells.length > 1 ? [row] : [])),
  ]);
  const rows = gated(
    read
      .map((row) => (row.reading.values.part === "given" ? row : notTurned(row)))
      .filter(({ doubt, source }) => !doubt || !source.split("\n").every(isLabResult)),
    parts,
    lists,
    {
      mixed,
      until: stay.to ?? stay.from,
      dropped: text.lines.map((line) => line.text.trim()).filter((line) => line && !held.has(line)),
    },
  ).filter(
    ({ reading, source }) => reading.values.part === "given" || !isFoodLine(reading.values.name, source),
  );
  return {
    title: parts.find(({ kind }) => kind === "visit")?.heading || null,
    stay,
    // One that is no plain order adds or is linked, and changes nothing the group has. The list's reader asked
    // about near med times by its own lines: directions joined since are asked about here.
    rows: markTold(
      askNearTimes(rows, lists.passes, lists.now()),
      text,
      (word) => !!lists.matchName(word)?.length,
      parts,
    ).map((row) => ({ ...row, source: asPrinted(row.source) })),
    // Of two people's pages, none is known to be this one's.
    finds: [...paperEvents(parts, { stay, foreign }), ...paperConditions(parts)].map((row) => ({
      ...row,
      source: asPrinted(row.source),
      ...(mixed && { doubt: "unsure" as const }),
    })),
  };
}

const only = (hint: string, key: PaperField): ScanField<PaperField> => ({ key, hint, rulesOnly: true });

/**
 * A paper from a visit or a hospital stay as a scan's target: a row for each medicine to take, change or stop
 * at home, and one for each medicine given during the stay. From a still only, never the live camera.
 */
export function paperTarget(lists: PaperLists): ScanListTarget<PaperField, ScannedPaperRow> {
  const list = medicationListTarget(lists);
  return {
    fields: [
      ...(list.fields as readonly ScanField<PaperField>[]),
      { key: "part", hint: "Whether it is for home or was given during the stay", quiet: true },
      only("What the paper says to do: new, continue, change, stop or hold", "said"),
      only("The dose it had before, such as 10 mg", "was"),
      only("How much was given each time, such as 1 g", "amount"),
      only("How it was given, such as IV or by mouth", "route"),
      only("How often it was given, such as every 8 hours", "every"),
      only("When it was first given", "first"),
      only("When it was last given", "last"),
      only("Every time it was given", "times"),
    ],
    rows: "many",
    readRows: (text) => paperOf(text, lists).rows,
    toDraft(reading) {
      const { values } = reading;
      return {
        part: values.part === "given" ? "given" : "home",
        said: (values.said as PaperSaid | undefined) ?? null,
        was: values.was ?? null,
        medication: list.toDraft(reading as Reading<ListedField>),
        amount: values.amount ?? null,
        route: values.route ?? null,
        every: values.every ?? null,
        doses: values.part === "given" ? dosesOf(reading) : [],
      };
    },
  };
}
