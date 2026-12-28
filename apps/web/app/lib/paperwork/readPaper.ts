import type { StillText } from "../native/textCapture";
import type { Still, StillRefusal } from "../scan/readStill";
import type { ScanPicture } from "../scan/scanFound";

import { paperPages } from "@caretook/data/domain";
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

/**
 * A file's text, read once: the same file asked for again (to join it to a paper) is not read twice. One that was
 * refused, or whose reading failed, is tried anew: the reader may be there by then.
 */
export const stillOnce = (file: Blob, canCapture: boolean) => {
  const held = reads.get(file);
  if (held) return held;
  const read = stillFrom(file, canCapture).then(
    (still) => {
      if ("text" in still) holdText(file, still);
      else reads.delete(file);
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

/** Every file of a paper read, in the order given, and joined (`paperPages`). */
export async function readPaper(files: readonly Blob[], canCapture: boolean): Promise<PaperStill> {
  const stills: Still[] = [];
  let unread = 0;
  let failed = 0;
  for (const file of files) {
    const still = await stillOnce(file, canCapture);
    if ("text" in still) {
      if (still.text.lines.length) stills.push(still);
      else failed++;
    } else if (!canCapture && file.type.startsWith("image/")) unread++;
    else failed++;
  }
  if (!stills.length) return { still: null, unread, failed };
  const sum = (of: (text: StillText) => number) => stills.reduce((all, { text }) => all + of(text), 0);
  const photos = stills.flatMap(({ picture }) => picture ?? []);
  const pictures = sum((text) => text.unread ?? 0);
  return {
    still: {
      text: {
        ...paperPages(stills.map(({ text }) => text)),
        pages: sum((text) => text.pages),
        pagesRead: sum((text) => text.pagesRead),
        ...(pictures > 0 && { unread: pictures }),
        ...(stills.some(({ text }) => text.drawn) && { drawn: true }),
      },
      photo: stills.some(({ photo }) => photo),
    },
    unread,
    failed,
    ...(photos.length && { pictures: photos }),
  };
}
