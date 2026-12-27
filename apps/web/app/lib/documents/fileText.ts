import type { FileText, ScanText } from "@caretook/data/domain";

import { DOCUMENT_TEXT_MAX } from "@caretook/data/domain";

// The text read from a file, as it is stored beside it: plain words, page by page. Kept in memory by the very
// file it was read from until that file is stored (`textRead`), so a text never lands on another's.

/** What a reader gives of a file: `unread`, how many of the pages it took were pictures nothing here reads. */
type Read = { text: ScanText & { pages: number; pagesRead: number; unread?: number }; photo: boolean };

/** A read file's lines as one text, its pages in order; null when it holds no word. A photo has no pages. */
export const fileText = ({ text, photo }: Read): FileText | null => {
  const pages = new Map<number, string[]>();
  for (const line of text.lines) {
    const page = line.page ?? 0;
    pages.set(page, [...(pages.get(page) ?? []), line.text]);
  }
  const whole = [...pages]
    .sort(([a], [b]) => a - b)
    .map(([, lines]) => lines.join("\n"))
    .join("\n\n")
    .replaceAll("\0", "")
    .trim();
  if (!whole) return null;
  const cut = whole.length > DOCUMENT_TEXT_MAX;
  const read = text.pagesRead - (text.unread ?? 0);
  const counted = !photo && read > 0 && text.pages >= read;
  return {
    // A cut never leaves half of a character at the end.
    text: cut
      ? whole
          .slice(0, DOCUMENT_TEXT_MAX)
          .replace(/[\uD800-\uDBFF]$/, "")
          .trim()
      : whole,
    pages: counted ? text.pages : null,
    pagesRead: counted ? read : null,
    cut,
  };
};

const texts = new WeakMap<Blob, FileText>();

/** Hold what was read of `file` for when it is stored. */
export const holdText = (file: Blob, read: Read) => {
  const text = fileText(read);
  if (text) texts.set(file, text);
};

/** What was read of this very file; undefined when nothing was. */
export const textRead = (file: Blob) => texts.get(file);
