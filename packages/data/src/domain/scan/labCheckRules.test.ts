import { describe, expect, it } from "vitest";
import { at } from "./labPages.fixture";
import { readLabReport } from "./labRules";
import { weighLabs } from "./labTarget";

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
const SODIUM = "Sodium | 140 mmol/L | 135 - 145";
const SODIUM_READ = "Sodium | 140 | mmol/L | 135-145 |  | ticked";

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

describe("a report's own explanatory table", () => {
  it("is probably no result: its lines and its two headings are kept, last and unasked", () => {
    expect(
      read(
        RANGED,
        SODIUM,
        "Risk Category | LDL Target",
        "Very high risk | <55",
        "High risk | <70",
        "Low risk | <116",
      ),
    ).toEqual([
      SODIUM_READ,
      "Risk Category | LDL Target |  |  |  | missed",
      "Very high risk | <55 |  |  |  | missed",
      "High risk | <70 |  |  |  | missed",
      "Low risk | <116 |  |  |  | missed",
    ]);
    expect(read(RANGED, SODIUM, "Low risk | <90", "High risk | >130").slice(1)).toEqual([
      "Low risk | <90 |  |  |  | missed",
      "High risk | >130 |  |  |  | missed",
    ]);
    // Two bounds of one side, each with the words that say when it holds.
    expect(
      read(
        RANGED,
        SODIUM,
        "Risk Group | Desired Level",
        "Lower | <100 (if no other risk)",
        "Higher | <70 (if two or more)",
      )
        .slice(1)
        .every((row) => row.endsWith("missed")),
    ).toBe(true);
    // None of them shows the page to be a lab report.
    expect(weighLabs(readLabReport(page(RANGED, SODIUM, "Low risk | <90", "High risk | >130")))).toBe(1);
  });

  it("is never what may be a result: a test's own word, one bound for all, one line alone, a unit", () => {
    for (const lines of [
      ["LDL | <70", "HDL | >40"],
      ["Oat | <0.35", "Rye | <0.35", "Plum | <0.35"],
      ["Oat | <0.35", "Rye | <0.50"],
      ["Low risk | <90"],
      ["Low risk | <90 mg/dL", "High risk | >130 mg/dL"],
      ["Culture | Staph aureus", "Oat | <0.35"],
    ])
      expect(read(RANGED, SODIUM, ...lines).join(), lines.join()).not.toContain("missed");
  });
});

describe("a line over a row that is no part of its name", () => {
  it("a heading that holds the row's own name is its panel's", () => {
    expect(
      read(
        RANGED,
        "Zinc | 80 ug/dL | 60-120",
        "Ferritin Level",
        "Ferritin | 40 ng/mL | 15-150",
        "Iron",
        "Iron | 80 ug/dL | 60-170",
      ),
    ).toEqual([
      "Zinc | 80 | ug/dL | 60-120 |  | ticked",
      "Ferritin | 40 | ng/mL | 15-150 |  | ticked",
      "Iron | 80 | ug/dL | 60-170 |  | ticked",
    ]);
    // One that doesn't may be the name's start.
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
    expect(
      placed(
        "Examplin B",
        "Examplin B | 120 | < 90 mg/dL | 01 > H",
        "Desirable | < 90",
        "Borderline High | 90 - 99",
        "High | 100 - 130",
        "Very High | >130",
        "H = Above high",
      ),
    ).toEqual([
      "Examplin B | 120 | high | ticked",
      "Desirable | < 90 |  | missed",
      "Borderline High | 90 |  | missed",
      "High | 100 |  | missed",
      "Very High | >130 |  | missed",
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
