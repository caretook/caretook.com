import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { at, typed } from "./labPages.fixture";
import { mayBeDayFirst, readLabReport } from "./labRules";
import { LAB_HELDOUT, LAB_PAGES } from "./labScore";
import { level } from "./scanText";

// A law, kept by machine: what a page's dates read as is the page's own affair. Another page of the same file,
// before it or behind it, never changes a row's day, except into a day that asks, where that other page shows
// dates may be written the day first (`mayBeDayFirst`). A page's said order, its legend and its dates are
// worked out for the page, never left over from the row read last.

type Page = { id: string; lines: readonly ScanLine[] };

/** A date in every form a head or a label prints one. */
const FORMS = ["2026-03-04", "4 Mar 2026", "03/04/2026", "03/25/2026", "25/03/2026"];
const NOTES = ["", "Dates MM/DD/YYYY", "Dates are DD/MM/YYYY"];
const HEADS = [
  ["01/05/2026", "02/03/2026", "03/04/2026"],
  ["12/01/2026", "09/03/2026", "11/05/2026"],
  ["2026-01-15", "02/03/2026", "4 Mar 2026"],
  ["4 Mar 2026", "2026-01-15", "02/03/2026"],
  ["02/03/2026", "4 Mar 2026", "2026-01-15"],
  ["03/04/2026", "05/06/2026"],
];
/** Each made-up page as its rows of cells: pasted (a tab between cells) and printed (each cell at its place). */
const cells: { id: string; rows: string[][] }[] = NOTES.flatMap((note, n) => {
  const said = note ? [[note]] : [];
  return [
    ...FORMS.flatMap((form, f) => [
      {
        id: `label ${n} ${f}`,
        rows: [
          ...said,
          [`Collected: ${form}`],
          ["Test", "Result", "Units", "Reference Range"],
          ["Albumin", "4.1", "g/dL", "3.5-5.0"],
          ["Bilirubin", "0.8", "mg/dL", "0.2-1.2"],
        ],
      },
      { id: `block ${n} ${f}`, rows: [...said, ["Calcium"], [form], ["9.4 mg/dL"], ["Reference: 8.6-10.2"]] },
      {
        id: `own ${n} ${f}`,
        rows: [
          ...said,
          ["Test", "Result", "Units", "Reference Range", "Date"],
          ["Sodium", "140", "mmol/L", "135-145", form],
          ["Potassium", "4.2", "mmol/L", "3.5-5.1", form],
        ],
      },
    ]),
    // Heads of several forms, in every order; the note under the table as often as over it.
    ...HEADS.map((heads, h) => ({
      id: `heads ${n} ${h}`,
      rows: [
        ...(h % 2 ? said : []),
        ["Test", "Units", "Reference", ...heads],
        ["Chloride", "mmol/L", "98-107", ...heads.map((_, i) => `${100 + i}`)],
        ["Magnesium", "mg/dL", "1.7-2.2", ...heads.map((_, i) => `1.${8 + i}`)],
        ...(h % 2 ? [] : said),
      ],
    })),
  ];
});
const made: Page[] = cells.flatMap(({ id, rows }) => [
  { id: `${id} pasted`, lines: typed(...rows.map((row) => row.join("\t"))) },
  { id: `${id} printed`, lines: rows.flatMap((row, y) => row.map((cell, x) => at(x * 180, y, cell))) },
]);
const corpus: Page[] = [...LAB_PAGES, ...LAB_HELDOUT];
/** Printed pages have places and pasted ones none: a file is all one or all the other. */
const printed = ({ lines }: Page) => lines.every((line) => line.box);
const alike = (a: Page, b: Page) =>
  printed(a) === printed(b) && (printed(a) || a.lines.every((line) => !line.box));

const pagesOf = ({ lines }: Page) => Math.max(0, ...lines.map((line) => line.page ?? 0)) + 1;
const from = (page: Page, first: number) =>
  page.lines.map((line) => ({ ...line, page: (line.page ?? 0) + first }));
const read = (lines: readonly ScanLine[]) =>
  readLabReport({ lines: level(lines), barcodes: [] }).map((row) => ({
    name: row.reading.values.name,
    result: row.reading.values.result,
    day: row.reading.values.day,
    asks: row.reading.unsure.includes("day"),
  }));

describe("a page's dates are its own", () => {
  const alone = new Map([...made, ...corpus].map((page) => [page.id, read(page.lines)]));
  const loose = new Map(
    [...made, ...corpus].map((page) => [page.id, mayBeDayFirst({ lines: [...page.lines], barcodes: [] })]),
  );
  let compared = 0;
  /**
   * Rows a page has alone and not beside the other: no matter of dates, and counted. Nearly all are a page with
   * no header behind one with a table, whose lines are then nobody's rows (B-3726).
   */
  let gone = 0;
  const key = (row: { name?: string; result?: string }) => `${row.name}|${row.result}`;
  /**
   * What page `a` reads as with `b` before it or behind it, against `a` alone. A row is told by its name and
   * value; one both pages have is nobody's to compare.
   */
  const broken = (a: Page, b: Page) => {
    const faults: string[] = [];
    const [own, other] = [alone.get(a.id)!, new Set(alone.get(b.id)!.map(key))];
    for (const behind of [true, false]) {
      const joined = read(
        behind ? [...from(a, 0), ...from(b, pagesOf(a))] : [...from(b, 0), ...from(a, pagesOf(b))],
      );
      const where = `${a.id} ${behind ? "before" : "behind"} ${b.id}`;
      for (const was of own) {
        if (other.has(key(was)) || own.filter((row) => key(row) === key(was)).length > 1) continue;
        const now = joined.filter((row) => key(row) === key(was));
        if (now.length !== 1) {
          gone++;
          continue;
        }
        compared++;
        const [row] = now as [(typeof now)[number]];
        const asked = loose.get(b.id)! && (row.day === undefined || row.asks);
        if (row.day !== was.day && !asked) faults.push(`${where}: ${was.name} ${was.day} -> ${row.day}`);
        // A day the page alone asks about is never sure beside another page.
        if (was.asks && !row.asks && row.day !== undefined) faults.push(`${where}: ${was.name} asks no more`);
      }
    }
    return faults;
  };

  it("holds for every made-up date page beside every other", () => {
    expect(
      made.flatMap((a) => made.filter((b) => b !== a && alike(a, b)).flatMap((b) => broken(a, b))),
    ).toEqual([]);
  }, 120_000);

  it("holds for every page of both sets beside every made-up date page, either way round", () => {
    expect(
      corpus.flatMap((a) =>
        made.filter((b) => alike(a, b)).flatMap((b) => [...broken(a, b), ...broken(b, a)]),
      ),
    ).toEqual([]);
  }, 120_000);

  it("compares nearly every row of every pair", () => {
    expect(compared).toBeGreaterThan(70000);
    expect(gone).toBeLessThan(compared / 15);
  });
});
