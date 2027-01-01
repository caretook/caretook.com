import type { ScanRow } from "@caretook/data/domain";
import type { PaperSources, PaperToSort } from "./paperSorted";

import { labTarget } from "@caretook/data/domain";
import { medicationReaders } from "../medications/medicationReaders";
import { contactReader } from "../providers/contactReader";
import { rowsOf } from "../scan/rowsOf";

// A long file's rows as one kind of page, by that kind's reader: the same where the screen runs and in a worker.

/** The kinds of page whose check reads on in its file (`ReadOn`). */
export type PageKind = "medicationList" | "contacts" | "labResults";
/** What the worker is sent for one. `sources`: what the medicines' reader is built from, for a medication list. */
export type PagesToSort = { still: PaperToSort["still"]; kind: PageKind; sources?: PaperSources };

/** The readers of medicines from plain data, as a worker is sent it. */
export const readersFrom = (sources: PaperSources) =>
  medicationReaders({
    ...sources,
    // A label's words alone, and no label is read here.
    labelWords: { label: (key) => key, value: (_, value) => value },
  });

export function pagesSorted({ still: { text, photo }, kind, sources }: PagesToSort): readonly ScanRow[] {
  // A photo's rows were seen, not typed, and so were a drawn page's: their reader may weigh them so.
  const seen = photo || text.drawn ? { ...text, seen: true as const } : text;
  if (kind === "labResults") return rowsOf(labTarget, seen);
  if (kind === "contacts") return rowsOf(contactReader.target, seen);
  if (!sources) throw new Error("A medication list is read by the medicines' names");
  return rowsOf(readersFrom(sources).listTarget, seen);
}
