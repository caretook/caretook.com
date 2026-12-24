import { describe, expect, it } from "vitest";
import { LAB_HELDOUT, LAB_PAGES, labTotals, scoreLabPages } from "./labScore";

const fitted = scoreLabPages(LAB_PAGES);
const heldout = scoreLabPages(LAB_HELDOUT);

/**
 * The points each page has now, short of all of them. A change to the rules may raise a number here (then raise
 * it here too, or take the page out when it has them all), and may lower none: a page not named has every
 * point. The held-out pages are never fitted to: no rule is changed to pass one by name. `LAB_TABLE=1` prints
 * both sets' totals, and each fitted page's misses.
 */
const SHORT: Record<string, number> = { LH08SpanishPasted: 45 };

describe("the lab report sets", () => {
  if (process.env.LAB_TABLE) {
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

  it("names in its list of short pages only pages that are short", () => {
    const short = Object.fromEntries(
      [...fitted, ...heldout]
        .filter((score) => score.right < score.of)
        .map((score) => [score.id, score.right]),
    );
    expect(SHORT).toEqual(short);
  });
});
