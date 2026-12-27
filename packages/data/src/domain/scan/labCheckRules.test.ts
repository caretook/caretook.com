import { describe, expect, it } from "vitest";
import { at } from "./labPages.fixture";
import { readLabReport } from "./labRules";

// What the check asks of a report that prints little (B-4468). Every page here is made up.

const X = [0, 200, 320, 440, 560];
/** As a PDF gives them: cells parted by " | ", each at its column's place. */
const page = (...lines: string[]) => ({
  barcodes: [],
  cut: false,
  lines: ["Collected: Jan 9, 2026", ...lines].flatMap((line, y) =>
    line.split(" | ").map((cell, x) => at(X[x]!, y, cell.trim())),
  ),
});
/** Each row in a line: name, value, unit, range, flag, and what is in doubt ("ticked" for nothing). */
const read = (...lines: string[]) =>
  readLabReport(page(...lines)).map(({ doubt, reading: { values, unsure } }) =>
    [
      values.name,
      values.result,
      values.unit ?? "",
      values.low !== undefined ? `${values.low}-${values.high}` : (values.rangeText ?? ""),
      values.flag ?? "",
      doubt ? [doubt, ...unsure].join(" ") : "ticked",
    ].join(" | "),
  );
const RANGED = "Test | Result | Reference Range";
const UNITS = "Test | Result | Units | Reference Range";

describe("a lone H or L beside a value", () => {
  it("is the flag, and the unit comes from the range's end", () => {
    expect(
      read(
        RANGED,
        "Potassium | 3.1 L | 3.5-5.1 mmol/L",
        "Glucose | 112 [H] | 70-99 mg/dL",
        "Zinc | 80 ug/dL | 60-120",
      ),
    ).toEqual([
      "Potassium | 3.1 | mmol/L | 3.5-5.1 | low | ticked",
      "Glucose | 112 | mg/dL | 70-99 | high | ticked",
      "Zinc | 80 | ug/dL | 60-120 |  | ticked",
    ]);
    // Under the units' heading, before a unit there, and after the range's unit.
    expect(read(UNITS, "Potassium | 3.1 | L | 3.5-5.1 mmol/L", "Glucose | 112 | H mg/dL | 70-99")).toEqual([
      "Potassium | 3.1 | mmol/L | 3.5-5.1 | low | ticked",
      "Glucose | 112 | mg/dL | 70-99 | high | ticked",
    ]);
    expect(read(RANGED, "Potassium | 3.1 | 3.5-5.1 mmol/L L")).toEqual([
      "Potassium | 3.1 | mmol/L | 3.5-5.1 | low | ticked",
    ]);
  });

  it("in a bracket after a word or a grade is the flag too, and the litre of a spaced unit is none", () => {
    expect(
      read(
        RANGED,
        "Nitrite | Positive [H] | Negative",
        "Protein | 2+ [H] | Negative",
        "Sodium | 131 L mmol / L | 135-145",
      ).map((row) => row.split(" | ")[4]),
    ).toEqual(["high", "high", "low"]);
    expect(read(UNITS, "Sodium | 140 | mmol / L | 135-145")[0]).toMatch(
      /^Sodium \| 140 \| mmol \/ L \| 135-145 \| {2}\|/,
    );
  });

  it("is no flag where it is the litre of a unit, printed in words or given in pieces", () => {
    /** The unit and the flag of a row whose unit's column holds these pieces, side by side. */
    const unitOf = (...pieces: string[]) => {
      const { lines, ...rest } = page(UNITS, "Sodium | 131");
      const placed = pieces.map((piece, i) => at(X[2]! + i * 60, 2, piece));
      const [row] = readLabReport({ ...rest, lines: [...lines, ...placed, at(X[3]!, 2, "135-145")] });
      return [row?.reading.values.unit, row?.reading.values.flag];
    };
    expect(unitOf("mmol/", "L")).toEqual(["mmol/ L", undefined]);
    expect(unitOf("mmol /", "L")).toEqual(["mmol / L", undefined]);
    expect(unitOf("mmol per L")).toEqual(["mmol per L", undefined]);
    expect(unitOf("L / min")).toEqual(["L / min", undefined]);
    expect(unitOf("mmol/L", "L")).toEqual(["mmol/L", "low"]);
    expect(unitOf("H")).toEqual([undefined, "high"]);
    // A unit begun in the result's cell: the letter may be its end, so it is no flag and the row is for a look.
    const [begun] = readLabReport(page(UNITS, "Sodium | 140 mmol/ | L | 135-145"));
    expect([begun?.reading.values.flag, begun?.doubt]).toEqual([undefined, "unsure"]);
  });

  it("beside two results of one row may be either's: for a look", () => {
    const rows = readLabReport(
      page(
        "Test | Result | 12/01/2025 | Units | Reference Range",
        "Potassium | 3.1 | 4.0 | L | 3.5-5.1 mmol/L",
      ),
    );
    expect(rows.map(({ reading, doubt }) => [reading.values.flag, !!doubt])).toEqual([
      [undefined, true],
      [undefined, true],
    ]);
  });

  it("that says another flag than the row's leaves the row for a look, and is still no unit", () => {
    expect(
      read("Test | Result | Flag | Units | Reference Range", "Potassium | 3.1 | L | H | 3.5-5.1 mmol/L"),
    ).toEqual(["Potassium | 3.1 | mmol/L | 3.5-5.1 | low | unsure"]);
  });

  it("agrees with a range of one bound the value is past, and is in doubt where it is not", () => {
    expect(
      read(
        "Test | Result | Flag | Reference Range",
        "Glucose | 142 mg/dL | H | <100",
        "HDL | 35 mg/dL | L | >40",
        "Triglycerides | 142 mg/dL | H | <150",
        "Ferritin | 65 ng/mL | L | >40",
      ),
    ).toEqual([
      "Glucose | 142 | mg/dL | <100 | high | ticked",
      "HDL | 35 | mg/dL | >40 | low | ticked",
      "Triglycerides | 142 | mg/dL | <150 | high | unsure result",
      "Ferritin | 65 | ng/mL | >40 | low | unsure result",
    ]);
  });
});

describe("a result with no unit read", () => {
  it("is asked for one, for it may be lost in the reading, unless its name says a ratio that has none", () => {
    expect(
      read(
        RANGED,
        "Chol/HDL Ratio | 3.1 | <5.0",
        "BUN/Creatinine Ratio | 15 | 9-23",
        "Albumin/Creatinine Ratio | 25 | 0-30",
        "AST/SGOT | 31 | 0-40",
        "Hematocrit | 41 | 36-46",
      ),
    ).toEqual([
      "Chol/HDL Ratio | 3.1 |  | <5.0 |  | ticked",
      "BUN/Creatinine Ratio | 15 |  | 9-23 |  | ticked",
      // Some print it in mg/g.
      "Albumin/Creatinine Ratio | 25 |  | 0-30 |  | unsure unit",
      // One test by two names.
      "AST/SGOT | 31 |  | 0-40 |  | unsure unit",
      "Hematocrit | 41 |  | 36-46 |  | unsure unit",
    ]);
  });
});

describe("a line over a row that is no part of its name", () => {
  it("a heading that is the row's own name is its panel's", () => {
    expect(
      read(
        RANGED,
        "Zinc | 80 ug/dL | 60-120",
        "FERRITIN",
        "Ferritin | 40 ng/mL | 15-150",
        "Iron",
        "Iron | 80 ug/dL | 60-170",
      ),
    ).toEqual([
      "Zinc | 80 | ug/dL | 60-120 |  | ticked",
      "Ferritin | 40 | ng/mL | 15-150 |  | ticked",
      "Iron | 80 | ug/dL | 60-170 |  | ticked",
    ]);
    // More words may be the name's own, and other words its start.
    for (const heading of ["Urine Creatinine", "Creatinine, Urine"])
      expect(read(RANGED, heading, "Creatinine | 80 mg/dL | 20-300")[0], heading).toMatch(/unsure name$/);
    expect(read(RANGED, "Urine", "Creatinine | 80 mg/dL | 20-300")[0]).toMatch(/unsure name$/);
  });

  it("a footnote by its star is nobody's name", () => {
    expect(
      read(
        RANGED,
        "Zinc | 80 ug/dL | 60-120",
        "* Fasting sample preferred",
        "Iron | 80 ug/dL | 60-170",
        "*includes free iron",
      ),
    ).toEqual(["Zinc | 80 | ug/dL | 60-120 |  | ticked", "Iron | 80 | ug/dL | 60-170 |  | ticked"]);
  });
});

describe("a report whose flag's letter stands in a cell of its own, printed last", () => {
  const LAB = [55, 276, 352, 530];
  /** Rows by their cells' places; a flag's letter comes after the row's last cell, a little lower. */
  const placed = (...lines: (string | [number, string])[]) =>
    readLabReport({
      barcodes: [],
      lines: ["Collected: Jan 9, 2026", "Test Name | Value | Reference Range | Loc", ...lines].flatMap(
        (line, y) => {
          if (typeof line !== "string") return [at(line[0], y, line[1])];
          const [cells, flag] = line.split(" > ");
          return [
            ...cells!.split(" | ").map((cell, x) => at(LAB[x]!, y, cell)),
            ...(flag ? [at(294, y + 0.05, flag)] : []),
          ];
        },
      ),
    }).map(({ doubt, reading: { values, unsure } }) =>
      [values.name, values.result, values.flag ?? "", doubt ? [doubt, ...unsure].join(" ") : "ticked"].join(
        " | ",
      ),
    );

  it("High beside < N is High where the page's legend says H = Above high", () => {
    expect(placed("Examplin B", "Examplin B | 120 | < 90 mg/dL | 01 > H", "H = Above high")).toEqual([
      "Examplin B | 120 | high | ticked",
    ]);
  });

  it("the row's own name again under it is a small table's title, not the name's end", () => {
    expect(
      placed(
        "Zinc | 80 | 60 - 120 ug/dL | 01",
        "* Results cancelled due to non-performance",
        "Examplin/Samplin Ratio | 4.4 | 0.0 - 5.0 ratio | 01 > H",
        [161, "Examplin/Samplin Ratio"],
        [183, "Men Women"],
      ),
    ).toEqual(["Zinc | 80 |  | ticked", "Examplin/Samplin Ratio | 4.4 | high | ticked"]);
  });
});
