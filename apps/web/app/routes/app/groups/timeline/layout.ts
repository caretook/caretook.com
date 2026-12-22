// The looks the timeline's blocks share. Its width is the page's (`Page`'s `width="frame"`).

/** The box an entry list (and an empty Today) sits in: bordered, rounded, lightly raised. */
export const ROWS_BOX = "rounded-box border-base-300 bg-base-100 overflow-hidden border shadow-sm";

/**
 * A header tile showing what it remembered from earlier this session (the
 * tile cache), until its live query confirms: dimmed, beside `data-stale`.
 */
export const STALE = "opacity-60";

/** One of easy mode's blocks (Upcoming, My todos, the tiles, quick entry): a card on the page, so each reads apart. */
export const EASY_BLOCK = "rounded-box border-base-300 bg-base-100 border p-4 shadow-sm";

/** A easy block's heading, with its small icon before the words. */
export const EASY_HEADING = "flex items-center gap-2 text-lg font-semibold";
