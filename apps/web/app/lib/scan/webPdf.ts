import type { ScanLine } from "@caretook/data/domain";
import type { StillText } from "~/lib/native/textCapture";

import { level } from "@caretook/data/domain";
import { getDocument, GlobalWorkerOptions, Util } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// A PDF's own text, read in the browser (pdf.js): the website's stand-in for the apps' reader. It is a chunk of
// its own, asked for only when a PDF is picked, and its worker is a file of ours. It draws nothing, so it needs
// no font, image decoder or colour table, and it fetches none: nothing leaves the page, and nothing is kept.

/** The first pages that are read, as the apps read. */
export const WEB_PDF_PAGES = 20;

/** What a PDF gave: its text, or why none. `picture`: its pages are pictures, with no text of their own. */
export type WebPdf =
  /** `bare`: how many of the pages read gave no text of their own (a scan's picture among typed pages). */
  { text: StillText; bare: number } | { failed: "picture" | "unreadable" };

/** One run of text as pdf.js gives it, in the page's own units from its lower left. */
type Run = { str: string; transform: number[]; width: number; height: number; hasEOL: boolean };

/**
 * Runs nearer than this are one line's words; further apart they are cells. In letters of the line's own type
 * (a run's width over its letters): a typewriter's face sets a word space a whole letter wide, which is wider
 * than a cell's gap would be by the line's height in a narrow face.
 */
const CELL_GAP = 1.5;
/** With no letters to measure by, the gap in the line's own heights. */
const CELL_GAP_TALL = 0.8;
/** A gap this wide between two runs is a space the PDF didn't write down. */
const SPACE_GAP = 0.15;

/**
 * A page's runs as printed lines, each with its place from the page's top left. A PDF writes a line in pieces (a
 * change of font, a kerned pair), so pieces that stand on one baseline and touch are joined; a wide gap parts
 * them, as a table's cells are parted.
 */
export function pdfLines(runs: readonly Run[], toPage: readonly number[], page: number): ScanLine[] {
  const lines: ScanLine[] = [];
  let open: { text: string; x: number; top: number; right: number; height: number; letter: number } | null =
    null;
  const close = () => {
    if (open?.text.trim()) {
      const { x, top, right, height } = open;
      lines.push({ text: open.text.trim(), box: { x, y: top, width: right - x, height }, page });
    }
    open = null;
  };
  for (const run of runs) {
    if (run.str) {
      const [, , , , x, baseline] = Util.transform(toPage, run.transform) as number[];
      const height = run.height || Math.hypot(run.transform[2]!, run.transform[3]!);
      const top = baseline! - height;
      const gap = open ? x! - open.right : 0;
      const level = open && Math.abs(top + height - (open.top + open.height)) < open.height / 2;
      // A space as wide as a cell's gap is a tab's.
      const letters = run.str.trim().length;
      // A letter's width in this run; a run of spaces has none of its own.
      const letter = letters ? run.width / run.str.length : 0;
      const cell = (by: number) => (by ? CELL_GAP * by : CELL_GAP_TALL * height);
      const wide = !run.str.trim() && run.width > cell(open?.letter ?? 0);
      if (!open || !level || gap > cell(Math.max(open.letter, letter)) || gap < -open.height || wide) close();
      if (!wide) {
        if (!open) open = { text: run.str, x: x!, top, right: x! + run.width, height, letter };
        else {
          open.letter = Math.max(open.letter, letter);
          const spaced = /\s$/.test(open.text) || /^\s/.test(run.str);
          open.text += (gap > SPACE_GAP * open.height && !spaced ? " " : "") + run.str;
          open.right = Math.max(open.right, x! + run.width);
          open.height = Math.max(open.height, height);
          open.top = Math.min(open.top, top);
        }
      }
    }
    if (run.hasEOL) close();
  }
  close();
  return lines;
}

/**
 * A PDF's text, its first pages only: what the apps' `readPdf` gives, for the same readers. A locked or broken
 * file is unreadable; one with no text of its own is a picture.
 */
export async function readWebPdf(file: Blob, stop?: AbortSignal): Promise<WebPdf> {
  GlobalWorkerOptions.workerSrc = workerUrl;
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    // Nothing is drawn, so nothing drawing needs is fetched, compiled or asked of the browser.
    useWorkerFetch: false,
    useWasm: false,
    useSystemFonts: false,
    disableFontFace: true,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    enableXfa: false,
    verbosity: 0,
  });
  // Whoever stopped waiting ends the reading, and its worker with it.
  stop?.addEventListener("abort", () => void task.destroy().catch(() => undefined), { once: true });
  try {
    const pdf = await task.promise;
    const pagesRead = Math.min(pdf.numPages, WEB_PDF_PAGES);
    const lines: ScanLine[] = [];
    let bare = 0;
    for (let index = 0; index < pagesRead; index++) {
      const page = await pdf.getPage(index + 1);
      const { items } = await page.getTextContent();
      const runs = items.flatMap((item): Run[] => ("str" in item ? [item] : []));
      const own = pdfLines(runs, page.getViewport({ scale: 1 }).transform, index);
      if (!own.length) bare++;
      lines.push(...own);
      page.cleanup();
    }
    if (!lines.length) return { failed: "picture" };
    return { text: { lines: level(lines), barcodes: [], pages: pdf.numPages, pagesRead }, bare };
  } catch {
    return { failed: "unreadable" };
  } finally {
    await task.destroy().catch(() => undefined);
  }
}
