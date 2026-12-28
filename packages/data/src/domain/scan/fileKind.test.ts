import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { drugNames, genericOfDrug, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { fileKind } from "./fileKind";
import { LAB_PAGES } from "./labPages.fixture";
import { labTarget, weighLabs } from "./labTarget";
import { medicationListTarget, weighList } from "./medicationListTarget";
import { PAGE_DRUGS, typed } from "./pages.fixture";
import { weighPaper } from "./paperParts";
import { PAPERS } from "./papers.fixture";

// Every text here is made up.

const NAMES = drugNames(PAGE_DRUGS);
const list = medicationListTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  genericOf: (name) => genericOfDrug(name, NAMES),
  nearName: (text) => nearDrug(text, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const kindOf = (lines: readonly ScanLine[]) => {
  const text = { lines, barcodes: [] };
  return fileKind({
    labs: weighLabs(labTarget.readRows(text)),
    medicines: weighList(list.readRows(text), {
      lines,
      genericOf: (name) => genericOfDrug(name, NAMES),
      label: () => ({}),
    }),
    paper: weighPaper(text),
  });
};
const RESULTS = [
  "Sodium 139 mmol/L 135-145",
  "Potassium 4.1 mmol/L 3.5-5.1",
  "Glucose 98 mg/dL 70-99",
  "Creatinine 0.9 mg/dL 0.6-1.2",
];

describe("fileKind", () => {
  it("tells a lab report by its results", () => {
    expect(kindOf(LAB_PAGES.find(({ id }) => id === "L01TablePdf")!.lines)).toBe("labResults");
    expect(kindOf(typed(...RESULTS))).toBe("labResults");
  });

  it("keeps a visit report with a few results a paper", () => {
    const visit = typed(
      "After Visit Summary",
      "Diagnoses",
      "High blood pressure",
      "Your medications",
      "Lisinopril 10 mg tablet, take 1 tablet by mouth daily",
      "Results",
      ...RESULTS,
      "Follow-up",
      "See your doctor in 2 weeks",
    );
    expect(kindOf(visit)).toBe("paperwork");
  });

  it("makes a list, a paper, a letter and too few results a paper", () => {
    const medicines = [
      "Lisinopril 10 mg tablet, take 1 tablet by mouth daily",
      "Aspirin 81 mg tablet, take 1 tablet by mouth daily",
      "Metformin 500 mg tablet, take 1 tablet twice daily",
    ];
    expect(kindOf(typed(...medicines))).toBe("paperwork");
    expect(kindOf(PAPERS.find(({ id }) => id === "DischargeTable")!.lines)).toBe("paperwork");
    expect(kindOf(typed("Dear Pat,", "It was good to see you today."))).toBe("paperwork");
    expect(kindOf(typed(...RESULTS.slice(0, 2)))).toBe("paperwork");
    expect(kindOf([])).toBe("paperwork");
  });
});
