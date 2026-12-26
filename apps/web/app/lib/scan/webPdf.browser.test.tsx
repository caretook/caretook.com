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
import { madeUpPdf } from "../../../test/madeUpPdf";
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
  expect(await readWebPdf(madeUpPdf([[]]))).toEqual({ failed: "picture" });
  expect(await readWebPdf(new Blob(["%PDF-1.4 not really"]))).toEqual({ failed: "unreadable" });
});

test("a PDF says how many of its pages gave no text of their own", async () => {
  const typed = [{ x: 0, top: 0, text: "Made-up cover" }];
  expect(await readWebPdf(madeUpPdf([typed, [], typed]))).toMatchObject({ bare: 1 });
  expect(await readWebPdf(madeUpPdf([typed, typed]))).toMatchObject({ bare: 0 });
});

test("a long PDF is read to its twentieth page, and says how many it has", async () => {
  const read = await readWebPdf(
    madeUpPdf(Array.from({ length: 25 }, (_, i) => [{ x: 0, top: 0, text: `Made-up page ${i + 1}` }])),
  );
  if (!("text" in read)) throw new Error(`not read: ${read.failed}`);
  expect(read.text).toMatchObject({ pages: 25, pagesRead: 20 });
  expect(read.text.lines.map((line) => line.text)).toEqual(
    Array.from({ length: 20 }, (_, i) => `Made-up page ${i + 1}`),
  );
});
