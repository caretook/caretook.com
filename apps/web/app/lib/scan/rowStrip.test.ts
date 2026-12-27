import { describe, expect, test } from "vitest";
import { cutOf, findPieces, findPrinted, findRow } from "./rowStrip";

// Which row of a still is the one a value was read from, and how much of the picture is cut for it. All words
// here are made up.

const line = (text: string, y: number) => ({ text, box: { x: 100, y, width: 600, height: 40 } });

describe("the row of a still a value was read from", () => {
  const lines = [
    line("MAPLE EXAMPLE PHARMACY", 0),
    line("SAMPLEWOOD, AVERY", 60),
    line("DR. MIRA LARK", 120),
  ];

  test("is found by its words, a few letters off, wherever it stands", () => {
    expect(findRow(lines, "DR. MIRA LARK")?.box.y).toBe(120);
    expect(findRow(lines, "DR MlRA LARK")?.box.y).toBe(120);
  });

  test("is none where the still doesn't show it, or its row says more: that may be the patient's name", () => {
    expect(findRow(lines, "BRASS EXAMPLE PHARMACY")).toBeNull();
    expect(findRow([line("SAMPLEWOOD, AVERY DR. MIRA LARK", 0)], "DR. MIRA LARK")).toBeNull();
    expect(findRow([{ text: "DR. MIRA LARK" }], "DR. MIRA LARK")).toBeNull();
    expect(findRow(lines, "DR")).toBeNull();
  });
});

describe("what is cut for a row", () => {
  test("the row and a little room, by its own lean, from its middle", () => {
    const cut = cutOf({ box: { x: 100, y: 200, width: 400, height: 50 }, tilt: 0.2 });
    expect(cut).toEqual({ x: 300, y: 225, tilt: 0.2, scale: 1, width: 420, height: 70 });
  });

  test("a wide row is drawn smaller, in the same shape", () => {
    const cut = cutOf({ box: { x: 0, y: 0, width: 2960, height: 100 } });
    expect(cut).toMatchObject({ width: 1200, height: 56, tilt: 0 });
  });
});

describe("a page's row, read as pieces side by side", () => {
  /** A made-up report: four cells a row, 30 high and 45 apart, leaning by `tilt` about the picture's corner. */
  const page = (rows: readonly string[][], tilt = 0) =>
    rows.flatMap((cells, down) =>
      cells.map((text, across) => {
        const [width, height] = [text.length * 15, 30];
        const [x, y] = [100 + across * 400 + width / 2, 200 + down * 45];
        const at = {
          x: x * Math.cos(tilt) - y * Math.sin(tilt),
          y: x * Math.sin(tilt) + y * Math.cos(tilt),
        };
        return { text, tilt, box: { x: at.x - width / 2, y: at.y - height / 2, width, height } };
      }),
    );
  const REPORT = [
    ["Sodium", "139", "mmol/L", "135-145"],
    ["Potassium", "4.1", "mmol/L", "3.5-5.1"],
    ["Chloride", "102", "mmol/L", "98-107"],
    ["Sodium, urine", "139", "mmol/L", "20-220"],
  ];

  test.each([0, 0.12, -0.12])("is cut as one, its neighbours' pieces left out, leaning by %f", (tilt) => {
    const found = findPieces(page(REPORT, tilt), "Potassium 4.1 mmol/L 3.5-5.1")!;
    const cut = cutOf(found);
    expect(found.tilt).toBe(tilt);
    // One row high, and as wide as from the first cell to the last.
    expect(found.box.height).toBeCloseTo(30);
    expect(found.box.width).toBeCloseTo(1200 + 7 * 15);
    // Its middle, turned level again, is on the second row.
    expect(cut.y * Math.cos(tilt) - cut.x * Math.sin(tilt)).toBeCloseTo(245);
  });

  test("is found where one line says it whole, a letter off in a long word", () => {
    const lines = page([["Potassium 4.1 mmol/L"], ["Sodium 139 mmol/L"]]);
    expect(findPieces(lines, "Potasslum 4.1 mmol/L")?.box.y).toBe(185);
  });

  test("takes the nearer of two columns' same words", () => {
    const two = page([["Sodium", "139", "mmol/L", "Urea", "14", "mmol/L"]]);
    const found = findPieces(two, "Sodium 139 mmol/L")!;
    expect(found.box.x).toBeCloseTo(100);
    expect(found.box.width).toBeCloseTo(800 + 6 * 15);
  });

  test("is none where two places say it alike, or its pieces say too little of it", () => {
    const twice = page([...REPORT, ["Glucose", "95", "mg/dL"], ["Glucose", "95", "mg/dL"]]);
    expect(findPieces(twice, "Glucose 95 mg/dL")).toBeNull();
    // A number is never another number, and a unit alone is no row.
    expect(findPieces(page(REPORT), "Magnesium 2.0 mmol/L")).toBeNull();
    expect(findPieces([], "Sodium 139")).toBeNull();
  });

  test("of two printed lines is one cut over both, and none where they stand apart or one isn't there", () => {
    const lines = page([["mlark@maple.example"], ["Cardiology"], ["tash@maple.example"], ...REPORT], 0.1);
    const both = findPrinted(lines, "mlark@maple.example\nCardiology")!;
    expect(both.box.height).toBeCloseTo(30 + 45);
    expect(both.box.width).toBeCloseTo(19 * 15);
    expect(findPrinted(lines, "mlark@maple.example\nPotassium 4.1 mmol/L 3.5-5.1")).toBeNull();
    expect(findPrinted(lines, "Cardiology\nDermatology")).toBeNull();
    expect(findPrinted(lines, "")).toBeNull();
  });
});
