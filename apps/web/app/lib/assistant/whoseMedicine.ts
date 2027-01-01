import type { DrugNames, SupplementList } from "@caretook/data/domain";

import { genericOfDrug, isDoseWord, JOINED, medicineKey } from "@caretook/data/domain";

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
