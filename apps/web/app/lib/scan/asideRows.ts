import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "./reviewRows";

import { tickAllOf, tickRows } from "./reviewRows";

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

/** What one tap waved off: the rows that waited on the aside, those of them the tap ticked, and its lines. */
export type Waved = { ids: readonly number[]; ticked: readonly number[]; lines: readonly string[] };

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
    rows: tickRows(cleared, ticked, true),
    waved: { ids: [...waited], ticked, lines: asideLines(found, rows) },
  };
}

/** What an Undo still holds once the person ticks or unticks a row by hand: that row's tick is theirs now. */
export const touchedSince = (waved: Waved | null, ids: readonly number[]): Waved | null =>
  waved && { ...waved, ticked: waved.ticked.filter((id) => !ids.includes(id)) };

/**
 * The rows after that tap is undone: they wait on the aside again, and only the rows the tap ticked lose their
 * tick. What the person did since (an edit, a tick of their own on another row) stays.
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
          ticked: waved.ticked.includes(row.id) ? false : row.ticked,
        }
      : row,
  );
