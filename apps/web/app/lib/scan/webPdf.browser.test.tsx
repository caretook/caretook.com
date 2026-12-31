import type { FixturePage } from "@caretook/data/scan-pages";

import {
  drugNames,
  matchDrug,
  medicationListTarget,
  genericOfDrug,
  nearestDrugs,
  scanTokens,
} from "@caretook/data/domain";
import { MEDICATION_PAGES, PAGE_DRUGS } from "@caretook/data/scan-pages";
import { expect, test } from "vitest";
import { madeUpPdf, wholePage } from "../../../test/madeUpPdf";
import { readWebPdf } from "./webPdf";

// The website's PDF reader, on PDFs made here from the made-up pages: a typed PDF gives the rows its page
// gives a phone (packages/data/src/domain/scan/medicationListTarget.test.ts), a picture says so, and only
// the first pages are read.

const NAMES = drugNames(PAGE_DRUGS);
const target = medicationListTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  genericOf: (name) => genericOfDrug(name, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const said = (values: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, scanTokens(value ?? "").join(" ")]));
const asRight = ({ rows }: FixturePage) =>
  rows.map(({ values, unsure = [], doubt }) => ({
    values: said(values),
    unsure: [...unsure].sort(),
    doubt: doubt ?? null,
  }));

test.for(["PharmacyTable", "Stopped"])(
  "a typed PDF of page %s gives the rows the page gives a phone",
  async (id) => {
    const page = MEDICATION_PAGES.find((one) => one.id === id)!;
    const read = await readWebPdf(
      madeUpPdf([page.lines.map(({ box, text }) => ({ x: box!.x, top: box!.y, text }))]),
    );
    if (!("text" in read)) throw new Error(`not read: ${read.failed}`);
    expect(read.text).toMatchObject({ pages: 1, pagesRead: 1, barcodes: [] });
    expect(
      target.readRows(read.text).map(({ reading, doubt }) => ({
        values: said(reading.values),
        unsure: [...reading.unsure].sort(),
        doubt: doubt ?? null,
      })),
    ).toEqual(asRight(page));
  },
);

test("a line a PDF writes in pieces is one line, and a table's cells stay apart", async () => {
  const read = await readWebPdf(
    madeUpPdf([
      [
        { x: 0, top: 0, text: "Lisin" },
        // Helvetica's "Lisin" at 12 is 24.7 wide: the next piece starts where it ends.
        { x: 24.7, top: 0, text: "opril 10 mg" },
        { x: 400, top: 0, text: "Take 1 tablet daily" },
      ],
    ]),
  );
  expect("text" in read && read.text.lines.map((line) => line.text)).toEqual([
    "Lisinopril 10 mg",
    "Take 1 tablet daily",
  ]);
});

test("a PDF with no text of its own is a picture, and a broken one is unreadable", async () => {
  expect(await readWebPdf(madeUpPdf([[]]))).toEqual({ failed: "picture", pictures: [] });
  expect(await readWebPdf(madeUpPdf([[wholePage()]]))).toEqual({ failed: "picture", pictures: [0] });
  expect(await readWebPdf(new Blob(["%PDF-1.4 not really"]))).toEqual({ failed: "unreadable" });
});

const line = (text: string, top = 0, x = 0) => ({ x, top, text });
const footer = line("Page 1 of 1", 900);
const typed = ["Made-up cover", "To whom it may concern", "Three lines alone"].map((text, i) =>
  line(text, 24 * i),
);

test.for([
  ["a scan with its page number typed over it", [wholePage(), footer]],
  [
    "a scan under a fax's header of five cells",
    [
      wholePage(),
      ...["12/01/2026", "09:14", "From: 555-0100", "To: 555-0199", "P. 1/1"].map((text, i) =>
        line(text, 0, 200 * i),
      ),
    ],
  ],
  [
    "a scan in strips",
    Array.from({ length: 10 }, (_, i) => ({
      x: 0,
      top: 100 * i,
      width: 1400,
      height: 100,
      as: "scan" as const,
    })),
  ],
  ["a fax whose picture can't be opened", [wholePage("broken")]],
  ["such a fax with a footer", [wholePage("broken"), footer]],
] as const)("%s is a picture, and the file has no typed page", async ([, page]) => {
  expect(await readWebPdf(madeUpPdf([page]))).toEqual({ failed: "picture", pictures: [0] });
});

test("a page with a logo is typed, and so is a short one, or one on a white ground", async () => {
  const logo = { x: 0, top: 200, width: 300, height: 200, as: "scan" as const };
  // Two of a small picture, one over the other, cover no more of the page than one.
  const read = await readWebPdf(madeUpPdf([[logo, logo, ...typed], typed, [wholePage("ground"), ...typed]]));
  expect(read).toMatchObject({ pictures: [] });
  expect("text" in read && read.text.lines).toHaveLength(9);
});

test("a scan among typed pages is said by its place, its footer left out; a blank page is no picture", async () => {
  const told: number[][] = [];
  const read = await readWebPdf(
    madeUpPdf([typed, [wholePage(), footer], typed, [], [wholePage("ground")]]),
    undefined,
    (pages) => told.push(pages),
  );
  expect(read).toMatchObject({ pictures: [1], text: { pages: 5, pagesRead: 5 } });
  expect("text" in read && read.text.lines.some(({ text }) => text === footer.text)).toBe(false);
  // Given up while the first page's drawing is looked at, or once the scan is found, no page is dropped; given up
  // between, on typed pages alone, none is drawn.
  expect(told.slice(0, 4)).toEqual([[0, 1, 2, 3, 4], [], [1, 2, 3, 4], [1, 2, 3, 4]]);
});

const long = () =>
  madeUpPdf(Array.from({ length: 25 }, (_, i) => [{ x: 0, top: 0, text: `Made-up page ${i + 1}` }]));

test("a long PDF is read to its twentieth page, and says how many it has", async () => {
  const read = await readWebPdf(long());
  if (!("text" in read)) throw new Error(`not read: ${read.failed}`);
  expect(read.text).toMatchObject({ pages: 25, pagesRead: 20 });
  expect(read.text.lines.map((line) => line.text)).toEqual(
    Array.from({ length: 20 }, (_, i) => `Made-up page ${i + 1}`),
  );
});

test("read on from a page, it gives the others, counted from there, and says each as it starts", async () => {
  const started: number[] = [];
  const read = await readWebPdf(long(), undefined, undefined, {
    from: 20,
    to: 100,
    onPage: (page) => started.push(page),
  });
  if (!("text" in read)) throw new Error(`not read: ${read.failed}`);
  expect(read.text).toMatchObject({ pages: 25, pagesRead: 5 });
  expect(read.text.lines.map(({ text, page }) => [text, page])).toEqual(
    [21, 22, 23, 24, 25].map((page) => [`Made-up page ${page}`, page - 21]),
  );
  expect(started).toEqual([21, 22, 23, 24, 25]);
});

test("told that it is enough, it ends after the page in hand and keeps what was read", async () => {
  const enough = new AbortController();
  const read = await readWebPdf(long(), undefined, undefined, {
    from: 20,
    to: 25,
    onPage: (page) => page === 22 && enough.abort(),
    enough: enough.signal,
  });
  if (!("text" in read)) throw new Error(`not read: ${read.failed}`);
  expect(read.text.pagesRead).toBe(2);
  expect(read.text.lines.map(({ text }) => text)).toEqual(["Made-up page 21", "Made-up page 22"]);
});

test("further pages that are pictures, or blank, are read ones all the same", async () => {
  const read = await readWebPdf(madeUpPdf([typed, [wholePage()], []]), undefined, undefined, {
    from: 1,
    to: 3,
  });
  expect(read).toMatchObject({ pictures: [0], text: { lines: [], pages: 3, pagesRead: 2 } });
});
