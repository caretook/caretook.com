import type { ListedField, ScanLanguage, ScannedMedication, ScanListTarget } from "@caretook/data/domain";
import type { FieldWords, ManyReader, OneReader } from "../scan/scanFound";

import {
  matchDrug,
  medicationListTarget,
  medicationTarget,
  genericOfDrug,
  nearDrug,
  nearestDrugs,
  weighLabel,
  weighList,
} from "@caretook/data/domain";
import { lookUpBarcode } from "../scan/barcode";

/**
 * The two readers of medicines, for a scan's screen: one medicine's label, and a whole medication list. Each
 * weighs with the other in view: a text that lists two medicines is no label. `names`: the long list of
 * medicine names, as far as it has loaded. `passes`: the group's med times, for a proposed schedule.
 */
export function medicationReaders({
  names,
  passes,
  labelWords,
  languages,
}: {
  /** The languages a label is read in: the person's setting's (`scanLanguagesFor`). */
  languages: readonly ScanLanguage[];
  names: Parameters<typeof matchDrug>[1];
  passes: Parameters<typeof medicationListTarget>[0]["passes"];
  labelWords: FieldWords;
}): {
  label: OneReader<"medicationLabel">;
  list: ManyReader<"medicationList">;
  /** The list's own target, for the review: a row's draft, and the nearest names to one it couldn't place. */
  listTarget: ScanListTarget<ListedField, ScannedMedication>;
  nearestNames: (text: string) => string[];
} {
  // One rule for a label and a list's row: a name read a letter or two off is the one listed medicine that
  // near (`nearDrug`), else what was read is shown with the nearest names to pick.
  const lists = {
    matchName: (text: string) => matchDrug(text, names),
    nearestNames: (text: string) => nearestDrugs(text, names),
    nearName: (text: string) => nearDrug(text, names),
  };
  const genericOf = (name: string) => genericOfDrug(name, names);
  const now = () => new Date();
  const labelTarget = medicationTarget({ ...lists, lookUpBarcode, passes, now, languages });
  const listTarget = medicationListTarget({ ...lists, genericOf, passes, now });
  return {
    label: {
      kind: "medicationLabel",
      target: labelTarget,
      weigh: (text) => weighLabel(labelTarget.read(text), weighList(listTarget.readRows(text)), text),
      words: labelWords,
    },
    list: {
      kind: "medicationList",
      target: listTarget,
      weigh: (text) => weighList(listTarget.readRows(text)),
    },
    listTarget,
    nearestNames: lists.nearestNames,
  };
}
