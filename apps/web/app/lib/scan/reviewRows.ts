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
  /** Which of the scan's photos it was read from (`ScanRow.photo`). */
  photo?: number;
  /** One record's printed row(s) by value (`ScanRow.from`). */
  from?: Partial<Record<Key, string>>;
  doubt: "stopped" | "unsure" | "page" | "past" | "missed" | "choice" | null;
  /** Its `unsure` doubt is all in the fields `unsure` names: it goes with the last of them. */
  byField?: boolean;
  /** Its page is held too, beside a doubt of its own (`ScanRow.why`): answering its own doubt frees it of that only. */
  under?: true;
  /** Its line is no plain current order (`ScanRow.told`): it changes no entry the group has. */
  told?: true;
  here: Here;
  /** An earlier row on the page is the same entry. */
  twice: boolean;
  ticked: boolean;
  /** Its tick is the person's own (their tick, Tick all, Done), not one the app gave for what was answered. */
  own?: true;
  /** The person said its `ReviewRules.apart` value is right, or typed it: only then is that value saved. */
  said?: true;
  /** The person changed a value, answered a question of this row's own or looked at it: a tick that earned stands. */
  edited: boolean;
  /** The values the person changed or cleared themselves. */
  byHand?: readonly Key[];
  /** The values read in doubt that an answer settled since. */
  settled?: readonly Key[];
  /** The person took its tick off: no edit puts it back. */
  unticked?: boolean;
  /**
   * The person ticked it over what stands against it (stopped, past, in the group, a twin), and a later page then
   * took that tick off: it is asked about all the same, and their look at it gives the tick back.
   */
  again?: true;
  /**
   * The app's tick on it went with its page's value, taken back (`takeBackAll`), or to an earlier row still wanted
   * that became the same entry: the value said again, or that row another entry again, gives it back.
   */
  waits?: true;
  /** The person said to leave it out: nothing but their own act on this row ticks it again. */
  left?: true;
  /** The person opened it and said Done: their look at all of it. */
  checked?: boolean;
  /**
   * What its tick means where the group has the entry: `update` changes the one it has, `new` adds a second.
   * Only the person's own tap sets it; with none, a ticked row is added.
   */
  as?: "update" | "new";
  /** One record's: the values it opened in doubt, asked about where its kind has a question for them. */
  asked?: readonly Key[];
  /** A card's: what it was read with in doubt, or lacked. Its questions are counted by these. */
  doubted?: readonly Key[];
  /** One record's, as a look at it left them: the values answered, the newest first. */
  order?: readonly Key[];
  /** A page's row, as a look at it left it: what was typed for a value still asked about and not taken yet. */
  typed?: Partial<Record<Key, string>>;
  /** By a value an answer gave: the record that answer named, by its id, or "" as a new one. */
  picked?: Partial<Record<Key, string>>;
  /** Those of `picked` the app found by itself, till the person answers. */
  matched?: readonly Key[];
  /** Ticked as an update: what the update said it would change as the person ticked it (`settleUpdates`). */
  seen?: string;
};

/** A row's values that stand: one still in doubt is nobody's yet, so nothing is judged or offered by it. */
export const standingValues = <Key extends string>({
  values,
  unsure,
}: Pick<ReviewRow<Key>, "values" | "unsure">) =>
  Object.fromEntries(Object.entries(values).filter(([key]) => !unsure.includes(key as Key))) as Partial<
    Record<Key, string>
  >;

/** What a kind of row says of itself. */
export type ReviewRules<Key extends string> = {
  /** The field no row is saved without. */
  name: Key;
  /**
   * `page`: every row as it stands with this one, for a kind whose answer hangs on the others (a report's dates).
   * Always given: a row weighed without it can be "already here" by mistake, and is then left out unasked.
   * `doubt`: the row's own, for a kind where what the page says of it (stopped) tells which entry it is.
   */
  isHere: (
    values: Partial<Record<Key, string>>,
    page: readonly Pick<ReviewRow<Key>, "values" | "unsure">[],
    doubt?: ReviewRow<Key>["doubt"],
  ) => Here;
  /** A doubt on this value that no look settles, only an answer (a number that may be two): Done leaves it. */
  holds?: (key: Key, values: Partial<Record<Key, string>>) => boolean;
  /** Whether a row lacks what its tick would save it with (a visit its day): Done closes it unticked. */
  lacks?: (values: Partial<Record<Key, string>>) => boolean;
  /**
   * What an edit of one value says of the row's others, for a kind where it says something: the values as they
   * stand then, and those now in doubt (the typed one may be among them), which take the row's tick off.
   */
  edited?: (
    values: Partial<Record<Key, string>>,
    key: Key,
  ) => {
    values: Partial<Record<Key, string>>;
    unsure: readonly Key[];
    /** Doubts of the row's other values that this edit answers. */
    settles?: readonly Key[];
  };
  /** The values once this one is said for several rows at once, or taken back: what follows from it in the others. */
  follows?: (values: Partial<Record<Key, string>>, key: Key) => Partial<Record<Key, string>>;
  /**
   * A value the row's tick doesn't stand for (a medicine's directions): in doubt or not it holds no tick, and it
   * is saved only once the person said it is right (`ReviewRow.said`).
   */
  apart?: Key;
  /** What two rows of one entry share; empty for a row that is nobody's twin. */
  same: (values: Partial<Record<Key, string>>) => string;
};

const named = <Key extends string>(row: Pick<ReviewRow<Key>, "values">, { name }: ReviewRules<Key>) =>
  !!row.values[name]?.trim();

/** A row's values in doubt that its tick waits for: all but the one it doesn't stand for (`ReviewRules.apart`). */
export const doubtsOf = <Key extends string>(
  { unsure }: Pick<ReviewRow<Key>, "unsure">,
  { apart }: ReviewRules<Key>,
) => (apart ? unsure.filter((key) => key !== apart) : unsure);

/** The values a row asks for, of those in doubt: a name not there is asked for too, first, with nothing in doubt. */
export const askedOf = <Key extends string>(
  row: Pick<ReviewRow<Key>, "values" | "unsure">,
  rules: ReviewRules<Key>,
  unsure = row.unsure,
): readonly Key[] => (named(row, rules) ? unsure : [...new Set([rules.name, ...unsure])]);

/** Whether a row has a value its tick doesn't stand for that nobody said is right yet. */
export const apartOpen = <Key extends string>(row: ReviewRow<Key>, { apart }: ReviewRules<Key>) =>
  !!apart && !row.said && !!row.values[apart]?.trim();

/** Each row's twin mark: every one after the first of an entry. */
export const twins = <Key extends string>(rows: readonly ReviewRow<Key>[], rules: ReviewRules<Key>) => {
  const seen = new Set<string>();
  return rows.map((row) => {
    const key = rules.same(row.values);
    const twice = key !== "" && seen.has(key);
    seen.add(key);
    return twice;
  });
};

/** Each row that is the twin of one before it the person didn't turn down: a twin of none but those is saved by no other. */
export const secondsOf = <Key extends string>(rows: readonly ReviewRow<Key>[], rules: ReviewRules<Key>) => {
  const wanted = new Set<string>();
  return rows.map((row) => {
    const key = rules.same(row.values);
    const isSecond = key !== "" && wanted.has(key);
    if (row.ticked || !(row.unticked || row.left)) wanted.add(key);
    return isSecond;
  });
};

/**
 * One reason a row is not the app's to tick, named for the act that answers it: its `name` typed; a `value`
 * typed or taken as read; its `lines` looked at (Done); its `page`'s aside waved off. Nothing answers
 * `left` (left out by the person), `stopped`, `past`, `here`, `twice`, `missed` (a line offered as a row) or `choice` (read clearly, theirs to take) but the person's own tick, or an edit
 * that makes the row another entry.
 */
export type Hold<Key extends string = string> =
  | "name"
  | `value:${Key}`
  | "lines"
  | "page"
  | "stopped"
  | "past"
  | "here"
  | "twice"
  | "missed"
  | "choice"
  | "left";

/** Every reason that still holds a row, as the row itself says them. The one place they are read. */
export const holdsOf = <Key extends string>(row: ReviewRow<Key>, rules: ReviewRules<Key>): Hold<Key>[] => [
  ...(named(row, rules) ? [] : (["name"] as const)),
  ...doubtsOf(row, rules).map((key) => `value:${key}` as const),
  // A doubt all in the row's named values is those values': it goes with the last of them.
  ...(row.again || (row.doubt === "unsure" && !(row.byField && row.unsure.length))
    ? (["lines"] as const)
    : []),
  ...(row.doubt && row.doubt !== "unsure" ? [row.doubt] : []),
  ...(row.under && row.doubt !== "page" ? (["page"] as const) : []),
  ...(row.here ? (["here"] as const) : []),
  ...(row.twice ? (["twice"] as const) : []),
  ...(row.left ? (["left"] as const) : []),
];

/**
 * A row with nothing against it: no reason left that holds it. The one rule for a row that opens ticked, for
 * one an answer ticks, and for one "Tick all" ticks.
 */
export const clear = <Key extends string>(row: ReviewRow<Key>, rules: ReviewRules<Key>) =>
  !holdsOf(row, rules).length;

/**
 * Whether a ticked row (`was`) keeps its tick as it is weighed again (`now`): not where it is newly in the group, or
 * the twin of a row still wanted (`isSecond`). One ticked over what the group has keeps it while that stays the same:
 * as the entry itself now, or only its namesake, it is another question than the one that tick answered.
 */
export const keepsTick = <Key extends string>(
  was: Pick<ReviewRow<Key>, "here">,
  now: Pick<ReviewRow<Key>, "ticked" | "here">,
  isSecond: boolean,
) => now.ticked && !(now.here && now.here !== was.here) && !isSecond;

/** A row as an act leaves it: a tick the app took away was nobody's own any more. */
export const settledAs = <Key extends string>(row: ReviewRow<Key>): ReviewRow<Key> =>
  row.ticked || !row.own ? row : { ...row, own: undefined };

/** Whether the app's own tick on a row goes to an earlier one now wanted as the same entry; the person's own stays. */
const losesTo = <Key extends string>(was: ReviewRow<Key>, isSecond: boolean) =>
  isSecond && was.ticked && !was.own;

/**
 * A row a value wasn't said for, as it is weighed again beside those it was said for, or taken back from (`was`,
 * before): as it stood, but where its twin mark or what the group has changed. The app's own tick, lost to an
 * earlier row now wanted as the same entry (`isSecond`), waits for that row to be another again. `isTwin`: whether
 * its twin mark holds it from a tick it hasn't got.
 */
export const besideAs = <Key extends string>(
  was: ReviewRow<Key>,
  now: ReviewRow<Key>,
  { isSecond, isTwin }: { isSecond: boolean; isTwin: boolean },
  rules: ReviewRules<Key>,
): ReviewRow<Key> => {
  const isLost = losesTo(was, isSecond);
  const isBack = !isSecond && !was.ticked && !!was.waits;
  if (now.twice === was.twice && now.here === was.here && !isLost && !isBack) return was;
  const isClear = clear({ ...now, twice: isTwin && !isBack }, rules);
  const ticked = !now.unticked && (isClear || keepsTick(was, now, isSecond));
  const { waits, ...row } = { ...now, ticked };
  return settledAs(!ticked && (waits || isLost) ? { ...row, waits: true } : row);
};

/**
 * The rows as the review opens. One starts ticked only when it has its name, nothing in it is unsure or in
 * doubt, and it is neither in the group already nor a second time on the page.
 */
export function reviewRows<Key extends string>(
  found: readonly ScanRow<Key>[],
  rules: ReviewRules<Key>,
): ReviewRow<Key>[] {
  const page = found.map(({ reading }) => reading);
  const rows = found.map(
    ({ reading, source, doubt, byField, why, from, told, photo, picked }, id): ReviewRow<Key> => ({
      id,
      values: { ...reading.values },
      unsure: reading.unsure,
      source,
      ...(from && { from }),
      ...(photo !== undefined && { photo }),
      ...(picked && { picked, matched: Object.keys(picked) as Key[] }),
      doubt: doubt ?? null,
      ...(byField && { byField }),
      ...(told && { told }),
      ...(why && doubt && doubt !== "page" && { under: true as const }),
      here: rules.isHere(reading.values, page, doubt),
      twice: false,
      ticked: false,
      edited: false,
    }),
  );
  const twice = twins(rows, rules);
  return rows.map((row, i) => {
    const marked = { ...row, twice: twice[i]! };
    return { ...marked, ticked: clear(marked, rules) };
  });
}

/**
 * The rows as `found` gives them, but those that stood (`stood`) as they stand, each twin mark worked out over all of
 * them: a value read on a later page can make two rows one entry. A row that stood keeps its tick unless it is a
 * twin now; one that is a twin no more is weighed again (the person's own untick stands). A twin of none but rows the
 * person turned down keeps its tick, or the entry would be saved by neither. `before`: how many rows there were
 * before these pages, for one that opens anew as it now reads.
 */
export function rowsOver<Key extends string>(
  found: readonly ScanRow<Key>[],
  stood: readonly ReviewRow<Key>[],
  rules: ReviewRules<Key>,
  before = 0,
): ReviewRow<Key>[] {
  const byId = new Map(stood.map((row) => [row.id, row]));
  const all = reviewRows(found, rules).map((row) => byId.get(row.id) ?? row);
  const twice = twins(all, rules);
  const second = secondsOf(all, rules);
  return all.map((row, at) => {
    const marked = { ...row, twice: twice[at]! };
    const weighed = { ...marked, twice: second[at]! };
    if (!byId.has(row.id)) return { ...marked, ticked: clear(row.id < before ? weighed : marked, rules) };
    if (marked.twice === row.twice) return row;
    if (second[at]) return settledAs({ ...marked, ticked: false, again: undefined });
    return settledAs({
      ...marked,
      ticked: row.ticked || (!marked.twice && !row.unticked && clear(marked, rules)),
    });
  });
}

/**
 * Rows kept from an earlier look, weighed again: one the group has got since (another scan of the same thing)
 * says so and loses its tick; one it no longer has (an Undo) only stops saying so. One that now reads as exactly
 * what the group has is not asked about, even one ticked as new over another entry, or stopped: there is nothing
 * to add.
 */
export const weighAgain = <Key extends string>(
  kept: readonly ReviewRow<Key>[],
  rules: ReviewRules<Key>,
): ReviewRow<Key>[] =>
  kept.map((row) => {
    const here = rules.isHere(row.values, kept, row.doubt);
    if (here === row.here) return row;
    // A tick it takes away is the person's own no more: one given later is the app's.
    // One ticked over its marks is still asked about, but where it now reads as what the group has.
    return {
      ...row,
      here,
      ticked: row.ticked && !here,
      ...(here && { own: undefined }),
      ...(here === "here" && { again: undefined }),
    };
  });

/** A row's doubts once one field's is answered: a doubt that was all in its named fields goes with the last. */
const answered = <Key extends string>(row: ReviewRow<Key>, key: Key) => {
  const unsure = row.unsure.filter((one) => one !== key);
  return {
    unsure,
    doubt: row.byField && row.doubt === "unsure" && !unsure.length ? null : row.doubt,
    ...(unsure.length < row.unsure.length && { settled: [...new Set([...(row.settled ?? []), key])] }),
  };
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
    const settled = clear(now, rules);
    return { ...now, ticked: now.ticked || settled, ...(settled && { unticked: undefined }) };
  });
}

/**
 * The rows after the person says the value their ticks don't stand for (`ReviewRules.apart`) is right in these, or
 * (`right` false) takes that back. No tick changes by it.
 */
export const sayRight = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  ids: readonly number[],
  rules: ReviewRules<Key>,
  right = true,
): ReviewRow<Key>[] =>
  rows.map((row) => {
    const { apart } = rules;
    if (!apart || !ids.includes(row.id) || !row.values[apart]) return row;
    if (!right) return { ...row, said: undefined };
    return { ...row, ...answered(row, apart), said: true as const, edited: true };
  });

/**
 * The rows after one thing said for the whole page gives a field its value in the rows it is said for (the
 * page's day, for the rows `ids` names): each takes the value, loses that field's doubt, and is weighed again
 * as a row whose value was typed (in the group now? a twin now?). One with nothing left against it is ticked,
 * unless the person took its tick off; one that is in the group or a twin on that day loses its tick, and so
 * does a row it isn't said for that is now the twin of one it is (B-3683), or in the group by what the page
 * now is. A twin of none but rows the person turned down keeps its tick, or gets one as it becomes that twin, as
 * in `rowsOver`; `before`: how many rows there were before these pages, for those a later page gave. Said
 * again with another value, the same rows take that. No row counts as edited: nobody looked at it.
 */
export function settleAll<Key extends string>(
  rows: readonly ReviewRow<Key>[],
  ids: ReadonlySet<number>,
  key: Key,
  value: string,
  rules: ReviewRules<Key>,
  before = Infinity,
): ReviewRow<Key>[] {
  const said = rows.map((row) => {
    if (!ids.has(row.id)) return row;
    const own = { ...row.values, [key]: value };
    return { ...row, values: rules.follows?.(own, key) ?? own, ...answered(row, key) };
  });
  const twice = twins(said, rules);
  const second = secondsOf(said, rules);
  return said.map((row, i) => {
    // A row it isn't said for stays as it is, but for its twin mark and whether it is in the group, which are
    // worked out afresh over every row each time: one that is either now loses its tick, and one that is no
    // more is weighed again as it opened (the person's own untick stands).
    const now = { ...row, twice: twice[i]!, here: rules.isHere(row.values, said, row.doubt) };
    // A twin already, unticked, or one new on a later page is ticked by nothing said for the page.
    const isTwin = second[i]! || (now.twice && !row.ticked && !row.waits && (row.twice || row.id >= before));
    if (!ids.has(row.id)) return besideAs(row, now, { isSecond: second[i]!, isTwin }, rules);
    // A row it is said for is weighed as if that value were typed: the person's own tick on a second goes too.
    const isClear = clear({ ...now, twice: isTwin }, rules);
    const ticked = !now.unticked && (isClear || (now.ticked && !now.here && !isTwin));
    const { waits, ...one } = { ...now, ticked };
    // A tick it would have now, but for that earlier row, waits for it as one it had.
    const isHeld = !now.unticked && !row.twice && row.id < before && clear({ ...now, twice: false }, rules);
    const isWaiting = second[i]! && (waits || losesTo(row, true) || isHeld);
    return settledAs(isWaiting ? { ...one, waits: true } : one);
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
    // What the person typed is their own word, whatever the printed line was.
    const { told: _, ...own } = row;
    const after = rules.edited?.(values, key);
    const settled = [key, ...(after?.settles ?? [])].reduce(
      (one, each) => ({ ...one, ...answered(one, each) }),
      row,
    );
    const { unsure, doubt } = settled;
    const now: ReviewRow<Key> = { ...own, values, unsure, doubt, edited: true };
    if (settled.settled) now.settled = settled.settled;
    if (value !== (row.values[key] ?? "")) now.byHand = [...new Set([...(row.byHand ?? []), key])];
    // A name typed over the record it was matched with, or picked for, is that record's no more.
    if (row.picked && key in row.picked) {
      const { [key]: _was, ...others } = row.picked;
      now.picked = others as NonNullable<typeof row.picked>;
    }
    if (row.matched) now.matched = row.matched.filter((each) => each !== key);
    // Typed, the value the tick doesn't stand for is the person's word, unless what follows from it is in doubt.
    if (key === rules.apart) now.said = value && !after?.unsure.includes(key) ? true : undefined;
    if (!after?.unsure.length) return after ? { ...now, values: after.values } : now;
    const next = { ...now, values: after.values, unsure: [...new Set([...now.unsure, ...after.unsure])] };
    if (!doubtsOf({ unsure: after.unsure }, rules).length) return next;
    return { ...next, ...(!now.doubt && { doubt: "unsure" as const, byField: true }), ticked: false };
  });
  const twice = twins(edited, rules);
  return edited.map((row, i) => {
    const here = row.id === id ? rules.isHere(row.values, edited, row.doubt) : row.here;
    const worse = (here && !row.here) || (twice[i]! && !row.twice);
    // The row just set right is ticked, where nothing is left against it: its name is there now, or the field
    // in doubt has been typed. A row the page itself leaves in doubt (or calls stopped) ticks for nobody: an
    // edit to one field says nothing of the others.
    const settled = row.id === id && !row.unticked && clear({ ...row, here, twice: twice[i]! }, rules);
    return settledAs({
      ...row,
      here,
      twice: twice[i]!,
      ticked: (row.ticked || settled) && named(row, rules) && !worse,
    });
  });
}

/**
 * The rows after the person closes one with Done: their look at all of it, beside the page's line. What was
 * doubted in its reading (a "?", lines in doubt) is settled, it says it was checked, and it is ticked when it has
 * its name and is neither in the group already nor a twin, unless it was ticked over that before (`again`). What the page itself says of it stays: stopped, or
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
    // Nor does a look at the row say the value its tick doesn't stand for is right: that is asked by itself.
    const unsure = row.unsure.filter((key) => key === rules.apart || rules.holds?.(key, row.values));
    const holding = doubtsOf({ unsure }, rules).length > 0;
    const lacks = !!rules.lacks?.(row.values);
    const fit = !lacks && named(row, rules) && (!!row.again || (!row.here && !row.twice)) && !holding;
    return {
      ...row,
      left: undefined,
      unsure,
      doubt: row.doubt === "unsure" ? (holding ? "unsure" : null) : row.doubt,
      ...(holding ? { byField: true } : { again: undefined }),
      checked: true,
      edited: true,
      ticked: fit || (row.ticked && named(row, rules) && !holding && !lacks),
      ...(fit && { unticked: undefined, own: true as const }),
    };
  });
}

/**
 * Whether a row is still a question nobody answered: a value or its lines in doubt, or no name; unticked, and
 * not in the group or twice on the page. One the page lists as a past result, or one the person unticked, is
 * nobody's question. One they had ticked over any of these is (`again`).
 */
export const asksLook = <Key extends string>(row: ReviewRow<Key>, rules: ReviewRules<Key>) =>
  !row.ticked &&
  !row.unticked &&
  (!!row.again ||
    (row.doubt !== "past" &&
      !row.here &&
      !row.twice &&
      (!named(row, rules) ||
        doubtsOf(row, rules).length > 0 ||
        (row.doubt === "unsure" && holdsOf(row, rules).includes("lines")))));

/** The rows with one's tick turned. A row without its name can't be ticked. */
export const tickRow = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  id: number,
  rules: ReviewRules<Key>,
): ReviewRow<Key>[] =>
  rows.map((row) =>
    row.id === id
      ? {
          ...row,
          ticked: !row.ticked && named(row, rules),
          unticked: row.ticked,
          left: undefined,
          own: !row.ticked && named(row, rules) ? (true as const) : undefined,
        }
      : row,
  );

/** The rows with one left out by the person, its questions with it, or (`out` false) asked about again. */
export const leaveRow = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  id: number,
  out: boolean,
): ReviewRow<Key>[] =>
  rows.map((row) =>
    row.id === id
      ? {
          ...row,
          left: out || undefined,
          ticked: false,
          unticked: out || undefined,
          own: undefined,
          edited: true,
        }
      : row,
  );

export const canTick = named;

/**
 * What keeps a row from being ticked as an update, to be looked at first: its name or the first of the values
 * that say which entry it is or that it would write (`writes`) that is still in doubt; the first of `needs`
 * (a value the entry has and the row lacks) until the person has looked at the row (Done); its `lines` where
 * they are; or its `page`'s doubt until that look. Null when nothing does.
 */
export const updateHeldBy = <Key extends string>(
  row: ReviewRow<Key>,
  rules: ReviewRules<Key>,
  writes: readonly Key[],
  needs: readonly Key[] = [],
): Key | "lines" | "page" | null => {
  const holds = holdsOf(row, rules);
  const value = [rules.name, ...writes].find((key) => holds.includes(`value:${key}`));
  if (value) return value;
  const unread = row.checked ? undefined : needs.find((key) => !row.values[key]?.trim());
  if (unread) return unread;
  if (holds.includes("lines")) return "lines";
  return holds.includes("page") && !row.checked ? "page" : null;
};

/**
 * The rows with one's tick turned as an update of the entry the group has: the person's own tick, given on
 * what the update says it would change then (`seen`). It isn't ticked while something holds it
 * (`updateHeldBy`): then it only stands as an update again, unticked. Ticked as an update already, the tick
 * comes off.
 */
export const tickUpdate = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  id: number,
  rules: ReviewRules<Key>,
  writes: readonly Key[],
  seen: string,
  needs: readonly Key[] = [],
): ReviewRow<Key>[] =>
  rows.map((row) => {
    if (row.id !== id) return row;
    const { as: _as, own: _own, seen: _seen, ...rest } = row;
    const off = row.ticked && row.as === "update";
    if (off || !named(row, rules) || updateHeldBy(row, rules, writes, needs) !== null)
      return { ...rest, ticked: false, ...(off && { unticked: true }) };
    return {
      ...rest,
      ticked: true,
      unticked: false,
      left: undefined,
      own: true as const,
      as: "update" as const,
      seen,
    };
  });

/**
 * The rows with one ticked as a new entry beside the one the group has (`beside`: which entry that is, kept as
 * `seen`): the person's own tick, as `tickRow`'s. The choice is for that entry, never another (`settleUpdates`).
 */
export const tickNew = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  id: number,
  rules: ReviewRules<Key>,
  beside: string,
): ReviewRow<Key>[] =>
  rows.map((row) => {
    if (row.id !== id || !named(row, rules)) return row;
    const { seen: _seen, ...rest } = row;
    return {
      ...rest,
      ticked: true,
      unticked: false,
      left: undefined,
      own: true as const,
      as: "new" as const,
      seen: beside,
    };
  });

/** The rows with one standing as an update again, unticked: the person ticks it once its lines are in view. */
export const standUpdate = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  id: number,
): ReviewRow<Key>[] =>
  rows.map((row) => {
    if (row.id !== id) return row;
    const { as: _as, own: _own, seen: _seen, ...rest } = row;
    return { ...rest, ticked: false };
  });

/**
 * The rows after any change, and rows kept from an earlier look. `said` is what a row would change in the entry
 * the group has, as shown: null where it is no update of one, the empty text where it says nothing new. A
 * ticked row loses its tick unless that is exactly what its tick was given on (`seen`; none for a row ticked to
 * be added): one ticked as an update that says something else now, and one ticked to be added that has become
 * an update. So an update writes only what was seen and then ticked, and no edit turns one tick into the
 * other. Nor does an update keep its tick once something holds it again (`held`: a page's doubt brought back by
 * an Undo). A row taken as a new entry stays so only beside the entry it was taken beside (`beside`: which
 * entry a row would update, null for none): renamed to another the group has, that choice was never made.
 */
export const settleUpdates = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  said: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => string | null,
  held: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => boolean = () => false,
  beside: (row: ReviewRow<Key>, rows: readonly ReviewRow<Key>[]) => string | null = () => null,
): ReviewRow<Key>[] => {
  const stale = (row: ReviewRow<Key>) =>
    row.as === "new"
      ? beside(row, rows) !== (row.seen ?? null)
      : (row.ticked || row.as === "update") &&
        (said(row, rows) !== (row.seen ?? null) || (row.as === "update" && held(row, rows)));
  if (!rows.some(stale)) return rows as ReviewRow<Key>[];
  return rows.map((row) => {
    if (!stale(row)) return row;
    const { as: _as, own: _own, seen: _seen, ...rest } = row;
    return { ...rest, ticked: false };
  });
};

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
 * These rows ticked (even one the person unticked), or with `on` false unticked again, as by the person's own
 * hand: no edit ticks them back. No other row changes.
 */
export const tickRows = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  ids: readonly number[],
  on: boolean,
): ReviewRow<Key>[] =>
  rows.map((row) =>
    ids.includes(row.id)
      ? { ...row, ticked: on, unticked: on ? undefined : true, own: on ? (true as const) : undefined }
      : row,
  );

/**
 * Whether something of a row's own stands against it: no name, a value in doubt, lines in doubt, stopped, a
 * twin, or in the group already. A row unticked with none of these is unticked for its page's reason (a list
 * of past results), or by the person.
 */
export const hasOwnDoubt = <Key extends string>(row: ReviewRow<Key>, rules: ReviewRules<Key>) =>
  !named(row, rules) ||
  doubtsOf(row, rules).length > 0 ||
  (row.doubt === "unsure" && holdsOf(row, rules).includes("lines")) ||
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
