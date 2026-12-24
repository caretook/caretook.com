import type { Reading, ScanField } from "./target";

/** How long after the first field is read a scan waits before it says to turn it on. */
export const TURN_AFTER_MS = 3000;

/** What a live scan says of how far it is: turn it a little more, or there is enough for the form. */
export type ScanCue = "turn" | "enough";

/** Whether every field the form most needs has a value. A target that marks none never has enough. */
export function hasEnough<Key extends string>(
  fields: readonly ScanField<Key>[],
  reading: Reading<Key>,
): boolean {
  const needed = fields.filter((field) => field.needed);
  return needed.length > 0 && needed.every(({ key }) => reading.values[key] !== undefined);
}

/**
 * The cue a live scan is due. `sinceFirstReadMs`: how long since its first field was read, null while none
 * is. `shownTurn`: the cue to turn was already given in this scan, and is not given twice. `startsSeen`:
 * whether the rows were ever in view from where they are printed: until then what was read may have lost its
 * start, so there is not enough however many fields have a value, and the cue is to turn. It never holds Done
 * back: it is only said.
 */
export function cueFor<Key extends string>(
  fields: readonly ScanField<Key>[],
  reading: Reading<Key>,
  sinceFirstReadMs: number | null,
  shownTurn: boolean,
  startsSeen = true,
): ScanCue | null {
  if (!fields.some((field) => field.needed)) return null;
  if (startsSeen && hasEnough(fields, reading)) return "enough";
  return !shownTurn && sinceFirstReadMs !== null && sinceFirstReadMs >= TURN_AFTER_MS ? "turn" : null;
}
