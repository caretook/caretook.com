import { describe, expect, it } from "vitest";
import { CARDS, type Card } from "./cards.fixture";
import { contactsTarget } from "./contactsTarget";

const target = contactsTarget();
const FIELDS = ["name", "specialty", "phone", "address", "placeName"] as const;
const fold = (text?: string) =>
  (text ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** A point for each of the person's fields read right, one lost for each row more than the card has. */
const score = (card: Card) => {
  const rows = target.readRows({ lines: card.lines, barcodes: [] });
  const person = rows.find(({ reading }) => fold(reading.values.name) === fold(card.right.name));
  const right = FIELDS.filter((field) => fold(person?.reading.values[field]) === fold(card.right[field]));
  return { points: right.length - Math.max(0, rows.length - card.rows), rows };
};

/** The cards that are short of their 5 points, and what they give: no change may lower one. */
const SHORT: Record<string, number> = {
  // The practice's name has no word of a place in it, and is joined to the specialty over it.
  SpecialtyThenPractice: 3,
  // A place's own card: its phone and address are the place's, and the person's row has neither.
  PharmacyWithPharmacist: 2,
  // "General Dentistry" under a dentist isn't known as a specialty.
  DentalPracticeFirst: 4,
};

describe("the care team rules on made-up business cards", () => {
  it.each(CARDS.map((card) => [card.id, card] as const))("reads card %s no worse than before", (_, card) => {
    expect(score(card).points).toBeGreaterThanOrEqual(SHORT[card.id] ?? FIELDS.length);
  });

  it("names among its short cards only cards that are short", () => {
    const short = Object.fromEntries(
      CARDS.map((card) => [card.id, score(card).points] as const).filter(
        ([, points]) => points < FIELDS.length,
      ),
    );
    expect(short).toEqual(SHORT);
  });

  it("puts neither a fax nor a slogan in any field", () => {
    const read = JSON.stringify(
      CARDS.flatMap((card) => score(card).rows.map(({ reading }) => reading.values)),
    );
    expect(read).not.toMatch(/555\D{1,2}555\D019\d|beat|focus|memory care|7 days|door|corazón|brighter/i);
  });
});
