import type { ScanLine } from "@caretook/data/domain";

import { describe, expect, it } from "vitest";
import { contactReader, contactReaderBesideOthers } from "./contactReader";

const at = (x: number, row: number, text: string): ScanLine => ({
  text,
  box: { x, y: row * 24, width: text.length * 10, height: 18 },
});
const text = (...lines: ScanLine[]) => ({ lines, barcodes: [] });

describe("contactReaderBesideOthers", () => {
  // flow2 (2026-12-24): a lab's report, headed by the doctor who ordered it and the lab's phone, went to contacts
  // where no lab reader stood beside it, a row of it shown as sure.
  it("takes a lab's report for no contacts, though a doctor and the lab head it", () => {
    const report = text(
      at(40, 0, "Pretend Valley Laboratory"),
      at(40, 1, "Lab phone: (555) 555-0134"),
      at(40, 2, "Ordering physician: Dr. Ada Madeup"),
      at(40, 4, "Test"),
      at(360, 4, "Result"),
      at(620, 4, "Units"),
      at(40, 5, "Sodium"),
      at(360, 5, "139"),
      at(620, 5, "mmol/L"),
      at(40, 6, "Potassium"),
      at(360, 6, "4.1"),
      at(620, 6, "mmol/L"),
      at(40, 7, "Glucose"),
      at(360, 7, "92"),
      at(620, 7, "mg/dL"),
    );
    expect(contactReader.weigh(report)).toBeGreaterThan(0);
    expect(contactReaderBesideOthers.weigh(report)).toBe(0);
  });

  it("weighs a page of contacts as ever", () => {
    const team = text(
      at(40, 0, "Dr. Ada Madeup, Cardiology"),
      at(40, 1, "(555) 555-0101"),
      at(40, 3, "Dr. Sam Pretend, Neurology"),
      at(40, 4, "(555) 555-0102"),
    );
    expect(contactReader.weigh(team)).toBeGreaterThan(0);
    expect(contactReaderBesideOthers.weigh(team)).toBe(contactReader.weigh(team));
  });
});
