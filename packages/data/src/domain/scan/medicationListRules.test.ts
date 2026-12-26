import { describe, expect, it } from "vitest";
import { drugNames, genericOfDrug, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { guessMedicationType } from "./guessMedicationType";
import { TYPE_HEADINGS } from "./medicationListRules";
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
        "Rx# 4410021 Omeprazole 20 mg capsule - take 1 capsule daily",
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

  it("reads each heading of its fixed set as one type", () => {
    for (const heading of TYPE_HEADINGS) expect(guessMedicationType({ heading }), heading).not.toBeNull();
  });

  it("takes no line that only mentions a type for a heading, and none after it: a note ends the type", () => {
    for (const note of [
      "Prescribed by Dr. Sample",
      "Prescribed by:",
      "Do not take with vitamins",
      "Avoid vitamin K supplements",
      "For vitamin D deficiency",
      "Supplements: none",
      "OTC and supplements",
      "Vitamins / Over the counter",
      "Vitamins and herbs",
      "Herbal remedies",
      "Supplements bought at the store",
      "Things to ask the pharmacist:",
      "Medicines bought without a prescription",
    ])
      for (const top of [[], ["Prescriptions"]])
        expect(
          told(
            ...top,
            "Omeprazole 20 mg capsule",
            "Take 1 capsule daily",
            note,
            "Aspirin 81 mg tablet",
            "Take 1 tablet daily",
            "Acetaminophen 500 mg tablet",
            "Take 1 tablet daily",
          )
            .slice(1)
            .map(({ heading, type }) => [heading, type]),
          note,
        ).toEqual([
          [null, null],
          [null, null],
        ]);
  });

  it("carries a heading over medicines, their directions and their Rx lines, to the next heading of the set", () => {
    const types = (...lines: string[]) => told(...lines).map(({ type }) => type);
    expect(
      types(
        "Vitamins and supplements",
        "Aspirin 81 mg tablet",
        "Take daily",
        "Acetaminophen 500 mg tablet",
        "Take daily",
      ),
    ).toEqual(["supplement", "supplement"]);
    expect(
      types(
        "Prescriptions",
        "Omeprazole 20 mg capsule - take 1 capsule daily",
        "Over-the-counter (as needed):",
        "Aspirin 81 mg tablet - take 1 tablet daily",
        "Acetaminophen 500 mg tablet - take 1 tablet daily",
      ),
    ).toEqual(["prescription", "otc", "otc"]);
    // A prescription's number spelled out is a number's line, and heads nothing.
    for (const number of [
      "Prescription number: 4410020",
      "Prescription #4410020",
      "Prescription no. 4410020",
    ])
      expect(
        told(
          "Omeprazole 20 mg capsule",
          number,
          "Aspirin 81 mg tablet",
          "Take 1 tablet daily",
          "Acetaminophen 500 mg tablet",
          "Take 1 tablet daily",
        ).map(({ heading, type }) => [heading, type]),
        number,
      ).toEqual([
        [null, null],
        [null, null],
        [null, null],
      ]);
  });

  it("takes a number on a line of its own only where the page shows whose it is", () => {
    const numbers = (...lines: string[]) => told(...lines).map(({ name, rxNumber }) => [name, rxNumber]);
    // A number before the first medicine: each stands over its own.
    expect(
      numbers(
        "Rx# 4410020",
        "Omeprazole 20 mg capsule - take 1 capsule daily",
        "Aspirin 81 mg tablet - take 1 tablet daily",
        "Rx# 4410021",
        "Acetaminophen 500 mg tablet - take 1 tablet daily",
      ),
    ).toEqual([
      ["Omeprazole", "4410020"],
      ["Aspirin", null],
      ["Acetaminophen", "4410021"],
    ]);
    // One after the last and none before the first: each stands under its own.
    expect(
      numbers(
        "Omeprazole 20 mg capsule - take 1 capsule daily",
        "Rx# 4410020",
        "Aspirin 81 mg tablet - take 1 tablet daily",
        "Acetaminophen 500 mg tablet - take 1 tablet daily",
        "Rx# 4410021",
      ),
    ).toEqual([
      ["Omeprazole", "4410020"],
      ["Aspirin", null],
      ["Acetaminophen", "4410021"],
    ]);
    // Between medicines only, it may be either one's: nobody's.
    expect(
      numbers(
        "Aspirin 81 mg tablet - take 1 tablet daily",
        "Rx# 4410021",
        "Omeprazole 20 mg capsule - take 1 capsule daily",
        "Rx# 4410022",
        "Acetaminophen 500 mg tablet - take 1 tablet daily",
      ),
    ).toEqual([
      ["Aspirin", null],
      ["Omeprazole", null],
      ["Acetaminophen", null],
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
