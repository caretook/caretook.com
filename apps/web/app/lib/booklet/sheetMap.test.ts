import type { SheetRect } from "./sheetMap";
import { newSheetCode } from "@caretook/data/domain";
import { describe, expect, it } from "vitest";
import { boxIdNow, SHEET_MAP_VERSION, sheetFor, sheetSide } from "./sheetMap";

const within = (inner: SheetRect, outer: SheetRect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

describe("the sheet's map", () => {
  it("knows the front and the back by the printed code and the example's, and no other sheet", () => {
    expect(["7KQ4M2XP", "EXAMPLE"].map((code) => sheetFor(code)?.side)).toEqual(["front", "front"]);
    expect(["7KQ4M2XP-B", "EXAMPLEB"].map((code) => sheetFor(code)?.side)).toEqual(["back", "back"]);
    expect(sheetFor("https://example.com")).toBeNull();
  });

  it("takes any print's own code, each side alone with what its two codes may say", () => {
    // Every byte there is, so every character a code can have.
    let next = 0;
    const codes = Array.from({ length: 40 }, () =>
      newSheetCode((size) => Uint8Array.from({ length: size }, () => next++ % 256)),
    );
    for (const code of codes) {
      expect(sheetFor(code)).toMatchObject({ side: "front", texts: [code] });
      expect(sheetFor(`${code}-B`)).toMatchObject({ side: "back", texts: [`${code}-B`] });
    }
    for (const other of ["K7QMX2P4-2", "K7QMX2P", "K7QMX2P45", "K7QMX2P0", "K7QMX2PI", "k7qmx2p4"])
      expect(sheetFor(other)).toBeNull();
  });

  it.each([
    ["EXAMPLE", 89, 16],
    ["EXAMPLEB", 108, 20],
  ])("has every box of %s once, in a strip on the page", (code, each, strips) => {
    const side = sheetFor(code)!;
    const page = { x: 0, y: 0, width: side.width, height: side.height };
    expect(side.boxes.filter(({ kind }) => kind === "square")).toHaveLength(each);
    expect(side.boxes.filter(({ kind }) => kind === "digit")).toHaveLength(each);
    expect(new Set(side.boxes.map(({ id }) => id)).size).toBe(2 * each);
    expect(side.rows).toHaveLength(strips);
    expect(side.rows.filter(({ rect }) => !within(rect, page))).toEqual([]);
    const lost = side.boxes.filter(
      ({ block, row, rect }) =>
        !side.rows.some((one) => one.block === block && one.row === row && within(rect, one.rect)),
    );
    expect(lost).toEqual([]);
  });

  it("names the symptom squares by their places, and finds them under version 1's names", () => {
    expect(SHEET_MAP_VERSION).toBe(2);
    const now = sheetSide("back")
      .boxes.filter(({ block, field }) => block === "4" && field === "symptom")
      .map(({ id }) => id);
    expect(now).toEqual(["1", "2", "3", "4"].map((place) => `back.4.symptom.${place}`));
    const old = ["dizziness", "nausea", "breath", "swelling"].map((name) => `back.4.symptom.${name}`);
    expect(old.map((id) => boxIdNow(id, 1))).toEqual(now);
    expect(boxIdNow("front.1.pain.7", 1)).toBe("front.1.pain.7");
    expect(now.map((id) => boxIdNow(id, 2))).toEqual(now);
  });

  it("numbers a field's digits from left to right, whatever stands between them", () => {
    for (const side of [sheetFor("EXAMPLE")!, sheetFor("EXAMPLEB")!]) {
      const digits = side.boxes.filter(({ kind }) => kind === "digit");
      const nameOf = ({ block, field }: (typeof digits)[number]) => `${side.side}.${block}.${field}`;
      for (const field of new Set(digits.map(nameOf))) {
        const boxes = digits.filter((box) => nameOf(box) === field);
        expect(boxes.map(({ id }) => id)).toEqual(boxes.map((_, i) => `${field}.${i + 1}`));
        const lefts = boxes.map(({ rect }) => rect.x);
        expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
      }
    }
  });
});
