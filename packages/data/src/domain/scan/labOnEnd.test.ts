import { describe, expect, it } from "vitest";
import { LAB_HELDOUT } from "./labHeldout.fixture";
import { LAB_PAGES } from "./labPages.fixture";
import { lying, readLabReport } from "./labRules";
import { level } from "./scanText";

const PLACED = [...LAB_PAGES, ...LAB_HELDOUT].filter(
  (page) => page.lines.every((line) => line.box) && !page.lines.some((line) => line.page),
);

describe("a line the reader says stands on end", () => {
  // A table's rule or a photo's edge read as a run of letters: tall, across several rows, a quarter turn from them.
  const withOne = (page: (typeof PLACED)[number]) => {
    const boxes = page.lines.map((line) => line.box!);
    const [top, bottom] = [
      Math.min(...boxes.map((box) => box.y)),
      Math.max(...boxes.map((box) => box.y + box.height)),
    ];
    const [left, right] = [
      Math.min(...boxes.map((box) => box.x)),
      Math.max(...boxes.map((box) => box.x + box.width)),
    ];
    const tall = (bottom - top) / 2;
    const level = page.lines.map((line) => ({ ...line, tilt: 0 }));
    const onEnd = {
      text: "1111",
      box: { x: left + (right - left) * 0.3, y: top + tall / 2, width: (right - left) * 0.05, height: tall },
      tilt: Math.PI / 2,
    };
    return { level, marred: [...level.slice(0, 3), onEnd, ...level.slice(3)] };
  };

  it("is no part of any row: every placed page reads as it does without it", () => {
    for (const page of PLACED) {
      const { level: lines, marred } = withOne(page);
      expect(readLabReport({ lines: level(marred), barcodes: [] }), page.id).toEqual(
        readLabReport({ lines: level(lines), barcodes: [] }),
      );
    }
  });
});

describe("which lines are dropped for standing on end", () => {
  const page = (odd: string, tilt: number, rest = 0) => [
    { text: "Sodium", tilt: rest },
    { text: "140 mmol/L", tilt: rest },
    { text: "135 - 145", tilt: rest },
    { text: odd, tilt },
  ];
  const kept = (odd: string, tilt: number, rest = 0) =>
    lying(page(odd, tilt, rest)).some((line) => line.text === odd);

  it("a run of strokes a quarter turn from the page, either way round", () => {
    expect(kept("1111", Math.PI / 2)).toBe(false);
    expect(kept("MEllll", -1.61)).toBe(false);
    expect(kept("11:81111", Math.PI / 2, Math.PI)).toBe(false);
  });

  it("never a value, a name or a range, whatever lean the reader gives it", () => {
    for (const text of [
      "111",
      "1.1",
      "11.1",
      "1:11",
      "1 - 11",
      "III",
      "Il-1",
      "IL-11",
      "44 %",
      "1.1111",
      "<0.1111",
    ])
      expect(kept(text, Math.PI / 2), text).toBe(true);
  });

  it("never a line of words up the margin, which may say how the page writes its dates", () => {
    for (const text of ["Acc 0011114 (DD/MM/YYYY)", "Acc 0011114 Printed 25/12/2026", "1111 Example Street"])
      expect(kept(text, Math.PI / 2), text).toBe(true);
  });

  it("nor a run of strokes that only leans, or stands the other way up on a page held upside down", () => {
    expect(kept("1111", 0.79)).toBe(true);
    expect(kept("1111", -3.13, 3.13)).toBe(true);
    expect(kept("1111", 0)).toBe(true);
  });

  it("nor anything on a page with too few leans to know its own", () => {
    expect(lying([{ text: "Sodium" }, { text: "140", tilt: 0 }, { text: "1111", tilt: 1.57 }])).toHaveLength(
      3,
    );
  });
});
