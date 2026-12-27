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

/**
 * A number the edge of view cut at its end: "4" of "45", "6320-01" of "6320-018847". The longer one is the number,
 * though `growsFrom` takes no number for a part of another: this is for a field that is one number and no more.
 */
const beginsNumber = (whole: string, part: string) =>
  /^\d[\d-]*$/.test(part) &&
  /^\d[\d-]*(?:[.,]\d+)?$/.test(whole) &&
  whole.length > part.length &&
  whole.startsWith(part);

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
      /** The value is in doubt: by the last reading that said it, or by `rival`. */
      doubt?: boolean;
      /** And that doubt was of a cut row. */
      cut?: boolean;
      /** Readings in a row that said this value with no doubt. */
      clean?: number;
      /** It stood clean (`FILL_STANDS_AFTER` such readings): a worse look at it later takes nothing from it. */
      sure?: boolean;
      /** It took the place of a value that stood clean, which fewer readings have said than said that one. */
      rival?: boolean;
      /** The last reading that said it read it off the edge of view: a mark, which no rule here weighs. */
      edge?: boolean;
      /** The label says it over another value of its own (`Reading.beats`): only another such takes its place. */
      beats?: boolean;
      /** It stood clean, whole in view and with no rival: nothing seen later changes or doubts it (`fill`). */
      locked?: boolean;
    }
  >
>;

/** Readings in a row that change a field: each already weighs every row by how long it was seen. */
const FILL_CHANGES_AFTER = 3;
/** Readings in a row, with no doubt, after which a value has stood clean. */
const FILL_STANDS_AFTER = 3;

/** Whether another value has been said by as many readings as the one that stands. */
const rivalled = (said: Record<string, number>, stands: string) =>
  Object.entries(said).some(([other, n]) => other !== stands && n >= said[stands]!);

/**
 * Fill first: a field takes the first value read and is never emptied. It changes only to a reading that says
 * the same and more (a row seen whole after a part of it), to one that more readings have said, or to one that
 * three readings in a row have: a first misreading doesn't hold on for as long as it stood. A number that the one
 * standing begins is that number seen whole (`beginsNumber`), and its cut never takes its place again.
 *
 * A value that stood clean keeps that. A later reading that says it again in doubt (a worse or partial look at
 * the same rows) doesn't doubt it, and doubted readings of another value, three in a row or reading as more of
 * it, don't take its place until more readings have said them.
 * Only another value read clean does: three in a row take its place with a "?" (two values each read clean: a
 * second bottle in view, or a misreading that stood), until more readings have said the new one than said the
 * old.
 *
 * Once a value has stood clean three readings in a row, whole in view and unrivalled, it is locked: a longer look
 * fills what is empty and leaves it as it is, which is what makes looking longer safe (B-4040). It never gets a "?"
 * again, and no streak of another value takes its place. Clean readings still mend it, and it stays locked: its
 * own row seen whole after a part of it, and a value more readings have said than said it (on a real bottle a
 * misread date stood clean for 18 readings, and the right one for 42 after it).
 *
 * A value the label says over another of its own (`Reading.beats`) takes the other's place at once, locked or not, and
 * a reading of the other takes nothing from it, but asks about it until it has stood clean.
 *
 * `marks`: the fields that tell one record from another (a medicine's name, its strength, its number). They are never
 * locked: a lock would hide a second bottle's.
 */
export function fill<Key extends string>(
  state: Filled<Key>,
  reading: Reading<Key>,
  marks: readonly Key[] = [],
): Filled<Key> {
  const next = { ...state };
  for (const [key, value] of Object.entries(reading.values) as [Key, string][]) {
    const beats = !!reading.beats?.includes(key);
    const before = next[key];
    if (before?.beats && !beats && !same(value, before.value)) {
      next[key] = { ...before, ...(!before.sure && { doubt: true }) };
      continue;
    }
    // What stood before it was another value, not a misreading of this one: it starts anew.
    const field = beats && before && !before.beats && !same(value, before.value) ? undefined : before;
    const over = (beats || !!before?.beats) && { beats: true };
    // A value off the edge of view and in no other doubt weighs as one read clean: the edge is marked beside.
    const offEdge = !!reading.edge?.includes(key);
    const doubted = !offEdge && !!reading.doubt?.includes(key);
    const cutNow = !offEdge && !!reading.cut?.includes(key);
    const said = { ...field?.said, [value]: (field?.said[value] ?? 0) + 1 };
    // A doubted reading takes nothing from a value that stood clean, though it reads as more of it: on a real
    // bottle a worse look, taken for more, put a "?" on a prescriber read clean for seven seconds.
    const grows =
      field &&
      !(field.sure && doubted) &&
      !same(value, field.value) &&
      (growsFrom(value, field.value) || beginsNumber(value, field.value));
    const shrinks = field && (growsFrom(field.value, value) || beginsNumber(field.value, value));
    const last = { value, times: field?.last?.value === value ? field.last.times + 1 : 1 };
    const saidMore = !!field && said[value]! > (said[field.value] ?? 0);
    if (field?.locked) {
      const takes = !same(value, field.value) && !doubted && !offEdge && (grows || (saidMore && !shrinks));
      next[key] = { ...field, said, last, ...(takes && { value }), ...over };
      continue;
    }
    const inARow = last.times >= FILL_CHANGES_AFTER && !(field?.sure && doubted);
    // A guess (a shop no row calls a pharmacy) never takes the place of a value that stands with no doubt on it,
    // however often it is said: on a real bottle a warning's row misread did, once the pharmacy's row left view.
    const guessed = doubted && !!field && !field.doubt && !!reading.guessed?.includes(key);
    const more = field && !shrinks && !guessed && (saidMore || inARow);
    const stands = !field || grows || more ? value : field.value;
    if (field && stands === field.value) {
      // The value stands. Said again, its doubt is this reading's, unless it has stood clean.
      const says = value === stands;
      const clean = says ? (doubted ? 0 : (field.clean ?? 0) + 1) : (field.clean ?? 0);
      const sure = field.sure || clean >= FILL_STANDS_AFTER;
      const rival = !!field.rival && rivalled(said, stands);
      const doubt = rival || (sure ? false : says ? doubted : !!field.doubt);
      const cut = doubt && !rival && (says ? cutNow : !!field.cut);
      // A worse look at it (a doubt of its own) says nothing of the edge: the mark stays as it was.
      const edge = says && !doubted ? offEdge : !!field.edge;
      const locked =
        sure &&
        says &&
        last.times >= FILL_STANDS_AFTER &&
        !edge &&
        !doubt &&
        !marks.includes(key) &&
        !keptChanging(said, stands);
      next[key] = {
        value: stands,
        said,
        last,
        ...(doubt && { doubt }),
        ...(cut && { cut }),
        ...(clean && { clean }),
        ...(sure && { sure }),
        ...(rival && { rival }),
        ...(edge && { edge }),
        ...(locked && { locked }),
        ...over,
      };
      continue;
    }
    // A new value stands. Over one that stood clean, and not as more of it, it is one of two clean readings.
    // More of it (a row seen whole after a part) is taken as it is: marking that too cost a real bottle its
    // "enough" over a name that was right.
    const rival = !!field && (field.rival || (!!field.sure && !grows && !saidMore)) && rivalled(said, stands);
    const doubt = rival || doubted;
    const cut = doubted && cutNow;
    next[key] = {
      value: stands,
      said,
      last,
      ...(doubt && { doubt }),
      ...(cut && { cut }),
      ...(!doubted && { clean: 1 }),
      ...(rival && { rival }),
      ...(offEdge && { edge: true }),
      ...over,
    };
  }
  return next;
}

/** Readings that must have said another value, and the share of the standing value's readings, for it to rival it. */
export const RIVAL_READINGS = 3;
export const RIVAL_SHARE = 1;

/**
 * Whether the value kept changing while the camera was held: another value, no part of the standing one and not
 * grown into it, was said by enough readings to rival it. Holding on over a clean view clears it, as the standing
 * value's readings outgrow the other's.
 */
const keptChanging = (said: Record<string, number>, stands: string) =>
  Object.entries(said).some(
    ([other, times]) =>
      times >= RIVAL_READINGS &&
      times >= RIVAL_SHARE * (said[stands] ?? 0) &&
      !same(other, stands) &&
      !growsFrom(stands, other) &&
      !growsFrom(other, stands) &&
      !beginsNumber(stands, other) &&
      !beginsNumber(other, stands),
  );

/** The filled fields as a reading: none is unsure, and those in doubt say so, one read off the edge of view too. */
export function filledReading<Key extends string>(state: Filled<Key>): Reading<Key> {
  const values: Partial<Record<Key, string>> = {};
  const doubt: Key[] = [];
  const cut: Key[] = [];
  for (const [key, field] of Object.entries(state) as [Key, NonNullable<Filled[string]>][]) {
    values[key] = field.value;
    if (field.doubt || field.edge || (!field.locked && keptChanging(field.said, field.value)))
      doubt.push(key);
    if ((field.doubt && field.cut) || field.edge) cut.push(key);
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
