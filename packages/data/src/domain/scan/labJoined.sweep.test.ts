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
// One thing only reaches over: a page that prints itself the next page of the same report ("Page 2 of 3" after
// "Page 1 of 3", the same report number) and no date of its own has that report's day (labUnread.test.ts).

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
/** Pages whose first or last line is one the next page's reading might reach for: a page's edge parts them. */
const H = ["Test", "Result", "Units", "Reference Range"];
const EDGES: { id: string; rows: string[][] }[] = [
  {
    id: "edge trend",
    rows: [
      ["Test", "2026-01-09", "Units", "Reference"],
      ["Iron", "88", "ug/dL", "60-170"],
    ],
  },
  {
    id: "edge trends",
    rows: [
      ["Test", "01/09/2026", "02/10/2026", "Units"],
      ["Ferritin", "41", "44", "ng/mL"],
    ],
  },
  {
    id: "edge no header",
    rows: [
      ["Collected: 2026-03-04"],
      ["Glucose", "97", "mg/dL", "70-99"],
      ["Creatinine", "0.9", "mg/dL", "0.7-1.3"],
    ],
  },
  {
    id: "edge no day",
    rows: [
      ["Phosphorus", "3.3", "mg/dL", "2.5-4.5"],
      ["Globulin", "2.9", "g/dL", "2.0-3.5"],
    ],
  },
  {
    id: "edge block",
    rows: [["Collected: 2026-03-05"], ["Cortisol"], ["11.2 ug/dL"], ["Reference: 6.2-19.4"]],
  },
  { id: "edge open block", rows: [["Collected: 2026-03-06"], ["Troponin"], ["0.01 ng/mL"]] },
  {
    id: "edge word",
    rows: [["Normal"], ["Collected: 2026-01-09"], ["Fibrinogen"], ["310 mg/dL"], ["Reference: 200-400"]],
  },
  {
    id: "edge range",
    rows: [["135-145"], ["Collected: 2026-01-10"], H, ["Transferrin", "250", "mg/dL", "200-360"]],
  },
  {
    id: "edge label last",
    rows: [["Dates DD/MM/YYYY"], H, ["Thyroxine", "7.1", "ug/dL", "4.5-12.0"], ["Collected:"]],
  },
  { id: "edge date first", rows: [["01/09/2026"], H, ["Testosterone", "410", "ng/dL", "264-916"]] },
  { id: "edge iso first", rows: [["2026-03-07"], ["Hematocrit"], ["41 %"], ["Reference: 36-46"]] },
  {
    id: "edge report last",
    rows: [["Collected: 2026-01-11"], H, ["Hemoglobin", "13.1", "g/dL", "12.0-15.5"], ["Report date:"]],
  },
  {
    id: "edge label first",
    rows: [["Collected"], ["03/04/2026"], H, ["Platelets", "250", "10^3/uL", "150-400"]],
  },
  {
    id: "edge foot",
    rows: [["Collected: 2026-01-12"], ["Neutrophils"], ["55 %"], ["Reference: 40-70"], ["Page 1 of 2"]],
  },
  {
    id: "edge two dates",
    rows: [["Collected: 01/09/2026"], ["4 Mar 2026"], ["Lymphocytes"], ["30 %"], ["Reference: 20-40"]],
  },
  { id: "edge day first", rows: [["Collected: 25/03/2026"], H, ["Monocytes", "6", "%", "2-10"]] },
  {
    id: "edge legend",
    rows: [
      ["Collected: 2026-03-08"],
      ["Eosinophils* 2 % 1-4"],
      ["Basophils 1 % 0-2"],
      ["* Sent to a reference laboratory"],
    ],
  },
];
const made: Page[] = [...cells, ...EDGES].flatMap(({ id, rows }) => [
  { id: `${id} pasted`, lines: typed(...rows.map((row) => row.join("\t"))) },
  { id: `${id} printed`, lines: rows.flatMap((row, y) => row.map((cell, x) => at(x * 180, y, cell))) },
]);
const corpus: Page[] = [...LAB_PAGES, ...LAB_HELDOUT];
/**
 * The pages every page is joined with: of each kind and said order, a date that reads two ways and one that
 * can't be U.S.; two sets of heads; every page with an edge. Each differs from the rest in its date's form, its
 * said order or its edge, so the run stays a few minutes long.
 */
const partners = (to: Page) =>
  made.filter(
    (b) => b !== to && alike(to, b) && /^(?:(?:label|block) [02] [24]|own 2 2|heads [02] 1|edge) /.test(b.id),
  );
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

/**
 * Each law reads thousands of joined files, over a minute's work on a Mac at a load of 10. They never yield, so
 * this stops nothing midway: a law past it fails once it ends.
 */
const LAW_MS = 300_000;

describe("a page's dates are its own", () => {
  const alone = new Map([...made, ...corpus].map((page) => [page.id, read(page.lines)]));
  const loose = new Map(
    [...made, ...corpus].map((page) => [page.id, mayBeDayFirst({ lines: [...page.lines], barcodes: [] })]),
  );
  let compared = 0;
  /** Rows a page has alone that are read nowhere once another page is joined: none may vanish. */
  const vanished: string[] = [];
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
        if (!now.length) vanished.push(`${where}: ${was.name} ${was.result}`);
        if (now.length !== 1) continue;
        compared++;
        const [row] = now as [(typeof now)[number]];
        const asked = loose.get(b.id)! && (row.day === undefined || row.asks);
        if (row.day !== was.day && !asked && !(was.asks && row.asks))
          faults.push(`${where}: ${was.name} ${was.day} -> ${row.day}`);
        // A day the page alone asks about is never sure beside another page.
        if (was.asks && !row.asks && row.day !== undefined) faults.push(`${where}: ${was.name} asks no more`);
      }
    }
    return faults;
  };

  it(
    "holds for every made-up date page beside the others",
    () => {
      expect(made.flatMap((a) => partners(a).flatMap((b) => broken(a, b)))).toEqual([]);
    },
    LAW_MS,
  );

  it(
    "holds for every page of both sets beside the made-up date pages",
    () => {
      expect(corpus.flatMap((a) => partners(a).flatMap((b) => broken(a, b)))).toEqual([]);
    },
    LAW_MS,
  );

  it("loses no row a page has alone", () => {
    expect(compared).toBeGreaterThan(0);
    expect(vanished).toEqual([]);
  });
});
