import type { LabFixturePage } from "@caretook/data/scan-lab-pages";
import type { Placed } from "./madeUpPdf";

import { LAB_PAGES } from "@caretook/data/scan-lab-pages";
import { madeUpPdf } from "./madeUpPdf";

// A made-up lab report as a PDF with text of its own, for the website's PDF reader: a page of the rules' own
// made-up reports, typed at its places. Never a real file.

/** A made-up report's lines where a PDF page prints them, a sheet for each of the report's pages. */
export const labPdfPages = ({ lines }: Pick<LabFixturePage, "lines">): Placed[][] => {
  const sheets: Placed[][] = [];
  for (const { text, box, page = 0 } of lines) (sheets[page] ??= []).push({ x: box!.x, top: box!.y, text });
  return sheets;
};

/** The made-up report of this id as a PDF. */
export const madeUpLabPdf = (id = "L10WholeReportPdf"): Blob =>
  madeUpPdf(labPdfPages(LAB_PAGES.find((page) => page.id === id)!));

/**
 * A made-up report of this many pages, each a table of its own with one test no other page has ("Analyte 12"
 * on page 12): for the page limit.
 */
export const madeUpLongLabPdf = (pages: number): Blob =>
  madeUpPdf(
    Array.from({ length: pages }, (_, i) =>
      [
        ["Test", "Result", "Units", "Reference Range"],
        [`Analyte ${i + 1}`, String(10 + i), "mg/dL", "5 - 40"],
      ].flatMap((cells, row) => cells.map((text, k) => ({ x: [0, 200, 300, 400][k]!, top: 24 * row, text }))),
    ),
  );
