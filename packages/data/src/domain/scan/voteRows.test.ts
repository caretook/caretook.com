import { describe, expect, it } from "vitest";
import { labelRules } from "./medicationRules";
import { rowVotes } from "./voteRows";

// Made-up text at made-up places.

const rules = labelRules(["en"]).directionsRows(() => null);

/** The rows of one look, top to bottom, one under the other. */
const look = (...rows: string[]) =>
  rows.map((text, i) => ({ text, box: { x: 10, y: 20 * i, width: 6 * text.length, height: 12 } }));

const read = (...looks: ReturnType<typeof look>[]) => {
  const votes = rowVotes();
  for (const one of looks) votes.add(one);
  const voted = votes.read(rules);
  return voted && { text: voted.lines.map((line) => line.text).join(" "), split: voted.split };
};

describe("directions by the votes of every look", () => {
  it("puts a row together from the pieces a turned bottle shows", () => {
    expect(
      read(
        look("GIVE 2 SPRAYS INTO", "NIGHTLY"),
        look("GIVE 2 SPRAYS INTO EACH NOS", "NIGHTLY"),
        look("RAYS INTO EACH NOSTRIL"),
        look("INTO EACH NOSTRIL"),
      ),
    ).toEqual({ text: "GIVE 2 SPRAYS INTO EACH NOSTRIL NIGHTLY", split: false });
  });

  it("takes the word most looks said over an early misreading of it", () => {
    expect(
      read(
        look("Chew 3 tablets with fooc", "every evening"),
        look("Chew 3 tablets with food", "every evening"),
        look("Chew 3 tablets with food", "every evening"),
      ),
    ).toEqual({ text: "Chew 3 tablets with food every evening", split: false });
  });

  it("asks when looks disagree on a number, and takes the one more of them said", () => {
    const four = look("TAKE 4 TABLETS DAILY WITH FOOD");
    const one = look("TAKE 1 TABLETS DAILY WITH FOOD");
    expect(read(one, four, four, one, four)).toEqual({ text: "TAKE 4 TABLETS DAILY WITH FOOD", split: true });
  });

  it("asks no more once the other number is a few looks' word against many", () => {
    const four = look("TAKE 4 TABLETS DAILY WITH FOOD");
    const one = look("TAKE 1 TABLETS DAILY WITH FOOD");
    expect(read(one, four, four, four, four, four)).toEqual({
      text: "TAKE 4 TABLETS DAILY WITH FOOD",
      split: false,
    });
  });

  it("reads no note under the directions as more of them", () => {
    const seen = look("Chew 3 tablets every evening", "- Shake well before each use");
    expect(read(seen, seen, seen)).toEqual({ text: "Chew 3 tablets every evening", split: false });
  });

  it("says nothing with no row that starts directions", () => {
    expect(read(look("LISINOPRIL 10 MG", "QTY 30"))).toBeNull();
  });
});
