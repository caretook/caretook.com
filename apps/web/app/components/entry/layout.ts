/**
 * A row's right-hand part, the ⋯ menu and the author (rows and pass logs, so
 * they line up), per look: Full stacks the author under the menu in a narrow
 * column; Condensed puts them side by side in a strip one text line tall
 * (`h-6`), so both centre on the row's first line, with the kind icon.
 */
export const ASIDE_CLASS = {
  full: "flex w-8 shrink-0 flex-col items-center gap-1",
  condensed: "flex h-6 shrink-0 items-center gap-1.5",
} as const;

/** The first line's height in the Condensed look (the kind icon's and the aside's), for parts beside it. */
export const CONDENSED_LINE = "h-6";
