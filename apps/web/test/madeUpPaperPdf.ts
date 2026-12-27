import { PAPERS } from "@caretook/data/scan-papers";
import { madeUpPdf } from "./madeUpPdf";

// A made-up paper from a visit or a hospital stay as a PDF with text of its own, for the website's PDF reader:
// one of the rules' own made-up papers, typed at its places. Never a real file.

/** The made-up paper of this id as a PDF; `pages`: only these of its pages, from 0. */
export const madeUpPaperPdf = (id = "DischargeTable", pages?: readonly number[]): Blob => {
  const sheets = new Map<number, { x: number; top: number; text: string }[]>();
  for (const { text, box, page = 0 } of PAPERS.find((one) => one.id === id)!.lines) {
    if (pages && !pages.includes(page)) continue;
    const sheet = sheets.get(page) ?? [];
    // Closer together than the fixture's own lines, so a whole page of it stands on the PDF's.
    sheet.push({ x: box!.x, top: box!.y * 0.6, text });
    sheets.set(page, sheet);
  }
  return madeUpPdf([...sheets.values()]);
};
