import type { Reading, ScanField } from "./target";

/** How long after the first field is read a scan waits before it says to turn it on. */
export const TURN_AFTER_MS = 3000;

/**
 * What a live scan says of how far it is: turn it a little more; there is enough; `check`, it has read all
 * it can and a "?" is left for the person (stop turning: more of it has not helped); or `missing`, it has stopped
 * with a needed field still empty, since nothing more was coming.
 */
export type ScanCue = "turn" | "enough" | "check" | "missing";

/**
 * From this long after the first field is read a scan stops once nothing new has come for `QUIET_MS`: on real
 * bottles little got better after it (the user: "we don't seem to get much better data after 3 seconds, but it
 * can take 2 or 3 times that to show the \"we've read all we can").
 */
export const STOP_AFTER_MS = 3000;
/** Nothing new: no value or doubt changed, and no word came that the scan hadn't seen. */
export const QUIET_MS = 1000;
/** A scan still getting something new (a bottle being turned) stops by itself all the same after this long. */
export const STOP_AT_MOST_MS = 8000;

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
/**
 * How long the needed fields' values must have stood as they are before a scan says it has enough: two readings.
 * On real bottles a shorter wait stopped on a value about to change, and a longer one stopped on nothing better.
 */
export const ENOUGH_STEADY_MS = 400;
/** How long after "Keep scanning" a scan with nothing new may say to stop again. */
export const STOP_AGAIN_AFTER_MS = 5000;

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

/** How long the cue to turn it a little more stays, unless there is enough sooner. */
export const TURN_SHOWS_MS = 6000;

/**
 * What a scan remembers for its cue: when its first field was read, when it said to turn it on (once a scan),
 * and the needed fields' values with the moment they last changed.
 */
export type Cued = {
  firstRead: number | null;
  turn: number | null;
  needed: string;
  neededSince: number;
  /** Since when a needed field has been read from a cut row, without a break. */
  cutSince: number | null;
  /** It has said to stop turning (`enough` or `check`): should that no longer hold, it says to turn again. */
  ended: boolean;
  /** What it said at the last read: a buzz comes with each new word to stop. */
  said: ScanCue | null;
  /** Everything read, as it last was, and when it last changed or a word not seen before came. */
  all: string;
  newSince: number;
  /**
   * The person went on scanning after a word to stop (`readOn`): when, and the needed values and doubts there
   * were then. It says to stop again only over something new, or after a while.
   */
  readOn?: { at: number; needed: string; doubt: readonly string[] };
};
export const NOT_CUED: Cued = {
  firstRead: null,
  turn: null,
  needed: "",
  neededSince: 0,
  cutSince: null,
  ended: false,
  said: null,
  all: "",
  newSince: 0,
};

/**
 * A live scan's cue after the reading at `at` (milliseconds on the scan's own clock): what it remembers now,
 * the word to show (`shows`), and whether that word is a new one to stop at (`stops`: the buzz).
 * `fresh`: words the scan hadn't seen came since the last reading (the bottle is being turned).
 *
 * It stops (`enough`, `check` or `missing`, by what it has) from `STOP_AFTER_MS` once nothing new came for
 * `QUIET_MS`, and at `STOP_AT_MOST_MS` whatever comes; gone on with by the person, both count from there.
 */
export function cueStep<Key extends string>(
  fields: readonly ScanField<Key>[],
  reading: Reading<Key>,
  was: Cued,
  at: number,
  fresh = false,
): { cued: Cued; shows: ScanCue | null; stops: boolean } {
  const needed = JSON.stringify(fields.map(({ key, needed }) => needed && reading.values[key]));
  const all = JSON.stringify([reading.values, reading.doubt ?? []]);
  const cued: Cued = {
    firstRead:
      was.firstRead ??
      (fields.some(({ key, quiet }) => !quiet && reading.values[key] !== undefined) ? at : null),
    turn: was.turn,
    needed,
    neededSince: needed === was.needed ? was.neededSince : at,
    cutSince: needsTurn(fields, reading) ? (was.cutSince ?? at) : null,
    ended: was.ended,
    said: null,
    all,
    newSince: all === was.all && !fresh ? was.newSince : at,
    ...(was.readOn && { readOn: was.readOn }),
  };
  const today = cueFor(fields, reading, {
    sinceFirstReadMs: cued.firstRead === null ? null : at - cued.firstRead,
    shownTurn: cued.turn !== null,
    steadyMs: at - cued.neededSince,
    cutMs: cued.cutSince === null ? 0 : at - cued.cutSince,
  });
  const from = cued.readOn?.at ?? cued.firstRead;
  const over =
    fields.some((field) => field.needed) &&
    cued.firstRead !== null &&
    from !== null &&
    (at - from >= STOP_AT_MOST_MS || (at - from >= STOP_AFTER_MS && at - cued.newSince >= QUIET_MS));
  const filled = fields.every(({ key, needed }) => !needed || reading.values[key] !== undefined);
  const asked: ScanCue | null =
    !over || today === "enough" || today === "check"
      ? today
      : hasEnough(fields, reading)
        ? "enough"
        : filled
          ? "check"
          : "missing";
  // Gone on with by the person: the same word over the same values would stop the scan the moment it went on.
  const on = cued.readOn;
  const nothingNew =
    !!on &&
    at - on.at < STOP_AGAIN_AFTER_MS &&
    on.needed === needed &&
    on.doubt.every((key) => reading.doubt?.includes(key as Key));
  const due = asked !== "turn" && nothingNew ? null : asked;
  if (due === "turn") cued.turn = at;
  else if (due) cued.ended = true;
  cued.said = due;
  // The cue to turn stays a while, or until what it asked for has come, then goes quiet for the rest of the scan.
  const turning = cued.turn !== null && at - cued.turn < TURN_SHOWS_MS && turnHelps(fields, reading);
  return {
    cued,
    shows: due ?? (turning || cued.ended ? "turn" : null),
    stops: !!due && due !== "turn" && was.said !== due,
  };
}

/** What the cue remembers once the person goes on scanning past a word to stop, at `at`. */
export const readOn = <Key extends string>(was: Cued, reading: Reading<Key>, at: number): Cued => ({
  ...was,
  ended: true,
  said: null,
  readOn: { at, needed: was.needed, doubt: reading.doubt ?? [] },
});
