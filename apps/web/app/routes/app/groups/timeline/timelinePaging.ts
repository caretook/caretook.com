import type { EntryMemberRow } from "../../../../lib/timeline/entryMembers.sync";

import { PAGE_SIZE } from "../../../../lib/core/paging";
import { recall, remember } from "../../../../lib/sync/remembered";

// The timeline's loaded pages across a remount (B-174). Sheets are child
// routes, so they keep the timeline mounted, but the entry page isn't: Back
// from it mounts the timeline again, and without this it starts at one page,
// leaving `ScrollRestoration` nothing to scroll to below the first 30 rows.
// So the timeline keeps its window here, with the rows it last showed, for
// the history entry it was on (`location.key`). Mounting on that same entry
// (Back) with the same filters starts from it, rows and all, so the first
// render is as tall as the one left; any other entry (a new navigation to
// the timeline) or other filters start at one page. One per user and group,
// in the tile cache (`remembered.ts`): memory only, cleared at sign-out.

/** The most a remembered window restores: a stale entry never loads hundreds of rows. */
export const RESTORE_CAP = 5 * PAGE_SIZE;

/** The rows the window last showed (its live queries' answers), so a restored first render needs no wait. */
export type PagingRows<E, L, S, M, D> = {
  entryRows: E[];
  linkRows: L[];
  /** The people on the window's entries. */
  peopleRows: EntryMemberRow[];
  summaryRows: S[];
  medicationRows: M[];
  /** The window's entries' documents (their previews). */
  documentRows: D[];
};

/** Where the timeline was: its history entry, filters and window. */
export type KeptPaging<E, L, S, M, D> = {
  locationKey: string;
  filterKey: string;
  limit: number;
  /** A jump's bound as paging newer left it (null: it reached the ordinary history). */
  before?: string | null;
  rows: PagingRows<E, L, S, M, D>;
};

/** How the timeline starts: the window, and the rows to show at once (none: the loader's). */
export type StartPaging<E, L, S, M, D> = {
  limit: number;
  /** The kept bound; absent: the loader's. */
  before?: string | null;
  rows?: PagingRows<E, L, S, M, D>;
};

const keyOf = (groupId: string) => ({ groupId, name: "timeline:paging" });

/** Keep the timeline's window for its history entry (the last one per user and group wins). */
export const keepPaging = <E, L, S, M, D>(
  userId: string,
  groupId: string,
  kept: KeptPaging<E, L, S, M, D>,
) => {
  remember(userId, keyOf(groupId), kept);
};

/** Whether a window was kept for this history entry: the timeline has been here before (Back to it), even at one page. */
export const wasKept = (userId: string, groupId: string, locationKey: string) =>
  recall<{ locationKey: string }>(userId, keyOf(groupId))?.locationKey === locationKey;

/**
 * The window to start from: the kept one when it's this history entry's and
 * these filters', capped at `RESTORE_CAP` (past the cap, no rows: the capped
 * window loads from the device like any page); otherwise one page.
 */
export const startPaging = <E, L, S, M, D>(
  userId: string,
  groupId: string,
  { locationKey, filterKey }: { locationKey: string; filterKey: string },
): StartPaging<E, L, S, M, D> => {
  const kept = recall<KeptPaging<E, L, S, M, D>>(userId, keyOf(groupId));
  if (!kept || kept.locationKey !== locationKey || kept.filterKey !== filterKey || kept.limit <= PAGE_SIZE)
    return { limit: PAGE_SIZE };
  const bound = kept.before === undefined ? {} : { before: kept.before };
  if (kept.limit > RESTORE_CAP) return { limit: RESTORE_CAP, ...bound };
  return { limit: kept.limit, ...bound, rows: kept.rows };
};

// The row at the screen's top when the timeline unmounts, for Back to it
// (B-2457). The router's scroll restoration puts back a raw y, and rows above
// that settle after it (lines and previews that answer a frame later) move
// the page under it. So the timeline keeps which row was at the top, by its
// day and its place in that day, and how far down the screen it was; Back to
// the same history entry puts that row there again and holds it while the
// rows above settle (`useReturnAnchor.ts`).

/** A row by its day (`YYYY-MM-DD`) and its place among that day's rows, and its top on the screen. */
export type RowAnchor = { day: string; index: number; top: number };

const anchorKeyOf = (groupId: string) => ({ groupId, name: "timeline:anchor" });

/** Keep the top row for this history entry (the last one per user and group wins). */
export const keepAnchor = (userId: string, groupId: string, locationKey: string, anchor: RowAnchor) => {
  remember(userId, anchorKeyOf(groupId), { locationKey, anchor });
};

/** Forget the top row kept for this history entry; another entry's stays. */
export const clearAnchor = (userId: string, groupId: string, locationKey: string) => {
  if (keptAnchor(userId, groupId, locationKey)) remember(userId, anchorKeyOf(groupId), undefined);
};

/** The top row kept for this history entry, if any. */
export const keptAnchor = (userId: string, groupId: string, locationKey: string): RowAnchor | undefined => {
  const kept = recall<{ locationKey: string; anchor: RowAnchor }>(userId, anchorKeyOf(groupId));
  return kept?.locationKey === locationKey ? kept.anchor : undefined;
};
