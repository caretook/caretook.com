import type { Reading } from "./target";

import { isNumber, isUnit, scanTokens } from "./scanText";

/** A field ticks after this many like readings, over at least `STEADY_READINGS_MS`. */
const STEADY_READINGS = 3;
const STEADY_READINGS_MS = 600;

type Settling = {
  /** The value ticked. */
  value?: string;
  /** Two steady values: it stays empty until the scan starts over. */
  unsure?: true;
  /** What the last readings said, null when they were themselves unsure. */
  seen?: { value: string | null; since: number; times: number };
};
export type Settled<Key extends string = string> = Partial<Record<Key, Settling>>;

const same = (a: string, b: string) => scanTokens(a).join(" ") === scanTokens(b).join(" ");

/** `whole` says all `part` does, whole words and numbers only, and more: "3" doesn't grow into "30". */
const extendsIt = (whole: string, part: string) =>
  ` ${scanTokens(whole).join(" ")} `.includes(` ${scanTokens(part).join(" ")} `);

const isOrWasCut = (word: string, part: string) =>
  word === part ||
  (!isNumber(part) && !isUnit(part) && !isUnit(word) && (word.startsWith(part) || word.endsWith(part)));

/**
 * `whole` says every word of `part` in order, and more: a turned bottle fills in the ends of all its rows, so
 * words come in the middle of directions too. A word may have been cut by the bottle's edge ("THE MO"), never a
 * number or a unit: "3" is no part of "30", nor "2" of "2.5", nor "g" of "mg". A number beside one of `part`'s
 * makes it another amount ("1" and "1 1/2").
 */
const growsFrom = (whole: string, part: string) => {
  const words = scanTokens(part);
  let at = 0;
  let between: string[] = [];
  const beside = (word: string | undefined, added: string | undefined) =>
    word !== undefined && added !== undefined && isNumber(word) && isNumber(added);
  for (const word of scanTokens(whole)) {
    const next = words[at];
    if (next === undefined || !isOrWasCut(word, next)) {
      between.push(word);
      continue;
    }
    if (beside(words[at - 1], between[0]) || beside(next, between.at(-1))) return false;
    between = [];
    at++;
  }
  return at === words.length && !beside(words.at(-1), between[0]);
};

const steady = (field: Settling): Settling => {
  if (field.unsure || !field.seen) return field;
  const { value: next } = field.seen;
  if (next === null) return { unsure: true };
  // A line read whole after a part of it isn't a second value.
  if (field.value === undefined || growsFrom(next, field.value)) return { ...field, value: next };
  return extendsIt(field.value, next) ? field : { unsure: true };
};

/** The state after a reading at `at` (milliseconds). A field a reading lacks keeps what it had. */
export function settle<Key extends string>(
  state: Settled<Key>,
  reading: Reading<Key>,
  at: number,
): Settled<Key> {
  const next = { ...state };
  const keys = new Set([...(Object.keys(reading.values) as Key[]), ...reading.unsure]);
  for (const key of keys) {
    const field: Settling = next[key] ?? {};
    const value = reading.unsure.includes(key) ? null : (reading.values[key] ?? null);
    const last = field.seen;
    const again =
      last && (value === null || last.value === null ? value === last.value : same(value, last.value));
    const seen = again ? { ...last, times: last.times + 1 } : { value, since: at, times: 1 };
    const now = { ...field, seen };
    next[key] = seen.times >= STEADY_READINGS && at - seen.since >= STEADY_READINGS_MS ? steady(now) : now;
  }
  // A value that went away has to start again.
  for (const key of Object.keys(next) as Key[])
    if (!keys.has(key) && next[key]?.seen) next[key] = { ...next[key], seen: undefined };
  return next;
}

/** Whether the last reading says what was ticked, no more and no less: a part of a row can tick, or two rows as one. */
const stillSaid = ({ value, seen }: Settling) =>
  value !== undefined && !!seen?.value && same(value, seen.value);

/**
 * The reading a scan ends with: a field read but never ticked is unsure too, and one
 * the last reading no longer says, since the readings may not have agreed. Nothing else may fill it.
 */
export function finalReading<Key extends string>(state: Settled<Key>): Reading<Key> {
  const { values } = settledReading(state);
  for (const key of Object.keys(values) as Key[]) if (!stillSaid(state[key]!)) delete values[key];
  return { values, unsure: (Object.keys(state) as Key[]).filter((key) => values[key] === undefined) };
}

/** What each field showed, how many readings said each value, and how many in a row said the last one. */
export type Filled<Key extends string = string> = Partial<
  Record<
    Key,
    {
      value: string;
      said: Record<string, number>;
      last?: { value: string; times: number };
      /** The last reading that said this value had it in doubt. */
      doubt?: boolean;
      /** And that doubt was of a cut row. */
      cut?: boolean;
    }
  >
>;

/** Readings in a row that change a field: each already weighs every row by how long it was seen. */
const FILL_CHANGES_AFTER = 3;

/**
 * Fill first: a field takes the first value read and is never emptied. It changes only to a reading that says
 * the same and more (a row seen whole after a part of it), to one that more readings have said, or to one that
 * three readings in a row have: a first misreading doesn't hold on for as long as it stood.
 */
export function fill<Key extends string>(state: Filled<Key>, reading: Reading<Key>): Filled<Key> {
  const next = { ...state };
  for (const [key, value] of Object.entries(reading.values) as [Key, string][]) {
    const field = next[key];
    const said = { ...field?.said, [value]: (field?.said[value] ?? 0) + 1 };
    const grows = field && !same(value, field.value) && growsFrom(value, field.value);
    const shrinks = field && growsFrom(field.value, value);
    const last = { value, times: field?.last?.value === value ? field.last.times + 1 : 1 };
    const more =
      field && !shrinks && (said[value]! > (said[field.value] ?? 0) || last.times >= FILL_CHANGES_AFTER);
    const stands = !field || grows || more ? value : field.value;
    // The doubt is the value's own: what the last reading to say it thought of it.
    const doubt = stands === value ? !!reading.doubt?.includes(key) : field?.doubt;
    const cut = doubt && (stands === value ? !!reading.cut?.includes(key) : field?.cut);
    next[key] = { value: stands, said, last, ...(doubt && { doubt }), ...(cut && { cut }) };
  }
  return next;
}

/** The filled fields as a reading: none is unsure, and those in doubt say so. */
export function filledReading<Key extends string>(state: Filled<Key>): Reading<Key> {
  const values: Partial<Record<Key, string>> = {};
  const doubt: Key[] = [];
  const cut: Key[] = [];
  for (const [key, field] of Object.entries(state) as [
    Key,
    { value: string; doubt?: boolean; cut?: boolean },
  ][]) {
    values[key] = field.value;
    if (field.doubt) doubt.push(key);
    if (field.doubt && field.cut) cut.push(key);
  }
  return { values, unsure: [], ...(doubt.length && { doubt }), ...(cut.length && { cut }) };
}

/** The ticked fields, and those that can't be told. */
export function settledReading<Key extends string>(state: Settled<Key>): Reading<Key> {
  const values: Partial<Record<Key, string>> = {};
  const unsure: Key[] = [];
  for (const [key, field] of Object.entries(state) as [Key, Settling][])
    if (field.unsure) unsure.push(key);
    else if (field.value !== undefined) values[key] = field.value;
  return { values, unsure };
}
