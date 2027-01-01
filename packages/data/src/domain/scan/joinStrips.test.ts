import { describe, expect, it } from "vitest";
import { joinStrips } from "./joinStrips";

const line = (text: string, x: number, y: number, confidence = 0.9, width = text.length * 20) => ({
  text,
  confidence,
  box: { x, y, width, height: 30 },
});
const texts = (...strips: Parameters<typeof joinStrips>[0]) => joinStrips(strips).map(({ text }) => text);

describe("a picture read in bands, as one page", () => {
  it("puts each band's lines back where they stand in the picture, top to bottom", () => {
    const joined = joinStrips([
      { top: 800, height: 1000, lines: [line("Potassium 4.1", 100, 500)] },
      { top: 0, height: 1000, lines: [line("Sodium 140", 100, 100)] },
    ]);
    expect(joined.map(({ text, box }) => [text, box?.y])).toEqual([
      ["Sodium 140", 100],
      ["Potassium 4.1", 1300],
    ]);
  });

  it("keeps one of a line both bands give: the surer", () => {
    expect(
      texts(
        { top: 0, height: 1000, lines: [line("Sodium 140", 100, 100), line("Chlor1de 1O1", 100, 850, 0.4)] },
        { top: 800, height: 1000, lines: [line("Chloride 101", 102, 52, 0.9), line("CO2 24", 100, 400)] },
      ),
    ).toEqual(["Sodium 140", "Chloride 101", "CO2 24"]);
  });

  it("takes the whole line over the one a band's edge cut, however sure the cut one reads", () => {
    expect(
      texts(
        { top: 0, height: 1000, lines: [line("Calcium 9.4", 100, 975, 1)] },
        { top: 800, height: 1000, lines: [line("Calcium 9.4 mg/dL", 100, 178, 0.6)] },
      ),
    ).toEqual(["Calcium 9.4 mg/dL"]);
    // The picture's own top and foot cut nothing another band could give whole.
    expect(texts({ top: 0, height: 1000, lines: [line("Lab report", 100, 0)] })).toEqual(["Lab report"]);
  });

  it("never mixes two bands' pieces of one printed line", () => {
    expect(
      texts(
        { top: 0, height: 1000, lines: [line("Glucose", 100, 850, 0.9), line("95 mg/dL", 600, 850, 0.5)] },
        { top: 800, height: 1000, lines: [line("Glucose 95 mg/dL 70-99", 100, 50, 0.8, 900)] },
      ),
    ).toEqual(["Glucose 95 mg/dL 70-99"]);
  });

  it("keeps the cells of one row that only one band gives each of", () => {
    expect(
      texts(
        { top: 0, height: 1000, lines: [line("Glucose", 100, 850)] },
        { top: 800, height: 1000, lines: [line("95 mg/dL", 600, 50)] },
      ),
    ).toEqual(["Glucose", "95 mg/dL"]);
  });
});
