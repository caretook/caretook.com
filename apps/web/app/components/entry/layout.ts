/**
 * The first line's height in the Condensed look (the kind icon's and the ⋯'s
 * line), for parts beside it.
 */
export const CONDENSED_LINE = "h-6";

/**
 * An entry row's grid, the same in both looks and on the pass logs: the kind
 * icon, the text, the ⋯ (`EntryAside`) and an optional `trailing` column on
 * the first row; the row's end (`RowEnd`: the author's avatar at the bottom
 * right) on the second, under the text and the ⋯. The rows' gap keeps the
 * avatar clear of the ⋯'s 44px tap (10px below its 24px line). The caller
 * adds its column gap and `ENTRY_COLUMNS`.
 */
export const ENTRY_GRID = "grid items-start gap-y-2.5";

/** The grid's columns: icon, text, ⋯, and `trailing`'s when a row has one. */
export const ENTRY_COLUMNS = {
  plain: "grid-cols-[auto_minmax(0,1fr)_auto]",
  trailing: "grid-cols-[auto_minmax(0,1fr)_auto_auto]",
} as const;
