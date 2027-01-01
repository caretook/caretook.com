import type { DrugNames } from "@caretook/data/domain";

import { genericOfDrug, medicineKey } from "@caretook/data/domain";

/**
 * Whose a medicine heard by any name is (`heardDoubts`): one of the group's, by its generic ("Tylenol" is their
 * acetaminophen, saved with its strength or not) or a word of it ("lispro" is their Humalog), another the app
 * knows, or nothing known.
 */
export const whoseMedicine = (names: DrugNames, medications: readonly { name: string }[]) => {
  const generic = (name: string) => genericOfDrug(name, names);
  const ours = medications.map(({ name }) => name.replace(/\s+\d.*$/, ""));
  const keys = new Set(ours.map((name) => medicineKey(name, generic)));
  const words = new Set(
    ours.flatMap((name) => (generic(name) ?? name).toLowerCase().match(/\p{L}{4,}/gu) ?? []),
  );
  return (name: string) => {
    if (generic(name) === null) return words.has(name.toLowerCase()) ? "ours" : undefined;
    return keys.has(medicineKey(name, generic)) ? "ours" : "other";
  };
};
