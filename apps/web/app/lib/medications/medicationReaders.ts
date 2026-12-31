import type {
  LabelContact,
  ListedField,
  PaperField,
  PaperRead,
  PanelType,
  ScanLanguage,
  ScannedMedication,
  ScannedPaperRow,
  ScanListTarget,
  ScanText,
  SupplementList,
} from "@caretook/data/domain";
import type { PaperSources } from "../paperwork/paperSorted";
import type { SameMedicine } from "../paperwork/paperRows";
import type { FieldWords, ManyReader, OneReader, ScreenReader } from "../scan/scanFound";

import {
  matchDrug,
  medicationListTarget,
  medicationTarget,
  genericOfDrug,
  isOtherForm,
  namesMedicine,
  nearDrug,
  nearestDrugs,
  medicineKey,
  paperOf,
  paperTarget,
  scanMemo,
  weighLabel,
  weighList,
  weighPaper,
} from "@caretook/data/domain";
import { isSameName } from "./scannedMedications";

type NamesMedicine = Required<Pick<ScreenReader, "namesMedicine">>;

/** `look` with its answers kept by text while a scan runs, up to a few thousand: then it starts over. */
const remembered = <Answer>(look: (text: string) => Answer) => {
  const kept = scanMemo<Answer>();
  return (text: string): Answer => {
    if (kept.has(text)) return kept.get(text)!;
    if (kept.size >= 4000) kept.clear();
    const answer = look(text);
    kept.set(text, answer);
    return answer;
  };
};

/**
 * The two readers of medicines, for a scan's screen: one medicine's label, and a whole medication list. Each
 * weighs with the other in view: a text that lists two medicines is no label. `names`: the long list of
 * medicine names, as far as it has loaded, and `supplements` that of supplements. `passes`: the group's med times, for a proposed schedule. `languages`:
 * the setting's, whose words alone the label is read by; the list is read by every language's.
 */
export function medicationReaders({
  names,
  supplements,
  passes,
  labelWords,
  ask,
  languages,
  contacts,
}: {
  languages?: readonly ScanLanguage[];
  names: Parameters<typeof matchDrug>[1];
  supplements?: SupplementList;
  passes: Parameters<typeof medicationListTarget>[0]["passes"];
  labelWords: FieldWords;
  /** The one question a list (the `listAsk` flag). */
  ask?: boolean;
  /** The group's own, for a label's prescriber and pharmacy: with them a live label is read over one turn. */
  contacts?: readonly LabelContact[];
}): {
  label: OneReader<"medicationLabel"> & NamesMedicine;
  list: ManyReader<"medicationList"> & NamesMedicine;
  /** The list's own target, for the review: a row's draft, and the nearest names to one it couldn't place. */
  listTarget: ScanListTarget<ListedField, ScannedMedication>;
  nearestNames: (text: string) => string[];
  /** A paper from a visit or a stay, read by the list's own names; and all of one paper (its title, its stay). */
  paper: ManyReader<"paperwork">;
  /** The paper's own target, for its check: a row's draft. */
  paperTarget: ScanListTarget<PaperField, ScannedPaperRow>;
  paperOf: (text: ScanText) => PaperRead;
  /** What `paperOf` is built from, as a web worker can be sent it (`sortPaper`). */
  sources: PaperSources;
  /**
   * Whether two names are one medicine's: as written, or a brand and its generic ("Lasix", "furosemide"). Two
   * salts or releases that each say which they are aren't; `akin` says that they are forms of one medicine.
   */
  sameMedicine: SameMedicine;
} {
  // One rule for a label and a list's row: a name read a letter or two off is the one listed medicine that
  // near (`nearDrug`), else what was read is shown with the nearest names to pick.
  // A live scan reads the same rows again five times a second, and each look goes through the whole list of
  // names: an answer is kept by the text it was given for (these readers hold one list of names).
  const nearBy = {
    any: remembered((text: string) => nearDrug(text, names)),
    otc: remembered((text: string) => nearDrug(text, names, "otc")),
    supplement: remembered((text: string) => nearDrug(text, names, "supplement")),
  };
  const lists = {
    matchName: remembered((text: string) => matchDrug(text, names)),
    nearestNames: remembered((text: string) => nearestDrugs(text, names)),
    nearName: (text: string, type?: PanelType) => nearBy[type ?? "any"](text),
  };
  const genericOf = (name: string) => genericOfDrug(name, names);
  const now = () => new Date();
  const labelTarget = medicationTarget({
    ...lists,
    supplements,
    passes,
    now,
    languages,
    ...(contacts && { turn: { contacts } }),
  });
  const listLists = { ...lists, genericOf, passes, now, ...(ask && { ask: true as const }) };
  const listTarget = medicationListTarget(listLists);
  const papers = paperTarget(listLists);
  type Name = string | null | undefined;
  const oneKey = (one: Name, other: Name) =>
    !!one?.trim() && !!other?.trim() && medicineKey(one, genericOf) === medicineKey(other, genericOf);
  const same = (one: Name, other: Name) =>
    isSameName(one, other) || (oneKey(one, other) && !isOtherForm(one!, other!, genericOf));
  const akin = (one: Name, other: Name) => oneKey(one, other) && !same(one, other);
  const holdsName = (rows: readonly string[]) => namesMedicine(rows, names);
  return {
    label: {
      kind: "medicationLabel",
      target: labelTarget,
      weigh: (text) =>
        weighLabel(labelTarget.read(text), weighList(listTarget.readRows(text), genericOf), text),
      words: labelWords,
      namesMedicine: holdsName,
    },
    list: {
      kind: "medicationList",
      target: listTarget,
      weigh: (text) => weighList(listTarget.readRows(text), genericOf),
      namesMedicine: holdsName,
    },
    listTarget,
    nearestNames: lists.nearestNames,
    paper: { kind: "paperwork", target: papers, weigh: weighPaper },
    paperTarget: papers,
    paperOf: (text) => paperOf(text, listLists),
    sources: {
      // How a medicine is commonly sold is asked by a label's facts panel alone, and a function can't be sent.
      names: { byFirst: names.byFirst, all: names.all, generic: names.generic },
      passes,
      ...(ask && { ask: true }),
    },
    sameMedicine: Object.assign(same, { akin }),
  };
}
