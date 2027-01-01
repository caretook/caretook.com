import type { PdfRange, StillText } from "../native/textCapture";
import type { Still, StillRefusal } from "../scan/readStill";
import type { ScanPicture } from "../scan/scanFound";

import { level, paperPages } from "@caretook/data/domain";
import { holdText } from "../documents/fileText";
import { stillFrom } from "../scan/readStill";

// A paper's files as one text to read: a PDF, or several photos kept as one paper. Nothing here is sent or
// logged; each file's own text is held in memory for when that file is stored (`holdText`).

/**
 * A paper's files, read: `still` is all their words as one text, each file's pages numbered on from the one
 * before (null when no file gave words). `unread`: the photos kept without being read, where photos aren't
 * read (the website). `failed`: the files that gave no words for any other reason. `pictures`: the photos read, for
 * the check's questions. In memory only.
 */
export type PaperStill = {
  still: Still | null;
  unread: number;
  failed: number;
  pictures?: readonly ScanPicture[];
};

const reads = new WeakMap<Blob, Promise<Still | StillRefusal>>();
/** The same, for what must be known at once (`pagesLeft`): only the files that gave a text. */
const stills = new WeakMap<Blob, Still>();
/** Each file's first reading, whatever was read of it since. */
const firsts = new WeakMap<Blob, Still>();

/**
 * A file's text, read once: the same file asked for again (to join it to a paper) is not read twice. One that was
 * refused, or whose reading failed, is tried anew: the reader may be there by then.
 */
export const stillOnce = (file: Blob, canCapture: boolean) => {
  const held = reads.get(file);
  if (held) return held;
  const read = stillFrom(file, canCapture).then(
    (still) => {
      if ("text" in still) {
        holdText(file, still);
        stills.set(file, still);
        firsts.set(file, still);
      } else reads.delete(file);
      return still;
    },
    (error: unknown) => {
      reads.delete(file);
      throw error;
    },
  );
  reads.set(file, read);
  return read;
};

/** Several readings as one text of `pages` pages: the pages of each numbered on from the one before. */
const joined = (texts: readonly StillText[], pages: number): StillText => {
  const sum = (of: (text: StillText) => number) => texts.reduce((all, text) => all + of(text), 0);
  const pictures = sum((text) => text.unread ?? 0);
  const all = paperPages(texts);
  return {
    ...all,
    // Each reading starts at its own first page's top: its pages stand under those before, as one reading's do.
    ...(texts.length > 1 && { lines: level(all.lines) }),
    pages,
    pagesRead: sum((text) => text.pagesRead),
    ...(pictures > 0 && { unread: pictures }),
    ...(texts.some((text) => text.drawn) && { drawn: true }),
  };
};

/** Several files' readings as one paper's. */
const asOne = (read: readonly Still[]): Still => ({
  text: joined(
    read.map(({ text }) => text),
    read.reduce((all, { text }) => all + text.pages, 0),
  ),
  photo: read.some(({ photo }) => photo),
});

/**
 * The words of files read already, by their first reading alone: what may be kept of them outside a paper's check,
 * for the pages read on there are for that check only. Null where none gave words.
 */
export const firstStill = (files: readonly Blob[]): Still | null => {
  const read = files.flatMap((file) => firsts.get(file) ?? []).filter(({ text }) => text.lines.length);
  return read.length ? asOne(read) : null;
};

/** Every file of a paper read, in the order given, and joined (`paperPages`). */
export async function readPaper(files: readonly Blob[], canCapture: boolean): Promise<PaperStill> {
  const read: Still[] = [];
  let unread = 0;
  let failed = 0;
  for (const file of files) {
    const still = await stillOnce(file, canCapture);
    if ("text" in still) {
      if (still.text.lines.length) read.push(still);
      else failed++;
    } else if (!canCapture && file.type.startsWith("image/")) unread++;
    else failed++;
  }
  if (!read.length) return { still: null, unread, failed };
  const photos = read.flatMap(({ picture }) => picture ?? []);
  return {
    still: asOne(read),
    unread,
    failed,
    ...(photos.length && { pictures: photos }),
  };
}

/** The furthest page of a file that is read for a check. */
export const FURTHER_PAGES = 100;

/** The pages of a file that can still be read, by their indexes. */
const restOf = (file: Blob) => {
  const still = stills.get(file);
  if (!still || still.photo) return { from: 0, to: 0 };
  const { pages, pagesRead: from } = still.text;
  return { from, to: Math.max(from, Math.min(pages, FURTHER_PAGES)) };
};

/** How many pages of these files are read by now, in this check or an earlier one. */
export const pagesHeld = (files: readonly Blob[]) =>
  files.reduce((all, file) => all + (stills.get(file)?.text.pagesRead ?? 0), 0);

/** How many more pages of these files can be read, and whether one goes on past the last that is (`beyond`). */
export const pagesLeft = (files: readonly Blob[]) => ({
  left: files.reduce((all, file) => all + restOf(file).to - restOf(file).from, 0),
  beyond: files.some((file) => (stills.get(file)?.text.pages ?? 0) > FURTHER_PAGES),
});

/**
 * Read on in a paper's files, each from where it stands: what they say joins the file's earlier reading, so every
 * later look at the file (`readPaper`) has it. The words stored with the file stay the first reading's. `onPage`:
 * the page that starts, counted over all the files' read ones. `enough`: the person's Stop, after which what was
 * read stays. A file that can't be read on leaves them all as they were, and the reading rejects. Answers with what
 * takes the pages back out, for a check left before it had them.
 */
export async function readFurther(
  files: readonly Blob[],
  canCapture: boolean,
  { onPage, enough }: Pick<PdfRange, "onPage" | "enough"> = {},
): Promise<() => void> {
  const before = new Map<Blob, { was: Still; now: Still }>();
  const hold = (file: Blob, still: Still) => {
    stills.set(file, still);
    reads.set(file, Promise.resolve(still));
  };
  // One read on since, by a check opened after this one, keeps what that one read.
  const takeBack = () => before.forEach(({ was, now }, file) => stills.get(file) === now && hold(file, was));
  for (const file of files) {
    const { from, to } = restOf(file);
    const was = stills.get(file);
    if (!was || from >= to) continue;
    const others = files.reduce(
      (all, one) => all + (one === file ? 0 : (stills.get(one)?.text.pagesRead ?? 0)),
      0,
    );
    const more = await stillFrom(file, canCapture, {
      from,
      to,
      onPage: (page) => onPage?.(others + page),
      enough,
    });
    if (!("text" in more)) {
      takeBack();
      throw new Error("A file's other pages couldn't be read");
    }
    const now = { ...was, text: joined([was.text, more.text], was.text.pages) };
    before.set(file, { was, now });
    hold(file, now);
    if (enough?.aborted) break;
  }
  return takeBack;
}
