import type { DrugNames, SupplementList } from "@caretook/data/domain";
import type { NewMedicineNames } from "@caretook/data/schema";

import { genericOfDrug, isDoseWord, JOINED, medicineKey, nearDrug } from "@caretook/data/domain";

export type MedicineLists = { names: DrugNames; supplements: SupplementList };

/** A listed name's generic, a supplement's being its own. */
const genericIn =
  ({ names, supplements }: MedicineLists) =>
  (name: string) =>
    genericOfDrug(name, names) ?? supplements.find(name);

/** Whether a name is a medicine's or a supplement's that the lists have. */
export const isListedMedicine = (lists: MedicineLists) => {
  const generic = genericIn(lists);
  return (name: string) => generic(name) !== null;
};

/**
 * Whose a medicine heard by any name is (`heardDoubts`): one of the group's, by its generic ("Tylenol" is their
 * acetaminophen), one of a combination of theirs, or a word of it ("lispro" is their Humalog); another the app
 * knows; or nothing known. Theirs is the longest listed name its saved one begins with ("Humalog KwikPen",
 * "Acetaminophen Extra Strength 500 mg"). With one of theirs no list has, a medicine is only known, not said to be
 * another's: it may be that one ("Paracetamol").
 */
export const whoseMedicine = (lists: MedicineLists, medications: readonly { name: string }[]) => {
  const generic = genericIn(lists);
  const keyOf = (name: string) => medicineKey(name, generic);
  const isKnown = (name: string) =>
    [name, keyOf(name)].some(
      (one) => generic(one) !== null || one.split(JOINED).every((part) => generic(part) !== null),
    );
  const listed = (name: string) => {
    const words = name.split(/\s+/).filter(Boolean);
    return words.map((_, at) => words.slice(0, words.length - at).join(" ")).find(isKnown);
  };
  const ours = medications.map(({ name }) => ({ name, listed: listed(name) }));
  const allKnown = ours.every((one) => one.listed !== undefined);
  const keys = new Set(
    ours.flatMap((one) => {
      const key = keyOf(one.listed ?? one.name);
      return [key, ...key.split(JOINED).map(keyOf)];
    }),
  );
  const words = new Set(
    ours
      .flatMap(
        (one) => `${one.name} ${generic(one.listed ?? "") ?? ""}`.toLowerCase().match(/\p{L}{4,}/gu) ?? [],
      )
      .filter((word) => !isDoseWord(word)),
  );
  return (name: string) => {
    if (generic(name) === null) return words.has(name.toLowerCase()) ? "ours" : undefined;
    return keys.has(keyOf(name)) ? "ours" : allKnown ? "other" : "known";
  };
};

/**
 * What the lists say of a medicine to add (`QuickEntryContext.newMedicines`): a listed name that is none of the
 * group's, and the one listed name near one no list has. Asked at each key typed, and the near name goes through the
 * whole list: the last answers are kept.
 */
export const newMedicineNames = (
  lists: MedicineLists,
  medications: readonly { name: string }[],
): NewMedicineNames => {
  const whose = whoseMedicine(lists, medications);
  const isListed = isListedMedicine(lists);
  const kept = new Map<string, string | null>();
  return {
    isNew: (name) => isListed(name) && whose(name) !== "ours",
    near: (name) => {
      if (isListed(name)) return null;
      const known = kept.get(name);
      if (known !== undefined) return known;
      if (kept.size >= 100) kept.clear();
      const near = nearDrug(name, lists.names);
      kept.set(name, near);
      return near;
    },
  };
};
