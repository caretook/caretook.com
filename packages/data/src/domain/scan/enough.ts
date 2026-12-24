import type { Reading, ScanField } from "./target";

/** How long after the first field is read a scan waits before it says to turn it on. */
export const TURN_AFTER_MS = 3000;

/**
 * What a live scan says of how far it is: turn it a little more; there is enough; or `check`, it has read all
 * it can and a "?" is left for the person (stop turning: more of it has not helped).
 */
export type ScanCue = "turn" | "enough" | "check";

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

/** How long the needed fields must have stood, all filled and one still in doubt, before a scan says to stop and check. */
export const CHECK_AFTER_MS = 6000;

/** What a live scan knows when it asks for its cue. */
export type CueState = {
  /** How long since the scan's first field was read; null while none is. */
  sinceFirstReadMs: number | null;
  /** The cue to turn was already given in this scan: it is not given twice. */
  shownTurn: boolean;
  /** How long the needed fields have held the values they have now. Left out, long enough. */
  steadyMs?: number;
  /** How long some needed field has been read from a cut row (`needsTurn`) without a break. Left out, long enough. */
  cutMs?: number;
};

/** Whether a needed field's value was read from a row cut at its start or end (`Reading.cut`). */
export const needsTurn = <Key extends string>(
  fields: readonly ScanField<Key>[],
  reading: Reading<Key>,
): boolean => fields.some(({ key, needed }) => needed && reading.cut?.includes(key));

/** Whether a turn would still help: a needed field is empty, or was read from a cut row. */
export const turnHelps = <Key extends string>(
  fields: readonly ScanField<Key>[],
  reading: Reading<Key>,
): boolean =>
  fields.some(({ key, needed }) => needed && reading.values[key] === undefined) || needsTurn(fields, reading);

/**
 * The cue a live scan is due. To turn it a little more, once: when a while after the first read a needed field
 * is still empty, or has stood that long read from a cut row. A doubt a turn doesn't cure (a reading still
 * changing, a garbled word) asks for nothing. That there is enough: once every needed field has a value the
 * reading doesn't doubt, that has stood a moment, and the scan is no glance; it goes away only when a needed
 * value changes or comes in doubt. To stop and check: every needed field has a value, they have stood a good
 * while, and a doubt is still there, so turning more has not helped; never "enough" then. It never holds Done
 * back: it is only said.
 */
export function cueFor<Key extends string>(
  fields: readonly ScanField<Key>[],
  reading: Reading<Key>,
  { sinceFirstReadMs, shownTurn, steadyMs = ENOUGH_STEADY_MS, cutMs = TURN_AFTER_MS }: CueState,
): ScanCue | null {
  const needed = fields.filter((field) => field.needed);
  if (!needed.length) return null;
  const enough = hasEnough(fields, reading);
  if (enough && steadyMs >= ENOUGH_STEADY_MS && (sinceFirstReadMs ?? 0) >= ENOUGH_AFTER_MS) return "enough";
  const filled = needed.every(({ key }) => reading.values[key] !== undefined);
  if (filled && !enough && sinceFirstReadMs !== null && steadyMs >= CHECK_AFTER_MS) return "check";
  if (enough || shownTurn || sinceFirstReadMs === null || sinceFirstReadMs < TURN_AFTER_MS) return null;
  const empty = needed.some(({ key }) => reading.values[key] === undefined);
  return empty || (needsTurn(fields, reading) && cutMs >= TURN_AFTER_MS) ? "turn" : null;
}
