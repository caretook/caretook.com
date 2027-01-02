import type { ScanLine, ScanText } from "./scanText";
import type { ScanReader } from "./whatIsIt";

import { describe, expect, it } from "vitest";
import { contactsTarget, weighContacts } from "./contactsTarget";
import { drugNames, matchDrug, genericOfDrug, nearestDrugs } from "./drugMatch";
import { LAB_HELDOUT } from "./labHeldout.fixture";
import { LAB_PAGES } from "./labPages.fixture";
import { SCAN_LABELS } from "./labels.fixture";
import { labTarget, weighLabs } from "./labTarget";
import { medicationListTarget, weighList } from "./medicationListTarget";
import { medicationTarget, weighLabel } from "./medicationTarget";
import { PLAIN, POWDER } from "./nutritionPanels.fixture";
import { nutritionTarget, weighNutrition } from "./nutritionTarget";
import { CONTACT_PAGES, MEDICATION_PAGES, OTHER_PAGES, PAGE_DRUGS, typed } from "./pages.fixture";
import { level } from "./scanText";
import { whatIsIt } from "./whatIsIt";

const NAMES = drugNames(PAGE_DRUGS);
const lists = {
  matchName: (text: string) => matchDrug(text, NAMES),
  nearestNames: (text: string) => nearestDrugs(text, NAMES),
  genericOf: (name: string) => genericOfDrug(name, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
};
const label = medicationTarget({ ...lists });
const list = medicationListTarget(lists);
const contacts = contactsTarget();
const READERS: readonly ScanReader[] = [
  {
    kind: "medicationLabel",
    target: label,
    weigh: (text) => weighLabel(label.read(text), weighList(list.readRows(text), lists.genericOf), text),
  },
  { kind: "medicationList", target: list, weigh: (text) => weighList(list.readRows(text), lists.genericOf) },
  { kind: "contacts", target: contacts, weigh: (text) => weighContacts(contacts.readRows(text)) },
  { kind: "labResults", target: labTarget, weigh: (text) => weighLabs(labTarget.readRows(text)) },
];
const textOf = (lines: readonly ScanLine[]): ScanText => ({ lines: level(lines), barcodes: [] });
const kinds = (lines: readonly ScanLine[]) => whatIsIt(textOf(lines), READERS).map((reader) => reader.kind);

describe("whatIsIt", () => {
  it("takes a food's panel for a food first, a medicine's reading beside it, and a supplement's for no food", () => {
    const food = { kind: "nutritionLabel", target: nutritionTarget(), weigh: weighNutrition } as const;
    const all = (lines: readonly ScanLine[]) =>
      whatIsIt(textOf(lines), [...READERS, food]).map((reader) => reader.kind);
    expect(all(PLAIN).slice(0, 2)).toEqual(["nutritionLabel", "medicationLabel"]);
    // Its heading read or not.
    for (const lines of [POWDER, POWDER.slice(1)]) expect(all(lines)).toEqual(kinds(lines));
    expect(kinds(POWDER)[0]).toBe("medicationLabel");
  });

  // A label names its pharmacy and a list its prescribers: contacts may be a reading too, never the first.
  it.each(SCAN_LABELS.map((one) => [one.id, one] as const))("takes label %s for a label first", (_, one) => {
    expect(kinds(one.lines)[0]).toBe("medicationLabel");
    expect(kinds(one.lines)).not.toContain("medicationList");
  });

  it.each(MEDICATION_PAGES.map((page) => [page.id, page] as const))(
    "takes page %s for a list first, and never for a label",
    (_, page) => {
      expect(kinds(page.lines)[0]).toBe("medicationList");
      expect(kinds(page.lines)).not.toContain("medicationLabel");
    },
  );

  it.each(CONTACT_PAGES.map((page) => [page.id, page] as const))(
    "takes page %s for contacts, and for no medicine's",
    (_, page) => expect(kinds(page.lines)).toEqual(["contacts"]),
  );

  it.each([...LAB_PAGES, ...LAB_HELDOUT].map((page) => [page.id, page] as const))(
    "takes report %s for lab results first",
    (_, page) => expect(kinds(page.lines)[0]).toBe("labResults"),
  );

  it("takes a page of results among the others for lab results", () => {
    expect(kinds(OTHER_PAGES.find((page) => page.id === "Results")!.lines)).toEqual(["labResults"]);
  });

  it("takes one medicine the page says is stopped for a list of one: a label has no way to say stopped", () => {
    expect(kinds(typed("Warfarin 5 mg", "Status: stopped"))).toEqual(["medicationList"]);
    expect(kinds(typed("Warfarin 5 mg tablet - discontinued 3/2/2026"))).toEqual(["medicationList"]);
    expect(kinds(typed("Warfarin 5 mg", "Status: active"))[0]).toBe("medicationLabel");
  });

  it.each(OTHER_PAGES.filter(({ id }) => id !== "Results").map((page) => [page.id, page] as const))(
    "takes page %s for nothing",
    (_, page) => {
      expect(kinds(page.lines)).toEqual([]);
    },
  );

  it("takes one medicine's line for a label, and a box's brand over its generic too", () => {
    expect(kinds(typed("Lisinopril 10 mg tablet", "Take 1 tablet by mouth daily"))).toEqual([
      "medicationLabel",
    ]);
    expect(kinds(typed("TYLENOL", "Acetaminophen 500 mg", "Take 2 tablets every 6 hours"))).toEqual([
      "medicationLabel",
    ]);
  });

  // flow1 (2026-12-24): a sticky note that names a medicine was shown as a sure label.
  it("says a text may be a label, not that it is one, until it shows two things only a label has", () => {
    const draftOf = (lines: readonly ScanLine[]) => label.toDraft(label.read(textOf(lines)), textOf(lines));
    expect(draftOf(typed("Lisinopril 10 mg tablet", "Take 1 tablet by mouth daily")).maybe).toBe(true);
    expect(draftOf(typed("pick up lisinopril 10 mg", "ask Dr. Lark about refills")).maybe).toBe(true);
    // One such thing is in many a note; two are a label's.
    expect(draftOf(typed("Lisinopril 10 mg tablet", "Take 1 tablet by mouth daily", "QTY: 30")).maybe).toBe(
      true,
    );
    expect(
      draftOf(typed("Lisinopril 10 mg tablet", "Take 1 tablet by mouth daily", "QTY: 30", "RX# 4420917"))
        .maybe,
    ).toBeUndefined();
    expect(
      draftOf(
        typed(
          "Patient: AVERY SAMPLEWOOD",
          "Lisinopril 10 mg tablet",
          "Take 1 tablet daily",
          "Discard after 03/01/2027",
        ),
      ).maybe,
    ).toBeUndefined();
    // A label the careful rules read little of stays a question.
    for (const one of SCAN_LABELS.filter((label) => !label.hard))
      expect([one.id, draftOf(one.lines).maybe]).toEqual([one.id, undefined]);
  });

  it("takes a package's Drug Facts for a label, though it names two medicines", () => {
    const box = typed(
      "Drug Facts",
      "Active ingredients (in each tablet)",
      "Acetaminophen 500 mg",
      "Aspirin 250 mg",
      "Directions",
      "Take 2 tablets every 6 hours",
    );
    expect(kinds(box)[0]).toBe("medicationLabel");
    expect(label.toDraft(label.read(textOf(box)), textOf(box)).maybe).toBeUndefined();
  });

  it("settles a tie by the order given, and leaves out what weighs nothing", () => {
    const reader = (kind: string, weight: number) => ({ kind, weigh: () => weight });
    const found = whatIsIt(textOf([]), [reader("a", 2), reader("b", 0), reader("c", 3), reader("d", 2)]);
    expect(found.map((one) => one.kind)).toEqual(["c", "a", "d"]);
  });
});
