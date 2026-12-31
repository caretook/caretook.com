import { describe, expect, test } from "vitest";
import { bandPlaces, findPieces, layOut, partsAt, wordGaps } from "./rowStrip";

// Which rows of a page's photo are the printed ones a question is about, and how they are laid out. All words here
// are made up.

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

test("a table's row says where its amount ends, for a narrow screen to keep it in view: before the daily value; one with none read shows whole", () => {
  const line = (text: string, down: number, x = 0) => ({
    text,
    box: { x, y: down * 45, width: text.length * 15, height: 30 },
  });
  const lines = [line("Vitamin C 90 mg 100%", 0), line("Chromium", 1), line("Zinc 11 mg", 2)];
  const places = bandPlaces(lines, { c: "Vitamin C 90 mg 100%", cr: "Chromium", zn: "Zinc 11 mg" });
  const endOf = (name: string) => {
    const { at, least } = places[name]!;
    return least && at.x + at.width * least.end;
  };
  const [amount, whole] = ["Vitamin C 90 mg".length * 15, "Vitamin C 90 mg 100%".length * 15];
  expect(endOf("c")).toBeGreaterThanOrEqual(amount);
  expect(endOf("c")).toBeLessThan(whole - 15);
  expect(endOf("zn")).toBeLessThan(amount);
  expect(endOf("cr")).toBeUndefined();
});
