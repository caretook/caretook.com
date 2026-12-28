import { describe, expect, it } from "vitest";
import { medicationListTarget } from "./medicationListTarget";
import { paperListsOf } from "./paperLists.fixture";
import { h, p, paper, PAPER_DRUGS, title } from "./papers.fixture";
import { paperOf } from "./paperTarget";
import { level } from "./scanText";

// A made-up clinic paper: medicines told in sentences, and a list under a heading that names no medicines.

const LISTS = paperListsOf([...PAPER_DRUGS, "Famotidine", "Hydrocortisone", "Levothyroxine"]);
const REPORT = {
  lines: level(
    paper([
      [
        title("Larkspur Skin Clinic"),
        h("Plan"),
        p(
          "At home, start prednisone 10 mg once a day for 5 days, and continue ibuprofen 200 mg twice a day.",
        ),
        h("Chart summary"),
        p(
          "Levothyroxine 50 mcg tablet, once a day before breakfast.",
          "Hydrocortisone 1% cream, twice a day on the elbows.",
          "Hydrocortisone 1% ointment, twice a day on the heels.",
          "Famotidine 20 mg tablet, at bedtime.",
        ),
        h("Medicines given during your visit"),
        p("Ketorolac 15 mg IV Not given"),
      ],
    ]),
  ),
  barcodes: [],
};
const rows = paperOf(REPORT, LISTS).rows.filter(({ reading }) => reading.values.part === "home");
const named = (name: string) => rows.filter(({ reading }) => reading.values.name === name);

describe("a paper's medicines by both readers", () => {
  it("has every medicine the list's reader finds, each once", () => {
    const listed = medicationListTarget(LISTS)
      .readRows(REPORT)
      .map(({ reading }) => reading.values.name);
    for (const name of ["Levothyroxine", "Famotidine"]) {
      expect(listed).toContain(name);
      expect(named(name)).toHaveLength(1);
    }
    for (const name of ["Prednisone", "Ibuprofen"]) expect(named(name)).toHaveLength(1);
  });

  it("has a cream and an ointment of one name as two", () => {
    const forms = named("Hydrocortisone").map(({ reading }) => reading.values.form);
    expect(new Set(forms).size).toBe(2);
    expect(forms).toHaveLength(2);
  });

  it("has the directions the list's reader found on a line the paper's reader took only the dose from", () => {
    expect(named("Famotidine")[0]!.reading.values.directions).toMatch(/at bedtime/);
  });

  it("has every one of them in doubt", () => {
    for (const name of ["Levothyroxine", "Famotidine", "Hydrocortisone"])
      for (const row of named(name)) expect(row.doubt).toBeTruthy();
  });

  it("has nothing for home that the clinic's own record names", () => {
    expect(named("Ketorolac")).toEqual([]);
  });
});
