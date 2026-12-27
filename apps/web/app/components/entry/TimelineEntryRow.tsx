import type { EntryOpen } from "~/lib/timeline/entryOpen";
import type { UnitChoices } from "@caretook/data/schema";
import type { LinkedProviderName } from "~/lib/providers/entryProviders";
import type { EntryCancelActions } from "./EntryActions";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { NoteBlock } from "~/lib/live-notes/noteRichText";
import type { ReactNode } from "react";

import { entries } from "@caretook/data/i18n";
import { memo } from "react";
import { KindFilterLink, KindIcon } from "./KindIcon";
import { EntryAside } from "./EntryAside";
import { EntryBody } from "./EntryBody";
import { RepeatMark } from "./RepeatMark";
import { QuickTags } from "~/components/tags";
import { Badge, ViaTag } from "~/components/ui";
import { formatTime, formatTimeInZone, localTimeZone } from "~/lib/core/format";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useGroupIfAny } from "~/lib/app-shell/group";
import { cancelledLabel } from "~/lib/appointments/upcomingLabels";
import { entryLabel, rowDayLabel } from "~/lib/timeline/entryLabels";
import { entrySince, sinceText } from "~/lib/timeline/entrySince";
import { useWords } from "~/lib/i18n/useWords";
import { EntryOpenTarget } from "./EntryOpenTarget";
import { FilesMark } from "./FilesMark";
import { LiveDot } from "./LiveDot";
import { OpenTodosMark } from "./OpenTodosMark";
import { entryMedication } from "~/lib/medications/medicationEntries";
import { AUTHOR_SPAN, CONDENSED_LINE, ENTRY_COLUMNS, ENTRY_GRID } from "./layout";
import type { ParsedSearch } from "@caretook/data/domain";

/** What an entry's display shows and does, in either look (`TimelineEntryRow`). */
export type EntryViewProps = {
  entry: TimelineEntry;
  authorName: string;
  /** The author's picture (the row's avatar and tooltip). */
  authorImage?: string | null;
  units: UnitChoices;
  /** Fading out while its delete is saved. */
  removing?: boolean;
  /** What tapping it opens (`entryOpen`). Omitted: nothing. */
  open?: EntryOpen;
  /** The ⋯ menu's Edit, for symptoms and vitals. */
  onEdit?: () => void;
  /** Omitted for people who can't change the timeline (viewers): no Delete (notes and events keep Print). */
  onDelete?: () => void;
  /** An event's Cancel or Undo cancel in the ⋯ menu (writers). */
  cancel?: EntryCancelActions;
  /** Opens "Remind me" for an upcoming note or event (any role). */
  onRemind?: () => void;
  /** Others are writing in its document now: the live dot's label ("Being written now by Maria"). */
  liveLabel?: string;
  /** A note's or event's linked providers: the "with …" line. */
  providers?: LinkedProviderName[];
  /** The people on it, as one line ("Driver Judy"); the timeline's rows only. */
  people?: string;
  /** A note's or event's formatted text (the Full look only: Condensed keeps the plain two-line clamp). */
  richText?: NoteBlock[] | null;
  /** The timeline's search (`?q=`, parsed): its matches are marked. */
  search?: ParsedSearch;
  /** Easy mode: the kind icon and the author aren't filters. */
  easy?: boolean;
  /** The timeline's author avatars off (its view menu): no avatar, and no line left for it. */
  authorHidden?: boolean;
  /**
   * Away from the timeline (search, a provider's or todo's links): the kind
   * icon and the author aren't filters (they'd point at the timeline's), and
   * the day shows over the time, since the rows aren't grouped by day.
   */
  elsewhere?: boolean;
  /** How many open todos it links: the "1 todo" mark (not in easy mode). */
  openTodos?: number;
  /** A symptom's, vital's or dose's files: the "2 files" mark and the list it opens (easy mode too). A paper's: the mark alone. */
  files?: { count: number; to?: string };
  /** Those of its files that couldn't be attached, under the files mark (the timeline's rows only). */
  fileNotice?: ReactNode;
  /**
   * Its tags, from the list's one query: two chips, then "+N", for
   * every role (none in the easy view: the list passes none), as chips only unless `tagsReadOnly` is
   * false (`RowTags`); whoever may tag it does so from the ⋯ menu.
   */
  tags?: readonly { id: string; name: string; color?: string | null }[];
};

const NO_TAGS: readonly { id: string; name: string }[] = [];

/** `data-*` attributes a caller puts on the row's `<li>` (search's `data-result`, …). */
type DataHooks = { [attr: `data-${string}`]: string | undefined };

/**
 * An entry's tags: `QuickTags` with two chips, then "+N",
 * and "Add tag", from the list's query (never one per row). Its
 * taps sit above the stretched open target, so they never open the entry.
 * `readOnly` (the easy roles' Planner): the chips only.
 */
export function RowTags({
  entry,
  tags,
  readOnly,
  className,
}: Pick<EntryViewProps, "entry" | "tags"> & { readOnly?: boolean; className?: string }) {
  const language = useLanguage();
  return (
    <QuickTags
      target="entry"
      recordId={entry.id}
      label={entryLabel(entry, language)}
      createdBy={entry.createdBy}
      max={2}
      tags={tags ?? NO_TAGS}
      readOnly={readOnly}
      className={className}
    />
  );
}

/** A timeline entry's two looks (the timeline's Full and Condensed views). */
export type EntryLook = "full" | "condensed";

/**
 * Each look's `<li>`: Full is a card of its own, roomier and spaced apart
 * (the list's `space-y-2`); Condensed sits close in the list's divided box.
 * Everything inside is the same.
 */
const LOOK_CLASS: Record<EntryLook, string> = {
  full: "rounded-box border-base-300 bg-base-100 gap-x-3 border p-3 shadow-sm",
  condensed: "gap-x-2.5 px-3 py-2.5",
};

/**
 * One timeline entry, the same display everywhere (B-1015):
 * the kind icon, the entry's body with its first line beside the time (so
 * the text gets the width; the day over it `elsewhere`), then `EntryAside`:
 * the ⋯ menu (Copy link for every role) at the top right and the author's
 * avatar (a filter) at the bottom right, under the text, the same in both
 * looks (`ENTRY_GRID`; none with `authorHidden`). `look` is the timeline's view:
 * Full spaces entries apart and shows all the text (a note's or event's
 * formatted, from `richText`); Condensed (the default, off the timeline too)
 * sits closer, clamps the text to two lines, with "More", and centres the
 * kind icon, the ⋯ and `trailing` on the text's first line. `tagsReadOnly` (true by
 * default) shows its tags as chips only: tags are managed from the ⋯ menu's
 * Manage tags; a caller passes false to keep the editable pills; `trailing` (a todo
 * link's Remove) sits after the ⋯ on the first line, above the open target; `data-*`
 * props go on the row's `<li>`. Memoized: a caller that hands it the same
 * props doesn't render it again. The timeline's rows get new callbacks on
 * each of their renders, so there `TimelineRowItem`'s memo is what spares them.
 */
export const TimelineEntryRow = memo(function TimelineEntryRow({
  entry,
  authorName,
  authorImage,
  units,
  removing,
  open,
  onEdit,
  onDelete,
  cancel,
  onRemind,
  liveLabel,
  providers,
  people,
  richText,
  search,
  easy,
  authorHidden,
  elsewhere,
  openTodos,
  files,
  fileNotice,
  tags,
  look = "condensed",
  tagsReadOnly = true,
  trailing,
  ...data
}: EntryViewProps & {
  look?: EntryLook;
  tagsReadOnly?: boolean;
  trailing?: ReactNode;
} & DataHooks) {
  const language = useLanguage();
  // The time where the recipient lives, when the device's zone differs.
  const home = useGroupIfAny()?.recipient;
  // A condition's since is a date, not a moment: no zone note.
  const otherZone = entrySince(entry) ? null : formatTimeInZone(entry.occurredAt, home, language);
  // Plain icon and author: easy mode, and away from the timeline.
  const plain = easy || elsewhere;
  const full = look === "full";
  const cancelled = cancelledLabel(entry);
  const size = full ? "md" : "sm";
  return (
    <li
      {...data}
      className={`relative isolate ${ENTRY_GRID} ${trailing ? ENTRY_COLUMNS.trailing : ENTRY_COLUMNS.plain} ${LOOK_CLASS[look]} ${removing ? "opacity-50" : ""}`}
      data-look={look}
      data-easy={easy ? "" : undefined}
      data-cancelled={cancelled ? "" : undefined}
    >
      {open && <EntryOpenTarget open={open} entry={entry} />}
      {plain ? (
        <KindIcon kind={entry.kind} size={size} medication={entryMedication(entry)} />
      ) : (
        <KindFilterLink kind={entry.kind} size={size} medication={entryMedication(entry)} />
      )}
      <EntryBody
        entry={entry}
        units={units}
        clamp={!full}
        providers={providers}
        people={people}
        richText={full ? richText : undefined}
        rowOpens={!!open}
        search={search}
        className={`${full ? "space-y-0.5" : ""} ${authorHidden ? "" : AUTHOR_SPAN} ${cancelled ? CANCELLED_TEXT : ""}`}
        aside={
          <>
            {liveLabel && <LiveDot label={liveLabel} />}
            <EntryTime entry={entry} elsewhere={elsewhere} />
          </>
        }
        underLead={
          otherZone && (
            <p className="text-faint text-xs" data-other-zone="">
              {otherZone}
            </p>
          )
        }
        footer={
          <>
            {cancelled && <CancelledBadge label={cancelled} />}
            {entry.via && (
              <p className="me-2 inline-block">
                <ViaTag via={entry.via} />
              </p>
            )}
            <OpenTodosMark count={openTodos} />
            {files && <FilesMark {...files} />}
            {fileNotice}
            <RowTags entry={entry} tags={tags} readOnly={tagsReadOnly} className="mt-0.5" />
          </>
        }
      />
      {/* The ⋯ menu at the top right, the author at the bottom right, so the text gets the width. */}
      <EntryAside
        entry={entry}
        onEdit={onEdit}
        cancel={cancel}
        onRemind={onRemind}
        onDelete={onDelete}
        author={authorHidden ? undefined : { userId: entry.createdBy, name: authorName, image: authorImage }}
        plain={plain}
      />
      {trailing && (
        <div
          className={`relative z-10 col-start-4 row-start-1 ms-2 flex shrink-0 items-center gap-1 ${full ? "self-center" : CONDENSED_LINE}`}
          data-entry-trailing=""
        >
          {trailing}
        </div>
      )}
    </li>
  );
});

/**
 * An entry's time, beside its first line: "All day" or the time, a series
 * visit's repeat mark just before it (so the times line up down the right
 * edge, repeating or not), and `elsewhere` (rows not grouped by day) the day
 * over it.
 */
function EntryTime({ entry, elsewhere }: { entry: TimelineEntry; elsewhere?: boolean }) {
  const t = useText(entries);
  const language = useLanguage();
  const words = useWords();
  const since = entrySince(entry);
  return (
    <span className="flex items-center gap-1" data-entry-time="">
      <RepeatMark seriesId={entry.seriesId} className="text-muted" />
      <time
        dateTime={entry.occurredAt}
        className="text-muted text-right text-sm whitespace-nowrap tabular-nums"
      >
        {since ? (
          sinceText(since, words, "short")
        ) : (
          <>
            {elsewhere && (
              <span className="block" data-row-day="">
                {/* An all-day entry's day is its own zone's date, not the device's. */}
                {rowDayLabel(
                  entry.occurredAt,
                  entry.allDay ? entry.timeZone : localTimeZone(),
                  new Date(),
                  language,
                )}
              </span>
            )}
            {entry.allDay ? t("row.allDay") : formatTime(entry.occurredAt, language)}
          </>
        )}
      </time>
    </span>
  );
}

/** A cancelled event's text, struck through and muted (both looks and the Planner's cards). */
export const CANCELLED_TEXT = "text-faint line-through";

/** "Cancelled", below a cancelled event's text. An inline block, so the line through its text skips it. */
export function CancelledBadge({ label }: { label: string }) {
  return (
    <p className="me-2 inline-block" data-cancelled-label>
      <Badge>{label}</Badge>
    </p>
  );
}
