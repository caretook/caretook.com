import { describe, expect, it } from "vitest";
import { type HeadKind, partPage } from "./labColumns";
import { LAB_HELDOUT, LAB_PAGES } from "./labScore";
import { at } from "./labPages.fixture";
import { level } from "./scanText";

// When a page is two columns, and when it is one wide table: the page has to prove it.

const HEADS: Record<string, HeadKind> = {
  Test: "name",
  Result: "result",
  Current: "result",
  "12/01/2026": "date",
  "09/02/2026": "date",
  Units: "other",
  Range: "other",
};
/** Rows of cells at the given edges, a line a row; an empty cell is none. */
const placed = (edges: readonly number[], rows: readonly string[], y = 0) =>
  rows.flatMap((row, i) =>
    row.split("|").flatMap((cell, x) => (cell.trim() ? [at(edges[x]!, y + i, cell.trim())] : [])),
  );
const parts = (lines: ReturnType<typeof placed>) =>
  partPage(lines, (text) => HEADS[text]).map((part) => part.map(({ text }) => text));
const EIGHT = [0, 120, 200, 280, 420, 540, 620, 700];
const HEAD = "Test|Result|Units|Range";
const TWO = [`${HEAD}|${HEAD}`, "Sodium|139|mmol/L|135-145|Glucose|92|mg/dL|70-99"];

describe("a page of two columns", () => {
  it("is cut where its header is printed twice, level or half a line lower, the page's own lines apart", () => {
    const title = at(0, 0, "Results for a sample taken in the clinic, page one");
    const [over, left, right] = parts([title, ...placed(EIGHT, TWO, 2)]);
    expect(over).toEqual([title.text]);
    expect(left).toEqual(["Test", "Result", "Units", "Range", "Sodium", "139", "mmol/L", "135-145"]);
    expect(right).toEqual(["Test", "Result", "Units", "Range", "Glucose", "92", "mg/dL", "70-99"]);
    const lower = placed(EIGHT, TWO).map((line) =>
      line.box!.x >= 420 ? { ...line, box: { ...line.box!, y: line.box!.y + 12 } } : line,
    );
    expect(parts(lower)).toEqual([left, right]);
  });

  it("is cut with no header where three known tests stand on each side of a clear space", () => {
    const rows = ["Sodium|139|Glucose|92", "Potassium|4.1|Calcium|9.4", "Chloride|101|Albumin|4.0"];
    expect(parts(placed([0, 120, 300, 420], rows))).toEqual([
      ["Sodium", "139", "Potassium", "4.1", "Chloride", "101"],
      ["Glucose", "92", "Calcium", "9.4", "Albumin", "4.0"],
    ]);
    // Two on a side prove nothing.
    expect(parts(placed([0, 120, 300, 420], rows.slice(0, 2)))).toHaveLength(1);
  });

  it("goes on under a line that crosses it, and ends at a table as wide as both", () => {
    const note = at(0, 3, "A comment on the results above, as wide as both of the columns");
    const more = placed(EIGHT, ["Chloride|101|mmol/L|98-107|Calcium|9.4|mg/dL|8.6-10.2"], 5);
    const [left, right, across] = parts([...placed(EIGHT, TWO), note, ...more]);
    expect([left!.slice(-4), right!.slice(-4), across]).toEqual([
      ["Chloride", "101", "mmol/L", "98-107"],
      ["Calcium", "9.4", "mg/dL", "8.6-10.2"],
      [note.text],
    ]);
    const wide = placed([0, 440, 560, 700], [HEAD, "Ferritin|80|ng/mL|30-400"], 5);
    expect(parts([...placed(EIGHT, TWO), ...wide]).at(-1)).toEqual(wide.map(({ text }) => text));
  });
});

it("a page of three columns is cut in three", () => {
  const HEADS3 = "Test|Result|Test|Result|Test|Result";
  const rows = [HEADS3, "Sodium|139|Glucose|92|Iron|80", "Calcium|9.4|Albumin|4.0|Ferritin|60"];
  expect(parts(placed([0, 120, 300, 420, 600, 720], rows)).map((part) => part.slice(2))).toEqual([
    ["Sodium", "139", "Calcium", "9.4"],
    ["Glucose", "92", "Albumin", "4.0"],
    ["Iron", "80", "Ferritin", "60"],
  ]);
});

describe("a page of one table comes back whole", () => {
  it.each([
    [
      "an ordinary table",
      [HEAD, "Sodium|139|mmol/L|135-145", "Glucose|92|mg/dL|70-99", "Calcium|9|mg/dL|8-10"],
    ],
    [
      "an earlier result's column",
      ["Test|Current|Previous", "Sodium|139|140", "Glucose|92|90", "Calcium|9|9.1"],
    ],
    ["date columns", ["Test|12/01/2026|09/02/2026", "Sodium|139|140", "Glucose|92|90", "Calcium|9|9.1"]],
    [
      "a comment's column that names tests",
      [
        "Test|Result|Comment",
        "Sodium|139|Glucose 90 before",
        "Calcium|9|Albumin 4 before",
        "Iron|80|Ferritin 9 before",
      ],
    ],
    ["cards side by side", ["Sodium|Glucose", "139 mmol/L|92 mg/dL", "Range: 135-145|Range: 70-99"]],
  ])("%s", (_, rows) => {
    expect(parts(placed([0, 200, 340, 460], rows))).toHaveLength(1);
  });

  it("every made-up page of one column", () => {
    const kinds = (text: string) => HEADS[text];
    for (const page of [...LAB_PAGES, ...LAB_HELDOUT.slice(0, 10)])
      expect(partPage(level(page.lines), kinds), page.id).toHaveLength(1);
  });
});
