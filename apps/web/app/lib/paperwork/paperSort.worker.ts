import type { PaperSorted, PaperToSort } from "./paperSorted";

import { medicationReaders } from "../medications/medicationReaders";
import { paperSorted } from "./paperSorted";

// Sorts one long paper beside the screen (`sortPaper`): it is sent the words and what the readers are built from,
// answers once, and is ended. Nothing is kept, sent on or logged.

type Scope = {
  onmessage: ((event: MessageEvent<PaperToSort>) => void) | null;
  postMessage: (answer: PaperSorted) => void;
};
const scope = globalThis as unknown as Scope;

scope.onmessage = ({ data: { still, sources } }) => {
  const { paperOf } = medicationReaders({
    ...sources,
    // A label's words alone, and no label is read here.
    labelWords: { label: (key) => key, value: (_, value) => value },
  });
  scope.postMessage(paperSorted(still, paperOf));
};
