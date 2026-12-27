import { describe, expect, test } from "vitest";
import { cutOf, findPieces, findRow, layOut, partsAt, wordGaps } from "./rowStrip";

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

  const texts = (lines: ReturnType<typeof page>, row: string) =>
    findPieces(lines, row)?.pieces.map((box) => lines.find((one) => one.box === box)?.text);

  test.each([0, 0.12, -0.12])(
    "is found whole and in order, no neighbour's piece in it, leaning by %f",
    (tilt) => {
      const lines = page(REPORT, tilt);
      expect(texts(lines, "Potassium 4.1 mmol/L 3.5-5.1")).toEqual(REPORT[1]);
      const { pieces } = findPieces(lines, "Potassium 4.1 mmol/L 3.5-5.1")!;
      // The unit is the row's own, not the one over or under it.
      expect(pieces[2]).toBe(lines[6]!.box);
      expect(findPieces(lines, "Potassium 4.1 mmol/L 3.5-5.1")?.tilt).toBe(tilt);
    },
  );

  test("is found where one line says it whole, a letter off in a long word", () => {
    const lines = page([["Potassium 4.1 mmol/L"], ["Sodium 139 mmol/L"]]);
    expect(texts(lines, "Potasslum 4.1 mmol/L")).toEqual(["Potassium 4.1 mmol/L"]);
  });

  test("takes the nearer of two columns' same words", () => {
    const two = page([["Sodium", "139", "mmol/L", "Urea", "14", "mmol/L"]]);
    expect(findPieces(two, "Sodium 139 mmol/L")?.pieces.at(-1)).toBe(two[2]!.box);
  });

  test("is none where two places say it alike, or its pieces say too little of it", () => {
    const twice = page([...REPORT, ["Glucose", "95", "mg/dL"], ["Glucose", "95", "mg/dL"]]);
    expect(findPieces(twice, "Glucose 95 mg/dL")).toBeNull();
    // A number is never another number, and a unit alone is no row.
    expect(findPieces(page(REPORT), "Magnesium 2.0 mmol/L")).toBeNull();
    expect(findPieces([], "Sodium 139")).toBeNull();
  });
});

describe("a strip of a page's rows", () => {
  const box = (x: number, width: number) => ({ x, y: 50, width, height: 20 });

  test("draws a row's pieces close together, the gaps of its table gone", () => {
    const { laid, width, height } = layOut([{ tilt: 0, pieces: [box(0, 100), box(900, 40), box(1500, 60)] }]);
    expect(laid.map(({ x }) => x)).toEqual([4, 4 + 100 + 16, 4 + 100 + 16 + 40 + 16]);
    expect([width, height]).toEqual([232 + 8, 28]);
  });

  test("goes on to another line where they are too many for one, and gives each printed row its own", () => {
    const long = layOut([{ tilt: 0, pieces: [box(0, 200), box(900, 200)] }]);
    expect(long.laid.map(({ x, y }) => [x, y])).toEqual([
      [4, 4],
      [4, 32],
    ]);
    const two = layOut([
      { tilt: 0, pieces: [box(0, 100)] },
      { tilt: 0, pieces: [box(0, 50)] },
    ]);
    expect(two.height).toBe(2 * 28);
  });
});

describe("a printed line too long for one line of a strip", () => {
  test("is parted at the gap between words nearest its middle, and stays whole where there is none", () => {
    // Ink, with paper 8 wide a little past the middle and 3 wide (between two letters) before it.
    const columns = Array.from({ length: 200 }, (_, x) =>
      (x >= 110 && x < 118) || (x >= 60 && x < 63) ? 240 : 40,
    );
    const gaps = wordGaps([...columns, ...Array.from({ length: 40 }, () => 240)], 32);
    expect(gaps[0]!.from * 240).toBeCloseTo(110);
    expect(gaps[0]!.to * 240).toBeCloseTo(118);
    expect(partsAt(gaps, 2)).toEqual([gaps[0]]);
    expect(partsAt([], 2)).toEqual([]);
    expect(partsAt([{ from: 0.02, to: 0.04 }], 2)).toEqual([]);
  });
});
