import { describe, expect, it } from "vitest";
import { readLabReport } from "./labRules";
import { typed } from "./pages.fixture";

// A printed number is read in U.S. form, a point for decimals and commas for thousands, whatever the device,
// the setting or the page's language; the reader hands the number over beside the printed words, and the save
// uses it. What fits no such form, or may be thousands parted by a point, is for the person. No page's own
// mark is proved, so no report settles another's number. Every value is made up.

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
const LOOK = ["high", "low", "result"];

describe("a number in U.S. form", () => {
  it("is handed over as the number it is: a comma parts thousands, on a page in any language", () => {
    const READ = [
      ["312,000", "312000", "150000", "400000", []],
      ["8,900", "8900", "4500", "11000", []],
      ["1,234.5", "1234.5", null, null, []],
      // A number every device reads the same needs none.
      ["4.1", null, null, null, []],
    ];
    const rows = [
      "\t312,000\t/uL\t150,000 - 400,000",
      "\t8,900\t/uL\t4,500 - 11,000",
      "\t1,234.5\tng/mL\t30 - 400",
      "\t4.1\tmmol/L\t3.5 - 5.1",
    ];
    const named = (...names: string[]) => rows.map((row, i) => `${names[i]}${row}`);
    expect(
      numbers(
        "Collected: 2026-01-09",
        ENGLISH,
        ...named("Platelets", "White cells", "Ferritin", "Potassium"),
      ),
    ).toEqual(READ);
    expect(
      numbers(
        "Fecha de toma: 9 de enero de 2026",
        SPANISH,
        ...named("Plaquetas", "Leucocitos", "Ferritina", "Potasio"),
      ),
    ).toEqual(READ);
  });

  it("what fits no U.S. form is for a look, and nothing else on the page settles it", () => {
    expect(
      numbers(
        "Collected: 2026-01-09",
        ENGLISH,
        "Platelets\t232.000\t/uL\t150.000 - 400.000",
        "Ferritin\t1.234,5\tng/mL\t30 - 400",
        "Potassium\t4,1\tmmol/L\t3,5 - 5,1",
        "Red cells\t4.250.000\t/uL\t",
        // Beside those, even a plain decimal asks: every number with a mark in it.
        "Troponin\t0.012\tng/mL\t0.000 - 0.040",
        "Sodium\t139.25\tmmol/L\t135 - 145",
      ),
    ).toEqual([
      ["232.000", null, null, null, LOOK],
      ["1.234,5", null, null, null, ["result"]],
      ["4,1", null, null, null, LOOK],
      ["4.250.000", null, null, null, ["result"]],
      ["0.012", null, null, null, LOOK],
      ["139.25", null, null, null, ["result"]],
    ]);
    // On a page that is U.S. whole: a nought before the point, or other than three digits after it, is a
    // decimal read by every device.
    expect(
      numbers(
        "Collected: 2026-01-09",
        ENGLISH,
        "Troponin\t0.012\tng/mL\t0.000 - 0.040",
        "Sodium\t139.25\tmmol/L\t135 - 145",
      ),
    ).toEqual([
      ["0.012", "0.012", "0.000", "0.040", []],
      ["139.25", null, null, null, []],
    ]);
  });

  it("a row settles its own point, and only its own: beside a number that can only be a decimal", () => {
    expect(
      numbers(
        "Collected: 2026-01-09",
        ENGLISH,
        "TSH\t2.140\tuIU/mL\t0.450 - 4.500",
        "PSA\t2.140\tng/mL\t0.0 - 4.0",
        "Platelets\t250.000\t/uL\t150.000 - 400.000",
      ),
    ).toEqual([
      ["2.140", "2.140", "0.450", "4.500", []],
      ["2.140", "2.140", null, null, []],
      // Nothing passes between rows.
      ["250.000", null, null, null, LOOK],
    ]);
  });

  it("a row is in U.S. form whole, or it asks: a comma decimal anywhere in it leaves none of its numbers sure", () => {
    // Read as thousands these would be saved a thousand times too big.
    expect(
      numbers(
        "Collected: 2026-01-09",
        ENGLISH,
        "TSH\t2,450\tuIU/mL\t0,400 - 4,000",
        "TSH, repeat\t1,875\tuIU/mL\t0,350 - 4,940",
        "Creatinine\t1,012\tmg/dL\t0,670 - 1,170",
        "Free T4\t2,450\tng/dL\t0,4 - 4,0",
        "Calcium\t1,150\tmmol/L\t0,8 - 1,8",
        "Potassium\t5,200\tmmol/L\t2,4 - 5,7",
      ).map(([result, is, low, high, unsure]) => [result, is, low, high, unsure]),
    ).toEqual([
      ["2,450", null, null, null, LOOK],
      ["1,875", null, null, null, LOOK],
      ["1,012", null, null, null, LOOK],
      ["2,450", null, null, null, LOOK],
      ["1,150", null, null, null, LOOK],
      ["5,200", null, null, null, LOOK],
    ]);
    // Thousands on a row that is U.S. whole stay thousands, and sure.
    expect(
      numbers(
        "Collected: 2026-01-09",
        ENGLISH,
        "White cells\t7,400\t/uL\t4,500 - 11,000",
        "Platelets\t226,000\t/uL\t150,000 - 400,000",
      ),
    ).toEqual([
      ["7,400", "7400", "4500", "11000", []],
      ["226,000", "226000", "150000", "400000", []],
    ]);
  });

  it("a number anywhere that fits no U.S. form puts every number with a mark in it in doubt, in every row", () => {
    // Beside a decimal comma, a row of three-digit groups only is no row of thousands.
    expect(
      numbers(
        "Fecha de toma: 9 de enero de 2026",
        SPANISH,
        "Potasio\t4,1\tmmol/L\t3,5 - 5,1",
        "Calcio\t2,350\tmmol/L\t2,150 - 2,550",
        "PSA\t1,250\tng/mL\t< 4,000",
        "Sodio\t139\tmmol/L\t135 - 145",
      ),
    ).toEqual([
      ["4,1", null, null, null, LOOK],
      ["2,350", null, null, null, LOOK],
      ["1,250", null, null, null, ["result"]],
      ["139", null, null, null, []],
    ]);
    // A bound alone gives it away too.
    expect(
      numbers(
        "Collected: 2026-01-09",
        ENGLISH,
        "PSA\t1.2\tng/mL\t< 4,0",
        "Platelets\t226,000\t/uL\t150,000 - 400,000",
      )[1],
    ).toEqual(["226,000", null, null, null, LOOK]);
  });

  it("a decimal comma anywhere in the scanned words is seen: in a range's words, a unit, a note, a column set apart", () => {
    const CALCIO = "Calcio\t2,350\tmmol/L\t2,150 - 2,550";
    const asks = (...lines: string[]) =>
      numbers("Fecha de toma: 9 de enero de 2026", SPANISH, ...lines).find((row) => row[0] === "2,350")?.[4];
    for (const beside of [
      "PSA\t1\tng/mL\thasta 4,0",
      "PSA\t1\tng/mL\tmenor de 4,0",
      "Leucocitos\t5,2x10^3\t/uL\t4 - 11",
      "Potasio\t4\tmmol/L\tHombres: 3,5 - 5,1",
      "Relacion\t1,5:1\t\t",
      "TSH\t,450\tuIU/mL\t",
      "Exceso de base\t+1,5\tmmol/L\t",
      "Exceso\t\u22121,5\tmmol/L\t",
      "Glucosa 2,5 h\t92\tmg/dL\t70 - 99",
      "Glucosa\tpendiente\tmmol/L\t3,9 - 5,5",
      "Comentario: valor optimo 2,4 mmol/L",
      "Peso: 70,5 kg",
    ])
      expect(asks(beside, CALCIO), beside).toEqual(LOOK);
    // A row's own range in words.
    expect(numbers("Collected: 2026-01-09", ENGLISH, "Bilirubin\t1,250\tmg/dL\tup to 1,5")[0]?.[4]).toEqual([
      "result",
    ]);
    // A previous value's column, set apart.
    expect(
      numbers(
        "Collected: 2026-01-09",
        "Test\tResult\tPrevious\tUnits\tReference Range",
        "Calcium\t2,350\t2,4\tmmol/L\t2,150 - 2,550",
      )[0]?.[4],
    ).toEqual(LOOK);
    // A specific gravity with a comma is read right, and shows the page's comma is a decimal's.
    expect(
      numbers(
        "Fecha de toma: 9 de enero de 2026",
        SPANISH,
        "Densidad\t1,015\t\t1,005 - 1,030",
        "Proteina\t1,250\tg/L\t1,100 - 1,500",
      )[1]?.[4],
    ).toEqual(LOOK);
    // A chemical's places are no number: thousands stay sure beside them.
    expect(
      numbers(
        "Collected: 2026-01-09",
        ENGLISH,
        "Vitamin D 1,25-Dihydroxy\t48\tpg/mL\t18 - 72",
        "Platelets\t226,000\t/uL\t150,000 - 400,000",
      )[1],
    ).toEqual(["226,000", "226000", "150000", "400000", []]);
  });

  it("a report with decimal commas settles nothing for another report in the same file", () => {
    const pages = [
      ...typed("Fecha de toma: 9 de enero de 2026", SPANISH, "Potasio\t4,1\tmmol/L\t3,5 - 5,1").map(
        (line) => ({
          ...line,
          page: 0,
        }),
      ),
      ...typed(
        "Fecha de toma: 2 de marzo de 2026",
        SPANISH,
        "Plaquetas\t250.000\t/uL\t150.000 - 400.000",
      ).map((line) => ({ ...line, page: 1 })),
    ];
    expect(
      readLabReport({ lines: pages, barcodes: [] }).map(({ reading }) => [
        reading.values.result,
        reading.values.resultIs ?? null,
        reading.unsure.includes("result"),
      ]),
    ).toEqual([
      ["4,1", null, true],
      ["250.000", null, true],
    ]);
  });

  it("a test whose value can only be a decimal settles its own mark: specific gravity", () => {
    expect(
      numbers(
        "Collected: 2026-01-09",
        ENGLISH,
        "Color\tYellow\t\tYellow",
        "Specific gravity\t1.020\t\t1.005 - 1.030",
      ),
    ).toEqual([
      ["Yellow", null, null, null, []],
      ["1.020", "1.020", "1.005", "1.030", []],
    ]);
    expect(numbers("Fecha de toma: 9 de enero de 2026", SPANISH, "Densidad\t1,015\t\t1,005 - 1,030")).toEqual(
      [["1,015", "1.015", "1.005", "1.030", []]],
    );
    // Only inside what the test can be: anything else of that name is for a look.
    expect(
      numbers("Collected: 2026-01-09", ENGLISH, "Specific gravity\t1.320\t\t1.005 - 1.030")[0]?.[4],
    ).toContain("result");
  });
});
