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

describe("a lone H beside a value", () => {
  it("is the flag, and the unit comes from the range's end", () => {
    expect(
      read(
        RANGED,
        "Glucose | 112 [H] | 70-99 mg/dL",
        "Zinc | 80 ug/dL | 60-120",
        "Iron | 180 | 60-170 ug/dL H",
      ),
    ).toEqual([
      "Glucose | 112 | mg/dL | 70-99 | high | ticked",
      "Zinc | 80 | ug/dL | 60-120 |  | ticked",
      "Iron | 180 | ug/dL | 60-170 | high | ticked",
    ]);
    // Under the units' heading, alone and before a unit there.
    expect(read(UNITS, "Glucose | 112 | (H] | 70-99 mg/dL", "Glucose | 112 | H mg/dL | 70-99")).toEqual([
      "Glucose | 112 | mg/dL | 70-99 | high | ticked",
      "Glucose | 112 | mg/dL | 70-99 | high | ticked",
    ]);
  });

  it("in a bracket after a word or a grade is the flag too", () => {
    expect(
      read(RANGED, "Nitrite | Positive [H] | Negative", "Protein | 2+ [H] | Negative").map(
        (row) => row.split(" | ")[4],
      ),
    ).toEqual(["high", "high"]);
  });

  it("is no flag where it may be the unit's hour, nor is an L that may be its litre", () => {
    /** The unit and the flag of a row whose unit's column holds these pieces, side by side. */
    const unitOf = (...pieces: string[]) => {
      const { lines, ...rest } = page(UNITS, "Protein | 140");
      const placed = pieces.map((piece, i) => at(X[2]! + i * 60, 2, piece));
      const [row] = readLabReport({ ...rest, lines: [...lines, ...placed, at(X[3]!, 2, "135-145")] });
      return [row?.reading.values.unit, row?.reading.values.flag];
    };
    expect(unitOf("mg/24 H")).toEqual(["mg/24 H", undefined]);
    expect(unitOf("mg/24", "H")).toEqual(["mg/24 H", undefined]);
    expect(unitOf("mL / H")).toEqual(["mL / H", undefined]);
    expect(unitOf("mmol/", "L")).toEqual(["mmol/ L", undefined]);
    expect(unitOf("mmol per L")).toEqual(["mmol per L", undefined]);
    // A unit begun in the result's cell: the letter may be its end, so the row is for a look.
    expect(read(UNITS, "Protein | 140 mg/24 | H | 135-145")[0]).toMatch(/\| {2}\| unsure/);
    // Nor one after the range, where the unit's column holds a unit begun.
    expect(read(UNITS, "Protein | 140 | mg/24 | 135-145 H")[0]).toMatch(/\| {2}\| unsure/);
  });

  // Every place a letter may stand, with every unit it may stand after: what one place reads, all do.
  const PLACES: Record<string, (printed: string) => string[]> = {
    "the result's cell": (printed) => [RANGED, `Protein | 140 ${printed} | 50-150`],
    "the units' column": (printed) => [UNITS, `Protein | 140 | ${printed} | 50-150`],
    "after the range": (printed) => [RANGED, `Protein | 140 | 50-150 ${printed}`],
    "a line with no header": (printed) => [`Protein 140 ${printed} 50-150`, "Sodium 140 mmol/L 135-145"],
    "a stacked block": (printed) => ["Protein", `140 ${printed}`, "Reference range: 50-150"],
  };
  const UNITS_BEFORE = ["mg/dL", "mg/24 H", "mg/(24 H)", "mL / H", ""];
  /** What the row reads: value, unit, flag, and whether anything is asked. */
  const gridRead = (place: string, printed: string) => {
    const row = readLabReport(page(...PLACES[place]!(printed))).find(
      ({ reading }) => reading.values.name === "Protein",
    );
    if (!row) return "unread";
    const { result, unit = "", flag = "" } = row.reading.values;
    return [result, unit, flag, row.doubt || row.reading.unsure.length ? "asks" : "ticked"].join(" | ");
  };

  it.each(Object.keys(PLACES))("is the flag after a whole unit and never a unit's hour: %s", (place) => {
    for (const unit of UNITS_BEFORE)
      for (const letter of ["", "H", "(H)", "[H]", "(H]", "[H)"]) {
        const printed = `${unit} ${letter}`.trim();
        // A unit with spaces round its stroke is three words: more than some places take for one. Never high there.
        const unread =
          unit === "mL / H" &&
          {
            "after the range": letter && "140 |  |  | asks",
            "a line with no header": letter.length > 1 ? "140 |  | high | asks" : "unread",
            "a stacked block": `140 ${printed} |  |  | asks`,
          }[place];
        const asks = unit !== "mg/dL" || (place === "the result's cell" && letter.length > 1);
        expect(gridRead(place, printed), `${place}: ${printed}`).toBe(
          unread || `140 | ${unit} | ${letter && "high"} | ${asks ? "asks" : "ticked"}`,
        );
      }
  });

  it("is no flag after a unit with half a bracket: the other half may stand before the unit's hours", () => {
    for (const place of Object.keys(PLACES))
      for (const unit of UNITS_BEFORE.filter(Boolean))
        for (const letter of ["[H", "H)"])
          expect(gridRead(place, `${unit} ${letter}`.trim()), `${place}: ${unit} ${letter}`).not.toMatch(
            /high|ticked/,
          );
  });

  it("leaves an L as it was read before H was told from a unit, for an L may be a litre", () => {
    const rows = (units: string[]) =>
      Object.keys(PLACES).flatMap((place) =>
        units.flatMap((unit) =>
          ["L", "[L]"].map((letter) => {
            const printed = `${unit} ${letter}`.trim();
            return `${place}: ${printed} -> ${gridRead(place, printed)}`;
          }),
        ),
      );
    expect(rows(["mg/dL", "/uL", "mmol /", "mg/24", ""])).toEqual([
      "the result's cell: mg/dL L -> 140 | mg/dL | low | ticked",
      "the result's cell: mg/dL [L] -> 140 | mg/dL [L] |  | asks",
      "the result's cell: /uL L -> 140 | /uL | low | ticked",
      "the result's cell: /uL [L] -> 140 | /uL [L] |  | asks",
      "the result's cell: mmol / L -> 140 | mmol / | low | asks",
      "the result's cell: mmol / [L] -> 140 | mmol / [L] |  | asks",
      "the result's cell: mg/24 L -> 140 | mg/24 | low | ticked",
      "the result's cell: mg/24 [L] -> 140 | mg/24 [L] |  | asks",
      "the result's cell: L -> 140 |  | low | asks",
      "the result's cell: [L] -> 140 | [L] |  | asks",
      "the units' column: mg/dL L -> 140 | mg/dL L |  | asks",
      "the units' column: mg/dL [L] -> 140 | mg/dL [L] |  | asks",
      "the units' column: /uL L -> 140 | /uL L |  | asks",
      "the units' column: /uL [L] -> 140 | /uL [L] |  | asks",
      "the units' column: mmol / L -> 140 | mmol / L |  | asks",
      "the units' column: mmol / [L] -> 140 | mmol / [L] |  | asks",
      "the units' column: mg/24 L -> 140 | mg/24 L |  | asks",
      "the units' column: mg/24 [L] -> 140 | mg/24 [L] |  | asks",
      "the units' column: L -> 140 |  | low | asks",
      "the units' column: [L] -> 140 |  | low | asks",
      "after the range: mg/dL L -> 140 | mg/dL L |  | asks",
      "after the range: mg/dL [L] -> 140 | mg/dL [L] |  | asks",
      "after the range: /uL L -> 140 | /uL L |  | asks",
      "after the range: /uL [L] -> 140 | /uL [L] |  | asks",
      "after the range: mmol / L -> 140 | mmol / L |  | asks",
      "after the range: mmol / [L] -> 140 | mmol / [L] |  | asks",
      "after the range: mg/24 L -> 140 | mg/24 L |  | asks",
      "after the range: mg/24 [L] -> 140 | mg/24 [L] |  | asks",
      "after the range: L -> 140 | L |  | asks",
      "after the range: [L] -> 140 | [L] |  | asks",
      "a line with no header: mg/dL L -> 140 | mg/dL | low | ticked",
      "a line with no header: mg/dL [L] -> 140 | mg/dL [L] |  | asks",
      "a line with no header: /uL L -> 140 | /uL | low | ticked",
      "a line with no header: /uL [L] -> 140 | /uL [L] |  | asks",
      "a line with no header: mmol / L -> 140 | mmol / | low | asks",
      "a line with no header: mmol / [L] -> 140 |  |  | asks",
      "a line with no header: mg/24 L -> 140 | mg/24 | low | ticked",
      "a line with no header: mg/24 [L] -> 140 | mg/24 [L] |  | asks",
      "a line with no header: L -> 140 |  | low | asks",
      "a line with no header: [L] -> 140 | [L] |  | asks",
      "a stacked block: mg/dL L -> 140 | mg/dL | low | ticked",
      "a stacked block: mg/dL [L] -> 140 | mg/dL [L] |  | asks",
      "a stacked block: /uL L -> 140 | /uL | low | ticked",
      "a stacked block: /uL [L] -> 140 | /uL [L] |  | asks",
      "a stacked block: mmol / L -> 140 | mmol / | low | asks",
      "a stacked block: mmol / [L] -> 140 mmol / [L] |  |  | asks",
      "a stacked block: mg/24 L -> 140 | mg/24 | low | ticked",
      "a stacked block: mg/24 [L] -> 140 | mg/24 [L] |  | asks",
      "a stacked block: L -> 140 |  | low | asks",
      "a stacked block: [L] -> 140 |  | low | asks",
    ]);
    // After a unit's hour the H is still no flag.
    expect(rows(["mg/24 H", "mg/(24 H)", "mL / H"]).join()).not.toContain("high");
  });

  it("under a block's label for its unit or its range is read as before, and asks", () => {
    const blocks = [
      ["Units: H", "Result: 1000 mg/24", "Reference Range: 800-2000"],
      ["Units: mg/dL H", "Result: 112", "Reference Range: 70-99"],
      ["Reference Range: 70-99 mg/dL H", "Result: 112"],
      ["Result: 112", "Units: H mg/dL", "Reference Range: 70-99"],
      ["Result: 112", "Units: (H]", "Reference Range: 70-99 mg/dL"],
      ["Result: 112", "Reference Range: 70-99 mg/dL H"],
      ["Result: 140 mg/24", "Units: H", "Reference Range: 50-150"],
    ];
    expect(blocks.map((lines) => read("Glucose", ...lines).join())).toEqual([
      "Glucose | 1000 | mg/24 | 800-2000 |  | unsure",
      "Glucose | 112 | mg/dL H | 70-99 |  | unsure unit",
      "Glucose | 112 | mg/dL H | 70-99 |  | unsure unit",
      "Glucose | 112 | H mg/dL | 70-99 |  | unsure unit",
      "Glucose | 112 | (H] | 70-99 |  | unsure unit",
      "Glucose | 112 | mg/dL H | 70-99 |  | unsure unit",
      "Glucose | 140 | mg/24 | 50-150 |  | unsure",
    ]);
  });

  it("beside a unit still open leaves its row for a look, whatever flag the row prints", () => {
    const flagged = "Test | Result | Flag | Units | Reference Range";
    for (const lines of [
      [flagged, "Protein | 1000 mg/24 | High | H | 800-2000"],
      [flagged, "Protein | 2100 | High | H | 800-2000 mg/24"],
      [UNITS, "Protein | 2100 H mg/24 | H | 800-2000"],
    ])
      expect(read(...lines)[0], lines[1]).toMatch(/\| high \| unsure/);
  });

  it("in a box never loses its line for a unit that alone says a medicine's: the line is kept, for a look", () => {
    const line = read("Glucose 140 [H] mmol / L 70-99", "Sodium 140 mmol/L 135-145")[0];
    expect(line).toMatch(/^Glucose \| 140 \| .* \| 70-99 \| high \| unsure/);
  });

  it("beside two results of one row may be either's: for a look", () => {
    const rows = readLabReport(
      page("Test | Result | 12/01/2025 | Units | Reference Range", "Glucose | 112 | 90 | H | 70-99 mg/dL"),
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
