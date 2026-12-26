import { describe, expect, it } from "vitest";
import { drugNames, genericOfDrug, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";
import { PAGE_DRUGS, typed } from "./pages.fixture";

// What tells a list row's type: its prescription's number, or the heading it stands under. Made-up pages.
// Aspirin, omeprazole and acetaminophen are sold both ways: their names alone guess nothing. Which rows are
// sure is the list's other tests': the quiet values change no tick and no doubt.

const NAMES = drugNames(PAGE_DRUGS);
const target = medicationListTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  nearName: (text) => nearDrug(text, NAMES),
  genericOf: (name) => genericOfDrug(name, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const told = (...lines: string[]) =>
  target.readRows({ lines: typed(...lines), barcodes: [] }).map(({ reading }) => ({
    name: reading.values.name,
    rxNumber: reading.values.rxNumber ?? null,
    heading: reading.values.heading ?? null,
    type: target.toDraft(reading).type,
  }));

describe("what tells a list row's type", () => {
  it("gives a row with an Rx number prescription, one under a vitamins heading supplement, and a bare row none", () => {
    expect(
      told(
        "Omeprazole 20 mg capsule - take 1 capsule daily",
        "Rx# 4410021",
        "Acetaminophen 500 mg tablet - take 1 tablet daily",
        "Vitamins and supplements",
        "Aspirin 81 mg tablet - take 1 tablet daily",
      ),
    ).toEqual([
      { name: "Omeprazole", rxNumber: "4410021", heading: null, type: "prescription" },
      { name: "Acetaminophen", rxNumber: null, heading: null, type: null },
      { name: "Aspirin", rxNumber: null, heading: "Vitamins and supplements", type: "supplement" },
    ]);
  });

  it("reads the number before the name on a receipt's line, and never a shop's own or an entry's", () => {
    expect(
      told("RX 4410231 OMEPRAZOLE 20MG CAP QTY 30", "RX 4410232 ASPIRIN 81MG TAB QTY 60").map(
        ({ rxNumber, type }) => [rxNumber, type],
      ),
    ).toEqual([
      ["4410231", "prescription"],
      ["4410232", "prescription"],
    ]);
    expect(
      told(
        "Corner Drug RX #114",
        "Rx 1. Omeprazole 20 mg capsule - take 1 capsule daily",
        "Rx 2. Aspirin 81 mg tablet - take 1 tablet daily",
      ).map(({ rxNumber, type }) => [rxNumber, type]),
    ).toEqual([
      [null, null],
      [null, null],
    ]);
  });

  it("reads a table's Rx column for each row", () => {
    expect(
      told(
        "Medication\tStrength\tDirections\tRx #",
        "Omeprazole\t20 mg\tTake 1 capsule daily\t4410021",
        "Aspirin\t81 mg\tTake 1 tablet daily\t",
      ).map(({ name, rxNumber, type }) => [name, rxNumber, type]),
    ).toEqual([
      ["Omeprazole", "4410021", "prescription"],
      ["Aspirin", null, null],
    ]);
  });

  it("carries a heading to the next heading only, in Spanish too", () => {
    expect(
      told(
        "Over the counter",
        "Aspirin 81 mg tablet - take 1 tablet daily",
        "Omeprazole 20 mg capsule - take 1 capsule daily",
        "Other medications",
        "Acetaminophen 500 mg tablet - take 1 tablet daily",
      ).map(({ name, type }) => [name, type]),
    ).toEqual([
      ["Aspirin", "otc"],
      ["Omeprazole", "otc"],
      ["Acetaminophen", null],
    ]);
    expect(
      told(
        "Vitaminas y suplementos",
        "Aspirin 81 mg - 1 tableta al día",
        "Omeprazole 20 mg - 1 cápsula al día",
      ).map(({ type }) => type),
    ).toEqual(["supplement", "supplement"]);
  });

  it("guesses from a name that is only ever one type, and lets what the page says win over it", () => {
    expect(
      told(
        "Lisinopril 10 mg tablet - take 1 tablet daily",
        "Supplements",
        "Metformin 500 mg tablet - take 1 tablet daily",
      ).map(({ name, type }) => [name, type]),
    ).toEqual([
      ["Lisinopril", "prescription"],
      ["Metformin", "supplement"],
    ]);
  });
});
