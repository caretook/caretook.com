import { describe, expect, it } from "vitest";
import { drugNames, genericOfDrug, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";
import { at, PAGE_DRUGS, typed } from "./pages.fixture";

// What tells a list row's type: its prescription's number, or its name. Made-up pages. Aspirin, omeprazole and
// acetaminophen are sold both ways: their names alone guess nothing. Which rows are sure is the list's other
// tests': the quiet number changes no tick and no doubt.

const NAMES = drugNames(PAGE_DRUGS);
const target = medicationListTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  nearName: (text) => nearDrug(text, NAMES),
  genericOf: (name) => genericOfDrug(name, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const read = (lines: ReturnType<typeof typed>) =>
  target.readRows({ lines, barcodes: [] }).map(({ reading }) => ({
    name: reading.values.name,
    rxNumber: reading.values.rxNumber ?? null,
    type: target.toDraft(reading).type,
  }));
const told = (...lines: string[]) => read(typed(...lines));
const O = "Omeprazole 20 mg capsule - take 1 capsule daily";
const A = "Aspirin 81 mg tablet - take 1 tablet daily";
const T = "Acetaminophen 500 mg tablet - take 1 tablet daily";

describe("what tells a list row's type", () => {
  it("gives a row with an Rx number prescription, a name only ever one type that type, and a bare row none", () => {
    expect(told(`Rx# 4410021 ${O}`, A, "Lisinopril 10 mg tablet - take 1 tablet daily")).toEqual([
      { name: "Omeprazole", rxNumber: "4410021", type: "prescription" },
      { name: "Aspirin", rxNumber: null, type: null },
      { name: "Lisinopril", rxNumber: null, type: "prescription" },
    ]);
  });

  it("reads a number anywhere on the medicine's own line, but none the line denies", () => {
    for (const line of [
      "Omeprazole 20 mg capsule Rx# 4410021",
      "Omeprazole 20 mg capsule - take 1 capsule daily - Rx# 4410021",
      "Omeprazole 20 mg capsule, take 1 capsule daily (Rx 4410021)",
      "Rx# 4410021 - Omeprazole 20 mg capsule",
      "Rx 4410021: Omeprazole 20 mg capsule",
      "1. Rx# 4410021 Omeprazole 20 mg capsule",
      "RX 4410021 OMEPRAZOLE 20MG CAP QTY 30",
      "Omeprazole 20 mg capsule Rx# 4410021-12345",
      "Omeprazole 20 mg capsule Rx Nbr: 4410021",
      "Omeprazol 20 mg cápsula Rx# 4410021",
      "Omeprazole 20 mg capsule - Receta N.º 4410021",
      "Omeprazole 20 mg capsule 2 refills Rx# 4410021",
      "Omeprazole 20 mg capsule Dr. Sample Rx# 4410021",
    ])
      expect(
        told(line).map(({ rxNumber, type }) => [rxNumber, type]),
        line,
      ).toEqual([["4410021", "prescription"]]);
    for (const line of [
      "Omeprazole 20 mg capsule - OTC, no longer Rx 4410021",
      "Omeprazole 20 mg - non-prescription 12345",
      "Omeprazole 20 mg capsule, was Rx# 4410021, now OTC",
      "Omeprazole 20 mg - Rx 8005550100",
      "Omeprazole 20 mg capsule Rx# 4410021 discontinued, now OTC",
      "Omeprazole 20 mg capsule OTC (old Rx# 4410021)",
      "Omeprazole 20 mg capsule - venta libre, reemplaza receta 4410021",
      "Omeprazole 20 mg capsule - Corner Drug Rx 10114",
      "Omeprazole 20 mg capsule - call Rx 5550100",
      "Omeprazole 20 mg capsule - Corner Drug Rx 5550100",
      "Omeprazole 20 mg capsule - expired Rx# 4410021",
      "Omeprazole 20 mg capsule - no longer need Rx# 4410021",
      "Omeprazole 20 mg capsule Rx# 4410021 - no prescription needed",
      "Omeprazole 20 mg - tomar 1 al día con warfarina receta 4410021",
      "Omeprazole 20 mg capsule - take 1 capsule daily with warfarin Rx# 4410021",
      "Rx 1. Omeprazole 20 mg capsule - take 1 capsule daily",
    ])
      expect(
        told(line).map(({ rxNumber }) => rxNumber),
        line,
      ).toEqual([null]);
  });

  it("gives a number on a line of its own to nobody, and no type for a heading: how far they reach isn't told", () => {
    for (const lines of [
      ["Rx# 4410020", O, A, "Rx# 4410021", T],
      [A, "Rx# 4410020", O, "Rx# 4410021", T],
      ["Corner Drug Pharmacy Rx #10114", O, A],
      ["Prescriptions", O, "OTC", A, T],
      ["Vitamins and supplements", A, "3. Vitamins", T],
    ])
      expect(
        told(...lines).map(({ rxNumber, type }) => [rxNumber, type]),
        lines.join(" / "),
      ).toEqual(lines.filter((line) => / mg /.test(line)).map(() => [null, null]));
  });

  it("types a row made of two entries by a number on either", () => {
    expect(told(A, `Rx# 4410021 ${A}`)).toEqual([
      { name: "Aspirin", rxNumber: "4410021", type: "prescription" },
    ]);
  });

  it("gives no number to the other row of the same medicine, by prescription and without", () => {
    const next = "Lisinopril 10 mg tablet Rx# 4410022 - take 1 tablet daily";
    for (const lines of [
      ["Omeprazole 40 mg capsule Rx# 4410021 - take 1 capsule daily", next, "Over the counter", O],
      [O, next, "STOP taking:", "Omeprazole 40 mg capsule Rx# 4410021"],
      [
        "Medication\tDirections\tRx #",
        "Omeprazole 40 mg\tTake 1 daily\t4410021",
        "Omeprazole 20 mg\tTake 1 daily\tOTC",
      ],
      [
        "Morning",
        "Omeprazole DR 40 mg capsule Rx# 4410021",
        "Evening",
        "Omeprazole DR 60 mg capsule Rx# 4410022",
        "As needed",
        "Omeprazole 20 mg tablet",
      ],
    ]) {
      const target20 = target
        .readRows({ lines: typed(...lines), barcodes: [] })
        .filter(({ reading: { values } }) => values.name === "Omeprazole" && values.strength === "20 mg");
      expect(
        target20.map(({ reading }) => target.toDraft(reading).type),
        lines.join(" / "),
      ).toEqual([null]);
    }
  });

  it("gives each strength of a medicine the number on its own line", () => {
    expect(
      told(
        "Morning",
        "Omeprazole 20 mg capsule Rx# 4410021",
        "Bedtime",
        "Omeprazole 40 mg capsule Rx# 4410022",
      )
        .filter(({ name }) => name === "Omeprazole")
        .map(({ rxNumber }) => rxNumber),
    ).toEqual(["4410021", "4410022"]);
  });

  it("reads a table's Rx column for each row, and only a number alone: no day, no count, no other column's cell", () => {
    const cells = (...lines: string[]) => told(...lines).map(({ rxNumber, type }) => [rxNumber, type]);
    expect(
      cells(
        "Medication\tStrength\tDirections\tRx #",
        "Omeprazole\t20 mg\tTake 1 capsule daily\t4410021",
        "Aspirin\t81 mg\tTake 1 tablet daily\t",
      ),
    ).toEqual([
      ["4410021", "prescription"],
      [null, null],
    ]);
    expect(
      cells("Medication\tRx #\tFilled", "Omeprazole 20 mg\t4410021\t2026-12-01", "Aspirin 81 mg\t2026-12-01"),
    ).toEqual([
      ["4410021", "prescription"],
      [null, null],
    ]);
    for (const cell of ["4410021-00", "Rx 4410021", "0441-0022"])
      expect(
        cells("Medication\tRx #", `Omeprazole 20 mg\t${cell}`).map(([, type]) => type),
        cell,
      ).toEqual(["prescription"]);
    // A blank cell is no lost one, and a line between tables ends the column.
    expect(
      cells(
        "Medication\tDirections\tReason\tRx #\tNotes",
        "Omeprazole 20 mg\tTake 1 capsule daily\t\t4410021\t",
        "OTC",
        "Aspirin 81 mg\tTake 1 tablet daily\t\t30045010\t",
      ),
    ).toEqual([
      ["4410021", "prescription"],
      [null, null],
    ]);
    expect(
      cells(
        "Medication\tDirections\tRx #",
        "Morning",
        "Omeprazole 20 mg\tTake 1 capsule\t4410021",
        "before breakfast",
        "Aspirin 81 mg\tTake 1 tablet daily\t4410022",
      ).map(([rx]) => rx),
    ).toEqual(["4410021", "4410022"]);
    // A pasted row that lost its empty cell: the phone after it is no number of its.
    expect(
      cells("Medication\tDirections\tRx #\tPharmacy phone", "Aspirin 81 mg\tTake 1 tablet daily\t5550100"),
    ).toEqual([[null, null]]);
    expect(cells("Medication\tDirections\tRx", "Omeprazole 20 mg\tTake 1 daily\t1000")).toEqual([
      [null, null],
    ]);
  });

  it("never gives the right one of two pasted columns the number that ends the left one's line", () => {
    for (const gap of ["\t", "     ", " "])
      expect(
        told(
          `Omeprazole 40 mg capsule Rx# 4410021${gap}Aspirin 81 mg tablet`,
          `Omeprazole 20 mg capsule Rx# 4410022${gap}Acetaminophen 500 mg tablet`,
        )
          .filter(({ name }) => name !== "Omeprazole")
          .map(({ type }) => type),
        gap,
      ).toEqual([null, null]);
    expect(
      told("Rx# 4410021 Omeprazole 40 mg capsule\tRx# 4410022 Aspirin 81 mg tablet").map(
        ({ rxNumber }) => rxNumber,
      ),
    ).toEqual(["4410021", "4410022"]);
  });

  it("reads the number of a medicine beside another, in a photo's two columns", () => {
    const rows = read([
      at(0, 0, "Rx# 4410021 Omeprazole 20 mg capsule"),
      at(500, 0, "Aspirin 81 mg tablet"),
      at(0, 2, "Lisinopril 10 mg tablet"),
      at(500, 2, "Acetaminophen 500 mg tablet"),
    ]);
    expect(Object.fromEntries(rows.map(({ name, type }) => [name, type]))).toEqual({
      Omeprazole: "prescription",
      Aspirin: null,
      Lisinopril: "prescription",
      Acetaminophen: null,
    });
  });
});
