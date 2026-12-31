import type { medicationReaders } from "../medications/medicationReaders";
import type { PaperSorted, PaperToSort } from "./paperSorted";

import { paperSorted } from "./paperSorted";

/** The readers a paper is sorted by. */
export type PaperReaders = Pick<ReturnType<typeof medicationReaders>, "paperOf" | "sources">;

/** The most pages sorted where the screen runs: more would hold it still for seconds. */
export const SORTED_HERE = 20;

/** How long the worker may take: one that neither answers nor fails mustn't hold the check for ever. */
const SORT_WAIT_MS = 180_000;

/**
 * A read paper sorted into its rows. One of more than `SORTED_HERE` pages is sorted in a web worker of its own,
 * ended once it has answered or failed; one that can't load or throws rejects, and nothing is tried a second way.
 */
export async function sortPaper(
  { text, photo }: PaperToSort["still"],
  { paperOf, sources }: PaperReaders,
): Promise<PaperSorted> {
  if (text.pagesRead <= SORTED_HERE) return paperSorted({ text, photo }, paperOf);
  const worker = new Worker(new URL("./paperSort.worker.ts", import.meta.url), { type: "module" });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<PaperSorted>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<PaperSorted>) => resolve(data);
      // The event's own words may hold a line of the paper: only that it failed is said.
      worker.onerror = () => reject(new Error("A long paper couldn't be sorted"));
      worker.onmessageerror = () => reject(new Error("A long paper's rows couldn't be handed over"));
      timer = setTimeout(() => reject(new Error("A long paper wasn't sorted in time")), SORT_WAIT_MS);
      worker.postMessage({ still: { text, photo }, sources } satisfies PaperToSort);
    });
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}
