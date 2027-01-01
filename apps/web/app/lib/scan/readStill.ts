import type { ScanLine, ScanText } from "@caretook/data/domain";
import type { FileRefusal } from "~/lib/documents/documentFile";
import type { PdfRange, StillText } from "~/lib/native/textCapture";
import type {
  ManyReader,
  OneReader,
  PagesRead,
  ScanFound,
  ScanMatch,
  ScanPicture,
  ScreenReader,
} from "./scanFound";

import {
  cutParts,
  FILL_FIRST,
  pastedText,
  scanLinesText,
  shortRows,
  whatIsIt,
  withEdges,
} from "@caretook/data/domain";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";
import { prepareFile } from "~/lib/documents/documentFile";
import { readPdf, readPicture, readPictureLines } from "~/lib/native/textCapture";
import { errorKind } from "./errorKind";
import { readBands } from "./pageStrips";
import { isOne } from "./scanFound";
import { sortScan } from "./sortScan";

// A still (a photo, a PDF, pasted words) from what the person gave to what the readers find in it. Shared by the
// scan's screen (`useScan`) and Jot's box, which reads with no screen. Nothing here is kept, sent or logged.

/**
 * The reader of a PDF's own text, with its package: asked for when a PDF is picked, never before. The website
 * has no other; the apps try it first, since it gives a report's table as its cells where the phone's reader
 * gives lines (`stillFrom`).
 */
export const readWebPdf = (
  file: Blob,
  stop?: AbortSignal,
  onPicture?: (pages: number[]) => void,
  range?: PdfRange,
) =>
  // A chunk the page does without: offline before its first use, or after a release, it can't be had,
  // and the page stays as it is, with what was typed on it (no reload for it).
  optionalChunk(() => import("./webPdf")).then(
    (reader) => reader.readWebPdf(file, stop, onPicture, range),
    (): { failed: "noReader" } => ({ failed: "noReader" }),
  );

/** How long the apps wait for a PDF's own text before the phone's reader takes the file. */
export const OWN_TEXT_WAIT_MS = 10_000;

/** What a file input takes where the phone can scan: what `prepareFile` can read. */
export const PICTURE_ACCEPT = "image/jpeg,image/png,image/webp,image/heic";
export const PDF_ACCEPT = "application/pdf";
export const FILE_ACCEPT = `${PICTURE_ACCEPT},${PDF_ACCEPT}`;
/** The files that can be read here: any on a phone that scans, a PDF's own text on the website, else none. */
export const filesRead = (canCapture: boolean) => (canCapture ? FILE_ACCEPT : PDF_ACCEPT);

/** Why a file gave no text. */
export type StillRefusal =
  | { kind: "noWords" | "unreadable" }
  /** A PDF whose pages are pictures, where only a PDF's own text can be read (the website). */
  | { kind: "picturePdf" }
  /** A photo, or a file that is no PDF whatever its name says, where only a PDF can be read (the website). */
  | { kind: "notPdf" }
  /** The website's PDF reader couldn't be fetched: the text can still be pasted. */
  | { kind: "noReader" }
  | { kind: "refused"; refusal: FileRefusal };

/** `photo`: it is a picture's text, whose edge may have cut a label's rows. `picture`: that photo, for the check. */
export type Still = { text: StillText; photo: boolean; picture?: ScanPicture };

export const hasText = ({ text }: Still) => text.lines.length > 0 || text.barcodes.length > 0;

/** Pasted words as a still: the words are what the person pasted or typed. */
export const pastedStill = (pasted: string): Still => ({
  text: { ...pastedText(pasted), pages: 1, pagesRead: 1 },
  photo: false,
});

/**
 * A PDF's own text for the apps, or the pages known to be pictures, with the reason logged: the phone's reader
 * then takes the file.
 */
async function ownText(file: Blob, range?: PdfRange): Promise<{ text: StillText } | { pictures: number[] }> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const why = (reason: string, pictures: number[] = []) => {
    console.warn("A PDF's own text wasn't used; the phone's reader takes the file", reason);
    return { pictures };
  };
  // Which pages to have drawn should the reading end first, or fail (a long scan's pictures are slow to open).
  let drawn: number[] = [];
  try {
    const read = await Promise.race([
      readWebPdf(
        file,
        stop.signal,
        (pages) => (drawn = pages),
        // The phone may read them all again: only the reader that is kept says its pages.
        range && { ...range, onPage: undefined },
      ),
      // A reader that never answers (a worker the app's web view won't start) mustn't hold the scan.
      new Promise<"late">((done) => (timer = setTimeout(() => done("late"), OWN_TEXT_WAIT_MS))),
    ]);
    if (read === "late") return why("late", drawn);
    if ("failed" in read) return why(read.failed, "pictures" in read ? read.pictures : drawn);
    if (read.pictures.length) return why("picturePages", read.pictures);
    return read.text.lines.length ? { text: read.text } : why("noWords");
  } catch (error) {
    return why(errorKind(error), drawn);
  } finally {
    clearTimeout(timer);
    // Ends a reading nobody waits for; one that answered is over already.
    stop.abort();
  }
}

/**
 * A file's text, or why there is none. It never throws: whatever fails on the way is `unreadable`. `range`: of a
 * PDF, other pages than its first ones.
 */
export const stillFrom = (
  picked: Blob,
  canCapture: boolean,
  range?: PdfRange,
): Promise<Still | StillRefusal> =>
  prepareFile(picked)
    .then(async (prepared): Promise<Still | StillRefusal> => {
      if ("refusal" in prepared) {
        if (!canCapture && prepared.refusal !== "tooLarge") return { kind: "notPdf" };
        return { kind: "refused", refusal: prepared.refusal };
      }
      const pdf = prepared.mime === "application/pdf";
      const file = new Blob([prepared.bytes], { type: prepared.mime });
      if (!canCapture) {
        // The website reads a PDF's own text, and no picture.
        if (!pdf) return { kind: "notPdf" };
        const read = await readWebPdf(file, undefined, undefined, range);
        if ("text" in read) {
          const unread = read.pictures.length;
          return { text: { ...read.text, ...(unread && { unread }) }, photo: false };
        }
        if (read.failed === "noReader") return { kind: "noReader" };
        return { kind: read.failed === "picture" ? "picturePdf" : "unreadable" };
      }
      let pictures: number[] = [];
      if (pdf) {
        // A PDF's own text first, where no page is a picture (a blank one is none): with one among them, no
        // text at all, a file it can't open, a reader that can't be had or throws, or no answer in time, the
        // phone reads the pages, pictures included. Why is logged: lines instead of cells is a worse reading.
        const own = await ownText(file, range);
        if ("text" in own) return { text: own.text, photo: false };
        pictures = own.pictures;
      }
      // A page's small print is read again in bands cut from the photo as it was taken (`picked`). The lines that
      // stand are kept as they lie in the photo: turned level, they'd no longer say where to cut it.
      let lines: readonly ScanLine[] = [];
      const still = await (pdf
        ? readPdf(file, false, pictures, range)
        : readPicture(file, false, async (first) => {
            lines = first;
            const bands = await readBands(
              picked,
              first,
              async (data) => (await readPictureLines(data))?.lines ?? null,
            );
            if (bands) lines = bands;
            return bands;
          }));
      if (!("text" in still)) return { kind: "unreadable" };
      return {
        // A PDF's typed pages may come with lines of any length; a photo's are as short as what it shows.
        text: pdf ? { ...still.text, lines: shortRows(still.text.lines) } : still.text,
        photo: !pdf,
        ...(!pdf && { picture: { photo: file, original: picked, lines } }),
      };
    })
    .catch((): StillRefusal => ({ kind: "unreadable" }));

/**
 * What a reader of one record gets of a still. A photo of a bottle shows a side of its label: rows cut there
 * are parts, or, when filling first, whole rows that say which end was cut (`edge`). A page's rows, a PDF's and
 * pasted ones are whole.
 */
export const forOne = <Kind extends string>(
  reader: OneReader<Kind>,
  { text, photo }: { text: ScanText; photo: boolean },
): ScanText =>
  photo
    ? { ...text, seen: true, lines: (FILL_FIRST ? withEdges : cutParts)(text.lines, reader.target.knowsWord) }
    : text;

/** A page's rows; of a text that lists none, what it only names, each a question (asked for by hand: "Read as"). */
export const rowsOf = (target: ManyReader<string>["target"], text: ScanText) => {
  const rows = target.readRows(text);
  // Lines only offered as rows (`missed`) are no rows read: what the text names is still asked for.
  if (rows.some((row) => row.doubt !== "missed")) return rows;
  const mentions = target.readMentions?.(text) ?? [];
  // An offered line whose words a mention came from is that mention; any other is still offered under them.
  const asked = new Set(mentions.map(({ source }) => source.trim()));
  return [...mentions, ...rows.filter(({ source }) => !asked.has(source.trim()))];
};

/** A page's rows by one reader, whatever it weighs in the still. */
export const pageReading = <Kind extends string>(
  still: { text: ScanText & Pick<StillText, "drawn">; photo: boolean },
  { kind, target }: ManyReader<Kind>,
): Extract<ScanMatch<Kind>, { rows: "many" }> => ({
  kind,
  rows: "many",
  // A photo's rows were seen, not typed, and so were a drawn page's: their reader may weigh them so.
  found: rowsOf(target, still.photo || still.text.drawn ? { ...still.text, seen: true } : still.text),
});

/** Every reading of a still, by the readers it matched; a record's fields by the phone's model where it has one. */
export const readingsOf = <Kind extends string>(
  still: { text: ScanText & Pick<StillText, "drawn">; photo: boolean },
  matches: readonly ScreenReader<Kind>[],
): Promise<ScanMatch<Kind>[]> =>
  Promise.all(
    matches.map(async (reader): Promise<ScanMatch<Kind>> => {
      if (!isOne(reader)) return pageReading(still, reader);
      const text = forOne(reader, still);
      const sorted = await sortScan(reader.target, text, reader.target.read(text));
      return { kind: reader.kind, rows: "one", draft: reader.target.toDraft(sorted, text) };
    }),
  );

/** A PDF longer than was read says so, and one with pages that are pictures nothing here reads. */
export const pagesOf = ({ pagesRead, pages, unread }: StillText): PagesRead | undefined =>
  pagesRead < pages || unread ? { read: pagesRead, pages, ...(unread && { unread }) } : undefined;

/** Everything the readers find in a still, the surest first. */
export async function readStill<Kind extends string>(
  { picture, ...still }: Still,
  readers: readonly ScreenReader<Kind>[],
): Promise<ScanFound<Kind>> {
  const pages = pagesOf(still.text);
  const readings = await readingsOf(still, whatIsIt(still.text, readers));
  return {
    text: scanLinesText(still.text),
    readings,
    still,
    ...(picture && { pictures: [picture] }),
    ...(pages && { pages }),
  };
}
