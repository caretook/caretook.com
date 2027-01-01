import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow } from "./reviewRows";

// A page's rows once more of its file's pages are read, while its check is open. Every row keeps its place, and so
// its id: those found before first, in their order, then the new ones. Pure, as reviewRows.

const linesOf = (source: string) =>
  source
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
const keysOf = <Key extends string>(...values: Partial<Record<Key, string>>[]) => [
  ...new Set(values.flatMap((one) => Object.keys(one) as Key[])),
];

/** Whether the later reading says something the earlier one didn't: another value, or a doubt. */
const saysMore = <Key extends string>(was: ScanRow<Key>, now: ScanRow<Key>) =>
  was.source !== now.source ||
  (!!now.doubt && now.doubt !== was.doubt) ||
  (!!now.why && !was.why) ||
  now.reading.unsure.some((key) => !was.reading.unsure.includes(key)) ||
  keysOf(was.reading.values, now.reading.values).some(
    (key) => was.reading.values[key] !== now.reading.values[key],
  );

/**
 * The rows of `before` with what the same file says now that more of its pages are read. A row printed on the same
 * lines is the same one; so is one of its name whose lines now go on (a medication list gathers all a file prints of
 * one medicine in one row). One the new reading has no more stays as it was read: no page more takes a row away.
 * `changed`: the places of the rows that now say more.
 */
export function furtherRows<Key extends string>(
  before: readonly ScanRow<Key>[],
  now: readonly ScanRow<Key>[],
  name: Key,
): { found: ScanRow<Key>[]; changed: ReadonlySet<number>; added: number } {
  const left = [...now];
  const nameOf = ({ reading }: ScanRow<Key>) => reading.values[name]?.trim().toLowerCase() ?? "";
  const goesOn = (one: ScanRow<Key>) => {
    const own = linesOf(one.source);
    return (row: ScanRow<Key>) => {
      const printed = new Set(linesOf(row.source));
      return !!nameOf(one) && nameOf(one) === nameOf(row) && own.every((line) => printed.has(line));
    };
  };
  const stood = before.map((): ScanRow<Key> | undefined => undefined);
  // The surest sign is asked of every row first: no row takes the one that is another's.
  const signs = [(one: ScanRow<Key>) => (row: ScanRow<Key>) => row.source === one.source, goesOn];
  for (const sign of signs)
    before.forEach((one, at) => {
      if (stood[at]) return;
      const place = left.findIndex(sign(one));
      if (place >= 0) stood[at] = left.splice(place, 1)[0];
    });
  const changed = new Set<number>();
  const kept = before.map((one, at) => {
    const row = stood[at];
    if (!row || !saysMore(one, row)) return one;
    changed.add(at);
    return row;
  });
  return { found: [...kept, ...left], changed, added: left.length };
}

/**
 * A row the person worked on, over a later reading of it: what they said stays. A new doubt asks for a look, and so
 * does a value that now reads otherwise in a row that stood ticked or looked at, or that they said was right: that was
 * given on the old one.
 */
const overLater = <Key extends string>(
  was: ReviewRow<Key>,
  before: ScanRow<Key>,
  now: ScanRow<Key>,
  apart?: Key,
): ReviewRow<Key> => {
  const [old, read] = [before.reading, now.reading];
  const isTheirs = (key: Key) => !!was.byHand?.includes(key) || was.values[key] !== old.values[key];
  const values: Partial<Record<Key, string>> = {};
  for (const key of keysOf(was.values, read.values)) {
    const value = isTheirs(key) ? was.values[key] : read.values[key];
    if (value !== undefined) values[key] = value;
  }
  const isSame = (key: Key) => values[key] === was.values[key];
  // A value they settled as it was read isn't asked about again, unless it reads otherwise now.
  const anew = read.unsure.filter(
    (key) => !isTheirs(key) && !was.unsure.includes(key) && !(old.unsure.includes(key) && isSame(key)),
  );
  const standing = was.unsure.filter((key) => isSame(key) || read.unsure.includes(key));
  const isHeld = !!now.why && !before.why;
  const isTurned = isHeld || (!!now.doubt && now.doubt !== before.doubt);
  // A doubt that is all in values they gave, or in the one the tick doesn't stand for, is none of the tick's.
  // One that is in doubt as it now reads is asked about by itself.
  const isSeen = (key: Key) =>
    was.ticked ||
    !!was.checked ||
    (!was.unticked && !!was.settled?.includes(key) && !was.unsure.includes(key));
  const isMoved = keysOf(was.values, values).some(
    (key) => key !== apart && isSeen(key) && !isTheirs(key) && !isSame(key) && !read.unsure.includes(key),
  );
  const asks = isMoved || anew.some((key) => key !== apart) || (isTurned && !now.byField);
  // What they ticked though it was stopped, past, in the group or a twin would else lose its tick unasked. An update
  // asks by itself, and a line they added as a row is a row like any other now.
  const doubt = now.doubt ?? was.doubt ?? "unsure";
  const isOver = was.here || was.twice || doubt === "stopped" || doubt === "past";
  const isAgain = was.ticked && was.as !== "update" && !!isOver;
  const isApartNew = !!apart && (anew.includes(apart) || !isSame(apart));
  return {
    ...was,
    values,
    unsure: [...standing, ...anew],
    source: now.source,
    from: now.from,
    ...(asks && {
      doubt: was.ticked && doubt === "missed" ? "unsure" : doubt,
      ...(isAgain && { again: true as const }),
      // A value that moved is asked about by the row's lines: no answer to another value settles it.
      byField: !isMoved && (now.doubt ? now.byField : was.doubt ? was.byField : true),
      ticked: false,
      // The look and the tick they had were not at this.
      own: undefined,
      checked: undefined,
    }),
    ...(isHeld && now.doubt !== "page" && { under: true as const }),
    ...(isApartNew && { said: undefined }),
  };
};

/**
 * The rows a check opens with again over `next`, the rows with more pages read: as they stand, but those that say
 * more now. One of these the person worked on (`worked`) keeps what they did; any other is left out, and opens as it
 * now reads.
 */
export const standingOver = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  worked: ReadonlySet<number>,
  before: readonly ScanRow<Key>[],
  { found, changed }: Pick<ReturnType<typeof furtherRows<Key>>, "found" | "changed">,
  apart?: Key,
): ReviewRow<Key>[] =>
  rows.flatMap((row) => {
    if (!changed.has(row.id)) return [row];
    return worked.has(row.id) ? [overLater(row, before[row.id]!, found[row.id]!, apart)] : [];
  });

const WORK = [
  "values",
  "unsure",
  "ticked",
  "said",
  "unticked",
  "left",
  "checked",
  "as",
  "picked",
  "typed",
] as const;
/** The rows the person did anything to since the check opened, or in an earlier look at it. */
export const workedRows = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  opened: readonly ReviewRow<Key>[],
): ReadonlySet<number> =>
  new Set(
    rows.flatMap((row, at) => {
      const was = opened[at];
      const isSame = WORK.every(
        (key) => JSON.stringify(row[key] ?? null) === JSON.stringify(was?.[key] ?? null),
      );
      return !isSame || row.edited || row.own || row.unticked || row.left || row.checked || row.again
        ? [row.id]
        : [];
    }),
  );
