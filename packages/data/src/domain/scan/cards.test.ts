import { describe, expect, it } from "vitest";
import { CARDS, type Card } from "./cards.fixture";
import { HELDOUT_CARDS } from "./cardsHeldout.fixture";
import { contactsTarget } from "./contactsTarget";
import { photographed } from "./pages.fixture";
import type { ScanLine } from "./scanText";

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
 * What each card written by someone who had read no rule gives: its five fields' points, and how many of its
 * labels, second phone and email are right. At their first scoring, with no rule changed for any of them: the
 * eight `heldout…` 17 of 40 points; the dozen `more…`, scored after the rules had learned from those eight, 53 of
 * 60 (25 by the rules before second phones were read). A floor for later changes.
 */
const HELDOUT: Record<string, readonly [points: number, more: number]> = {
  heldoutFamilyDoctor: [5, 4],
  heldoutCardiologyPhoto: [5, 4],
  heldoutPharmacist: [5, 4],
  heldoutSocialWorker: [5, 4],
  heldoutPhysicalTherapist: [4, 4],
  heldoutNursePhoto: [5, 4],
  heldoutSpanish: [5, 4],
  heldoutSleepClinic: [5, 4],
  morePellandine: [5, 4],
  moreVantreese: [4, 4],
  moreIbbotson: [5, 4],
  moreOkonjara: [5, 4],
  moreMarchbanks: [5, 4],
  moreFairweather: [5, 3],
  moreQuintanar: [5, 4],
  moreAshgrove: [5, 4],
  moreThistlewood: [5, 4],
  moreHarrowgate: [5, 4],
  moreWyndham: [5, 4],
  moreSummerlin: [5, 4],
};
/**
 * Those of them that come ticked, with nothing to look at. (Five more wait only for their slogans: one is let
 * pass where its every word is a slogan's, as any other line may be a title, a place or a note.)
 */
const TICKED = new Set(
  (
    "heldoutFamilyDoctor heldoutPharmacist heldoutNursePhoto heldoutSpanish heldoutSleepClinic " +
    "morePellandine moreIbbotson"
  ).split(" "),
);

describe("the same rules on cards written by someone who had read none", () => {
  it.each(HELDOUT_CARDS.map((card) => [card.id, card] as const))(
    "reads card %s no worse than before",
    (_, card) => {
      const { points, person } = score(card);
      const more = MORE.filter((key) => fold(person?.reading.values[key]) === fold(card.right[key])).length;
      const [leastPoints, leastMore] = HELDOUT[card.id]!;
      expect(points).toBeGreaterThanOrEqual(leastPoints);
      expect(more).toBeGreaterThanOrEqual(leastMore);
      if (TICKED.has(card.id)) expect(person?.doubt).toBeUndefined();
    },
  );
});

/**
 * Every card again as a photo gives it: its lines at the left, centered, at the right or in two columns, the first
 * one bigger, close together or far apart, held at a slant, and told in another order than printed.
 */
describe("the same cards in the shapes a photo has", () => {
  const TALL = 20;
  const WIDE = 10;
  type Shape = { align: "left" | "center" | "right" | "columns"; gap: number; big: boolean };
  /** Where a second column starts: the line nearest the middle at which another kind of line does. */
  const cut = (texts: readonly string[]) => {
    const kind = (text: string) =>
      /\d{3}\D{1,2}\d{4}/.test(text)
        ? "phone"
        : /@|www/.test(text)
          ? "phone"
          : /^\d|\d{5}|^(?:suite|ste|unit)/i.test(text)
            ? "address"
            : "name";
    const middle = texts.length / 2;
    const starts = texts.flatMap((text, i) => (i > 1 && kind(text) !== kind(texts[i - 1]!) ? [i] : []));
    return starts.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0] ?? Math.ceil(middle);
  };
  const laid = (texts: readonly string[], { align, gap, big }: Shape): ScanLine[] => {
    const from = align === "columns" ? cut(texts) : texts.length;
    const size = (i: number) => (big && i === 0 ? 1.6 : 1);
    const widest = Math.max(...texts.map((text, i) => text.length * WIDE * size(i)));
    const next = [100, 100];
    return texts.map((text, i) => {
      const column = i < from ? 0 : 1;
      const [width, height] = [text.length * WIDE * size(i), TALL * size(i)];
      const room = align === "center" ? (widest - width) / 2 : align === "right" ? widest - width : 0;
      const y = next[column]!;
      next[column] = y + height * (1 + gap);
      return { text, box: { x: 100 + room + column * (widest + 80), y, width, height } };
    });
  };
  const shapes = (["left", "center", "right", "columns"] as const).flatMap((align) =>
    [0.15, 0.5, 1.2].flatMap((gap) => [false, true].map((big): Shape => ({ align, gap, big }))),
  );
  // (A pharmacy's own card, with a person on it, may give a row to each.)
  const cards = [...CARDS, ...HELDOUT_CARDS].filter(
    ({ id, rows, lines }) => rows === 1 && !lines[0]?.box && id !== "heldoutPharmacist",
  );

  it.each(cards.map((card) => [card.id, card] as const))(
    "never ticks card %s wrong or in part",
    (_, card) => {
      const texts = card.lines.map(({ text }) => text);
      for (const shape of shapes)
        for (const lines of [
          laid(texts, shape),
          laid(texts, shape).reverse(),
          photographed(laid(texts, shape), 0.05, 0),
        ]) {
          const rows = target.readRows({ lines, barcodes: [] });
          const says = JSON.stringify([shape, rows.map(({ reading }) => reading)]);
          // Either everything on the card is right, or there is something to look at.
          if (rows.some(({ doubt }) => doubt)) continue;
          expect(rows, says).toHaveLength(1);
          for (const key of [...FIELDS, "phone2", "email"] as const)
            expect(fold(rows[0]?.reading.values[key]), `${key} ${says}`).toBe(fold(card.right[key]));
        }
    },
  );
});
