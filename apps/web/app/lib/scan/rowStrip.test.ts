import { describe, expect, test } from "vitest";
import { cutOf, findRow } from "./rowStrip";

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
