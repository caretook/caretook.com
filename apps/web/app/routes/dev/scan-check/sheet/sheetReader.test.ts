import type { SheetView } from "./drawSheet.fixture";
import { describe, expect, it } from "vitest";
import { drawSheet, VIEWS } from "./drawSheet.fixture";
import { VITAL_TYPES } from "@caretook/data/schema";
import { sheetFor, sheetSide } from "../../../../lib/booklet/sheetMap";
import {
  applyFit,
  digitAlone,
  digitPictures,
  digitsIn,
  judgeDigits,
  LIMITS,
  measure,
  placeSheet,
  readSheet,
} from "./sheetReader";

const front = sheetFor("EXAMPLE")!;
const back = sheetFor("EXAMPLEB")!;

const views: Record<string, SheetView> = {
  upright: {},
  "on its head": { corners: VIEWS.onItsHead },
  "turned a quarter": { corners: VIEWS.quarter, width: 1855, height: 2400 },
  "tilted, half in the shade": { corners: VIEWS.tilted, shade: 0.5 },
};

describe("where the page is", () => {
  it.each(Object.entries(views))("puts every box within 0.3 mm on both sides, %s", (_, view) => {
    for (const side of [front, back]) {
      const { grey, codes, fit } = drawSheet(side, {}, view);
      // Which code comes first, and at which corner each begins, says nothing.
      const mixed = [...codes]
        .reverse()
        .map(({ text, corners }) => ({ text, corners: [...corners.slice(1), corners[0]!] }));
      const placed = placeSheet(grey, mixed, side);
      if ("failed" in placed) throw new Error(placed.failed);
      expect(placed.marks).toHaveLength(4);
      // One unit of the page, in the photo's pixels, by a code's side.
      const { x, y } = applyFit(fit, { x: 1000, y: 800 });
      const next = applyFit(fit, { x: 1001, y: 800 });
      const mm = Math.hypot(next.x - x, next.y - y) * side.unitsPerMm;
      const off = side.boxes.map(({ rect }) => {
        const [a, b] = [applyFit(placed.fit, rect), applyFit(fit, rect)];
        return Math.hypot(a.x - b.x, a.y - b.y) / mm;
      });
      expect(Math.max(...off)).toBeLessThan(0.3);
    }
  });

  it("says why there is no sheet", () => {
    const { grey, codes } = drawSheet(front);
    const [one, two] = [codes[0]!, codes[1]!];
    const why = (found: typeof codes, side: typeof front | null = front) => placeSheet(grey, found, side);
    expect(why([])).toEqual({ failed: "noCode" });
    expect(why([one])).toEqual({ failed: "oneCode" });
    expect(why([{ ...one, text: "a parcel" }], null)).toEqual({ failed: "otherSheet" });
    expect(why([one, { ...two, corners: two.corners.map(({ x, y }) => ({ x: x + 300, y })) }])).toEqual({
      failed: "noFit",
    });
    // Another code lying in view changes nothing.
    expect(why([one, { ...one, text: "a parcel" }, two])).not.toHaveProperty("failed");
  });

  it("refuses a page whose boxes reach out of the photo, rather than read them as empty", () => {
    const [topLeft, topRight, footRight, footLeft] = VIEWS.upright;
    const cut = { ...topLeft, x: -0.12 };
    const { grey, codes } = drawSheet(front, {}, { corners: [cut, topRight, footRight, footLeft] });
    expect(placeSheet(grey, codes, front)).toEqual({ failed: "noFit" });
  });
});

const noDigits = () => Promise.resolve([]);

it("reads a sheet with a print's own code as it reads the made-up one", async () => {
  const { grey, codes } = drawSheet(front, { "front.1.pain.7": "filled" });
  const printed = codes.map((code) => ({ ...code, text: "K7QMX2P4" }));
  const read = await readSheet(grey, printed, sheetFor("K7QMX2P4"), noDigits);
  if ("failed" in read) throw new Error(read.failed);
  expect(read).toEqual(await readSheet(grey, codes, front, noDigits));
});

describe("squares", () => {
  const marks = {
    "front.1.pain.7": "filled",
    "front.1.symptom.2": "tick",
    "front.2.void": "thickTick",
    "front.3.amount.half": "showThrough",
  } as const;

  it.each([
    ["sharp", 0],
    ["out of focus", 2],
  ])(
    "a filled one is filled, an untouched one empty, and any other ink is asked about, %s",
    async (_, blur) => {
      const { grey, codes } = drawSheet(front, marks, { corners: VIEWS.tilted, shade: 0.4, blur });
      const read = await readSheet(grey, codes, front, noDigits);
      if ("failed" in read) throw new Error(read.failed);
      const inked = read.boxes.filter(({ read: said, sure }) => said !== "empty" || !sure);
      expect(Object.fromEntries(inked.map(({ id, read: said, sure }) => [id, [said, sure]]))).toEqual({
        "front.1.pain.7": ["filled", true],
        "front.1.symptom.2": ["filled", false],
        "front.2.void": ["filled", false],
        "front.3.amount.half": ["filled", false],
      });
    },
  );

  it("the drawn ink is the kind it stands for: a thick tick well over a tenth, a show-through under the pale cut alone", () => {
    const { grey, fit } = drawSheet(front, marks);
    const ink = measure(grey, fit, front);
    const of = (id: string) => ink[front.boxes.findIndex((box) => box.id === id)]!;
    expect(of("front.2.void").ink).toBeGreaterThan(0.15);
    expect(of("front.3.amount.half").ink).toBeLessThan(LIMITS.emptyInk);
    expect(of("front.3.amount.half").pale).toBeGreaterThan(0.1);
  });
});

describe("a chosen sheet", () => {
  it.each(["front", "back"] as const)("that is full is read by its own map, the %s", async (name) => {
    const vitals = VITAL_TYPES.map((type) => ({ type, unit: null }));
    const side = { ...sheetSide(name, { symptoms: 6, pain: true, vitals }), texts: ["K7QMX2P4"] };
    const filled = ["1.symptom.6", "2.pain.10", "1.bowel", "2.sleepHalf"].map((id) => `${name}.${id}`);
    const { grey, codes } = drawSheet(side, Object.fromEntries(filled.map((id) => [id, "filled" as const])), {
      corners: VIEWS.tilted,
    });
    const read = await readSheet(grey, codes, side, noDigits);
    if ("failed" in read) throw new Error(read.failed);
    const inked = read.boxes.filter(({ read: said, sure }) => said !== "empty" || !sure);
    expect(new Set(inked.map(({ id }) => id))).toEqual(new Set(filled));
  });
});

describe("digits", () => {
  const all = (count: number) => (digit: string) => digit.repeat(count);
  const thrice = all(LIMITS.aloneTimes);

  it("reads words as digits, one that stands on its head turned back, and nothing among other letters", () => {
    expect(digitsIn([{ text: "9 8" }, { text: "6" }])).toBe("986");
    expect(digitsIn([{ text: "1O" }])).toBe("10");
    expect(digitsIn([{ text: "861", turned: true }])).toBe("198");
    expect(digitsIn([{ text: "7", turned: true }])).toBe("");
    expect(digitsIn([{ text: "12b" }])).toBe("");
    expect(digitAlone([{ text: thrice("4") }])).toBe("4");
    expect(digitAlone([{ text: "447" }])).toBe("");
  });

  it("is sure only where the box alone and the whole field say the same", () => {
    expect(judgeDigits(["1", "3", ""], "128")).toEqual([
      { read: "1", sure: true },
      { read: "2", sure: false },
      { read: "8", sure: false },
    ]);
    // A field with another count of digits than written boxes says nothing of which is where.
    expect(judgeDigits(["1", "2", ""], "12")).toEqual([
      { read: "1", sure: false },
      { read: "2", sure: false },
      { read: null, sure: false },
    ]);
  });

  it("is never sure of a 6 or 9 alone in its field, nor of ink no digit was read in", () => {
    expect(judgeDigits(["6"], "6")).toEqual([{ read: "6", sure: false }]);
    expect(judgeDigits(["9", "6"], "96").map(({ sure }) => sure)).toEqual([true, true]);
    expect(judgeDigits(["7"], "7")).toEqual([{ read: "7", sure: true }]);
    expect(judgeDigits([""], "")).toEqual([{ read: null, sure: false }]);
  });

  it("asks the reader for each written box and its field, and gives each answer to its own box", async () => {
    const written = ["front.1.time.2", "front.1.time.3", "front.1.time.4", "front.handoff.date.1"];
    const marks = Object.fromEntries(written.map((id) => [id, "digit" as const]));
    const { grey, codes } = drawSheet(front, marks, { corners: VIEWS.onItsHead });
    const digit: Record<string, string> = {
      "front.1.time.2": "8",
      "front.1.time.3": "1",
      "front.1.time.4": "5",
      "front.handoff.date.1": "6",
    };
    const read = await readSheet(grey, codes, front, (pictures) =>
      Promise.resolve(
        pictures.map(({ kind, boxes }) => [
          { text: boxes.map((id) => (kind === "alone" ? thrice(digit[id]!) : digit[id]!)).join("") },
        ]),
      ),
    );
    if ("failed" in read) throw new Error(read.failed);
    const found = read.boxes.filter(({ id }) => written.includes(id));
    expect(found.map(({ id, read: said, sure }) => [id, said, sure])).toEqual([
      ["front.1.time.2", "8", true],
      ["front.1.time.3", "1", true],
      ["front.1.time.4", "5", true],
      ["front.handoff.date.1", "6", false],
    ]);
    // The raw answers are kept beside the reading.
    expect(found[0]).toMatchObject({ alone: [{ text: thrice("8") }], strip: [{ text: "815" }] });
    expect(
      read.boxes.filter(({ id }) => !written.includes(id)).every(({ read: said }) => said === "empty"),
    ).toBe(true);
  });

  it("cuts a digit out with no outline round it, on white", () => {
    const { grey, fit } = drawSheet(front, { "front.1.date.1": "digit" }, { shade: 0.5 });
    const [alone, strip] = digitPictures(grey, fit, front, new Set(["front.1.date.1"]));
    expect(alone).toMatchObject({ kind: "alone", boxes: ["front.1.date.1"] });
    expect(strip).toMatchObject({ kind: "strip", boxes: ["front.1.date.1"] });
    // Only the digit's own ink is dark: the rest of the field, its outlines and all, is paper.
    const { width, height, data } = strip!;
    const right = Array.from({ length: height }, (_, y) =>
      data.slice(y * width + width / 2, (y + 1) * width),
    );
    const darkest = (rows: readonly Uint8Array[]) =>
      rows.reduce((least, row) => row.reduce((a, b) => Math.min(a, b), least), 255);
    expect(darkest(right)).toBeGreaterThan(200);
    expect(darkest([data])).toBeLessThan(100);
  });
});
