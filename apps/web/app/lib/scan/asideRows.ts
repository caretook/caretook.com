import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "./reviewRows";

import { tickAllOf, tickRows } from "./reviewRows";

// A page's aside: lines no row took, none of which says a medicine was stopped or changed (`ScanRow.why`). The
// review shows them once, word for word, and the person may say they change nothing. Until then no row of the
// page is ticked for them.

/** Whether this row still waits on its page's aside. */
const waits = <Key extends string>(found: readonly ScanRow<Key>[], row: ReviewRow<Key>) =>
  row.doubt === "page" && found[row.id]?.why?.kind === "aside";

/** The aside's lines as printed, each once, while a row still waits on them. */
export const asideLines = <Key extends string>(
  found: readonly ScanRow<Key>[],
  rows: readonly ReviewRow<Key>[],
): string[] => [...new Set(rows.flatMap((row) => (waits(found, row) ? found[row.id]!.why!.lines : [])))];

/**
 * The rows after the person says the aside changes none of them: each is as sure as it read, and ticked where
 * nothing else stands against it. A row the person unticked stays so.
 */
export function waveAside<Key extends string>(
  found: readonly ScanRow<Key>[],
  rows: readonly ReviewRow<Key>[],
  rules: ReviewRules<Key>,
): ReviewRow<Key>[] {
  const waited = new Set(rows.filter((row) => waits(found, row)).map((row) => row.id));
  if (!waited.size) return [...rows];
  const waved = rows.map((row) => (waited.has(row.id) ? { ...row, doubt: null } : row));
  const free = waved.filter((row) => waited.has(row.id) && !row.unticked);
  return tickRows(waved, tickAllOf(free, rules, 1)?.ids ?? [], true);
}
