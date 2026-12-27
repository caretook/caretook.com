import { describe, expect, it } from "vitest";
import { at } from "./labPages.fixture";
import { readLabReport } from "./labRules";
import { pastedText } from "./pastedText";

// A portal's page: one test's history under its title, and cards of a test each. Every page here is made up.

const X = [0, 200, 320, 440, 560];
/** As a PDF gives them: cells parted by " | ", each at its column's place. */
const placed = (...lines: string[]) => ({
  barcodes: [],
  cut: false,
  lines: lines.flatMap((line, y) => line.split(" | ").map((cell, x) => at(X[x]!, y, cell.trim()))),
});
const pasted = (...lines: string[]) => pastedText(lines.join("\n").replaceAll(" | ", "\t"));
/** Each row in a line: its name, its value, and what is in doubt ("ticked" for nothing). */
const rows = (text: Parameters<typeof readLabReport>[0]) =>
  readLabReport(text).map(({ doubt, reading: { values, unsure } }) =>
    [values.name, values.result, doubt ? [doubt, ...unsure].join(" ") : "ticked"].join(" | "),
  );
const sources = (text: Parameters<typeof readLabReport>[0]) => readLabReport(text).map((row) => row.source);

describe("one test's history under two lines that could each be its name", () => {
  const lines = ["Expected: 15 - 150 ng/mL", "Jan 9, 2026 — 12 ng/mL  Low"];
  const history = (...over: string[]) => pasted(...over, ...lines);

  it("a test the app knows over a person's name: the test is the upper, sure, the name under it read into nothing", () => {
    const table = placed(
      "Ferritin",
      "Marlo Quist",
      "Normal range: 15-150 ng/mL",
      "Date | Result | Flag",
      "01/09/2026 | 12 ng/mL | L",
      "04/02/2026 | 40 ng/mL",
    );
    expect(rows(table)).toEqual(["Ferritin | 12 | past", "Ferritin | 40 | past"]);
    expect(sources(table)[0]).toBe("Ferritin\n01/09/2026 12 ng/mL L");
    expect(rows(history("Ferritin", "Marlo Quist"))).toEqual(["Ferritin | 12 | past"]);
    expect(
      rows(
        pasted(
          "TSH",
          "Quist, Marlo T",
          "Ref Interval 0.40 - 4.50 mIU/L",
          "Collected | Value",
          "01/09/2026 | 5.2 H",
          "04/02/2026 | 3.9",
        ),
      ),
    ).toEqual(["TSH | 5.2 | past", "TSH | 3.9 | past"]);
  });

  it("a known test's name at a page's end passes over no name on the next page", () => {
    const first = pasted("Sodium");
    const second = pasted("Tacrolimus", "Reference range: 5-15 ng/mL", "03/14/2026 8.2");
    const two = {
      barcodes: [],
      lines: [
        ...first.lines.map((line) => ({ ...line, page: 0 })),
        ...second.lines.map((line) => ({ ...line, page: 1 })),
      ],
    };
    expect(rows(two)).toEqual(["Tacrolimus | 8.2 | past"]);
    expect(sources(two)[0]).toContain("Tacrolimus");
  });

  it("a line under the test that holds a word of a test's name may be the name's end: shown, the name for a look", () => {
    const ended = pasted("Hepatitis B Surface", "Antibody", "Expected: <10 mIU/mL", "Jan 9, 2026 — 4 mIU/mL");
    expect(rows(ended)).toEqual(["Hepatitis B Surface | 4 | past name"]);
    expect(sources(ended)).toEqual(["Hepatitis B Surface\nAntibody\nJan 9, 2026 — 4 mIU/mL"]);
    // A person whose name is a test's word stands so too.
    expect(rows(history("Ferritin", "Marlo Iron"))).toEqual(["Ferritin | 12 | past name"]);
    expect(sources(history("Ferritin", "Marlo Iron"))).toEqual([
      "Ferritin\nMarlo Iron\nJan 9, 2026 — 12 ng/mL  Low",
    ]);
  });

  it("a title over the test: the test is the lower, as before, and sure of its name where the app knows it", () => {
    for (const title of ["My results", "Marlo Quist", "Iron Studies"])
      expect(rows(history(title, "Ferritin")), title).toEqual(["Ferritin | 12 | past"]);
  });

  it("two lines the app knows as tests: the lower, for a look, the upper shown", () => {
    for (const title of ["Iron", "Marlo Iron"]) {
      expect(rows(history(title, "Ferritin")), title).toEqual(["Ferritin | 12 | past name"]);
      expect(sources(history(title, "Ferritin"))[0], title).toBe(
        `${title}\nFerritin\nJan 9, 2026 — 12 ng/mL  Low`,
      );
    }
  });

  it("a name no list knows under a line that could be the name too is for a look, that line shown", () => {
    expect(rows(history("Northside Clinic", "Zonulin"))).toEqual(["Zonulin | 12 | past name"]);
    expect(sources(history("Northside Clinic", "Zonulin"))).toEqual([
      "Northside Clinic\nZonulin\nJan 9, 2026 — 12 ng/mL  Low",
    ]);
    // Neither known: the lower still, and it says so.
    expect(rows(history("Zonulin", "Marlo Quist"))).toEqual(["Marlo Quist | 12 | past name"]);
    expect(sources(history("Zonulin", "Marlo Quist"))).toEqual([
      "Zonulin\nMarlo Quist\nJan 9, 2026 — 12 ng/mL  Low",
    ]);
  });

  it("a rare test alone in its place stays sure of its name, the second of two histories too", () => {
    expect(
      rows(pasted("Ferritin", ...lines, "Zonulin", "Expected: 20 - 50 ng/mL", "Jan 9, 2026 — 30 ng/mL")),
    ).toEqual(["Ferritin | 12 | past", "Zonulin | 30 | past"]);
  });
});

describe("each result with its own day on the line under it", () => {
  const days = (text: Parameters<typeof readLabReport>[0]) =>
    readLabReport(text).map(({ doubt, reading: { values, unsure } }) =>
      [values.name, values.day, doubt ? unsure.join() : "ticked"].join(" | "),
    );

  it("a card's day under its range is that card's, never the next one's, and stays for a look", () => {
    expect(
      days(
        pasted(
          "Ferritin",
          "12 ng/mL  Low",
          "Range: 15-150",
          "Collected on Jan 9, 2026",
          "Vitamin B12",
          "410 pg/mL",
          "Range: 200-900",
          "Collected on Feb 3, 2026",
          "TSH",
          "2.1 mIU/L",
          "Range: 0.4-4.5",
          "Collected on Mar 12, 2026",
        ),
      ),
    ).toEqual(["Ferritin | 2026-01-09 | day", "Vitamin B12 | 2026-02-03 | day", "TSH | 2026-03-12 | day"]);
  });

  it("a table's row with its day on the line under it, and a line read by its shape", () => {
    expect(
      days(
        placed(
          "Test | Result | Flag | Units | Range",
          "Ferritin | 12 | Low | ng/mL | 15-150",
          "Collected: 01/09/2026 08:10",
          "Vitamin B12 | 410 |  | pg/mL | 200-900",
          "Collected: 02/03/2026 09:30",
          "TSH | 2.1 |  | mIU/L | 0.4-4.5",
          "Collected: 03/12/2026 07:45",
        ),
      ),
    ).toEqual(["Ferritin | 2026-01-09 | day", "Vitamin B12 | 2026-02-03 | day", "TSH | 2026-03-12 | day"]);
    expect(
      days(
        pasted(
          "Sodium 131 mmol/L (135-145) L",
          "Drawn 01/09/2026",
          "Potassium 4.1 mmol/L (3.5-5.1)",
          "Drawn 02/03/2026",
          "Chloride 101 mmol/L (98-107)",
          "Drawn 03/12/2026",
        ),
      ),
    ).toEqual(["Sodium | 2026-01-09 | day", "Potassium | 2026-02-03 | day", "Chloride | 2026-03-12 | day"]);
  });

  it("days over their results are read as before: the day at or over a row", () => {
    expect(
      days(
        pasted(
          "Collected: Jan 9, 2026",
          "Ferritin",
          "12 ng/mL  Low",
          "Range: 15-150",
          "Collected: Feb 3, 2026",
          "Vitamin B12",
          "410 pg/mL",
          "Range: 200-900",
        ),
      ),
    ).toEqual(["Ferritin | 2026-01-09 | day", "Vitamin B12 | 2026-02-03 | day"]);
    // One day for the page, over its cards: sure.
    expect(
      days(
        pasted(
          "Collected: Jan 9, 2026",
          "Ferritin",
          "12 ng/mL  Low",
          "Range: 15-150",
          "Vitamin B12",
          "410 pg/mL",
          "Range: 200-900",
        ),
      ),
    ).toEqual(["Ferritin | 2026-01-09 | ticked", "Vitamin B12 | 2026-01-09 | ticked"]);
  });
});

describe("in a card, a line that says nothing of the value is stepped over, never a wall", () => {
  /** Each row: name, value, unit, range, flag, and "ticked" or what is in doubt. */
  const cards = (text: Parameters<typeof readLabReport>[0]) =>
    readLabReport(text).map(({ doubt, reading: { values, unsure } }) =>
      [
        values.name,
        values.result,
        values.unit,
        values.low !== undefined ? `${values.low}-${values.high}` : values.rangeText,
        values.flag ?? "",
        doubt ? ["asked", ...unsure].join(" ") : "ticked",
      ].join(" | "),
    );
  const DAY = "Collected: Jan 9, 2026";

  it("a drawn bar with a letter for its marker, a link's question: the range under them is the card's, sure", () => {
    expect(
      cards(
        placed(
          DAY,
          "Ferritin",
          "12 ng/mL | Low",
          "|--o--|=====|----|",
          "Normal range: 15 - 150 ng/mL",
          "Vitamin B12",
          "410 pg/mL",
          "|----|==x==|----|",
          "Normal range: 200 - 900 pg/mL",
        ),
      ),
    ).toEqual([
      "Ferritin | 12 | ng/mL | 15-150 | low | ticked",
      "Vitamin B12 | 410 | pg/mL | 200-900 |  | ticked",
    ]);
    expect(
      cards(
        placed(
          DAY,
          "Ferritin",
          "12 ng/mL (Low)",
          "What is this test?",
          "Reference Range: 15 - 150 ng/mL",
          "Vitamin B12",
          "410 pg/mL",
          "What is this test?",
          "Reference Range: 200 - 900 pg/mL",
        ),
      ),
    ).toEqual([
      "Ferritin | 12 | ng/mL | 15-150 | low | ticked",
      "Vitamin B12 | 410 | pg/mL | 200-900 |  | ticked",
    ]);
    // The bar, then the flag's word alone, then the range's label alone over its range.
    expect(
      cards(pasted(DAY, "Ferritin", "12 ng/mL", "|--o--|=====|", "Low", "Standard range", "15 - 150 ng/mL")),
    ).toEqual(["Ferritin | 12 | ng/mL | 15-150 | low | ticked"]);
  });

  it("a remark nobody read is stepped over too, and leaves the row for a look", () => {
    for (const remark of ["Trending down", "Lower than your last result"])
      expect(
        cards(
          pasted(
            DAY,
            "Ferritin",
            "12 ng/mL",
            remark,
            "Range: 15 - 150 ng/mL",
            "Zinc",
            "80 ug/dL",
            "Range: 60-120",
          ),
        ),
        remark,
      ).toEqual(["Ferritin | 12 | ng/mL | 15-150 |  | asked", "Zinc | 80 | ug/dL | 60-120 |  | ticked"]);
  });

  it("a wall still: the next card's name, a test not back yet, a number, and a value that shows no lab's unit", () => {
    // The next test, not back yet: its range is never the card's over it.
    expect(
      cards(
        pasted(
          DAY,
          "Ferritin",
          "12 ng/mL",
          "Zinc",
          "Pending",
          "Range: 60-120",
          "Vitamin B12",
          "410 pg/mL",
          "Range: 200-900",
        ),
      )[0],
    ).toBe("Ferritin | 12 | ng/mL |  |  | asked");
    // A room's number over words and hours is no card.
    expect(cards(pasted("Room", "12", "Floor", "3", "Visiting hours", "9 - 5"))).toEqual([]);
  });

  it("a line between a known test and its value leaves the name for a look: a person's name or the test's second line, no list can say", () => {
    expect(
      cards(
        pasted(
          DAY,
          "Ferritin",
          "Marlo Quist",
          "12 ng/mL  Low",
          "Range: 15-150",
          "Zinc",
          "80 ug/dL",
          "Range: 60-120",
        ),
      ),
    ).toEqual([
      "Ferritin | 12 | ng/mL | 15-150 | low | asked name",
      "Zinc | 80 | ug/dL | 60-120 |  | ticked",
    ]);
    // The second line of a test's own name stands so too: never dropped unsaid.
    for (const [first, second] of [
      ["Creatinine", "Clearance"],
      ["Calcium", "Ionized"],
      ["Testosterone", "Bioavailable"],
    ])
      expect(cards(pasted(DAY, first!, second!, "95 mg/dL", "Range: 80 - 120"))[0], second).toMatch(
        /asked name$/,
      );
    // A panel's title over its test is no name: the test under it is.
    expect(cards(pasted(DAY, "Iron Studies", "Hepcidin", "30 ng/mL", "Range: 10 - 200"))[0]).toMatch(
      /^Hepcidin \| 30 /,
    );
    expect(cards(pasted(DAY, "Zonulin", "Marlo Quist", "12 ng/mL  Low", "Range: 15-150"))).toEqual([
      "Marlo Quist | 12 | ng/mL | 15-150 | low | asked name",
    ]);
    // The name's end stands so: shown, for a look.
    expect(cards(pasted(DAY, "Hepatitis B Surface", "Antibody", "4 mIU/mL", "Range: <10"))).toEqual([
      "Hepatitis B Surface | 4 | mIU/mL | <10 |  | asked name",
    ]);
  });
});

describe("a flag said in a phrase", () => {
  const flags = (text: Parameters<typeof readLabReport>[0]) =>
    readLabReport(text).map(({ doubt, reading: { values } }) =>
      [values.name, values.result, values.unit, values.flag ?? "", doubt ? "asked" : "ticked"].join(" | "),
    );

  it("beside the value on its line, in a bracket in a sentence, and in a result's cell", () => {
    expect(
      flags(
        placed(
          "Collected: January 9, 2026",
          "Ferritin | 12 ng/mL | Out of range",
          "Normal range: 15 - 150",
          "Vitamin B12 | 410 pg/mL | In range",
          "Normal range: 200 - 900",
        ),
      ),
    ).toEqual(["Ferritin | 12 | ng/mL | abnormal | ticked", "Vitamin B12 | 410 | pg/mL |  | ticked"]);
    expect(
      flags(
        pasted(
          "Collected: Jan 9, 2026",
          "ALT: 30 U/L (Normal) Range: 7-56",
          "AST: 71 U/L (Out of range) Range: 10-40",
          "ALP: 150 U/L (High) Range: 44-147",
        ),
      ),
    ).toEqual([
      "ALT | 30 | U/L |  | ticked",
      "AST | 71 | U/L | abnormal | ticked",
      "ALP | 150 | U/L | high | ticked",
    ]);
    expect(
      flags(
        pasted(
          "Collected: Jan 9, 2026",
          "Test | Result | Reference",
          "Ferritin | 12 ng/mL Below range | 15-150",
          "Glucose | 104 mg/dL Above range | 70-99",
        ),
      ),
    ).toEqual(["Ferritin | 12 | ng/mL | low | ticked", "Glucose | 104 | mg/dL | high | ticked"]);
    // A card's value with the phrase beside it.
    expect(
      flags(
        placed("Sample date: May 3, 2026", "Ferritin", "12 ng/mL | Below range", "Range: 15 - 150 ng/mL"),
      ),
    ).toEqual(["Ferritin | 12 | ng/mL | low | ticked"]);
  });
});

describe("the floor: what a row may never tick without", () => {
  const asks = (...lines: string[]) =>
    readLabReport(pasted("Collected: Jan 9, 2026", ...lines)).map(({ doubt, reading: { values, unsure } }) =>
      [values.name, doubt ? unsure.join() || "row" : "ticked"].join(" | "),
    );

  it("a number whose line prints no unit asks for none; one that prints a unit nothing took asks it (B-4468)", () => {
    expect(
      asks(
        "Test | Result | Reference Range",
        "Glucose | 95 | 70-99",
        "INR | 1.1 | 0.8-1.2",
        "pH | 7.40 | 7.35-7.45",
        "Sodium | 140 mmol/L | 135-145",
        "HIV Screen | Negative | Negative",
      ),
    ).toEqual(["Glucose | ticked", "INR | ticked", "pH | ticked", "Sodium | ticked", "HIV Screen | ticked"]);
    // A ratio's name has a stroke in it, and is no unit.
    expect(
      asks(
        "Test | Result | Reference Range",
        "Albumin/Creatinine Ratio | 45 | 0-30",
        "Chol/HDL | 3.1 | <5.0",
      ),
    ).toEqual(["Albumin/Creatinine Ratio | ticked", "Chol/HDL | ticked"]);
    // A unit printed in the name, where the rules leave it, is a unit printed.
    expect(asks("Test | Result | Reference Range", "Neutrophils % | 55 | 40-70")).toEqual([
      "Neutrophils % | unit",
    ]);
  });

  it("a row with no range asks it where a line beside it that could hold one went unread", () => {
    // A number on a line under the row, that gave no row: here it may be the name's end too.
    expect(asks("Test | Result | Units", "Sodium | 140 | mmol/L", "(typical for adults 135 to 145)")).toEqual(
      ["Sodium (typical for adults 135 to 145) | name,rangeText"],
    );
    // A title's words, a page's number and a date's line hold no range.
    expect(asks("Test | Result | Units", "Sodium | 140 | mmol/L", "Page 1 of 1")).toEqual([
      "Sodium | ticked",
    ]);
    expect(asks("Test | Result | Units", "Sodium | 140 | mmol/L", "End of report")).toEqual([
      "Sodium | ticked",
    ]);
  });
});

describe("a cell is what is in it, whatever heading it stands under", () => {
  const read = (lines: Parameters<typeof readLabReport>[0]) =>
    readLabReport(lines).map(({ doubt, reading: { values, unsure } }) =>
      [
        values.name,
        values.result,
        values.unit ?? "",
        values.low !== undefined ? `${values.low}..${values.high}` : (values.rangeText ?? ""),
        values.flag ?? "",
        doubt ? unsure.join() || "asked" : "ticked",
      ].join(" | "),
    );
  const DAY = "Collected: Jan 9, 2026";

  it("a row a paste gave one cell fewer, its empty flag dropped, keeps its range and unit", () => {
    expect(
      read(
        pasted(
          DAY,
          "Test | Result | Flag | Reference Range | Units",
          "Sodium | 131 | L | 135 - 145 | mmol/L",
          "Potassium | 4.1 | 3.5 - 5.1 | mmol/L",
        ),
      ),
    ).toEqual([
      "Sodium | 131 | mmol/L | 135..145 | low | ticked",
      "Potassium | 4.1 | mmol/L | 3.5..5.1 |  | ticked",
    ]);
  });

  it("a unit under the range's heading and a range under the unit's go each where it belongs", () => {
    expect(
      read(pasted(DAY, "Test | Result | Units | Reference Range", "Sodium | 131 | 135 - 145 | mmol/L")),
    ).toEqual(["Sodium | 131 | mmol/L | 135..145 |  | ticked"]);
    // A range in words where the unit would stand, in a row with no unit, is the range.
    expect(
      read(placed(DAY, "Test | Result | Units | Reference Range", "Ketones | Trace | Negative")),
    ).toEqual(["Ketones | Trace |  | Negative |  | asked"]);
    // A result's word out of its place may be the result itself, in a row that stands shifted: for a look.
    expect(
      read(pasted(DAY, "Test | Flag | Result | Units | Reference Range", "Nitrite | Positive | Negative"))[0],
    ).toMatch(/asked$/);
    // A lone letter under the unit's heading is the flag, no litre (B-4468).
    expect(
      read(pasted(DAY, "Test | Result | Units | Reference Range", "INR | 0.8 | L | 0.9 - 1.2"))[0],
    ).toMatch(/^INR \| 0\.8 \| {2}\| 0\.9\.\.1\.2 \| low \| ticked$/);
  });

  it("a site's code after the unit is where the test was run, no part of the unit", () => {
    expect(
      read(pasted(DAY, "Test | Result | Units | Reference Range", "Chloride | 101 | mmol/L 01 | 98-107")),
    ).toEqual(["Chloride | 101 | mmol/L | 98..107 |  | ticked"]);
    // In a cell of its own under no heading, and at the end of a line with no cells.
    expect(
      read(placed(DAY, "Test | Result | Reference Range", "Sodium | 140 | 135-146 mmol/L | ZZ9")),
    ).toEqual(["Sodium | 140 | mmol/L | 135..146 |  | ticked"]);
    expect(read(pasted(DAY, "Sodium 131 L 135-145 mmol/L ZZ9", "Potassium 4.1 3.5-5.1 mmol/L ZZ9"))).toEqual([
      "Sodium | 131 | mmol/L | 135..145 | low | ticked",
      "Potassium | 4.1 | mmol/L | 3.5..5.1 |  | ticked",
    ]);
    // A two-digit number after a unit may be an earlier result, and a substance's short name is no code.
    expect(read(pasted(DAY, "Glucose 88 mg/dL 95 70-99", "Sodium 140 mmol/L 135-145"))[0]).not.toMatch(
      /ticked$/,
    );
    expect(read(pasted(DAY, "Bicarbonate 25 mmol/L HCO3 22-29", "Sodium 140 mmol/L 135-145"))[0]).not.toMatch(
      /ticked$/,
    );
    // Words after a unit are no code: never sure.
    expect(
      read(pasted(DAY, "Sodium 131 L 135-145 mmol/L serum", "Potassium 4.1 3.5-5.1 mmol/L"))[0],
    ).not.toMatch(/ticked$/);
  });

  it("after a result in words and its flag, a result's word is the range, never the unit", () => {
    expect(
      read(
        pasted(
          DAY,
          "Test | Current Result and Flag | Units | Reference Interval",
          "Leukocyte Esterase | Trace Abnormal |  | Negative",
          "Sodium | 140 | mmol/L | 134 - 144",
        ),
      ),
    ).toEqual([
      "Leukocyte Esterase | Trace |  | Negative | abnormal | ticked",
      "Sodium | 140 | mmol/L | 134..144 |  | ticked",
    ]);
    expect(
      read(pasted(DAY, "Leukocyte Esterase Trace Abnormal Negative", "Sodium 131 L 135-145 mmol/L")),
    ).toEqual([
      "Leukocyte Esterase | Trace |  | Negative | abnormal | ticked",
      "Sodium | 131 | mmol/L | 135..145 | low | ticked",
    ]);
  });
});

describe("a reference in a result's words is never a unit", () => {
  it("'Negative/Trace' after a result in words is the range, as cells and on one line", () => {
    const read = (text: Parameters<typeof readLabReport>[0]) =>
      readLabReport(text).map(({ doubt, reading: { values } }) =>
        [
          values.name,
          values.result,
          values.unit ?? "",
          values.rangeText ?? "",
          doubt ? "asked" : "ticked",
        ].join(" | "),
      );
    expect(
      read(
        pasted(
          "Collected: Jan 9, 2026",
          "Test | Result | Units | Reference Interval",
          "Urine Protein | Negative |  | Negative/Trace",
          "Sodium | 140 | mmol/L | 134 - 144",
        ),
      )[0],
    ).toBe("Urine Protein | Negative |  | Negative/Trace | ticked");
    expect(
      read(
        pasted(
          "Collected: Jan 9, 2026",
          "Urine Protein Negative Negative/Trace",
          "Sodium 140 mmol/L 134 - 144",
        ),
      )[0],
    ).toBe("Urine Protein | Negative |  | Negative/Trace | ticked");
  });
});

describe("a flag on a line nobody read", () => {
  it("a value outside its own range with no flag asks for it beside an unread line that ends on a flag's mark", () => {
    const flags = (...lines: string[]) =>
      readLabReport(pasted("Collected: Jan 9, 2026", ...lines)).map(
        ({ doubt, reading: { values, unsure } }) =>
          [values.name, values.flag ?? "", doubt ? unsure.join() || "asked" : "ticked"].join(" | "),
      );
    expect(
      flags("Magnesium", "1.5 mg/dL", "Range: 1.7 - 2.2", "Zorv: L", "Zinc", "80 ug/dL", "Range: 60 - 120"),
    ).toEqual(["Magnesium |  | flag", "Zinc |  | ticked"]);
    // With no such line the report prints no flags: nothing to ask.
    expect(
      flags("Magnesium", "1.5 mg/dL", "Range: 1.7 - 2.2", "Zinc", "80 ug/dL", "Range: 60 - 120"),
    ).toEqual(["Magnesium |  | ticked", "Zinc |  | ticked"]);
  });
});

describe("a date nobody proved the day of taking is offered, never taken", () => {
  const days = (...lines: string[]) =>
    readLabReport(pasted(...lines, "Sodium 140 mmol/L 135-145", "Potassium 4.1 mmol/L 3.5-5.1")).map(
      ({ reading: { values, unsure } }) =>
        [
          values.day ?? "",
          (values.dayOffer ?? "").replace("\n", " <- "),
          unsure.includes("day") ? "asked" : "sure",
        ].join(" | "),
    )[0];

  it("a visit's or a service's date alone on the page is the offer; the rows have no day", () => {
    expect(days("Visit date: 04/11/2026 | Provider: Dr. Marlo Quist")).toBe(
      " | 2026-04-11 <- Visit date: 04/11/2026 | asked",
    );
    expect(days("Date of Service: 10/02/2026")).toBe(" | 2026-10-02 <- Date of Service: 10/02/2026 | asked");
    // A birth's date and a printing's count for nothing beside it.
    expect(days("DOB: 03/14/1948", "Date of visit: 7/19/2026", "Printed: 07/30/2026")).toBe(
      " | 2026-07-19 <- Date of visit: 7/19/2026 | asked",
    );
  });

  it("two such dates on the page leave nothing to offer", () => {
    expect(days("Visit date: 04/11/2026", "Seen: 04/15/2026")).toBe(" | none | asked");
  });

  it("a sample's date is the day of taking", () => {
    expect(days("Sample collected: March 3, 2026 | Report date: March 7, 2026")).toBe("2026-03-03 |  | sure");
  });

  it("a date inside a sentence never proves the day: it may be an earlier sample's, or one to come", () => {
    // Under the letter's own date: two dates, so nothing is offered either.
    expect(days("May 7, 2026", "Here are the results of the blood work drawn on May 4, 2026.")).toBe(
      " | none | asked",
    );
    for (const sentence of [
      "Your A1c drawn on 11/02/2025 was 7.2 %. Here are your new results:",
      "Compared with the labs drawn on November 2, 2025, your new results are better.",
      "Blood cultures drawn on 02/01/2026 were negative.",
      "Your previous HbA1c, drawn on 11/02/2025, was 7.2 %.",
    ])
      expect(days("March 16, 2026", "Dear Ms. Sampleton,", sentence), sentence).toMatch(/^ \| .* \| asked$/);
    // Alone on its page it is the offer, one tap.
    expect(days("Blood cultures drawn on 02/01/2026 were negative.")).toBe(
      " | 2026-02-01 <- Blood cultures drawn on 02/01/2026 were negative. | asked",
    );
  });

  it("words that may say another day's stand anywhere before the date's name on its line, and a draw's date in words is asked", () => {
    for (const line of [
      "Previous labs | Collected: 11/02/2025",
      "Next labs | Draw date: 06/14/2026",
      "Blood drawn on 03/14/2026",
      "Blood cultures drawn on 02/01/2026",
    ])
      expect(days(line), line).toMatch(/^ \| .* \| asked$/);
  });

  it("a screening's date never proves the day, whatever was screened: alone on its page it is the offer", () => {
    expect(days("Screening Date: 08/14/2026 | Fasting: Yes")).toBe(
      " | 2026-08-14 <- Screening Date: 08/14/2026 | asked",
    );
    expect(days("Date of screening: 10/01/2025")).toBe(
      " | 2025-10-01 <- Date of screening: 10/01/2025 | asked",
    );
    expect(days("Depression Screening (PHQ-2)", "Screening date: 10/01/2025")).toMatch(/^ \| .* \| asked$/);
    for (const what of ["Depression", "Mammogram", "Colonoscopy", "Biometric"])
      expect(days("Visit date: 03/14/2026", `${what} screening date: 10/01/2025`), what).toBe(
        " | none | asked",
      );
  });

  it("what was obtained under a line of words is nobody's to guess, whatever marks the words carry", () => {
    expect(days("Consent form (HIPAA)", "Obtained: 01/05/2026")).toMatch(/^ \| .* \| asked$/);
  });
});
