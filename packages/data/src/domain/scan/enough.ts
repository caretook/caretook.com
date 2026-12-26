import type { Reading, ScanField } from "./target";

/** How long after the first field is read a scan waits before it says to turn it on. */
export const TURN_AFTER_MS = 3000;

/**
 * What a live scan says of how far it is: turn it a little more; there is enough; `check`, it has read all
 * it can and a "?" is left for the person (stop turning: more of it has not helped); or `missing`, a needed
 * field is still empty and nothing more is coming as it is held: it reads on; or `far`, a needed field is still
 * empty and the picture has shown no words for a while (held too close, it blurs).
 */
export type ScanCue = "turn" | "enough" | "check" | "missing" | "far";

/**
 * A scan stops once nothing has changed for this long, and only then: no clock makes it wait and none ends it
 * (the user: "don't force the 3 second rule", "don't keep searching once nothing is changing").
 */
export const QUIET_MS = 1000;
/** How long a picture must have shown no words, a needed field still empty, before a scan says to hold it farther away. */
export const FAR_AFTER_MS = 2000;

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

/** How long after "Keep scanning" a scan with nothing new may say to stop again. */
export const STOP_AGAIN_AFTER_MS = 5000;

/** What a live scan knows when it asks whether to say to turn it on. */
export type CueState = {
  /** How long since the scan's first field was read; null while none is. */
  sinceFirstReadMs: number | null;
  /** The cue to turn was already given in this scan: it is not given twice. */
  shownTurn: boolean;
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
 * Whether a live scan is due its cue to turn it a little more, once: when a while after the first read a needed
 * field is still empty, or has stood that long read from a cut row. A doubt a turn doesn't cure (a reading still
 * changing, a garbled word) asks for nothing. It never holds Done back: it is only said.
 */
export function cueFor<Key extends string>(
  fields: readonly ScanField<Key>[],
  reading: Reading<Key>,
  { sinceFirstReadMs, shownTurn, cutMs = TURN_AFTER_MS }: CueState,
): "turn" | null {
  const needed = fields.filter((field) => field.needed);
  if (!needed.length || hasEnough(fields, reading)) return null;
  if (shownTurn || sinceFirstReadMs === null || sinceFirstReadMs < TURN_AFTER_MS) return null;
  const empty = needed.some(({ key }) => reading.values[key] === undefined);
  return empty || (needsTurn(fields, reading) && cutMs >= TURN_AFTER_MS) ? "turn" : null;
}

/** How long the cue to turn it a little more stays, unless there is enough sooner. */
export const TURN_SHOWS_MS = 6000;

/**
 * What a scan remembers for its cue: when its first field was read, when it said to turn it on (once a scan),
 * and what it has read so far with the moment that last changed.
 */
export type Cued = {
  firstRead: number | null;
  turn: number | null;
  /** The needed fields' values, as they last were. */
  needed: string;
  /** Since when a needed field has been read from a cut row, without a break. */
  cutSince: number | null;
  /** It has said to stop turning or that not all is read: should that no longer hold, it says to turn again. */
  ended: boolean;
  /** What it said at the last read: a buzz comes with each new word to stop. */
  said: ScanCue | null;
  /** Every value each field has shown in this scan, and every one it has shown without a doubt. */
  had: readonly string[];
  sure: readonly string[];
  /** When something last changed (`cueStep`). */
  newSince: number;
  /** Since when the picture has shown no words with a needed field still empty. */
  blurSince: number | null;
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
  cutSince: null,
  ended: false,
  said: null,
  had: [],
  sure: [],
  newSince: 0,
  blurSince: null,
};

/**
 * A live scan's cue after the reading at `at` (milliseconds on the scan's own clock): what it remembers now,
 * the word to show (`shows`), and whether that word is a new one to stop at (`stops`: the buzz).
 *
 * It stops (`enough`, or `check` with a doubt left) once nothing has changed for `QUIET_MS`, however soon or
 * late that is: a clean read stops at once, one still gaining goes on. Changed: a field shows a value it has not
 * shown in this scan (a new field, a better value), or shows one free of doubt for the first time (a doubt
 * settled). A value going back and forth between two readings changes nothing.
 *
 * With a needed field still empty it says so (`missing`) after the same quiet, and that is no stop: the scan
 * reads on and takes whatever comes by itself (the user, a first bottle: "It jammed up on first scan here").
 * `inView`: words are in view. A picture blurred or moving shows none: it hasn't looked yet, so the quiet doesn't
 * count while something is missing. `missing` buzzes once a scan. Shown no words for `FAR_AFTER_MS` after its
 * first read, it says to hold it farther away (`far`) until words come back; nothing tells a blurred picture
 * from an empty one, so it is only said, like the cue to turn.
 */
export function cueStep<Key extends string>(
  fields: readonly ScanField<Key>[],
  reading: Reading<Key>,
  was: Cued,
  at: number,
  inView = true,
): { cued: Cued; shows: ScanCue | null; stops: boolean } {
  const needed = JSON.stringify(fields.map(({ key, needed }) => needed && reading.values[key]));
  const filled = fields.every(({ key, needed }) => !needed || reading.values[key] !== undefined);
  const shown = fields.flatMap(({ key }) =>
    reading.values[key] === undefined ? [] : [{ key, pair: JSON.stringify([key, reading.values[key]]) }],
  );
  const had = shown.map(({ pair }) => pair).filter((pair) => !was.had.includes(pair));
  const sure = shown
    .filter(({ key, pair }) => !reading.doubt?.includes(key) && !was.sure.includes(pair))
    .map(({ pair }) => pair);
  const changed = had.length > 0 || sure.length > 0;
  const cued: Cued = {
    firstRead:
      was.firstRead ??
      (fields.some(({ key, quiet }) => !quiet && reading.values[key] !== undefined) ? at : null),
    turn: was.turn,
    needed,
    cutSince: needsTurn(fields, reading) ? (was.cutSince ?? at) : null,
    ended: was.ended,
    said: null,
    had: changed ? [...was.had, ...had] : was.had,
    sure: changed ? [...was.sure, ...sure] : was.sure,
    newSince: changed || (!filled && !inView) ? at : was.newSince,
    blurSince: !filled && !inView && was.firstRead !== null ? (was.blurSince ?? at) : null,
    ...(was.readOn && { readOn: was.readOn }),
  };
  const quiet =
    fields.some((field) => field.needed) && cued.firstRead !== null && at - cued.newSince >= QUIET_MS;
  const asked: ScanCue | null = quiet
    ? hasEnough(fields, reading)
      ? "enough"
      : filled
        ? "check"
        : "missing"
    : cueFor(fields, reading, {
        sinceFirstReadMs: cued.firstRead === null ? null : at - cued.firstRead,
        shownTurn: cued.turn !== null,
        cutMs: cued.cutSince === null ? 0 : at - cued.cutSince,
      });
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
  const far = cued.blurSince !== null && at - cued.blurSince >= FAR_AFTER_MS;
  return {
    cued,
    shows: due ?? (far ? "far" : turning || cued.ended ? "turn" : null),
    stops: !!due && due !== "turn" && was.said !== due && !(due === "missing" && was.ended),
  };
}

/** What the cue remembers once the person goes on scanning past a word to stop, at `at`. */
export const readOn = <Key extends string>(was: Cued, reading: Reading<Key>, at: number): Cued => ({
  ...was,
  ended: true,
  said: null,
  readOn: { at, needed: was.needed, doubt: reading.doubt ?? [] },
});
