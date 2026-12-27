import type { ParsedSearch } from "@caretook/data/domain";
import type { UnitChoices } from "@caretook/data/schema";
import type { EntryLook } from "~/components/entry";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { NoteBlock } from "~/lib/live-notes/noteRichText";
import type { LinkedProviderName } from "~/lib/providers/entryProviders";

import { hasFilesSheet } from "@caretook/data/domain";
import { memo, useSyncExternalStore } from "react";
import { TimelineEntryRow } from "~/components/entry";
import { canReschedule } from "~/lib/appointments/eventReschedule";
import { asksScope } from "~/lib/appointments/seriesScope";
import { appUrls } from "~/lib/app-shell/appUrls";
import { canRemind } from "~/lib/calendars/remindMe";
import { entryOpen, withOpener } from "~/lib/timeline/entryOpen";
import { FailedFiles } from "./FailedFiles";
import { RefusedFiles } from "./RefusedFiles";

/**
 * What a row's ⋯ menu and taps do, made once per list (`TimelineEntryList`):
 * each takes the entry, so every row gets the same functions.
 */
export type RowActions = {
  /** Opens its edit sheet over the timeline. */
  openSheet: (to: string) => void;
  /** A series visit's Edit: asks Only this visit or This and later first. */
  editSeries: (entry: TimelineEntry) => void;
  remove: (entry: TimelineEntry) => void;
  cancel: (entry: TimelineEntry) => void;
  uncancel: (entry: TimelineEntry) => void;
  reschedule: (entry: TimelineEntry) => void;
  remind: (entry: TimelineEntry) => void;
};

type RowItemProps = {
  entry: TimelineEntry;
  look: EntryLook;
  units: UnitChoices;
  groupId: string;
  /** The page's search, a sheet's own parameters left out (`sheetlessSearch`): its sheet links carry it. */
  search: string;
  /** The timeline as a page link's opener (`entryOriginState`): the entry page's Back returns to it. */
  opener: object;
  /** The list's: reschedule, cancel and a series visit's Edit. */
  canWrite: boolean;
  /** Edit and Delete on this one (`canChangeEntry`). */
  mayChange: boolean;
  authorName: string;
  authorImage: string | null;
  removing: boolean;
  liveLabel?: string;
  providers?: LinkedProviderName[];
  people?: string;
  richText?: NoteBlock[] | null;
  marks?: ParsedSearch;
  easy: boolean;
  /** The timeline's author avatars are off. */
  authorHidden: boolean;
  openTodos?: number;
  /** Its files: the files mark, when there are any. */
  fileCount?: number;
  tags?: readonly { id: string; name: string; color?: string | null }[];
  actions: RowActions;
};

// One minute tick shared by every row, running while any row is shown: a
// row's time-based answers (Remind me, a series visit's scope question)
// follow the clock without its entry changing, and a row renders again only
// when one of its own answers does. Each answer reads the clock itself, so a
// row shown between ticks is current from its first render.
const TICK_MS = 60_000;
const tickListeners = new Set<() => void>();
let ticker: ReturnType<typeof setInterval> | undefined;
const subscribeTick = (onTick: () => void) => {
  tickListeners.add(onTick);
  if (!ticker) {
    ticker = setInterval(() => {
      for (const listener of [...tickListeners]) listener();
    }, TICK_MS);
  }
  return () => {
    tickListeners.delete(onTick);
    if (tickListeners.size > 0 || !ticker) return;
    clearInterval(ticker);
    ticker = undefined;
  };
};
/** Whether `answer` holds now, kept current by the shared tick: a row renders again only when it flips. */
const useNowAnswer = (answer: (now: Date) => boolean) => {
  const read = () => answer(new Date());
  return useSyncExternalStore(subscribeTick, read, read);
};

/**
 * One entry of the timeline's list: its `TimelineEntryRow`, with the
 * callbacks, links and file notices made here from plain values, so a list
 * render that changes nothing of this entry's (a sheet opening, a save to
 * another entry) renders neither this nor the row again (`sameRowProps`); the
 * clock renders it only when Remind me or Edit's scope question comes or goes.
 */
function RowItem({
  entry,
  groupId,
  search,
  opener,
  canWrite,
  mayChange,
  fileCount,
  marks,
  actions,
  ...shown
}: RowItemProps) {
  const open = withOpener(entryOpen({ groupId, entry, canWrite: mayChange, search }), opener);
  const remindable = useNowAnswer((now) => canRemind(entry, now));
  const asksScopeNow = useNowAnswer((now) => canWrite && asksScope(entry, now));
  const event = canWrite && entry.kind === "event";
  return (
    <TimelineEntryRow
      {...shown}
      entry={entry}
      open={open}
      onEdit={
        open?.sheet
          ? () => actions.openSheet(open.to)
          : asksScopeNow
            ? () => actions.editSeries(entry)
            : undefined
      }
      onDelete={mayChange ? () => actions.remove(entry) : undefined}
      cancel={
        event
          ? {
              cancelled: !!entry.cancelledAt,
              onCancel: () => actions.cancel(entry),
              onUncancel: () => actions.uncancel(entry),
              onReschedule: canReschedule(entry) ? () => actions.reschedule(entry) : undefined,
            }
          : undefined
      }
      onRemind={remindable ? () => actions.remind(entry) : undefined}
      search={marks}
      files={
        fileCount
          ? {
              count: fileCount,
              // A paper's files are on its page, which the row opens: its mark is no link.
              to: hasFilesSheet(entry.kind)
                ? appUrls.timelineFiles(groupId, entry.id, { search })
                : undefined,
            }
          : undefined
      }
      fileNotice={
        hasFilesSheet(entry.kind) ? (
          <>
            {mayChange && <FailedFiles entryId={entry.id} />}
            <RefusedFiles entryId={entry.id} mayRetry={mayChange} />
          </>
        ) : undefined
      }
    />
  );
}

/** Two list props the same: the same value, or arrays (rebuilt per row) with the same contents. */
const sameValue = (a: unknown, b: unknown) =>
  Object.is(a, b) ||
  (typeof a === "object" &&
    typeof b === "object" &&
    a !== null &&
    b !== null &&
    JSON.stringify(a) === JSON.stringify(b));

/** Props rebuilt for every row when their tables change, compared by what they hold. */
const BY_CONTENT = new Set<keyof RowItemProps>(["tags", "providers"]);

/**
 * Whether a row's props show the same: the entry by identity (the list keeps
 * an entry's object while it is unchanged), the tag and provider lists by
 * what they hold, the rest as they are.
 */
export const sameRowProps = (before: RowItemProps, after: RowItemProps) =>
  (Object.keys(after) as (keyof RowItemProps)[]).every((key) =>
    BY_CONTENT.has(key) ? sameValue(before[key], after[key]) : Object.is(before[key], after[key]),
  ) && Object.keys(before).length === Object.keys(after).length;

export const TimelineRowItem = memo(RowItem, sameRowProps);
