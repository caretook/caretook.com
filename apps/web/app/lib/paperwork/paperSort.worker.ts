import type { PagesToSort } from "./pagesSorted";
import type { PaperToSort } from "./paperSorted";

import { pagesSorted, readersFrom } from "./pagesSorted";
import { paperSorted } from "./paperSorted";

// Sorts one long paper, or a long file's rows of one kind, beside the screen (`sortPaper`, `sortPages`): it is sent
// the words and what the readers are built from, answers once, and is ended. Nothing is kept, sent on or logged.

type Scope = {
  onmessage: ((event: MessageEvent<PaperToSort | PagesToSort>) => void) | null;
  postMessage: (answer: unknown) => void;
};
const scope = globalThis as unknown as Scope;

scope.onmessage = ({ data }) =>
  scope.postMessage(
    "kind" in data ? pagesSorted(data) : paperSorted(data.still, readersFrom(data.sources).paperOf),
  );
