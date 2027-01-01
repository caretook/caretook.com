import type { WaitingEntry } from "./waitingFiles";

import { ownerOf } from "./addDocument";

/** The refusals with words of their own; any other says only that it was refused. */
const REASONS = ["groupFull", "personFull", "notFound", "notAllowed"] as const;
type Reason = (typeof REASONS)[number] | "recordNotFound" | "other";

/** Which words a refusal code takes: `notFound` only for a file on an entry or a record (it is gone). */
const reasonOf = (code: string, entry: Pick<WaitingEntry, "target">): Reason => {
  const known = REASONS.find((reason) => reason === code.replace(/^documentService:/, ""));
  if (!known) return "other";
  if (known !== "notFound") return known;
  const owner = ownerOf(entry.target);
  if (!owner) return "other";
  return "entryId" in owner ? "notFound" : "recordNotFound";
};

/** The words' key for `entry`, refused with `code`: the same in the files' lists and on a symptom's row. */
export const refusedWords = (code: string, entry: Pick<WaitingEntry, "target">) =>
  `documents.waiting.refused.${reasonOf(code, entry)}` as const;
