import { describe, expect, it } from "vitest";
import { labelInView, scoreField, scoreWords } from "./scoreScan";

const lines = (...texts: string[]) => texts.map((text) => ({ text, size: "body" as const }));
const label = { lines: lines("LISINOPRIL 10 MG TABLET", "QTY: 30") };

describe("scoreScan", () => {
  it("scores a whole reading, a dropped line and a misread word", () => {
    expect(scoreWords(label, lines("Lisinopril 10MG tablet", "QTY 30", "QTY 30"))).toEqual({
      known: 6,
      found: 6,
      missed: 0,
      misread: 0,
    });
    expect(scoreWords(label, lines("LISINOPRIL 10 MG TABLET"))).toMatchObject({
      found: 4,
      missed: 2,
      misread: 0,
    });
    expect(scoreWords(label, lines("LISINOPRIL 18 MG TABLET", "QTY: 30"))).toMatchObject({
      found: 5,
      missed: 1,
      misread: 1,
    });
  });

  it("knows which label is in view, or that none is", () => {
    const other = { lines: lines("GABAPENTIN 300 MG CAPSULE", "QTY: 90") };
    expect(labelInView([label, other], lines("GABAPENTIN 300 MG", "90"))).toBe(other);
    expect(labelInView([label, other], lines("A desk and a mug"))).toBeNull();
  });

  it("calls a value the label doesn't have wrong, and an empty one it doesn't have right", () => {
    expect(scoreField("10 mg", "10 MG")).toBe("right");
    expect(scoreField("10 mg", "19 mg")).toBe("wrong");
    expect(scoreField("10 mg", undefined)).toBe("empty");
    expect(scoreField(undefined, "2")).toBe("wrong");
    expect(scoreField(undefined, undefined)).toBe("right");
  });
});
