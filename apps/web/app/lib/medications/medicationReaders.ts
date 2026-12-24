import type { ListedField, ScannedMedication, ScanListTarget } from "@caretook/data/domain";
import type { FieldWords, ManyReader, OneReader } from "../scan/scanFound";

import {
  matchDrug,
  medicationListTarget,
  medicationTarget,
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
}: {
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
  const lists = {
    matchName: (text: string) => matchDrug(text, names),
    nearestNames: (text: string) => nearestDrugs(text, names),
  };
  const now = () => new Date();
  // A label's name read a letter or two off is the one listed medicine that near; a list's row keeps what was
  // read, with the nearest names to pick, since nobody looks at a row among many as hard as at one form.
  const labelTarget = medicationTarget({
    ...lists,
    nearName: (text) => nearDrug(text, names),
    lookUpBarcode,
    passes,
    now,
  });
  const listTarget = medicationListTarget({ ...lists, passes, now });
  return {
    label: {
      kind: "medicationLabel",
      target: labelTarget,
      weigh: (text) => weighLabel(labelTarget.read(text), weighList(listTarget.readRows(text))),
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
