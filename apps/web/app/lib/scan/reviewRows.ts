import type { ScanRow } from "@caretook/data/domain";

// The rows of a scanned page as the review holds them: which start ticked, what
// an edit changes, which are saved. Pure: it knows no medication and no contact.

/** Whether the group has this entry: `here` as it is, `other` under the same name with something else said. */
export type Here = false | "here" | "other";

export type ReviewRow<Key extends string = string> = {
  id: number;
  values: Partial<Record<Key, string>>;
  /** Fields read but not settled, still to be typed. */
  unsure: readonly Key[];
  /** The printed lines it came from. */
  source: string;
  /** One record's printed row(s) by value (`ScanRow.from`). */
  from?: Partial<Record<Key, string>>;
  doubt: "stopped" | "unsure" | "page" | "past" | null;
  /** Its `unsure` doubt is all in the fields `unsure` names: it goes with the last of them. */
  byField?: boolean;
  here: Here;
  /** An earlier row on the page is the same entry. */
  twice: boolean;
  ticked: boolean;
  /** The person changed a value. */
  edited: boolean;
  /** The person took its tick off: no edit puts it back. */
  unticked?: boolean;
  /** The person opened it and said Done: their look at all of it. */
  checked?: boolean;
};

/** What a kind of row says of itself. */
export type ReviewRules<Key extends string> = {
  /** The field no row is saved without. */
  name: Key;
  isHere: (values: Partial<Record<Key, string>>) => Here;
  /** A doubt on this value that no look settles, only an answer (a number that may be two): Done leaves it. */
  holds?: (key: Key, values: Partial<Record<Key, string>>) => boolean;
  /** What two rows of one entry share; empty for a row that is nobody's twin. */
  same: (values: Partial<Record<Key, string>>) => string;
};

const named = <Key extends string>(row: Pick<ReviewRow<Key>, "values">, { name }: ReviewRules<Key>) =>
  !!row.values[name]?.trim();

/** Each row's twin mark: every one after the first of an entry. */
const twins = <Key extends string>(rows: readonly ReviewRow<Key>[], rules: ReviewRules<Key>) => {
  const seen = new Set<string>();
  return rows.map((row) => {
    const key = rules.same(row.values);
    const twice = key !== "" && seen.has(key);
    seen.add(key);
    return twice;
  });
};

/**
 * A row with nothing against it: named, nothing unsure or in doubt, not in the group and not a twin. The one
 * rule for a row that opens ticked and for one "Tick all" ticks.
 */
const clear = <Key extends string>(row: ReviewRow<Key>, rules: ReviewRules<Key>) =>
  named(row, rules) && !row.unsure.length && !row.doubt && !row.here && !row.twice;

/**
 * The rows as the review opens. One starts ticked only when it has its name, nothing in it is unsure or in
 * doubt, and it is neither in the group already nor a second time on the page.
 */
export function reviewRows<Key extends string>(
  found: readonly ScanRow<Key>[],
  rules: ReviewRules<Key>,
): ReviewRow<Key>[] {
  const rows = found.map(({ reading, source, doubt, byField, from }, id): ReviewRow<Key> => ({
    id,
    values: { ...reading.values },
    unsure: reading.unsure,
    source,
    ...(from && { from }),
    doubt: doubt ?? null,
    ...(byField && { byField }),
    here: rules.isHere(reading.values),
    twice: false,
    ticked: false,
    edited: false,
  }));
  const twice = twins(rows, rules);
  return rows.map((row, i) => {
    const marked = { ...row, twice: twice[i]! };
    return { ...marked, ticked: clear(marked, rules) };
  });
}

/**
 * Rows kept from an earlier look, weighed again: one the group has got since (another scan of the same thing)
 * says so and loses its tick; one it no longer has (an Undo) only stops saying so.
 */
export const weighAgain = <Key extends string>(
  kept: readonly ReviewRow<Key>[],
  rules: ReviewRules<Key>,
): ReviewRow<Key>[] =>
  kept.map((row) => {
    const here = rules.isHere(row.values);
    return here === row.here ? row : { ...row, here, ticked: row.ticked && !here };
  });

/** A row's doubts once one field's is answered: a doubt that was all in its named fields goes with the last. */
const answered = <Key extends string>(row: ReviewRow<Key>, key: Key) => {
  const unsure = row.unsure.filter((one) => one !== key);
  return { unsure, doubt: row.byField && row.doubt === "unsure" && !unsure.length ? null : row.doubt };
};

/**
 * The rows after the person says a value in doubt was read right: that field is settled as it stands. The row
 * is ticked when nothing is left against it, as after an edit.
 */
export function settleRow<Key extends string>(
  rows: readonly ReviewRow<Key>[],
  id: number,
  key: Key,
  rules: ReviewRules<Key>,
): ReviewRow<Key>[] {
  return rows.map((row) => {
    if (row.id !== id) return row;
    const now = { ...row, ...answered(row, key), edited: true };
    const settled = !now.unsure.length && !now.doubt && !now.here && !now.twice && named(now, rules);
    return { ...now, ticked: now.ticked || settled, ...(settled && { unticked: undefined }) };
  });
}

/**
 * The rows after one thing said for the whole page gives a field its value in the rows it is said for (the
 * page's day, for the rows `ids` names): each takes the value, loses that field's doubt, and is weighed again
 * as a row whose value was typed (in the group now? a twin now?). One with nothing left against it is ticked,
 * unless the person took its tick off; one that is in the group or a twin on that day loses its tick, and so
 * does a row it isn't said for that is now the twin of one it is (B-3683). Said
 * again with another value, the same rows take that. No row counts as edited: nobody looked at it.
 */
export function settleAll<Key extends string>(
  rows: readonly ReviewRow<Key>[],
  ids: ReadonlySet<number>,
  key: Key,
  value: string,
  rules: ReviewRules<Key>,
): ReviewRow<Key>[] {
  const said = rows.map((row) => {
    if (!ids.has(row.id)) return row;
    const values = { ...row.values, [key]: value };
    return { ...row, values, ...answered(row, key), here: rules.isHere(values) };
  });
  const twice = twins(said, rules);
  return said.map((row, i) => {
    // A row it isn't said for stays as it is, but for its twin mark, which is worked out afresh over every
    // row each time: a twin now loses its tick, and one that is a twin no more is weighed again as it opened
    // (the person's own untick stands).
    if (!ids.has(row.id)) {
      if (twice[i]! === row.twice) return row;
      const now = { ...row, twice: twice[i]! };
      return { ...now, ticked: !now.twice && !now.unticked && clear(now, rules) };
    }
    const now = { ...row, twice: twice[i]! };
    return {
      ...now,
      ticked: !now.unticked && (clear(now, rules) || (now.ticked && !now.here && !now.twice)),
    };
  });
}

/**
 * The rows after what was said for the whole page (`settleAll`) is taken back: the rows `ids` names lose that
 * field's value and wait for it again, unticked; everything else of them stays (a value the person typed, a
 * tick they took off). The others are weighed again for twins, as `settleAll` weighs them.
 */
export function takeBackAll<Key extends string>(
  rows: readonly ReviewRow<Key>[],
  ids: ReadonlySet<number>,
  key: Key,
  rules: ReviewRules<Key>,
): ReviewRow<Key>[] {
  const back = rows.map((row): ReviewRow<Key> => {
    if (!ids.has(row.id)) return row;
    const { [key]: _gone, ...values } = row.values;
    const kept = values as Partial<Record<Key, string>>;
    return {
      ...row,
      values: kept,
      unsure: row.unsure.includes(key) ? row.unsure : [...row.unsure, key],
      ...(!row.doubt && { doubt: "unsure" as const, byField: true }),
      here: rules.isHere(kept),
      ticked: false,
    };
  });
  const twice = twins(back, rules);
  return back.map((row, i) => {
    if (ids.has(row.id) || twice[i]! === row.twice) return { ...row, twice: twice[i]! };
    const now = { ...row, twice: twice[i]! };
    return { ...now, ticked: !now.twice && !now.unticked && clear(now, rules) };
  });
}

/**
 * The rows after a value is typed into one. What is typed wins and settles its field; `accept` gives it as it is
 * kept (cut to its limit), or nothing. The edited row is ticked when nothing stands against it any more (a name,
 * not in the group, no twin, not stopped): an edit is the person's look at it. What it makes unfit (no name now,
 * in the group now, a twin now) loses its tick, and a row the person unticked stays so.
 */
export function editRow<Key extends string>(
  rows: readonly ReviewRow<Key>[],
  id: number,
  key: Key,
  typed: string,
  rules: ReviewRules<Key>,
  accept: (key: Key, value: string) => string = (_, value) => value,
): ReviewRow<Key>[] {
  const value = accept(key, typed.trim()).trim();
  const edited = rows.map((row) => {
    if (row.id !== id) return row;
    const values = { ...row.values };
    if (value) values[key] = value;
    else delete values[key];
    return { ...row, values, ...answered(row, key), edited: true };
  });
  const twice = twins(edited, rules);
  return edited.map((row, i) => {
    const here = row.id === id ? rules.isHere(row.values) : row.here;
    const worse = (here && !row.here) || (twice[i]! && !row.twice);
    // The row just set right is ticked, where nothing is left against it: its name is there now, or the field
    // in doubt has been typed. A row the page itself leaves in doubt (or calls stopped) ticks for nobody: an
    // edit to one field says nothing of the others.
    const settled = row.id === id && !row.unticked && !row.unsure.length && !row.doubt && !here && !twice[i];
    return { ...row, here, twice: twice[i]!, ticked: (row.ticked || settled) && named(row, rules) && !worse };
  });
}

/**
 * The rows after the person closes one with Done: their look at all of it, beside the page's line. What was
 * doubted in its reading (a "?", lines in doubt) is settled, it says it was checked, and it is ticked when it has
 * its name and is neither in the group already nor a twin. What the page itself says of it stays: stopped, or
 * from a list of past results.
 */
export function doneRow<Key extends string>(
  rows: readonly ReviewRow<Key>[],
  id: number,
  rules: ReviewRules<Key>,
): ReviewRow<Key>[] {
  return rows.map((row) => {
    if (row.id !== id) return row;
    // A doubt only an answer settles outlives the look: the row waits for it, unticked.
    const unsure = row.unsure.filter((key) => rules.holds?.(key, row.values));
    const fit = named(row, rules) && !row.here && !row.twice && !unsure.length;
    return {
      ...row,
      unsure,
      doubt: row.doubt === "unsure" ? (unsure.length ? "unsure" : null) : row.doubt,
      ...(unsure.length > 0 && { byField: true }),
      checked: true,
      edited: true,
      ticked: fit || (row.ticked && named(row, rules) && !unsure.length),
      ...(fit && { unticked: undefined }),
    };
  });
}

/**
 * Whether a row is still a question nobody answered: a value or its lines in doubt, or no name; unticked, and
 * not in the group or twice on the page. One the page lists as a past result, or one the person unticked, is
 * nobody's question.
 */
export const asksLook = <Key extends string>(row: ReviewRow<Key>, rules: ReviewRules<Key>) =>
  !row.ticked &&
  !row.unticked &&
  !row.here &&
  !row.twice &&
  (!named(row, rules) || row.unsure.length > 0 || row.doubt === "unsure");

/** The rows with one's tick turned. A row without its name can't be ticked. */
export const tickRow = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  id: number,
  rules: ReviewRules<Key>,
): ReviewRow<Key>[] =>
  rows.map((row) =>
    row.id === id ? { ...row, ticked: !row.ticked && named(row, rules), unticked: row.ticked } : row,
  );

export const canTick = named;

/** "Tick all" is there from this many rows to tick: with fewer, the taps are fewer than the reading. */
export const TICK_ALL_FROM = 5;

/**
 * What "Tick all" would do for these rows (a page's, or one heading's): the `ids` of the rows it ticks (every
 * clear one not ticked yet), and `look`, how many unticked rows it leaves for the person's own look. Null where
 * it would tick fewer than `from`: too few to be worth a button.
 */
export function tickAllOf<Key extends string>(
  rows: readonly ReviewRow<Key>[],
  rules: ReviewRules<Key>,
  from = TICK_ALL_FROM,
): { ids: number[]; look: number } | null {
  const open = rows.filter((row) => !row.ticked);
  const ids = open.filter((row) => clear(row, rules)).map((row) => row.id);
  return ids.length < from ? null : { ids, look: open.length - ids.length };
}

/**
 * A row with nothing against it but the doubt of one field that is asked over its heading, never in the row (its
 * day's): named, that field alone in doubt, neither in the group nor a twin.
 */
export const clearBut = <Key extends string>(row: ReviewRow<Key>, key: Key, rules: ReviewRules<Key>) =>
  named(row, rules) &&
  row.unsure.length > 0 &&
  row.unsure.every((one) => one === key) &&
  row.doubt === "unsure" &&
  !!row.byField &&
  !row.here &&
  !row.twice;

/** A heading's "Tick all" is there from this many rows to tick: one row is ticked by its own tick. */
export const TICK_HEADING_FROM = 2;

/**
 * What "Tick all" does under a heading whose own value is in doubt (a date that may be another report's): as
 * `tickAllOf`, taking the rows with nothing against them but that (`clearBut`). The tap is the person's yes to
 * the heading.
 */
export function tickAllBut<Key extends string>(
  rows: readonly ReviewRow<Key>[],
  key: Key,
  rules: ReviewRules<Key>,
  from = TICK_HEADING_FROM,
): { ids: number[]; look: number } | null {
  const open = rows.filter((row) => !row.ticked);
  const ids = open.filter((row) => clearBut(row, key, rules) || clear(row, rules)).map((row) => row.id);
  return ids.length < from ? null : { ids, look: open.length - ids.length };
}

/**
 * These rows ticked (even one the person unticked), or with `on` false unticked again, as by the person's own
 * hand: no edit ticks them back. No other row changes.
 */
export const tickRows = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  ids: readonly number[],
  on: boolean,
): ReviewRow<Key>[] =>
  rows.map((row) => (ids.includes(row.id) ? { ...row, ticked: on, unticked: on ? undefined : true } : row));

/**
 * Whether something of a row's own stands against it: no name, a value in doubt, lines in doubt, stopped, a
 * twin, or in the group already. A row unticked with none of these is unticked for its page's reason (a list
 * of past results), or by the person.
 */
export const hasOwnDoubt = <Key extends string>(row: ReviewRow<Key>, rules: ReviewRules<Key>) =>
  !named(row, rules) ||
  row.unsure.length > 0 ||
  row.doubt === "unsure" ||
  row.doubt === "stopped" ||
  row.twice ||
  !!row.here;

/**
 * The rows in the order they are looked at, fixed as the review opens so that nothing moves under a thumb:
 * those that open ticked ("does this look right?"), then those that open unticked ("what is wrong here?"),
 * first the ones with no doubt of their own, then the ones with one. Each in the page's order.
 */
export function lookOrder<Key extends string>(
  opened: readonly ReviewRow<Key>[],
  rules: ReviewRules<Key>,
): { ticked: number[]; plain: number[]; doubted: number[] } {
  const ids = (keep: (row: ReviewRow<Key>) => boolean) => opened.filter(keep).map((row) => row.id);
  return {
    ticked: ids((row) => row.ticked),
    plain: ids((row) => !row.ticked && !hasOwnDoubt(row, rules)),
    doubted: ids((row) => !row.ticked && hasOwnDoubt(row, rules)),
  };
}

/** The rows to save. */
export const tickedRows = <Key extends string>(rows: readonly ReviewRow<Key>[]) =>
  rows.filter((row) => row.ticked);

/** Whether the person did anything a Cancel would lose. */
export const isTouched = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  opened: readonly ReviewRow<Key>[],
) => rows.some((row, i) => row.edited || row.ticked !== opened[i]?.ticked);
