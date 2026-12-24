import type { Reading, ScanField } from "./target";

/** How long after the first field is read a scan waits before it says to turn it on. */
export const TURN_AFTER_MS = 3000;

/** What a live scan says of how far it is: turn it a little more, or there is enough for the form. */
export type ScanCue = "turn" | "enough";

/**
 * Whether every field the form most needs has a value the reading doesn't doubt. A target that marks none
 * never has enough.
 */
export function hasEnough<Key extends string>(
  fields: readonly ScanField<Key>[],
  reading: Reading<Key>,
): boolean {
  const needed = fields.filter((field) => field.needed);
  return (
    needed.length > 0 &&
    needed.every(({ key }) => reading.values[key] !== undefined && !reading.doubt?.includes(key))
  );
}

/** How long after the first field is read a scan may first say it has enough: a glance is never enough. */
export const ENOUGH_AFTER_MS = 2000;
/** How long the needed fields' values must have stood as they are before a scan says it has enough. */
export const ENOUGH_STEADY_MS = 1000;

/** What a live scan knows when it asks for its cue. */
export type CueState = {
  /** How long since the scan's first field was read; null while none is. */
  sinceFirstReadMs: number | null;
  /** The cue to turn was already given in this scan: it is not given twice. */
  shownTurn: boolean;
  /**
   * Whether the rows were ever in view from where they are printed: until then what was read may have lost
   * its start, so there is not enough however many fields have a value. Left out, they were.
   */
  startsSeen?: boolean;
  /** How long the needed fields have held the values they have now. Left out, long enough. */
  steadyMs?: number;
};

/**
 * The cue a live scan is due: to turn it a little more, once, when a while after the first read a needed
 * field is still empty or no view showed the rows' starts; that there is enough, once every needed field has
 * a value that has stood a moment, the rows' starts were seen and the scan is no glance. It never holds Done back: it is only said.
 */
export function cueFor<Key extends string>(
  fields: readonly ScanField<Key>[],
  reading: Reading<Key>,
  { sinceFirstReadMs, shownTurn, startsSeen = true, steadyMs = ENOUGH_STEADY_MS }: CueState,
): ScanCue | null {
  if (!fields.some((field) => field.needed)) return null;
  const enough = startsSeen && hasEnough(fields, reading);
  if (enough && steadyMs >= ENOUGH_STEADY_MS && (sinceFirstReadMs ?? 0) >= ENOUGH_AFTER_MS) return "enough";
  // Values still settling are no cause to turn it: only a field left empty, or rows never seen whole.
  if (enough || shownTurn) return null;
  return sinceFirstReadMs !== null && sinceFirstReadMs >= TURN_AFTER_MS ? "turn" : null;
}
