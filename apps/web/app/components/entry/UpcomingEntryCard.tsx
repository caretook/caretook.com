import type { ReactNode } from "react";
import type { EntryViewProps } from "./TimelineEntryRow";

import { entries } from "@caretook/data/i18n";
import { memo } from "react";
import { Link } from "react-router";
import { RecordLink } from "~/components/links";
import { Badge, PRESS_OVER, STATUS_TONE } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { entryTiming } from "~/lib/appointments/upcoming";
import { cancelledLabel, nowLabel, timeRange, upcomingTitle } from "~/lib/appointments/upcomingLabels";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { EntryBody } from "./EntryBody";
import { KindFilterLink, KindIcon } from "./KindIcon";
import { RepeatMark } from "./RepeatMark";
import { EntryMenu } from "./EntryAside";
import { RowEnd } from "./RowEnd";
import { RowTags } from "./TimelineEntryRow";

/** Where a card's event is, on one line, and the provider it came from when it isn't its own. */
export type UpcomingPlace = { text: string; from?: string | null };

/** What the Planner adds to an entry's display; its caller (the Planner's list) works these out. */
export type UpcomingCardExtras = {
  /** The list's clock: an item in progress says "Now · until …". */
  now: Date;
  /** Opens visit prep (the ⋯ menu's Prepare; writers, upcoming events). */
  onPrepare?: () => void;
  /** The easy roles' Planner: no ⋯ menu (so no Manage tags) or filter links. */
  readOnly?: boolean;
  /** Its place, already on one line. */
  place?: UpcomingPlace | null;
  /** Who is on it and who it needs (the Planner's `CardPeople`). Only its buttons take taps: the rest opens the card. */
  people?: ReactNode;
  /** A cancelled event's new one ("Rescheduled to Tue, Nov 24"), when it was rescheduled and that's on the device. */
  rescheduledTo?: { id: string; label: string };
  /** The history state its page opens with (the Planner's return, B-690). */
  openState?: unknown;
  /** The last line's left side (the Planner's Call and Directions); its people end it. */
  footer?: ReactNode;
};

/**
 * A cancelled event's link to its new one, above the card's own link. Its tap
 * area is 44px tall (the 24px chip and 10px each side), and the margin keeps
 * that room clear of what's above and below (More, Call and Directions).
 */
const NEW_EVENT =
  "relative z-10 my-2.5 flex min-w-0 [&>a]:before:absolute [&>a]:before:inset-x-0 [&>a]:before:-inset-y-2.5";

/**
 * The entry display's Planner look (was the
 * Planner's `UpcomingRow`): one item as a card. The kind icon (a filter) on
 * the left and the ⋯ menu (`EntryMenu`, Copy link for every role) on the
 * right. Between them its time on one line ("10:30 AM–11:15 AM", "All day",
 * or "Now · until 11:15 AM") with the repeat mark, the entry's body with its
 * "with …" line, its place, its tags (`RowTags`, plain pills: Manage tags is
 * in the ⋯) and "Cancelled" with its new event's `RecordLink`. Its end (`RowEnd`),
 * under all that and the ⋯: a `footer` (Call and Directions) on the left
 * and its people (the entry page's order) at the right, where a todo row's
 * assignee is. No author avatar: on the Planner the corner is who it's for,
 * and By is in the filter sheet. The whole card opens the entry's page with
 * `openState`. `readOnly` shows the kind without its filter link. Memoized: the Planner's
 * `UpcomingCardItem` hands it the same props while its entry is unchanged.
 */
export const UpcomingEntryCard = memo(function UpcomingEntryCard({
  entry,
  units,
  providers,
  tags,
  onEdit,
  onDelete,
  cancel,
  onRemind,
  onPrepare,
  now,
  readOnly = false,
  place,
  people,
  rescheduledTo,
  openState,
  footer,
}: Omit<EntryViewProps, "people"> & UpcomingCardExtras) {
  const t = useText(entries);
  const language = useLanguage();
  const cancelled = cancelledLabel(entry);
  // A cancelled item isn't happening, so it's never "Now".
  const inProgress = !cancelled && entryTiming(entry, now) === "now";
  const when = inProgress ? nowLabel(entry, {}, language) : timeRange(entry, {}, language);
  const title = upcomingTitle(entry);
  return (
    <li
      className={`relative isolate grid gap-x-3 gap-y-1 px-3 py-2.5 ${readOnly ? "grid-cols-[auto_minmax(0,1fr)]" : "grid-cols-[auto_minmax(0,1fr)_auto]"}`}
      data-upcoming-item={entry.id}
      data-cancelled={cancelled ? "" : undefined}
    >
      <Link
        to={appUrls.entry(entry.groupId, entry.id)}
        state={openState}
        className={`${PRESS_OVER} hover:bg-base-content/5 focus-visible:outline-primary absolute inset-0 cursor-pointer rounded-[inherit] focus-visible:-outline-offset-2 focus-visible:outline-2`}
        aria-label={t(cancelled ? "card.openCancelled" : "card.open", { title, when })}
      />
      {readOnly ? <KindIcon kind={entry.kind} size="sm" /> : <KindFilterLink kind={entry.kind} size="sm" />}
      <div className="min-w-0">
        <p
          className={`flex items-center gap-1 text-sm whitespace-nowrap tabular-nums ${inProgress ? "text-primary-ink font-semibold" : "text-muted"}`}
          data-when-line
        >
          <time dateTime={entry.occurredAt} data-when>
            {when}
          </time>
          {entry.seriesId && <RepeatMark seriesId={entry.seriesId} />}
        </p>
        <EntryBody
          entry={entry}
          units={units}
          clamp
          providers={providers}
          className={cancelled ? "text-faint line-through" : ""}
        />
        {place && (
          <p className="text-muted text-sm break-words" data-place>
            {place.text}
            {place.from && (
              <span className="text-faint"> · {t("card.placeFrom", { provider: place.from })}</span>
            )}
          </p>
        )}
        <RowTags entry={entry} tags={tags} readOnly className="mt-2" />
        {cancelled && (
          <div className="flex flex-wrap items-center gap-x-2 text-sm" data-cancelled-label>
            <Badge tone={STATUS_TONE.past}>{cancelled}</Badge>
            {rescheduledTo && (
              <span className={NEW_EVENT}>
                <RecordLink
                  to={appUrls.entry(entry.groupId, rescheduledTo.id)}
                  state={openState}
                  icon={KIND_META.event.Icon}
                  accent={KIND_META.event.accent}
                  data-rescheduled-to={rescheduledTo.id}
                >
                  {rescheduledTo.label}
                </RecordLink>
              </span>
            )}
          </div>
        )}
      </div>
      {!readOnly && (
        // `-me-2`, as the rows' ⋯ (`EntryAside`, `TodoRow`): its dots as far from the right edge as the kind icon from the left.
        <div className="-me-2 flex flex-col items-end">
          <EntryMenu
            entry={entry}
            label={t("menu.actionsFor", { title })}
            onEdit={onEdit}
            cancel={cancel}
            onPrepare={onPrepare}
            onRemind={onRemind}
            onDelete={onDelete}
          />
        </div>
      )}
      {/* Its people at the end of the last line, where a todo's assignee is: no author avatar. */}
      <RowEnd start={footer} end={people} className={`col-start-2 col-end-[-1] ${readOnly ? "" : "-me-2"}`} />
    </li>
  );
});
