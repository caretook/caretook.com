import { describe, expect, it } from "vitest";
import { PRINT_LABELS, printCode } from "../../packages/data/src/domain/scan/printLabels.fixture.ts";
import { printSheet, SHEET_WIDTHS_MM, sheetLabels } from "./makeLabels.mjs";

const sheet = printSheet();
const figures = sheet.match(/<figure>.*?<\/figure>/gs) ?? [];
const unescaped = (html) => html.replaceAll("&lt;", "<").replaceAll("&amp;", "&");
const rowsOf = (figure) =>
  [...figure.matchAll(/<p class="\w+">(.*?)<\/p>/g)].map(([, row]) => unescaped(row));

describe("the sheet of print labels", () => {
  it("holds each print label at each width it fits, with its own code and its rows as they are", () => {
    expect(figures).toHaveLength(SHEET_WIDTHS_MM.reduce((sum, width) => sum + sheetLabels(width).length, 0));
    for (const width of SHEET_WIDTHS_MM)
      for (const label of sheetLabels(width)) {
        const mine = figures.filter(
          (figure) =>
            figure.includes(`width:${width}mm`) && figure.includes(`aria-label="${printCode(label)}"`),
        );
        expect(mine).toHaveLength(1);
        expect(rowsOf(mine[0])).toEqual(label.lines.map(({ text }) => text));
      }
  });

  it("prints every label at the widest, and the two that wrap for the smallest bottle too", () => {
    expect(sheetLabels(Math.max(...SHEET_WIDTHS_MM))).toEqual(PRINT_LABELS);
    const small = sheetLabels(Math.min(...SHEET_WIDTHS_MM)).map(({ id }) => id);
    expect(small).toEqual(expect.arrayContaining(["Hyphen", "UnitBelow"]));
  });

  it("breaks the wrapped labels where a narrow bottle's label does, and nowhere else", () => {
    const rows = (id) => {
      const mine = figures.filter((figure) => figure.includes(`<figcaption>${id},`));
      expect(mine).toHaveLength(SHEET_WIDTHS_MM.length);
      return rowsOf(mine[0]);
    };
    expect(rows("Hyphen")).toEqual(expect.arrayContaining(["ATORVASTATIN CAL-", "CIUM 20 MG TABLET"]));
    expect(rows("UnitBelow")).toEqual(expect.arrayContaining(["GABAPENTIN 300", "MG CAPSULE"]));
    // A row is never wrapped by the page itself: that would print a break the label doesn't have.
    expect(sheet).toMatch(/\.label p \{[^}]*white-space: pre[;\s}]/);
  });

  it("fits every row in its width at a size a printer can print", () => {
    for (const figure of figures) {
      const points = Number(/font-size:([\d.]+)pt/.exec(figure)[1]);
      expect(points).toBeGreaterThanOrEqual(5);
      expect(points).toBeLessThanOrEqual(10);
    }
  });

  it("stays still: no script, nothing that moves", () => {
    expect(sheet).not.toMatch(/<script|transition|animation/);
  });
});
