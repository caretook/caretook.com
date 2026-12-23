import type { ScanLine, ScanText } from "./scanText";
import type { ScanReader } from "./whatIsIt";

import { describe, expect, it } from "vitest";
import { drugNames, matchDrug, nearestDrugs } from "./drugMatch";
import { SCAN_LABELS } from "./labels.fixture";
import { medicationListTarget, weighList } from "./medicationListTarget";
import { medicationTarget, weighLabel } from "./medicationTarget";
import { MEDICATION_PAGES, OTHER_PAGES, PAGE_DRUGS, typed } from "./pages.fixture";
import { level } from "./scanText";
import { whatIsIt } from "./whatIsIt";

const NAMES = drugNames(PAGE_DRUGS);
const lists = {
  matchName: (text: string) => matchDrug(text, NAMES),
  nearestNames: (text: string) => nearestDrugs(text, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
};
const label = medicationTarget({ ...lists, lookUpBarcode: () => null });
const list = medicationListTarget(lists);
const READERS: readonly ScanReader[] = [
  {
    kind: "medicationLabel",
    target: label,
    weigh: (text) => weighLabel(label.read(text), weighList(list.readRows(text))),
  },
  { kind: "medicationList", target: list, weigh: (text) => weighList(list.readRows(text)) },
];
const textOf = (lines: readonly ScanLine[]): ScanText => ({ lines: level(lines), barcodes: [] });
const kinds = (lines: readonly ScanLine[]) => whatIsIt(textOf(lines), READERS).map((reader) => reader.kind);

describe("whatIsIt", () => {
  it.each(SCAN_LABELS.map((one) => [one.id, one] as const))("takes label %s for a label only", (_, one) => {
    expect(kinds(one.lines)).toEqual(["medicationLabel"]);
  });

  it.each(MEDICATION_PAGES.map((page) => [page.id, page] as const))(
    "takes page %s for a list, and never for a label",
    (_, page) => expect(kinds(page.lines)).toEqual(["medicationList"]),
  );

  it.each(OTHER_PAGES.map((page) => [page.id, page] as const))("takes page %s for nothing", (_, page) => {
    expect(kinds(page.lines)).toEqual([]);
  });

  it("takes one medicine's line for a label, and a box's brand over its generic too", () => {
    expect(kinds(typed("Lisinopril 10 mg tablet", "Take 1 tablet by mouth daily"))).toEqual([
      "medicationLabel",
    ]);
    expect(kinds(typed("TYLENOL", "Acetaminophen 500 mg", "Take 2 tablets every 6 hours"))).toEqual([
      "medicationLabel",
    ]);
  });

  it("settles a tie by the order given, and leaves out what weighs nothing", () => {
    const reader = (kind: string, weight: number) => ({ kind, weigh: () => weight });
    const found = whatIsIt(textOf([]), [reader("a", 2), reader("b", 0), reader("c", 3), reader("d", 2)]);
    expect(found.map((one) => one.kind)).toEqual(["c", "a", "d"]);
  });
});
