import { describe, expect, it } from "vitest";
import { labelRules } from "./medicationRules";
import { rowVotes } from "./voteRows";

// Made-up text at made-up places.

const rules = labelRules(["en", "es"]).directionsRows(() => null);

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

  it.each([
    ["GIVE 2 TABLETS NIGHTLY WITH FOOD", "GIVE 2 1/2 TABLETS NIGHTLY WITH FOOD"],
    ["GIVE 2 TABLETS NIGHTLY WITH FOOD", "GIVE 2½ TABLETS NIGHTLY WITH FOOD"],
    ["GIVE ONE TABLET NIGHTLY WITH FOOD", "GIVE ONE HALF TABLET NIGHTLY WITH FOOD"],
    ["GIVE 2 TABLETS NIGHTLY WITH FOOD", "GIVE 2 TABLETS TWICE NIGHTLY WITH FOOD"],
    ["GIVE 2 TABLETS EVENING WITH FOOD", "GIVE 2 TABLETS EVERY EVENING WITH FOOD"],
    ["GIVE 2 3 TABLETS NIGHTLY WITH FOOD", "GIVE 2 OR 3 TABLETS NIGHTLY WITH FOOD"],
    ["GIVE 2 TABLETS NIGHTLY WITH FOOD", "GIVE 2 TABLETS NIGHTLY AS NEEDED WITH FOOD"],
    ["TOME 2 TABLETAS EN LA NOCHE CON AGUA", "TOME 2 TABLETAS CADA DOCE HORAS EN LA NOCHE CON AGUA"],
    ["TOME UNA TABLETA EN LA NOCHE CON AGUA", "TOME UNA Y MEDIA TABLETA EN LA NOCHE CON AGUA"],
    ["TOME 2 TABLETAS EN LA NOCHE CON AGUA", "TOME 2 TABLETAS SI ES NECESARIO EN LA NOCHE CON AGUA"],
  ])("asks while some looks hold a dose word more: %s, %s", (less, more) => {
    const [a, b] = [look(less), look(more)];
    expect(read(a, a, a, b, b)?.split).toBe(true);
    expect(read(b, b, b, a, a)?.split).toBe(true);
  });

  it.each([
    ["GIVE 2 TABLETS NIGHTLY WITH FOOD", "GIVE 2 1/2 TABLETS NIGHTLY WITH FOOD"],
    ["GIVE 2 TABLETS NIGHTLY WITH FOOD", "GIVE 3 TABLETS NIGHTLY WITH FOOD"],
    ["GIVE 2 TABLETS NIGHTLY WITH FOOD", "GIVE 2 TABLETS TWICE NIGHTLY WITH FOOD"],
  ])("asks on one look's word where few looks saw the row, not where many did: %s, %s", (one, other) => {
    const [a, b] = [look(one), look(other)];
    for (const looks of [
      [a, b],
      [b, a],
      [a, a, b],
      [b, b, a],
      [a, a, a, b],
    ])
      expect(read(...looks)?.split).toBe(true);
    expect(read(...new Array<typeof a>(12).fill(a), b)?.split).toBe(false);
  });

  it("reads no note under the directions as more of them", () => {
    const seen = look("Chew 3 tablets every evening", "- Shake well before each use");
    expect(read(seen, seen, seen)).toEqual({ text: "Chew 3 tablets every evening", split: false });
  });

  it("says nothing with no row that starts directions", () => {
    expect(read(look("LISINOPRIL 10 MG", "QTY 30"))).toBeNull();
  });
});
