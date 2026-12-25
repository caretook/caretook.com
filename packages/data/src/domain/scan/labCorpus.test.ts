import { describe, expect, it } from "vitest";
import { LAB_HELDOUT, LAB_PAGES, labTotals, scoreLabPage, scoreLabPages } from "./labScore";

const fitted = scoreLabPages(LAB_PAGES);
const heldout = scoreLabPages(LAB_HELDOUT);

/**
 * The points each page has now, short of all of them. A change to the rules may raise a number here (then raise
 * it here too, or take the page out when it has them all), and may lower none: a page not named has every
 * point. The held-out pages are never fitted to: no rule is changed to pass one by name. `LAB_TABLE=1` prints
 * both sets' totals, and each fitted page's misses.
 */
const SHORT: Record<string, number> = { LH07SpanishPdf: 45, LH08SpanishPasted: 45 };

/**
 * Rows read wrong with no mark of doubt, by a ruling and by their day alone. A date all in digits is read in
 * U.S. form, the month first, whatever the report's language (the user's word, 2026-12-24: U.S. first, and a
 * Spanish speaker here reads U.S. reports). The held-out page LH07 is a Spanish report that writes the day
 * first with no date that shows it ("Fecha de toma: 03/11/2026", meant as November 3): its nine rows take
 * March 11. The page is never edited to hide that; nothing but a day may stand here.
 */
const RULED_DAY: Record<string, number> = { LH07SpanishPdf: 9 };

describe("the scorer", () => {
  const row = (name: string, result: string, day: string) => ({ values: { name, result, day }, source: "" });
  const page = {
    id: "TwoDates",
    layout: "a test under two dates",
    lines: [],
    rows: [row("Sodium", "140", "2026-12-01"), row("Sodium", "138", "2026-09-02")],
  };
  const read = (rows: ReturnType<typeof row>[]) =>
    rows.map(({ values, source }) => ({ reading: { values, unsure: [] }, source }));

  it("pairs a test printed under two dates by its day, whatever the order read", () => {
    const score = scoreLabPage(page, read([...page.rows].reverse()));
    expect([score.right, score.of, score.wrongValueUnmarked]).toEqual([12, 12, 0]);
  });

  it("counts a value under the wrong date as a value on the wrong row", () => {
    const swapped = read([row("Sodium", "138", "2026-12-01"), row("Sodium", "140", "2026-09-02")]);
    const score = scoreLabPage(page, swapped);
    expect([score.right, score.wrongValueUnmarked, score.missed]).toEqual([10, 2, 0]);
  });

  it("pairs a row read with no day by its value, and takes the day's point", () => {
    const score = scoreLabPage(page, read([row("Sodium", "138", ""), row("Sodium", "140", "")]));
    expect([score.right, score.wrongValueUnmarked]).toEqual([10, 0]);
  });
});

describe("the lab report sets", () => {
  if (process.env.LAB_TABLE === "1") {
    const lines = [...fitted, ...heldout].map(
      (one) => `${one.id.padEnd(28)} ${one.right}/${one.of} sure ${one.sure}/${one.rows}`,
    );
    const misses = fitted.flatMap((one) => one.misses.map((miss) => `${one.id}: ${miss}`));
    process.stderr.write(
      `\n${[...lines, ...misses, labTotals("fitted", fitted), labTotals("held out", heldout)].join("\n")}\n`,
    );
  }

  it("has no page twice, and the held-out pages apart", () => {
    const ids = [...LAB_PAGES, ...LAB_HELDOUT].map((page) => page.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(LAB_PAGES.length).toBeGreaterThanOrEqual(12);
    expect(LAB_HELDOUT.length).toBeGreaterThanOrEqual(10);
  });

  it.each([...fitted, ...heldout].map((score) => [score.id, score] as const))(
    "reads page %s no worse than before",
    (id, score) => {
      expect(score.right).toBeGreaterThanOrEqual(SHORT[id] ?? score.of);
    },
  );

  it("reads no row wrong without a mark of doubt, on any page of either set", () => {
    // The fault that matters: a wrong row nothing asks a look at is saved as it stands.
    const wrong = [...fitted, ...heldout].filter((score) => score.wrongUnmarked > 0);
    expect(Object.fromEntries(wrong.map((score) => [score.id, score.wrongUnmarked]))).toEqual(RULED_DAY);
    // And what the ruling lets through is a day, never a value, a name, a unit, a range or a flag.
    for (const score of wrong) {
      expect(score.wrongValueUnmarked, score.id).toBe(0);
      expect(
        score.misses.filter((miss) => !miss.startsWith("wrong day:")),
        score.id,
      ).toEqual([]);
    }
  });

  it("names in its list of short pages only pages that are short", () => {
    const short = Object.fromEntries(
      [...fitted, ...heldout]
        .filter((score) => score.right < score.of)
        .map((score) => [score.id, score.right]),
    );
    expect(SHORT).toEqual(short);
  });
});
