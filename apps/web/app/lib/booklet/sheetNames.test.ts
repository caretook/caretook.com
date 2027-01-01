import { describe, expect, it } from "vitest";
import { SYMPTOM_NAME } from "./sheetMap";
import { sheetNames } from "./sheetNames";

// Ten letters a line, each as wide as the next.
const widthOf = (text: string) => [...text].length * Math.floor(SYMPTOM_NAME.width / 10);
const cut = (...names: string[]) => sheetNames(names, widthOf);
const read = (...names: string[]) => cut(...names).map((lines) => lines.join(""));

describe("a symptom's name on the sheet", () => {
  it("prints whole where two lines hold it", () => {
    expect(cut("Cough", "Shortness of breath")).toEqual([["Cough"], ["Shortness ", "of breath"]]);
  });

  it("loses whole words from its end when they don't", () => {
    expect(read("Tingling in the left hand")).toEqual(["Tingling in the…"]);
  });

  it("keeps its end where two would read the same", () => {
    const two = read("Swelling of the left ankle", "Swelling of the left knee");
    expect(two).toEqual(["Swelling … left ankle", "Swelling … left knee"]);
  });

  it("keeps the word that differs where both ends are the same", () => {
    const two = read("Tingling in left hand fingers", "Tingling in right hand fingers");
    expect(two[0]).toContain("left");
    expect(two[1]).toContain("right");
  });

  it("breaks one very long word between letters, and never runs past its room", () => {
    const names = [
      "Pseudohypoparathyroidism",
      "Electroencephalographically odd",
      "Trichotillomania again",
      "",
      "Otolaryngological pain",
      "Otolaryngological ache",
    ];
    for (const lines of cut(...names)) {
      expect(lines.length).toBeLessThanOrEqual(2);
      for (const line of lines) expect(widthOf(line.trimEnd())).toBeLessThanOrEqual(SYMPTOM_NAME.width);
    }
    expect(read(...names)[0]).toBe("Pseudohypoparathyro…");
  });
});
