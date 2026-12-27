import type { Reading, ScanField } from "./target";

/** Fewer words than this in view say nothing of what it is: a picture blurred or moving shows next to none. */
export const FEW_WORDS = 4;
/** How long after the first field is read a scan waits before it says to turn it on. */
export const TURN_AFTER_MS = 3000;

/**
 * What a live scan says of how far it is: turn it a little more; there is `enough`, all it looks for read and sure;
 * `check`, all of it read and a "?" left for the person, reading on; `missing`, something it looks for is still empty (`lacks`
 * names it): it reads on; `either`, the same with nothing new for a while: turn it for that, or tap Done; `ready`, it was turned round and what is empty never came: Done is ready, and it reads
 * on; or `far`, something is empty and the picture has shown no words for a while (held too close, it blurs).
 */
export type ScanCue = "turn" | "enough" | "check" | "missing" | "either" | "ready" | "far";

/**
 * How long nothing has changed before a scan with something in doubt or empty says so. All read and sure waits for
 * nothing, and no clock alone ends a scan with something still unread (the user: "a little too quick to decide it is
 * all green", "don't keep searching once nothing is changing").
 */
export const QUIET_MS = 1000;
/** How long a picture must have shown no words, a needed field still empty, before a scan says to hold it farther away. */
export const FAR_AFTER_MS = 2000;

/** What a scan goes on for: what the form most needs, and what most of the kind show. */
const lookedFor = <Key extends string>(fields: readonly ScanField<Key>[], reading: Reading<Key>) =>
  fields.filter((field) => field.needed || (field.wanted && !reading.absent?.includes(field.key)));

/** The doubts reading on may settle: the last gate's (`Reading.late`) hold no scan up, or a later look could hand over worse. */
const heldBack = <Key extends string>({ doubt = [], late }: Reading<Key>) =>
  late ? doubt.filter((key) => !late.includes(key)) : doubt;

/**
 * Whether every field a scan looks for (`needed`, `wanted`) has a value the reading doesn't doubt. A target that
 * needs none never has enough.
 */
export function hasEnough<Key extends string>(
  fields: readonly ScanField<Key>[],
  reading: Reading<Key>,
): boolean {
  return (
    fields.some((field) => field.needed) &&
    lookedFor(fields, reading).every(
      ({ key }) => reading.values[key] !== undefined && !heldBack(reading).includes(key),
    )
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
  /** The words it has buzzed for: all but `enough` do once a scan, however often a new value brings them back. */
  buzzed: readonly ScanCue[];
  /** Every value each field has shown in this scan, and every one it has shown without a doubt. */
  had: readonly string[];
  sure: readonly string[];
  /** When something last changed (`cueStep`). */
  newSince: number;
  /** Since when the picture has shown no words with a needed field still empty. */
  blurSince: number | null;
  /** How many readings in a row each field has shown the value it has, free of doubt. */
  steady: Readonly<Record<string, { pair: string; times: number }>>;
  /** The sides of the thing seen so far, each by its words, and a view that may be another one (`sideStep`). */
  sides: readonly (readonly string[])[];
  maybe: { words: readonly string[]; times: number } | null;
  /** It was turned: to a third side, or back to its first. */
  turned: boolean;
  /** When a new side last came. */
  sideSince: number;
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
  buzzed: [],
  had: [],
  sure: [],
  newSince: 0,
  blurSince: null,
  steady: {},
  sides: [],
  maybe: null,
  turned: false,
  sideSince: 0,
};

/** Readings in a row free of doubt that make a value sure, as `fill` has it. */
const SURE_AFTER = 3;
/** Nothing new for this long, with what the form most needs in hand, and Done is said to be fine too. */
export const STILL_MS = 3000;
/** Words a view must hold to be a side of its own, and the share of them another side may hold too. */
const SIDE_WORDS = 6;
const SIDE_SHARE = 1 / 3;
/** Readings in a row a view must stand to be one: a blur's misread words come and go. */
const SIDE_STANDS = 2;

/**
 * What the views say of the turning: a view that shares few of its words with every side seen is another side, and
 * a third one, or the first come back after another, says the thing was turned round. A thing held still shows one.
 */
const sideStep = (was: Cued, words: readonly string[], at: number) => {
  const view = [...new Set(words)];
  const { sides, maybe, turned, sideSince } = was;
  if (view.length < SIDE_WORDS) return { sides, maybe: null, turned, sideSince };
  const shares = (side: readonly string[]) =>
    view.filter((word) => side.includes(word)).length / Math.min(view.length, side.length);
  const on = sides.findIndex((side) => shares(side) >= SIDE_SHARE);
  if (on >= 0) return { sides, maybe: null, turned: turned || (on === 0 && sides.length > 1), sideSince };
  const times = maybe && shares(maybe.words) >= SIDE_SHARE ? maybe.times + 1 : 1;
  if (times < SIDE_STANDS) return { sides, maybe: { words: view, times }, turned, sideSince };
  return { sides: [...sides, view], maybe: null, turned: turned || sides.length >= 2, sideSince: at };
};

/**
 * A live scan's cue after the reading at `at` (milliseconds on the scan's own clock): what it remembers now,
 * the word to show (`shows`), whether the scan ends here (`ends`), what that word names (`lacks`: the fields looked for and still empty), and whether it
 * is a new one to stop at or to tap Done over (`stops`: the buzz).
 *
 * - All it looks for read and sure (`SURE_AFTER` readings): `enough`, at once when all else is too,
 *   else once nothing has changed for `QUIET_MS`: the quantity and the pharmacy may still be coming into view.
 * - All read and one in doubt: `check`, once nothing has changed for `QUIET_MS`, and it reads on: on real bottles
 *   that settled the doubt in three of eight, and a sure value no longer suffers by it (`fill`). Changed: a field shows a value it
 *   has not shown in this scan, or shows one free of doubt for the first time. A value going back and forth between
 *   two readings changes nothing.
 * - What the form most needs read, and something looked for empty: `missing` at once, whatever the clock says, for
 *   as long as it takes. Held still it proves nothing, but with nothing new for `STILL_MS` it says Done is fine too
 *   (`either`): a supplement has no refills, and nobody is kept waiting. Turned round (`sideStep`), with nothing new for
 *   `QUIET_MS`, it says Done is `ready`; that is no stop, and whatever comes still goes in. That a view looks like
 *   a flat label seen whole says nothing: so do the fronts of real bottles.
 * - Something the form most needs empty: `missing` after the same quiet, reading on (the user, a first bottle: "It
 *   jammed up on first scan here"). It buzzes once a scan.
 *
 * `view`: the words in view (`scanWords`). With few, the picture is blurred or moving: it hasn't looked yet, so the quiet doesn't count while
 * something needed is empty. Shown none for `FAR_AFTER_MS` after its first read, with anything looked for empty, it
 * says to hold it farther away (`far`) until words come back; nothing tells a blurred picture from an empty one, so
 * it is only said, like the cue to turn.
 */
export function cueStep<Key extends string>(
  fields: readonly ScanField<Key>[],
  reading: Reading<Key>,
  was: Cued,
  at: number,
  view: readonly string[],
): { cued: Cued; shows: ScanCue | null; ends: boolean; stops: boolean; lacks: Key[] } {
  const inView = view.length >= FEW_WORDS;
  const needed = JSON.stringify(
    fields.map(({ key, needed, wanted }) => (needed || wanted) && reading.values[key]),
  );
  const filled = fields.every(({ key, needed }) => !needed || reading.values[key] !== undefined);
  const lacks = lookedFor(fields, reading).flatMap(({ key }) =>
    reading.values[key] === undefined ? [key] : [],
  );
  const shown = fields.flatMap(({ key }) =>
    reading.values[key] === undefined ? [] : [{ key, pair: JSON.stringify([key, reading.values[key]]) }],
  );
  const had = shown.map(({ pair }) => pair).filter((pair) => !was.had.includes(pair));
  const clean = shown.filter(({ key }) => !heldBack(reading).includes(key));
  const sure = clean.map(({ pair }) => pair).filter((pair) => !was.sure.includes(pair));
  const steady = Object.fromEntries(
    clean.map(({ key, pair }) => {
      const before = was.steady[key];
      return [key, { pair, times: before?.pair === pair ? before.times + 1 : 1 }];
    }),
  );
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
    buzzed: was.buzzed,
    had: changed ? [...was.had, ...had] : was.had,
    sure: changed ? [...was.sure, ...sure] : was.sure,
    newSince: changed || (!filled && !inView) ? at : was.newSince,
    blurSince: lacks.length && !inView && was.firstRead !== null ? (was.blurSince ?? at) : null,
    steady,
    ...sideStep(was, view, at),
    ...(was.readOn && { readOn: was.readOn }),
  };
  const needs = fields.some((field) => field.needed);
  const quiet = needs && cued.firstRead !== null && at - cued.newSince >= QUIET_MS;
  const allSure = lookedFor(fields, reading).every(({ key }) => (steady[key]?.times ?? 0) >= SURE_AFTER);
  // Nothing at all is empty or new: there is nothing more to come.
  const listRead = fields.every(
    ({ key, quiet }) => quiet || (steady[key]?.times ?? 0) >= SURE_AFTER || reading.absent?.includes(key),
  );
  const turned = cued.turned && at - cued.sideSince >= QUIET_MS;
  const asked: ScanCue | null =
    needs && allSure && (listRead || quiet)
      ? "enough"
      : needs && filled && lacks.length
        ? quiet && turned
          ? "ready"
          : at - cued.newSince >= STILL_MS
            ? "either"
            : "missing"
        : quiet && !(filled && hasEnough(fields, reading))
          ? filled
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
    on.doubt.every((key) => heldBack(reading).includes(key as Key));
  const due = asked !== "turn" && nothingNew ? null : asked;
  if (due === "turn") cued.turn = at;
  else if (due) cued.ended = true;
  cued.said = due;
  // The cue to turn stays a while, or until what it asked for has come, then goes quiet for the rest of the scan.
  const turning = cued.turn !== null && at - cued.turn < TURN_SHOWS_MS && turnHelps(fields, reading);
  const far = cued.blurSince !== null && at - cued.blurSince >= FAR_AFTER_MS;
  // With what the form needs in hand, only a turn is asked for, and a buzz would say to stop turning.
  const goesOn = due === "either" || (due === "missing" && (filled || was.ended));
  const stops =
    !!due && due !== "turn" && was.said !== due && !goesOn && (due === "enough" || !was.buzzed.includes(due));
  if (stops) cued.buzzed = [...was.buzzed, due];
  const shows =
    far && due !== "ready" && due !== "either" ? "far" : (due ?? (turning || cued.ended ? "turn" : null));
  const ends = shows === "enough";
  // It ends all the same, but never says all is read and sure over a "?".
  return { cued, shows: ends && reading.late?.length ? "check" : shows, ends, stops, lacks };
}

/** What the cue remembers once the person goes on scanning past a word to stop, at `at`. */
export const readOn = <Key extends string>(was: Cued, reading: Reading<Key>, at: number): Cued => ({
  ...was,
  ended: true,
  said: null,
  readOn: { at, needed: was.needed, doubt: heldBack(reading) },
});
