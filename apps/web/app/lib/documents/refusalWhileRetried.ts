import type { WaitingEntry } from "./uploadOutbox";

/**
 * A waiting file's refusal as screens show it, given `trying` (the first ids
 * being tried again, each with the refusal it had; `useRetryWaiting`'s map):
 * `code`, the refusal (none while the file only waits), and `busy`, whether
 * it is being tried now. A retry clears the refusal as it starts: its words
 * stay until it ends.
 */
export const refusalWhileRetried = (
  entry: Pick<WaitingEntry, "refused" | "firstId">,
  trying: ReadonlyMap<string, string | undefined>,
): { code: string | undefined; busy: boolean } => ({
  code: entry.refused ?? trying.get(entry.firstId),
  busy: trying.has(entry.firstId),
});
