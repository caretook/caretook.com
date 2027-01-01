import type { medicationReaders } from "../medications/medicationReaders";
import type { ScanRow } from "@caretook/data/domain";
import type { PageKind, PagesToSort } from "./pagesSorted";
import type { PaperSorted, PaperSources, PaperToSort } from "./paperSorted";

import { askWorker } from "./askWorker";
import { paperSorted } from "./paperSorted";

/** The readers a paper is sorted by. */
export type PaperReaders = Pick<ReturnType<typeof medicationReaders>, "paperOf" | "sources">;

/** The most pages sorted where the screen runs: more would hold it still for seconds. */
export const SORTED_HERE = 20;

const sorter = () => new Worker(new URL("./paperSort.worker.ts", import.meta.url), { type: "module" });

/**
 * A read paper sorted into its rows. One of more than `SORTED_HERE` pages is sorted in a web worker of its own,
 * ended once it has answered or failed; one that can't load or throws rejects, and nothing is tried a second way.
 */
export async function sortPaper(
  { text, photo }: PaperToSort["still"],
  { paperOf, sources }: PaperReaders,
): Promise<PaperSorted> {
  if (text.pagesRead <= SORTED_HERE) return paperSorted({ text, photo }, paperOf);
  return askWorker(sorter(), { still: { text, photo }, sources } satisfies PaperToSort);
}

/** A file's rows of one kind once more of its pages are read: always in the worker, for such a file is long. */
export const sortPages = (
  { text, photo }: PaperToSort["still"],
  kind: PageKind,
  /** What the medicines' reader is built from, for a medication list. */
  sources?: PaperSources,
) => askWorker<readonly ScanRow[]>(sorter(), { still: { text, photo }, kind, sources } satisfies PagesToSort);
