import { describe, expect, it } from "vitest";
import { readLabReport } from "./labRules";

// A portal's printed page of cards: a panel's heading, then a card a test, its name over a labelled range and
// its value beside the two in large type. Every page here is made up.

/** A line as a PDF gives it: where it starts, its top, its type's height. */
const line = (x: number, y: number, tall: number, text: string) => ({
  text,
  box: { x, y, width: text.length * tall * 0.5, height: tall },
  page: 0,
});
const page = (...lines: ReturnType<typeof line>[]) => ({ barcodes: [], lines });
/** Each row in a line: its name, value, unit, range, and what is in doubt ("ticked" for nothing). */
const rows = (text: Parameters<typeof readLabReport>[0]) =>
  readLabReport(text).map(({ doubt, reading: { values, unsure } }) =>
    [
      values.name,
      values.result,
      values.unit,
      values.rangeText ?? `${values.low}-${values.high}`,
      doubt ? [doubt, ...unsure].join(" ") : "ticked",
    ].join(" | "),
  );

const DAY = line(40, 20, 9, "Collected: Mar 9, 2026");
/** A card: the name, the value beside it in large type, a chip or none, the range's line under the name. */
const card = (y: number, name: string, value: string, range: string, chip?: string) => [
  line(52, y, 10, name),
  line(470, y + 3, 15, value),
  ...(chip ? [line(548, y + 10, 8, chip)] : []),
  line(52, y + 14, 8.5, range),
];

describe("cards under a panel's heading", () => {
  it("the heading's first card is a row of its own: a line with a test and its value is no value of the heading", () => {
    const read = rows(
      page(
        DAY,
        line(40, 60, 11.5, "Bone Health"),
        ...card(86, "Calcium", "9.1 mg/dL", "Normal value: 8.6 - 10.3 mg/dL", "Normal"),
        ...card(133, "Phosphorus", "5.2 mg/dL", "Normal value: 2.5 - 4.5 mg/dL", "High"),
      ),
    );
    expect(read).toEqual([
      "Calcium | 9.1 | mg/dL | 8.6-10.3 | ticked",
      "Phosphorus | 5.2 | mg/dL | 2.5-4.5 | ticked",
    ]);
  });

  it("a heading by its look, left of the names and in larger type, is no start or end of a name", () => {
    const cards = (left: number, tall: number) =>
      rows(
        page(
          DAY,
          ...card(40, "Calcium", "9.1 mg/dL", "Normal value: 8.6 - 10.3 mg/dL", "Normal"),
          line(left, 84, tall, "Kidney Checkup"),
          ...card(110, "Phosphorus", "5.2 mg/dL", "Normal value: 2.5 - 4.5 mg/dL", "High"),
        ),
      );
    expect(cards(40, 11.5)).toEqual([
      "Calcium | 9.1 | mg/dL | 8.6-10.3 | ticked",
      "Phosphorus | 5.2 | mg/dL | 2.5-4.5 | ticked",
    ]);
    // In the names' own type, or at their own edge, it may be a name's line: both names are for a look.
    for (const [left, tall] of [
      [40, 10],
      [52, 11.5],
    ] as const)
      expect(cards(left, tall)).toEqual([
        "Calcium | 9.1 | mg/dL | 8.6-10.3 | unsure name",
        "Phosphorus | 5.2 | mg/dL | 2.5-4.5 | unsure name",
      ]);
  });
});

describe("a value in large type beside a name and the labelled line under it", () => {
  it("is the name's: the labelled line is a row of its own, and its label's word is no result", () => {
    const read = rows(
      page(
        DAY,
        ...card(40, "Calcium", "9.1 mg/dL", "Normal value: 8.6 - 10.3 mg/dL"),
        ...card(87, "Phosphorus", "3.3 mg/dL", "Normal value: 2.5 - 4.5 mg/dL"),
        ...card(134, "Ferritin", "<8 ng/mL", "Normal value: >15 ng/mL"),
      ),
    );
    expect(read).toEqual([
      "Calcium | 9.1 | mg/dL | 8.6-10.3 | ticked",
      "Phosphorus | 3.3 | mg/dL | 2.5-4.5 | ticked",
      "Ferritin | <8 | ng/mL | >15 | ticked",
    ]);
  });

  it("a name's own second line under it, no label, stays with its name", () => {
    const read = rows(
      page(
        DAY,
        line(52, 40, 10, "Alkaline"),
        line(470, 45, 15, "61 U/L"),
        line(52, 53, 10, "Phosphatase"),
        line(52, 67, 8.5, "Normal value: 40 - 120 U/L"),
      ),
    );
    expect(read.map((row) => row.split(" | ")[0])).toEqual(["Alkaline Phosphatase"]);
    expect(read[0]).toContain("61 | U/L | 40-120");
  });
});
