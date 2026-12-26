import { describe, expect, it } from "vitest";
import { CARDS, type Card } from "./cards.fixture";
import { HELDOUT_CARDS } from "./cardsHeldout.fixture";
import { contactsTarget } from "./contactsTarget";

const target = contactsTarget();
const FIELDS = ["name", "specialty", "phone", "address", "placeName"] as const;
const MORE = ["phoneLabel", "phone2", "phone2Label", "email"] as const;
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
  return { points: right.length - Math.max(0, rows.length - card.rows), rows, person };
};

/** The cards that are short of their 5 points, and what they give: no change may lower one. */
const SHORT: Record<string, number> = {
  // A place's own card: its phone and address are the place's, and the person's row has neither.
  PharmacyWithPharmacist: 2,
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

  it.each(CARDS.map((card) => [card.id, card] as const))(
    "reads card %s's second phone, labels and email, and doubts only what may be another's",
    (_, card) => {
      const { person } = score(card);
      const more = (values: Partial<Record<string, string>> = {}) => MORE.map((key) => values[key] ?? null);
      expect(more(person?.reading.values)).toEqual(more(card.right));
      expect(person?.doubt ?? null).toBe(card.doubt ? "unsure" : null);
    },
  );

  it("puts neither a fax nor a slogan in any field", () => {
    const read = JSON.stringify(
      CARDS.flatMap((card) => score(card).rows.map(({ reading }) => reading.values)),
    );
    expect(read).not.toMatch(
      /555\D{1,2}555\D019\d|beat|focus|memory care|7 days|door|corazón|brighter|every body/i,
    );
  });
});

/**
 * What each held-out card gives, its five fields' points and how many of its labels, second phone and email are
 * right: written before those were read, by someone who had read no rule. 17 of 40 points before the rules for
 * them and 17 after; the rest, 13 of 32 before and 18 after. A floor for later changes: no rule is made for one
 * of these cards.
 */
const HELDOUT: Record<string, readonly [points: number, more: number]> = {
  heldoutFamilyDoctor: [4, 4],
  heldoutCardiologyPhoto: [2, 0],
  heldoutPharmacist: [-1, 0],
  heldoutSocialWorker: [4, 4],
  heldoutPhysicalTherapist: [2, 4],
  heldoutNursePhoto: [0, 1],
  heldoutSpanish: [4, 1],
  heldoutSleepClinic: [2, 4],
};

describe("the same rules on cards nobody fitted them to", () => {
  it.each(HELDOUT_CARDS.map((card) => [card.id, card] as const))(
    "reads card %s no worse than before",
    (_, card) => {
      const { points, person } = score(card);
      const more = MORE.filter((key) => fold(person?.reading.values[key]) === fold(card.right[key])).length;
      const [leastPoints, leastMore] = HELDOUT[card.id]!;
      expect(points).toBeGreaterThanOrEqual(leastPoints);
      expect(more).toBeGreaterThanOrEqual(leastMore);
    },
  );
});
