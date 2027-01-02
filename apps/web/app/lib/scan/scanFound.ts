import type { TFunction } from "i18next";
import type { Still } from "./readStill";
import type {
  ScanKind,
  ScanLine,
  ScanListTarget,
  ScanReader,
  ScanRow,
  ScanTarget,
} from "@caretook/data/domain";

// What a scan's screen is given to read with, and what it hands back. Every
// reader has its own fields and draft, so both are loose here: whoever made a
// reader knows what its kind's draft is.

/** How a one-record reader's fields are said on the scan's screen. */
export type FieldWords<Key extends string = string> = {
  /** A field's label. Quiet fields show nowhere. */
  label(key: Key): string;
  /** How a value is said, when not as read. */
  value?(key: Key, value: string): string;
};

/** A reader of one record (a label): the camera can follow it, and its fields show as they are read. */
export type OneReader<Kind extends string = ScanKind> = Omit<ScanReader<Kind>, "target"> & {
  target: ScanTarget<string, unknown>;
  words: FieldWords;
};
/** A reader of a whole page's rows: from a still or pasted text only. */
export type ManyReader<Kind extends string = ScanKind> = Omit<ScanReader<Kind>, "target"> & {
  target: ScanListTarget<string, unknown>;
};
export type ScreenReader<Kind extends string = ScanKind> = (OneReader<Kind> | ManyReader<Kind>) & {
  /** A reader of medicines: whether these rows hold a listed one's name, joined to other words or not. */
  namesMedicine?(rows: readonly string[]): boolean;
};

export const isOne = <Kind extends string>(reader: ScreenReader<Kind>): reader is OneReader<Kind> =>
  reader.target.rows === "one";

/** How much of a PDF was read, where it wasn't all. `unread`: pages read that are pictures, their words not. */
export type PagesRead = { read: number; pages: number; unread?: number };
/** What of a PDF wasn't read, in words. */
export const pagesSaid = ({ read, pages, unread }: PagesRead, t: TFunction<"scan">) =>
  [read < pages && t("firstPages", { read, pages }), unread && t("picturePages", { count: unread })]
    .filter(Boolean)
    .join(" ");

/**
 * A photo as it was read, for the check to cut its rows out of (`cutPrinted`): at most 2,000 px, upright, with the
 * lines it gave, placed in its own pixels and not turned level. In memory only, and dropped when the check is done:
 * never stored, sent, logged or attached. `original`: the same photo as it was taken, larger: what is cut and shown
 * for a person to read.
 */
export type ScanPicture = { photo: Blob; original?: Blob; lines: readonly ScanLine[] };

/** One reading of what was scanned: a record's draft, or a page's rows. */
export type ScanMatch<Kind extends string = ScanKind> =
  | { kind: Kind; rows: "one"; draft: unknown }
  | {
      kind: Kind;
      rows: "many";
      found: readonly ScanRow[];
      /** Read on in its check (`ReadOn`): how much of the file these rows are from, null for all of it. */
      pages?: PagesRead | null;
    };

/**
 * What a scan found: every reading the text bears, the surest first, and the words themselves. None when no
 * reader found its kind. In memory only: whoever takes it drops it when done.
 */
export type ScanFound<Kind extends string = ScanKind> = {
  text: string;
  readings: ScanMatch<Kind>[];
  /** What was read (a photo, a PDF, pasted words), to read it again another way. The live camera leaves none. */
  still?: Still;
  /** The photos it was read from, in order. None of a live scan, a PDF or pasted words. */
  pictures?: readonly ScanPicture[];
  /** A food's front, photographed for its name before its panel: the name's question shows its words. In memory only. */
  front?: ScanPicture;
  /** A PDF that wasn't read whole. */
  pages?: PagesRead;
  /**
   * The file it was read from, when one was picked on the scan's screen: a PDF, or a photo chosen from the phone,
   * never one just taken. In memory only, for Jot to keep with what is saved of it.
   */
  file?: File;
};

/** What a page's check is opened with beside its rows. */
export type ScanFrom = {
  /** A PDF that wasn't read whole. */
  pages?: PagesRead;
  /** The photos its rows were read from, for the check's questions. In memory only. */
  pictures?: readonly ScanPicture[];
  /** The files it was read from, whose other pages the check can read (`ReadOn`). In memory only. */
  files?: readonly File[];
};
/** That of a scan, or of a line of Jot's with the `files` it holds, for one of its readings. */
export const scanFrom = (
  { pages, pictures, file }: Pick<ScanFound, "pages" | "pictures" | "file">,
  reading: ScanMatch,
  files: readonly File[] | undefined = file && [file],
): ScanFrom => ({
  pages: reading.rows === "many" && reading.pages !== undefined ? (reading.pages ?? undefined) : pages,
  pictures,
  files,
});
