import type { ScanLine } from "@caretook/data/domain";
import type { PdfRange, StillText } from "~/lib/native/textCapture";

import { level, shortRows } from "@caretook/data/domain";
import { errorKind } from "./errorKind";
import { getDocument, GlobalWorkerOptions, OPS, Util } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// A PDF's own text, read in the browser (pdf.js): the website's stand-in for the apps' reader. It is a chunk of
// its own, asked for only when a PDF is picked, and its worker is a file of ours. It draws nothing, so it needs
// no font, image decoder or colour table, and it fetches none: nothing leaves the page, and nothing is kept.

// A stored PDF is drawn by the same package, so by the same chunk.
export { openPdfPages } from "~/lib/documents/pdfPages";

/** The first pages that are read, as the apps read. */
export const WEB_PDF_PAGES = 20;

/**
 * What a PDF gave: its text, or why none. `pictures`: which of the pages read (their indexes) are pictures of a
 * page, whose words are not in the text. `picture`: no page is typed.
 */
export type WebPdf =
  | { text: StillText; pictures: number[] }
  | { failed: "picture"; pictures: number[] }
  | { failed: "unreadable" };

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

/** A page with this many printed rows is typed, whatever is drawn on it. A scan has a footer or a fax's header. */
const TYPED_ROWS = 5;
/** How much of a page its pictures cover when it is a picture: a logo covers far less. */
const PICTURED = 0.5;

/** How many rows a page's lines print: cells on one baseline are one row. */
const rowsOf = (lines: readonly ScanLine[]) => {
  const feet = lines.map(({ box }) => ({ at: box!.y + box!.height, tall: box!.height }));
  feet.sort((a, b) => a.at - b.at);
  return feet.filter(({ at, tall }, i) => !i || at - feet[i - 1]!.at > tall / 2).length;
};

/**
 * What a page is: typed, a picture of a page (a scan, with or without a line typed over it), or blank.
 * `pictured`: how much of it pictures cover, 0 to 1. `draws`: it draws anything at all.
 */
export function pageKind(
  lines: readonly ScanLine[],
  pictured: number,
  draws: boolean,
): "typed" | "picture" | "blank" {
  if (!lines.length) return draws ? "picture" : "blank";
  return rowsOf(lines) < TYPED_ROWS && pictured >= PICTURED ? "picture" : "typed";
}

type Matrix = readonly number[];
/** What a page draws, in pdf.js's own orders. */
type Orders = { fnArray: readonly number[]; argsArray: readonly unknown[] };
const FILLS = new Set<number>([OPS.fill, OPS.eoFill]);
const PAINTS = new Set<number>([
  ...FILLS,
  OPS.stroke,
  OPS.closeStroke,
  OPS.fillStroke,
  OPS.eoFillStroke,
  OPS.closeFillStroke,
  OPS.closeEOFillStroke,
]);
/** How finely a page is looked at for what its pictures cover: so many points across, and down. */
const POINTS = 40;

/**
 * How much of a page its pictures cover (0 to 1), and whether it draws anything, by its list of orders. A
 * scan is often strips, or layers one over another, so points of the page are counted, never the pictures'
 * sizes added. White alone is a page's own ground, and draws nothing. A picture pdf.js can't open (a fax's) it may
 * leave out without a word: a place as large as a picture of the page, with nothing drawn in it, is one.
 */
export function drawnOn({ fnArray, argsArray }: Orders, view: Matrix): { pictured: number; draws: boolean } {
  const [left, foot, right, head] = view as [number, number, number, number];
  const points = Array.from({ length: POINTS * POINTS }, (_, i) => ({
    x: left + ((right - left) * ((i % POINTS) + 0.5)) / POINTS,
    y: foot + ((head - foot) * (Math.floor(i / POINTS) + 0.5)) / POINTS,
  }));
  const covered = new Set<number>();
  let draws = false;
  /** How many things were painted so far, the ground too; `from`: how many were when a place was set. */
  let painted = 0;
  let now: { at: Matrix; white: boolean; from?: number } = { at: [1, 0, 0, 1, 0, 0], white: false };
  const saved: (typeof now)[] = [];
  const move = (by: unknown) => {
    if (by) now = { ...now, from: painted, at: Util.transform([...now.at], [...(by as Matrix)]) as number[] };
  };
  /** The points under a picture there: it fills the unit square of where it stands. */
  const under = (by: Matrix = [1, 0, 0, 1, 0, 0]) => {
    const [a, b, c, d, e, f] = Util.transform([...now.at], [...by]) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const across = [e, e + a, e + c, e + a + c];
    const up = [f, f + b, f + d, f + b + d];
    const [x0, x1, y0, y1] = [Math.min(...across), Math.max(...across), Math.min(...up), Math.max(...up)];
    return points.flatMap(({ x, y }, i) => (x >= x0 && x <= x1 && y >= y0 && y <= y1 ? [i] : []));
  };
  const picture = (by?: Matrix) => {
    draws = true;
    painted++;
    for (const point of under(by)) covered.add(point);
  };
  const each = (positions: Matrix, [a, b, c, d]: Matrix) => {
    for (let i = 0; i < positions.length; i += 2) picture([a!, b!, c!, d!, positions[i]!, positions[i + 1]!]);
  };
  fnArray.forEach((order, i) => {
    const said = (argsArray[i] ?? []) as unknown[];
    switch (order) {
      case OPS.save:
      case OPS.beginGroup:
      case OPS.beginAnnotation:
      case OPS.paintFormXObjectBegin:
        saved.push(now);
        // A form's own place on the page.
        if (order === OPS.paintFormXObjectBegin) move(said[0]);
        break;
      case OPS.restore:
      case OPS.endGroup:
      case OPS.endAnnotation:
      case OPS.paintFormXObjectEnd:
        if (order === OPS.restore && now.from === painted && under().length >= PICTURED * points.length)
          picture();
        now = saved.pop() ?? now;
        break;
      case OPS.transform:
        move(said);
        break;
      case OPS.setFillRGBColor:
        now = { ...now, white: /^#f{6}$/i.test(String(said[0])) };
        break;
      case OPS.setFillColorN:
        now = { ...now, white: false };
        break;
      case OPS.constructPath:
        if (!PAINTS.has(said[0] as number)) break;
        painted++;
        if (!(now.white && FILLS.has(said[0] as number))) draws = true;
        break;
      case OPS.showText:
        // Letters no words could be made of: a page of them is no blank one.
        painted++;
        if ((said[0] as readonly unknown[]).some((one) => isInk(one))) draws = true;
        break;
      case OPS.shadingFill:
        painted++;
        draws = true;
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
      case OPS.paintSolidColorImageMask:
        picture();
        break;
      // Runs of pictures pdf.js puts in one order, each with its own place.
      case OPS.paintImageXObjectRepeat:
        each(said[3] as Matrix, [said[1] as number, 0, 0, said[2] as number]);
        break;
      case OPS.paintImageMaskXObjectRepeat:
        each(said[5] as Matrix, said.slice(1, 5) as number[]);
        break;
      case OPS.paintImageMaskXObjectGroup:
        for (const one of said[0] as { transform: Matrix }[]) picture(one.transform);
        break;
      case OPS.paintInlineImageXObjectGroup:
        for (const one of said[1] as { transform: Matrix }[]) picture(one.transform);
        break;
    }
  });
  return { pictured: covered.size / points.length, draws };
}
/** Whether a shown letter is more than a space; a number between letters is only a gap. */
const isInk = (one: unknown) =>
  typeof one === "object" && !!one && (one as { unicode?: string }).unicode?.trim() !== "";

/**
 * A PDF's text, its first pages only: what the apps' `readPdf` gives, for the same readers. A locked or broken
 * file is unreadable; one with no text of its own is a picture. `onPicture` is told which pages to have drawn
 * should this reading be given up there: the pictures found, the page whose pictures are being opened, and all
 * it hasn't come to once there is either.
 *
 * `range`: other pages than the first ones. Lines and pictures count their pages from its `from`, and pages with
 * no word are still read ones: only the first pages say what kind of file it is.
 */
export async function readWebPdf(
  file: Blob,
  stop?: AbortSignal,
  onPicture?: (pages: number[]) => void,
  { from = 0, to = WEB_PDF_PAGES, onPage, enough }: Partial<PdfRange> = {},
): Promise<WebPdf> {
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
    const asked = Math.min(pdf.numPages, to) - from;
    let pagesRead = 0;
    const lines: ScanLine[] = [];
    const pictures: number[] = [];
    for (let index = 0; index < asked && !(index && enough?.aborted); index++) {
      onPage?.(from + index + 1);
      const page = await pdf.getPage(from + index + 1);
      const { items } = await page.getTextContent();
      const runs = items.flatMap((item): Run[] => ("str" in item ? [item] : []));
      const own = pdfLines(runs, page.getViewport({ scale: 1 }).transform, index);
      const rest = Array.from({ length: asked - index - 1 }, (_, i) => index + 1 + i);
      if (rowsOf(own) < TYPED_ROWS) onPicture?.([...pictures, index, ...rest]);
      // Asked for only where the lines leave it open: it opens every picture of the page.
      const drawn =
        rowsOf(own) >= TYPED_ROWS
          ? { pictured: 0, draws: true }
          : await page
              .getOperatorList()
              .then((orders) => drawnOn(orders, page.view))
              .catch((error: unknown) => {
                console.warn("What a PDF's page draws couldn't be read", errorKind(error));
                return { pictured: 0, draws: true };
              });
      if (stop?.aborted) return { failed: "unreadable" };
      // A picture's own line or two (its footer) says nothing of what is on it.
      if (pageKind(own, drawn.pictured, drawn.draws) === "picture") pictures.push(index);
      else lines.push(...own);
      onPicture?.(pictures.length ? [...pictures, ...rest] : []);
      page.cleanup();
      pagesRead++;
    }
    if (!lines.length && !from) return { failed: "picture", pictures };
    return {
      text: { lines: level(shortRows(lines)), barcodes: [], pages: pdf.numPages, pagesRead },
      pictures,
    };
  } catch {
    return { failed: "unreadable" };
  } finally {
    await task.destroy().catch(() => undefined);
  }
}
