import type { ListedField } from "@caretook/data/domain";
import type { ReviewRow } from "../scan/reviewRows";
import type { Strong } from "./scannedMedications";

import { stopPrinted } from "@caretook/data/domain";
import { strengthKey } from "@caretook/data/schema";
import { isMedicationHere, isOtherStrength, isSameName, keptStopDay } from "./scannedMedications";

// A scanned list's line that says a medicine was stopped, where the group has that medicine: the current one its
// tick would stop, or the stopped one it already is. Pure.

type One = Strong & { id: string; startedOn?: string | null };
/** A list check's fields: the list's own, and the person's pick of a medication (`which`) where its name is several. */
export type ListCheckField = ListedField | "which";
type Row = Pick<ReviewRow<ListCheckField>, "id" | "values" | "doubt" | "source">;

/**
 * - `stop`: the one current medication the line means, which its tick stops. `day`: when, if the list prints it and it can be kept.
 *   `other`: the line's strength, where it isn't the medication's.
 * - `here`: the group has it as stopped already. Nothing to do.
 * - `pick`: more than one current medication of its name (`ids`), and nothing says which: the person does (`which`).
 * - `held`: the medicine isn't over, only on hold, or stopped on a day to come (`later`, with the day where the
 *   list prints one that can be read). Nothing to do. `strength`: none where its name is several.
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
  | { act: "here"; id: string; name: string; strength: string | null }
  | { act: "pick"; ids: readonly string[] }
  | {
      act: "held";
      id: string;
      name: string;
      strength: string | null;
      later: { day: string | null } | null;
    };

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
 * none, or another line of the page is the current one. `rows`: every row, with this one. `dayFirst`: days may be written so where the reader lives.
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
  const mine = current.filter((one) => isSameName(one.name, name));
  const was = past.filter((one) => isSameName(one.name, name));
  const here = ({ id, name, strength }: One) => ({ act: "here" as const, id, name, strength });
  // A strength they took before and the group has as stopped, beside the one they take now.
  const before = was.find((one) => isPlainlyIt(strength, one));
  if (before && mine.every((one) => isOtherStrength(strength, one))) return here(before);
  const [first] = mine;
  if (!first) {
    const same = was.find((each) => !isOtherStrength(strength, each));
    return same ? here(same) : null;
  }
  // Of several, the one it says the strength of, where that is no other's.
  const fits = mine.filter((each) => isPlainlyIt(strength, each));
  const only =
    mine.length === 1
      ? first
      : fits.length === 1 && mine.every((each) => each === fits[0] || isOtherStrength(strength, each))
        ? fits[0]
        : undefined;
  if (printed.still)
    return {
      act: "held",
      id: (only ?? first).id,
      name: (only ?? first).name,
      strength: only?.strength ?? null,
      later: printed.still === "later" ? { day: printed.day ?? null } : null,
    };
  const picked = mine.length > 1 ? mine.find((each) => each.id === row.values.which) : undefined;
  const pick = { act: "pick" as const, ids: mine.map(({ id }) => id) };
  const one = picked ?? only;
  if (!one) return pick;
  const isOther = isOtherStrength(strength, one);
  const others = rows.filter((each) => each.id !== row.id && isSameName(one.name, each.values.name));
  const isAnothers = others.some((each) =>
    each.doubt === "stopped"
      ? isOther && isPlainlyIt(each.values.strength, one)
      : // Still taken by another line: only the one this line plainly means is over.
        !(isPlainlyIt(strength, one) && isOtherStrength(each.values.strength, one)),
  );
  // The person's own word which it is stands over what the page's other lines say.
  if (isAnothers && !picked) return mine.length > 1 ? pick : null;
  return {
    act: "stop",
    id: one.id,
    name: one.name,
    strength: one.strength,
    day: keptStopDay(printed.day, one.startedOn),
    other: isOther ? strength!.trim() : null,
  };
}
