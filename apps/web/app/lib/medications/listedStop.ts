import type { ListedField } from "@caretook/data/domain";
import type { ReviewRow } from "../scan/reviewRows";
import type { Strong } from "./scannedMedications";

import { stopPrinted } from "@caretook/data/domain";
import { strengthKey } from "@caretook/data/schema";
import { isMedicationHere, isOtherStrength, isSameName, keptStopDay } from "./scannedMedications";

// A scanned list's line that says a medicine was stopped, where the group has that medicine: the current one its
// tick would stop, or the stopped one it already is. Pure.

type One = Strong & { id: string; startedOn?: string | null };
type Row = Pick<ReviewRow<ListedField>, "id" | "values" | "doubt" | "source">;

/**
 * - `stop`: the one current medication the line means, which its tick stops. `day`: when, if the list prints it and it can be kept.
 *   `other`: the line's strength, where it isn't the medication's.
 * - `here`: the group has it as stopped already. Nothing to do.
 * - `several`: more than one current medication of its name, and nothing says which.
 */
export type ListedStop =
  | {
      act: "stop";
      id: string;
      name: string;
      strength: string | null;
      day: string | null;
      other: string | null;
    }
  | { act: "here" | "several"; id: string; name: string; strength: string | null };

/** Whether both say a strength, and the same one. */
const isPlainlyIt = (strength: string | undefined, one: One) =>
  !!strengthKey(strength) && !!strengthKey(one.strength) && !isOtherStrength(strength, one);

/** What the group has of a stopped line's medicine (`isHere` of a list's rows): a current one, else a stopped one as strong. */
export const isStoppedHere = (
  values: Row["values"],
  { current, past }: { current: readonly Strong[]; past: readonly Strong[] },
) => {
  const now = isMedicationHere(values, current);
  return now || (isMedicationHere(values, past) === "here" ? ("here" as const) : false);
};

/**
 * What a stopped line says of the group's own medicines, or null where it says nothing sure of one: the group has
 * none, the medicine isn't over (`stopPrinted`), or another line of the page is the current one. `rows`: every row,
 * with this one. `dayFirst`: days may be written so where the reader lives.
 */
export function listedStop(
  row: Row,
  rows: readonly Row[],
  { current, past }: { current: readonly One[]; past: readonly One[] },
  { today, dayFirst }: { today: string; dayFirst: boolean },
): ListedStop | null {
  if (row.doubt !== "stopped") return null;
  const { strength, name } = row.values;
  const printed = stopPrinted(row.source, today, dayFirst);
  if (!printed) return null;
  const mine = current.filter((one) => isSameName(one.name, name));
  const was = past.filter((one) => isSameName(one.name, name));
  const as = (act: "here" | "several", one: One) => ({
    act,
    id: one.id,
    name: one.name,
    strength: one.strength,
  });
  // A strength they took before and the group has as stopped, beside the one they take now.
  const before = was.find((one) => isPlainlyIt(strength, one));
  if (before && mine.every((one) => isOtherStrength(strength, one))) return as("here", before);
  const [one, another] = mine;
  if (!one) {
    const same = was.find((each) => !isOtherStrength(strength, each));
    return same ? as("here", same) : null;
  }
  if (another) return as("several", one);
  const isOther = isOtherStrength(strength, one);
  const others = rows.filter((each) => each.id !== row.id && isSameName(one.name, each.values.name));
  const isAnothers = others.some((each) =>
    each.doubt === "stopped"
      ? isOther && isPlainlyIt(each.values.strength, one)
      : // Still taken by another line: only the one this line plainly means is over.
        !(isPlainlyIt(strength, one) && isOtherStrength(each.values.strength, one)),
  );
  if (isAnothers) return null;
  return {
    act: "stop",
    id: one.id,
    name: one.name,
    strength: one.strength,
    day: keptStopDay(printed.day, one.startedOn),
    other: isOther ? strength!.trim() : null,
  };
}
