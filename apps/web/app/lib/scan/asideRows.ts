import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "./reviewRows";

import { tickAllOf } from "./reviewRows";

// A page's aside: lines no row took, none of which says a medicine was stopped or changed (`ScanRow.why`). The
// review shows them once, word for word, and the person may say they change nothing. Until then no row of the
// page is ticked for them.

/**
 * Whether the page's aside is all that holds this row as read: a row also held because the order of the
 * directions isn't proved (`why.order`) is no tap's to free.
 */
const wavable = <Key extends string>(row: ScanRow<Key> | undefined) =>
  row?.doubt === "page" && row.why?.kind === "aside" && !row.why.order;

/** Whether this row still waits on its page's aside. */
const waits = <Key extends string>(found: readonly ScanRow<Key>[], row: ReviewRow<Key>) =>
  row.doubt === "page" && wavable(found[row.id]);

/** The aside's lines as printed, each once, while a row still waits on them. */
export const asideLines = <Key extends string>(
  found: readonly ScanRow<Key>[],
  rows: readonly ReviewRow<Key>[],
): string[] => [...new Set(rows.flatMap((row) => (waits(found, row) ? found[row.id]!.why!.lines : [])))];

/**
 * The lines that hold rows unticked and that no tap waves off, as printed, each once: those that may say a
 * medicine was stopped or changed (`state`), and those nothing read (`unread`). From every row that carries
 * them, whatever doubt it has now: a row left in doubt of its own for another reason still stands under them.
 */
export const heldLines = <Key extends string>(
  found: readonly ScanRow<Key>[],
  kind: "state" | "unread",
): string[] => {
  // An aside no row waits on (each has a doubt of its own) has no tap to show it by: its lines are unread ones.
  const waited = found.some(wavable);
  const of = (row: ScanRow<Key>) => (row.why?.kind === "aside" && !waited ? "unread" : row.why?.kind);
  return [...new Set(found.flatMap((row) => (row.why && of(row) === kind ? row.why.lines : [])))];
};

/** Whether rows are held because nobody can tell which directions go with which of them: there is no line to show. */
export const heldForOrder = <Key extends string>(found: readonly ScanRow<Key>[]): boolean =>
  found.some((row) => row.why?.kind === "order" || row.why?.order);

/** What one tap waved off: the rows that waited on the aside, and its lines. */
export type Waved = { ids: readonly number[]; lines: readonly string[] };

/**
 * The rows after the person says the aside changes none of them: each is as sure as it read, and ticked where
 * nothing else stands against it. A row the person unticked stays so. `waved` is what an Undo needs; null where
 * no row waited.
 */
export function waveAside<Key extends string>(
  found: readonly ScanRow<Key>[],
  rows: readonly ReviewRow<Key>[],
  rules: ReviewRules<Key>,
): { rows: ReviewRow<Key>[]; waved: Waved | null } {
  const waited = new Set(rows.filter((row) => waits(found, row)).map((row) => row.id));
  if (!waited.size) return { rows: [...rows], waved: null };
  const cleared = rows.map((row) => (waited.has(row.id) ? { ...row, doubt: null } : row));
  const free = cleared.filter((row) => waited.has(row.id) && !row.unticked);
  const ticked = tickAllOf(free, rules, 1)?.ids ?? [];
  return {
    // The tap's ticks are the app's, for what the tap answered: an Undo takes them back.
    rows: cleared.map((row) =>
      ticked.includes(row.id) ? { ...row, ticked: true, unticked: undefined } : row,
    ),
    waved: { ids: [...waited], lines: asideLines(found, rows) },
  };
}

/**
 * What was waved off in rows kept from an earlier look at the page: the rows that waited on the aside and wait
 * no more (only the tap ends that), so the block and its Undo come back with them. Null where none did.
 */
export function wavedIn<Key extends string>(
  found: readonly ScanRow<Key>[],
  rows: readonly ReviewRow<Key>[],
): Waved | null {
  const waved = rows.filter(
    (row) => row.doubt === null && found[row.id]?.doubt === "page" && wavable(found[row.id]),
  );
  if (!waved.length) return null;
  return {
    ids: waved.map((row) => row.id),
    lines: [...new Set(waved.flatMap((row) => found[row.id]!.why!.lines))],
  };
}

/**
 * The rows after that tap is undone: they wait on the aside again, and none of them keeps a tick but the
 * person's `own`. The tap's ticks go, and so does one an answer earned since on the strength of the tap (a
 * value typed into a row the tap had freed). What the person typed stays.
 */
export const unwaveAside = <Key extends string>(
  rows: readonly ReviewRow<Key>[],
  waved: Waved,
): ReviewRow<Key>[] =>
  rows.map((row) =>
    waved.ids.includes(row.id)
      ? {
          ...row,
          doubt: row.doubt ?? "page",
          ticked: row.ticked && !!row.own,
        }
      : row,
  );

/** A heading the person is asked about in its own words, and the rows it heads (`why.kind` `heading`). */
export type Heading = { key: string; lines: readonly string[]; ids: readonly number[] };

/** The headings to ask about, in the page's order, each with its rows. */
export const headingsOf = <Key extends string>(found: readonly ScanRow<Key>[]): Heading[] => {
  const all = new Map<string, { lines: readonly string[]; ids: number[] }>();
  for (const [id, row] of found.entries()) {
    if (row.why?.kind !== "heading") continue;
    const key = row.why.lines.join("\n");
    all.set(key, { lines: row.why.lines, ids: [...(all.get(key)?.ids ?? []), id] });
  }
  return [...all].map(([key, heading]) => ({ key, ...heading }));
};

/** The rows only their heading holds as read: the ones an answer speaks for. */
const headedBy = <Key extends string>(found: readonly ScanRow<Key>[], heading: Heading) =>
  new Set(heading.ids.filter((id) => found[id]?.doubt === "page"));

/**
 * What the person has said of a heading, read off its rows (so it comes back with rows kept from an earlier
 * look): null while a row still waits on it; "no" where its rows were left out; else "yes" (rows all ticked by
 * hand have answered it).
 */
export const headingAnswer = <Key extends string>(
  found: readonly ScanRow<Key>[],
  rows: readonly ReviewRow<Key>[],
  heading: Heading,
): "yes" | "no" | null => {
  const waits = headedBy(found, heading);
  const mine = rows.filter((row) => heading.ids.includes(row.id));
  if (mine.some((row) => row.out)) return "no";
  const waiting = mine.filter((row) => waits.has(row.id));
  return waiting.length > 0 && waiting.every((row) => row.doubt !== "page" || row.ticked) ? "yes" : null;
};

/**
 * The rows after the person answers a heading, or takes the answer back (`null`). Yes: its rows are as sure as
 * they read, and ticked where nothing else stands against them (a row's own doubt still waits, and a row the
 * person unticked stays so). No: its rows stay where they are, unticked and left `out`, each still tickable
 * alone; none is said to be stopped, and the heading holds them still, so nothing of the app's ticks one. A
 * tick the person gave by hand is theirs through any answer.
 */
export function answerHeading<Key extends string>(
  found: readonly ScanRow<Key>[],
  rows: readonly ReviewRow<Key>[],
  rules: ReviewRules<Key>,
  heading: Heading,
  answer: "yes" | "no" | null,
): ReviewRow<Key>[] {
  const waits = headedBy(found, heading);
  // As before any answer: the rows wait on the heading again, and keep no tick but the person's own.
  const asked = rows.map((row): ReviewRow<Key> => {
    if (!heading.ids.includes(row.id)) return row;
    const { out: _, ...rest } = row;
    const held = waits.has(row.id) ? { ...rest, doubt: "page" as const } : rest;
    return row.ticked && row.own ? held : { ...held, ticked: false };
  });
  if (answer === null) return asked;
  if (answer === "no")
    return asked.map((row) =>
      heading.ids.includes(row.id) && !row.ticked ? { ...row, out: true as const } : row,
    );
  const cleared = asked.map((row) => (waits.has(row.id) ? { ...row, doubt: null } : row));
  const free = cleared.filter((row) => waits.has(row.id) && !row.ticked && !row.unticked);
  const ticked = tickAllOf(free, rules, 1)?.ids ?? [];
  return cleared.map((row) => (ticked.includes(row.id) ? { ...row, ticked: true } : row));
}

/** The one question a list (`why.kind` `ask`): the lines to show, and the rows a "No" speaks for. */
export type Ask = { lines: readonly string[]; ids: readonly number[] };

/** The list's one question, where its reader asks one; `ids` is empty where no row waits on it alone. */
export const askOf = <Key extends string>(found: readonly ScanRow<Key>[]): Ask | null => {
  const asked = found.flatMap((row, id) => (row.why?.kind === "ask" ? [{ row, id }] : []));
  if (!asked.length) return null;
  return {
    lines: [...new Set(asked.flatMap(({ row }) => row.why!.lines))],
    ids: asked.filter(({ row }) => row.doubt === "page").map(({ id }) => id),
  };
};

/** Whether the person has said No, read off the rows (so it comes back with rows kept from an earlier look). */
export const askedNo = <Key extends string>(rows: readonly ReviewRow<Key>[], ask: Ask): boolean => {
  const mine = rows.filter((row) => ask.ids.includes(row.id));
  return mine.length > 0 && mine.every((row) => row.doubt !== "page");
};

/**
 * The rows after the person answers the list's question. No (no line stops or changes a medicine): the rows
 * that waited on it are as sure as they read, and ticked where nothing else stands against them (a row the
 * person unticked stays so). Anything else (one by one, or the answer taken back): they wait again, and keep
 * no tick but the person's own.
 */
export function answerAsk<Key extends string>(
  rows: readonly ReviewRow<Key>[],
  rules: ReviewRules<Key>,
  ask: Ask,
  answer: "no" | "one" | null,
): ReviewRow<Key>[] {
  const mine = (row: ReviewRow<Key>) => ask.ids.includes(row.id);
  const waiting = rows.map((row): ReviewRow<Key> => {
    if (!mine(row)) return row;
    const held = { ...row, doubt: "page" as const };
    return row.ticked && row.own ? held : { ...held, ticked: false };
  });
  if (answer !== "no") return waiting;
  const cleared = waiting.map((row) => (mine(row) ? { ...row, doubt: null } : row));
  const free = cleared.filter((row) => mine(row) && !row.ticked && !row.unticked);
  const ticked = tickAllOf(free, rules, 1)?.ids ?? [];
  return cleared.map((row) => (ticked.includes(row.id) ? { ...row, ticked: true } : row));
}

/**
 * A page the reader would ask of but holds itself, for it sees a stop or a change (`why.changes`): every held
 * line as printed, each once, and which of them tripped it. Null on any other page.
 */
export const seenChange = <Key extends string>(
  found: readonly ScanRow<Key>[],
): { lines: string[]; changes: ReadonlySet<string> } | null => {
  const whys = found.flatMap((row) => (row.why && row.why.kind !== "order" ? [row.why] : []));
  const changes = new Set(whys.flatMap((why) => why.changes ?? []));
  if (!changes.size) return null;
  return { lines: [...new Set(whys.flatMap((why) => why.lines))], changes };
};
