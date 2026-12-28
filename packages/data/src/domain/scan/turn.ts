import type { Reading } from "./target";

import { FEW_WORDS } from "./enough";
import { lettersApart } from "./gatherLines";
import { scanTokens } from "./scanText";

// One turn of a bottle in the hand: what each look at it says is counted, and the scan decides once, when the turn
// has given what matters or brings nothing new. Pure: it is told the moment and the look, and holds no clock.

/** What a target says of its turn: which fields end it, which are only offered, and which may never hold it up. */
export type TurnSpec<Key extends string = string> = {
  /** The record is worth nothing without them: each is sure or asked. */
  vital: readonly Key[];
  /** Links to other records: a guess is enough, and always asked. */
  links: readonly Key[];
  /** Looks that must give a link for the turn to wait for it no more: one, left out, for a tap always confirms it. */
  linkLooks?: number;
  /** Filled when seen, never waited for or asked. */
  filled: readonly Key[];
  /** Those of `filled` that may ever stand with no "?": the rest always carry one. */
  safe: readonly Key[];
  /** The fields only a label with links has (a prescription's number): with none seen, no link is asked for. */
  signs: readonly Key[];
  /** Whether a value is the other with words more that make it another thing ("ER"). */
  more?: (stands: string, said: string) => boolean;
};

/** One changed view, read by itself. */
export type TurnLook<Key extends string = string> = {
  reading: Reading<Key>;
  /** The printed row(s) each value was read from. */
  from?: Partial<Record<Key, readonly string[]>>;
  /** The fields a barcode names. */
  coded?: readonly Key[];
};

/** One value of a field: in how many looks it was read, and in how many with no doubt. */
export type TurnValue = {
  words: readonly string[];
  spelled: Readonly<Record<string, number>>;
  looks: number;
  clean: number;
  coded?: true;
  /** From a look that read it with no doubt, where one did. */
  from?: readonly string[];
  fromClean?: true;
  /** By the first vital field: the values of it read in the same looks. */
  beside: readonly string[];
};

export type TurnState<Key extends string = string> = {
  phase: "turning" | "asking" | "decided";
  /** Why it decided: every guess is in, nothing new came, or it had asked already. */
  why?: "all" | "quiet" | "asked";
  /** The fields its one ask names, and when it was made. */
  asks: { fields: readonly Key[]; at: number } | null;
  counts: Partial<Record<Key, readonly TurnValue[]>>;
  /** The first value of each vital field to be sure: another that overtakes it may be another record's. */
  first: Partial<Record<Key, string>>;
  /** How long no guess has changed with words in view, and the moment it was last told of. */
  quiet: number;
  at: number | null;
  package: boolean;
  /**
   * After "Keep scanning" (`turnAgain`): what the turns before it read. The new turn runs its own time on its own
   * looks, and what is said is of them all.
   */
  past?: {
    counts: TurnState<Key>["counts"];
    first: TurnState<Key>["first"];
    /** The vital values that were sure as the person went on, and how often each value had been read clean then. */
    stood: Partial<Record<Key, { id: string; clean: Readonly<Record<string, number>> }>>;
  };
};

export const NOT_TURNED: TurnState<never> = {
  phase: "turning",
  asks: null,
  counts: {},
  first: {},
  quiet: 0,
  at: null,
  package: false,
};

/** Looks that must give a value for it to be a guess to end on, and to be sure. */
export const TURN_LOOKS = 2;
/** How long no guess may change before the turn has nothing more to give. */
export const TURN_QUIET_MS = 2000;
/** The longest the one ask lasts, whatever is in view. */
export const TURN_ASK_MS = 8000;
/** The most other values offered beside the leading one. */
const RUNNERS = 3;

const idOf = (words: readonly string[]) => words.join(" ");
/** Whether one holds all the other's words: a name read in part is no other name. */
const partOf = (a: string, b: string) => {
  const [x, y] = [a.split(" "), b.split(" ")];
  const [few, many] = x.length <= y.length ? [x, y] : [y, x];
  return few.every((word) => many.includes(word));
};
const near = (a: readonly string[], b: readonly string[]) => {
  const [x, y] = [a.join(""), b.join("")];
  const slips = Math.min(x.length, y.length) >= 8 ? 2 : 1;
  return Math.min(x.length, y.length) >= 4 && lettersApart(x, y, slips) <= slips;
};

/**
 * A field's values, the leading one first: one that stood sure as the person went on scanning, a barcode's, then
 * the one most looks gave, the first come of two alike.
 */
const ranked = <Key extends string>(state: TurnState<Key>, key: Key): TurnValue[] => {
  const stood = state.past?.stood[key]?.id;
  const leads = (value: TurnValue) => Number(stood !== undefined && idOf(value.words) === stood);
  return [...(state.counts[key] ?? [])].sort(
    (a, b) =>
      leads(b) - leads(a) || Number(!!b.coded) - Number(!!a.coded) || b.looks - a.looks || b.clean - a.clean,
  );
};

/** One value as two turns read it. */
const both = (was: TurnValue, now: TurnValue): TurnValue => {
  const spelled = { ...was.spelled };
  for (const [said, times] of Object.entries(now.spelled)) spelled[said] = (spelled[said] ?? 0) + times;
  const clearer = now.from && (!was.from || (now.fromClean && !was.fromClean)) ? now : was;
  return {
    words: was.words,
    spelled,
    looks: was.looks + now.looks,
    clean: was.clean + now.clean,
    beside: [...new Set([...was.beside, ...now.beside])],
    ...((was.coded ?? now.coded) && { coded: true as const }),
    ...(clearer.from && { from: clearer.from }),
    ...(clearer.fromClean && { fromClean: true as const }),
  };
};

/** The state with every turn's looks in its counts. */
const whole = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>): TurnState<Key> => {
  const { past } = state;
  if (!past) return state;
  const counts = { ...past.counts };
  for (const key of [...spec.vital, ...spec.links, ...spec.filled])
    for (const now of state.counts[key] ?? []) {
      const had = counts[key] ?? [];
      const same =
        had.find((one) => idOf(one.words) === idOf(now.words)) ??
        (spec.links.includes(key) ? had.find((one) => near(one.words, now.words)) : undefined);
      counts[key] = same ? had.map((one) => (one === same ? both(one, now) : one)) : [...had, now];
    }
  return { ...state, counts, first: { ...state.first, ...past.first } };
};

const spelling = ({ spelled }: TurnValue) => Object.entries(spelled).sort(([, a], [, b]) => b - a)[0]![0];

/** Whether the counts alone make the leading value sure. */
const wins = (values: readonly TurnValue[], more: TurnSpec["more"]) => {
  const [leader, ...rivals] = values;
  if (!leader) return false;
  if (leader.coded)
    return !rivals.some(
      (rival) => rival.coded || (rival.clean >= TURN_LOOKS && !partOf(idOf(rival.words), idOf(leader.words))),
    );
  return (
    leader.clean >= TURN_LOOKS &&
    rivals.every(
      (rival) =>
        rival.looks * 2 <= leader.looks && !(rival.clean && more?.(spelling(leader), spelling(rival))),
    )
  );
};

/** Whether two values are of one thing: the same but for a letter or two, or one a part of the other. */
const alike = (a: TurnValue, b: TurnValue) => partOf(idOf(a.words), idOf(b.words)) || near(a.words, b.words);

/** Whether another record's first vital value (a second bottle's name) was read as well as a value can be. */
const mixed = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>) => {
  const [leader, ...rivals] = spec.vital[0] ? ranked(state, spec.vital[0]) : [];
  return !!leader && rivals.some((rival) => rival.clean >= TURN_LOOKS && !alike(rival, leader));
};

/**
 * Whether the name that leads came after another one: a bottle was shown for a look, then a second for many. What
 * is counted since is as likely the second one's, so none of it is sure. A barcode's name is its own proof.
 */
const overtook = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>) => {
  const [name] = spec.vital;
  const leader = name && ranked(state, name)[0];
  if (!leader || leader.coded) return false;
  const values = state.counts[name]!;
  return values.slice(0, values.indexOf(leader)).some((one) => !alike(one, leader));
};

/**
 * Whether a value that stood sure as the person went on scanning has been read as another since. One clean look is
 * enough: it may be a second bottle, and to ask costs a tap. A name read in part is no other name.
 */
const contested = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>, key: Key): boolean => {
  const stood = state.past?.stood[key];
  if (!stood) return false;
  const values = state.counts[key] ?? [];
  const own = values.find((value) => idOf(value.words) === stood.id);
  return values.some((value) => {
    const id = idOf(value.words);
    if (id === stood.id || value.clean <= (stood.clean[id] ?? 0)) return false;
    if (key !== spec.vital[0] || !partOf(id, stood.id)) return true;
    return !!own && !!spec.more?.(spelling(own), spelling(value));
  });
};

/** `state`: with every turn's looks (`whole`). */
function isSure<Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>, key: Key): boolean {
  // Two bottles' values never mix: with another name read since, nothing that stood beside the first is sure.
  if (state.past?.stood[key])
    return !contested(spec, state, key) && !(spec.vital[0] && contested(spec, state, spec.vital[0]));
  if (spec.links.includes(key)) return false;
  if (spec.filled.includes(key) && (!spec.safe.includes(key) || mixed(spec, state))) return false;
  const values = ranked(state, key);
  if (!wins(values, spec.more)) return false;
  const leader = values[0]!;
  const first = state.first[key];
  if (first !== undefined && first !== idOf(leader.words)) return false;
  if (overtook(spec, state)) return false;
  // Never read in one look with the name that leads: it may be another bottle's.
  const [name] = spec.vital;
  const named = name && name !== key ? ranked(state, name)[0] : undefined;
  return !!leader.coded || !named || leader.beside.some((one) => partOf(one, idOf(named.words)));
}

/** Whether a label with links is in view: a package has none, and a bottle that shows no sign of them is none. */
const hasLinks = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>) =>
  !state.package && spec.signs.some((key) => state.counts[key]?.length);

/** What the one ask would name now: a vital field that isn't sure, and a link with no guess. */
const missing = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>): Key[] => [
  ...spec.vital.filter((key) => !isSure(spec, state, key)),
  ...(hasLinks(spec, state) ? spec.links.filter((key) => !state.counts[key]?.length) : []),
];

/** Whether each field that matters has a guess seen often enough. */
const allGuessed = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>) => {
  const coded = spec.vital.some((key) => state.counts[key]?.some((value) => value.coded));
  const linked = !state.package && (!coded || hasLinks(spec, state));
  return [...spec.vital, ...(linked ? spec.links : [])].every((key) => {
    const leader = ranked(state, key)[0];
    return (
      !!leader &&
      (!!leader.coded || leader.looks >= (spec.links.includes(key) ? (spec.linkLooks ?? 1) : TURN_LOOKS))
    );
  });
};

/** The counts with one look more. */
function counted<Key extends string>(
  spec: TurnSpec<Key>,
  state: TurnState<Key>,
  { reading, from, coded }: TurnLook<Key>,
): TurnState<Key>["counts"] {
  const counts = { ...state.counts };
  const said = spec.vital[0] && reading.values[spec.vital[0]];
  const name = said ? idOf(scanTokens(said)) : null;
  for (const key of [...spec.vital, ...spec.links, ...spec.filled]) {
    const value = reading.values[key];
    const words = scanTokens(value ?? "");
    if (value === undefined || !words.length) continue;
    const had = counts[key] ?? [];
    const same =
      had.find((one) => idOf(one.words) === idOf(words)) ??
      (spec.links.includes(key) ? had.find((one) => near(one.words, words)) : undefined);
    const was: TurnValue = same ?? { words, spelled: {}, looks: 0, clean: 0, beside: [] };
    const clean = !reading.doubt?.includes(key);
    const rows = from?.[key];
    const next: TurnValue = {
      ...was,
      spelled: { ...was.spelled, [value]: (was.spelled[value] ?? 0) + 1 },
      looks: was.looks + 1,
      clean: was.clean + (clean ? 1 : 0),
      ...(coded?.includes(key) && { coded: true as const }),
      ...(rows?.length &&
        (!was.from || (clean && !was.fromClean)) && {
          from: rows,
          ...(clean && { fromClean: true as const }),
        }),
      beside: name && !was.beside.includes(name) ? [...was.beside, name] : was.beside,
    };
    counts[key] = same ? had.map((one) => (one === same ? next : one)) : [...had, next];
  }
  return counts;
}

/**
 * The turn after one moment: `look` when the view changed, else the moment alone (a bottle held still is one look,
 * however long). `words`: how many are in view.
 *
 * It ends when each field that matters has a guess (a vital one's seen in `TURN_LOOKS` looks), or when none of those guesses has
 * changed for `TURN_QUIET_MS` with words in view. What is missing then is asked for, once, with the counts carried
 * on; that ends when nothing is missing, by the same quiet, or after `TURN_ASK_MS`. Decided, it changes no more.
 */
export function turnStep<Key extends string>(
  spec: TurnSpec<Key>,
  was: TurnState<Key>,
  { at, words, look }: { at: number; words: number; look?: TurnLook<Key> },
): TurnState<Key> {
  if (was.phase === "decided") return was;
  const mattering = [...spec.vital, ...spec.links];
  const guesses = (state: TurnState<Key>) =>
    mattering.map((key) => idOf(ranked(state, key)[0]?.words ?? [])).join("\n");
  const state: TurnState<Key> = {
    ...was,
    at,
    // A label gone on with is no package by what is seen next: its links stay.
    package: was.package || (!was.past && !!look?.reading.absent?.length),
    ...(look && { counts: counted(spec, was, look) }),
  };
  // A pharmacy's label on a package, whichever side was seen first: a sign of it read with no mark says so.
  const signed = whole(spec, state).counts;
  if (state.package && spec.signs.some((key) => signed[key]?.some((value) => value.clean)))
    state.package = false;
  const sums = { ...whole(spec, state) };
  for (const key of spec.vital)
    if (sums.first[key] === undefined && isSure(spec, sums, key)) {
      const first = { [key]: idOf(ranked(sums, key)[0]!.words) } as Partial<Record<Key, string>>;
      state.first = { ...state.first, ...first };
      sums.first = { ...sums.first, ...first };
    }
  const guessed = mattering.some((key) => state.counts[key]?.length);
  if (guesses(was) !== guesses(state)) state.quiet = 0;
  else if (guessed && words >= FEW_WORDS) state.quiet = was.quiet + Math.max(0, at - (was.at ?? at));

  const all = allGuessed(spec, state);
  const quiet = state.quiet >= TURN_QUIET_MS;
  const lacks = missing(spec, sums);
  if (state.asks) {
    const over = (all && !lacks.length) || quiet || at - state.asks.at >= TURN_ASK_MS;
    return over ? { ...state, phase: "decided", why: "asked" } : state;
  }
  if (!all && !quiet) return state;
  return lacks.length
    ? { ...state, phase: "asking", asks: { fields: lacks, at }, quiet: 0 }
    : { ...state, phase: "decided", why: all ? "all" : "quiet" };
}

/**
 * Another turn after one that is over ("Keep scanning"): it takes its own time, and nothing read is taken away. It
 * fills what is empty and adds its looks to what was unsure. A name or strength that was sure stays the one
 * shown, and is asked about once another is read (`contested`).
 */
export function turnAgain<Key extends string>(spec: TurnSpec<Key>, was: TurnState<Key>): TurnState<Key> {
  const sums = whole(spec, was);
  const { counts, first, past } = sums;
  const stood = { ...past?.stood } as NonNullable<TurnState<Key>["past"]>["stood"];
  for (const key of spec.vital) {
    if (stood[key] || !isSure(spec, sums, key)) continue;
    stood[key] = {
      id: idOf(ranked(sums, key)[0]!.words),
      clean: Object.fromEntries((counts[key] ?? []).map((value) => [idOf(value.words), value.clean])),
    };
  }
  return { ...NOT_TURNED, package: was.package, past: { counts, first, stood } };
}

/** What a turn says so far. */
export type TurnReading<Key extends string = string> = {
  /** The leading values, each that isn't sure in doubt. */
  reading: Reading<Key>;
  /** By field: the other values seen, most seen first. */
  others: Partial<Record<Key, readonly string[]>>;
  /** By field: the printed row(s) its value was read from. */
  from: Partial<Record<Key, readonly string[]>>;
  /** By vital field, by other value: the printed row(s) that one was read from, where a look gave them. */
  othersFrom: Partial<Record<Key, Readonly<Record<string, readonly string[]>>>>;
};

export function turnReading<Key extends string>(
  spec: TurnSpec<Key>,
  turned: TurnState<Key>,
): TurnReading<Key> {
  const state = whole(spec, turned);
  const values: Partial<Record<Key, string>> = {};
  const others: TurnReading<Key>["others"] = {};
  const from: TurnReading<Key>["from"] = {};
  const othersFrom: TurnReading<Key>["othersFrom"] = {};
  const doubt: Key[] = [];
  for (const key of [...spec.vital, ...(state.package ? [] : spec.links), ...spec.filled]) {
    const [leader, ...rivals] = ranked(state, key);
    if (!leader) continue;
    values[key] = spelling(leader);
    if (leader.from) from[key] = leader.from;
    if (rivals.length) others[key] = rivals.slice(0, RUNNERS).map(spelling);
    const rows = rivals.slice(0, RUNNERS).flatMap((one) => (one.from ? [[spelling(one), one.from]] : []));
    if (rows.length && spec.vital.includes(key))
      othersFrom[key] = Object.fromEntries(rows) as Record<string, readonly string[]>;
    if (!isSure(spec, state, key)) doubt.push(key);
  }
  const absent = state.package ? spec.signs.filter((key) => values[key] === undefined) : [];
  return {
    reading: { values, unsure: [], ...(doubt.length && { doubt }), ...(absent.length && { absent }) },
    others,
    from,
    othersFrom,
  };
}
