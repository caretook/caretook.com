import { describe, expect, it } from "vitest";
import { readLabReport } from "./labRules";
import { LAB_HELDOUT, LAB_PAGES, labTotals, scoreLabPage, scoreLabPages } from "./labScore";
import { level } from "./scanText";

const fitted = scoreLabPages(LAB_PAGES);
const heldout = scoreLabPages(LAB_HELDOUT);

/**
 * The points each page has now, short of all of them. A change to the rules may raise a number here (then raise
 * it here too, or take the page out when it has them all), and may lower none: a page not named has every
 * point. The held-out pages are never fitted to: no rule is changed to pass one by name. `LAB_TABLE=1` prints
 * both sets' totals, and each page's misses.
 */
const SHORT: Record<string, number> = {
  LH06FlagInResultPasted: 40,
  LH07SpanishPdf: 45,
  LH08SpanishPasted: 45,
  LH12: 54,
  LH15: 0,
};

/**
 * Rows the scores count as wrong with no mark though each opens unticked, asking its day. Two held-out pages
 * expect a day the rules never guess: LH06 the day of its one date, a reported one ("Reported: 08/21/2024";
 * only a collected date proves a day), and LH07 the day its Spanish words mean ("Fecha de toma: 03/11/2026",
 * November 3; a date that may be two days under a Spanish word is asked: the user's word, 2026-12-24, U.S.
 * first, never a guess). The scores set the day's doubt aside (`dayAside`), so those rows stand there with no
 * day and no mark, and each loses its day's point (`SHORT`). A held-out page is never edited to hide that;
 * nothing but a day that was asked may stand here.
 */
const DAY_ASKED: Record<string, number> = { LH06FlagInResultPasted: 8, LH07SpanishPdf: 9 };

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
    const misses = [...fitted, ...heldout].flatMap((one) => one.misses.map((miss) => `${one.id}: ${miss}`));
    process.stderr.write(
      `\n${[...lines, ...misses, labTotals("fitted", fitted), labTotals("held out", heldout)].join("\n")}\n`,
    );
  }

  it("has no page twice, and the held-out pages apart", () => {
    const ids = [...LAB_PAGES, ...LAB_HELDOUT].map((page) => page.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(LAB_PAGES.length).toBeGreaterThanOrEqual(12);
    expect(LAB_HELDOUT.length).toBeGreaterThanOrEqual(18);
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
    expect(Object.fromEntries(wrong.map((score) => [score.id, score.wrongUnmarked]))).toEqual(DAY_ASKED);
    // What stands there is a day that was asked: every such row opens in doubt by its day, with none read.
    for (const score of wrong) {
      expect(
        score.misses.filter((miss) => !miss.startsWith("wrong day:")),
        score.id,
      ).toEqual([]);
      const page = LAB_HELDOUT.find((one) => one.id === score.id)!;
      const read = readLabReport({ lines: level(page.lines), barcodes: [] });
      expect(
        read.map((row) => [row.doubt, row.reading.unsure.includes("day"), row.reading.values.day]),
        score.id,
      ).toEqual(read.map(() => ["unsure", true, undefined]));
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
