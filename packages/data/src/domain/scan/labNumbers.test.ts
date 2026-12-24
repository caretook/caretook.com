import { describe, expect, it } from "vitest";
import { readLabReport } from "./labRules";
import { typed } from "./pages.fixture";

// A printed number is saved as the page's own decimal mark says it, never as the device's would read it: the
// reader hands the number over beside the printed words. Every value is made up.

const numbers = (...lines: string[]) =>
  readLabReport({ lines: typed(...lines), barcodes: [] }).map(({ reading: { values, unsure } }) => [
    values.result,
    values.resultIs?.split("\n")[1] ?? null,
    values.lowIs?.split("\n")[1] ?? null,
    values.highIs?.split("\n")[1] ?? null,
    unsure.filter((key) => key !== "day").sort(),
  ]);
const SPANISH = "Prueba\tResultado\tUnidades\tValores de referencia";
const ENGLISH = "Test\tResult\tUnits\tReference Range";

describe("a number a device could read another way", () => {
  it("is handed over as the page's own decimal mark says it: a point page's comma parts thousands", () => {
    expect(
      numbers(
        "Fecha de toma: 9 de enero de 2026",
        SPANISH,
        "Plaquetas\t312,000\t/uL\t150,000 - 400,000",
        "Leucocitos\t8,900\t/uL\t4,500 - 11,000",
        "Potasio\t4.1\tmmol/L\t3.5 - 5.1",
      ),
    ).toEqual([
      ["312,000", "312000", "150000", "400000", []],
      ["8,900", "8900", "4500", "11000", []],
      // A number every device reads the same needs none.
      ["4.1", null, null, null, []],
    ]);
  });

  it("a comma page's point parts thousands, and a number with both marks is read", () => {
    expect(
      numbers(
        "Collected: 2026-01-09",
        ENGLISH,
        "Platelets\t132.000\t/uL\t150.000 - 400.000",
        "Ferritin\t1.234,5\tng/mL\t30 - 400",
        "Potassium\t4,1\tmmol/L\t3,5 - 5,1",
      ).map(([result, is, low, high]) => [result, is, low, high]),
    ).toEqual([
      ["132.000", "132000", "150000", "400000"],
      ["1.234,5", "1234.5", null, null],
      ["4,1", null, null, null],
    ]);
  });

  it("the proof may stand in a bound, or in two groups of thousands", () => {
    expect(
      numbers(
        "Collected: 2026-01-09",
        ENGLISH,
        "Platelets\t232.000\t/uL\t150.000 - 400.000",
        "Urea\t40\tmg/dL\t16,5 - 48,5",
      )[0],
    ).toEqual(["232.000", "232000", "150000", "400000", []]);
    expect(
      numbers(
        "Collected: 2026-01-09",
        ENGLISH,
        "Platelets\t312,000\t/uL\t150,000 - 400,000",
        "Red cells\t4,250,000\t/uL\t",
      )[0],
    ).toEqual(["312,000", "312000", "150000", "400000", []]);
  });

  it("a page that proves neither mark, or both: a number that reads two ways is for a look, whatever its language", () => {
    const LOOK = ["312,000", null, null, null, ["high", "low", "result"]];
    expect(
      numbers(
        "Fecha de toma: 9 de enero de 2026",
        SPANISH,
        "Plaquetas\t312,000\t/uL\t150,000 - 400,000",
        "Sodio\t140\tmmol/L\t135 - 145",
      )[0],
    ).toEqual(LOOK);
    expect(
      numbers(
        "Fecha de toma: 9 de enero de 2026",
        SPANISH,
        "Plaquetas\t312,000\t/uL\t150,000 - 400,000",
        "Potasio\t4.1\tmmol/L\t3,5 - 5,1",
      )[0],
    ).toEqual(LOOK);
  });
});
