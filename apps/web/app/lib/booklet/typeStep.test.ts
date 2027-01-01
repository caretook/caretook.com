import { describe, expect, it } from "vitest";
import { headingOf, itemOf, lineOf, loadHeight, SHEET_MM, typeStep, wrappedLines } from "./typeStep";

const rows = (count: number, text = "One line") =>
  Array.from({ length: count }, () => itemOf([lineOf(text)], 1));
const page = (count: number, columns = 1, text?: string) => [
  [{ width: SHEET_MM.width, columns, items: rows(count, text) }],
];

describe("typeStep", () => {
  it("gives an empty page its largest step, and steps down as it fills, never past the smallest", () => {
    expect(typeStep([])).toBe(4);
    expect(typeStep([], { largest: 3 })).toBe(3);
    const steps = Array.from({ length: 80 }, (_, n) => typeStep(page(n)));
    expect(new Set(steps)).toEqual(new Set([4, 3, 2, 1]));
    expect(steps).toEqual([...steps].sort((a, b) => b - a));
  });

  it("never picks a step at which the page is taller than the sheet, but the smallest", () => {
    for (let count = 0; count < 60; count += 1) {
      const load = page(
        count,
        2,
        "Words enough to run over the end of a line in a column at the larger steps",
      );
      const step = typeStep(load);
      if (step > 1) expect(loadHeight(load, step)).toBeLessThan(SHEET_MM.height);
    }
  });

  it("counts columns side by side, and a heading with what it heads", () => {
    expect(loadHeight(page(30, 3), 1)).toBeCloseTo(loadHeight(page(10), 1), 0);
    const [item] = rows(1);
    const two = [{ width: 100, columns: 2, items: [item!, headingOf("Heading"), item!] }];
    const alone = [{ width: 46, items: [headingOf("Heading"), item!] }];
    expect(loadHeight([two], 1)).toBeCloseTo(loadHeight([alone], 1), 5);
  });
});

it("wraps whole words, a long one over lines of its own, and keeps the text's own lines", () => {
  const wide = (letters: number) => letters * 10 * 0.49 * (25.4 / 72) + 0.01;
  expect(wrappedLines("four five six", wide(9), 10)).toBe(2);
  expect(wrappedLines("four five six", wide(7), 10)).toBe(3);
  expect(wrappedLines("abcdefghij", wide(4), 10)).toBe(3);
  expect(wrappedLines("one\ntwo", wide(20), 10)).toBe(2);
});
