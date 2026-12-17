import type { EntryPeopleRead } from "@caretook/data/domain";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { PlannerReturn } from "~/lib/appointments/plannerReturn";
import type { RoleNames } from "~/lib/timeline/entryMembersText";
import type { MemberRow } from "~/lib/timeline/timeline.sync";
import type { LinkedContact } from "./upcomingContact";
import type { RescheduledTarget } from "./useUpcomingData";

import { resolveUnits } from "@caretook/data/schema";
import { memo } from "react";
import { UpcomingEntryCard } from "~/components/entry";
import { CardPeople } from "~/components/members/people/CardPeople";
import { focusNearRow } from "~/components/todos";
import { canReschedule } from "~/lib/appointments/eventReschedule";
import { plannerReturnState } from "~/lib/appointments/plannerReturn";
import { asksScope } from "~/lib/appointments/seriesScope";
import { isUpcoming } from "~/lib/appointments/upcoming";
import { rescheduledLabel } from "~/lib/appointments/upcomingLabels";
import { canRemind } from "~/lib/calendars/remindMe";
import { useWords } from "~/lib/i18n/useWords";
import { placeLine, placeOf, upcomingActions } from "./upcomingContact";
import { UpcomingRowActions } from "./UpcomingRowParts";

// The Planner tab lists notes and events only, which show no vital readings: the default units do.
const UNITS = resolveUnits(null);

/**
 * What a card's ⋯ menu does, made once per list (`UpcomingList`): each takes
 * the entry, so every card gets the same functions.
 */
export type CardActions = {
  edit: (entry: TimelineEntry) => void;
  prepare: (entry: TimelineEntry) => void;
  remind: (entry: TimelineEntry) => void;
  cancel: (entry: TimelineEntry) => void;
  uncancel: (entry: TimelineEntry) => void;
  reschedule: (entry: TimelineEntry) => void;
  remove: (entry: TimelineEntry) => void;
};

type CardItemProps = {
  entry: TimelineEntry;
  /** The list's clock. */
  now: Date;
  /** The list's: the ⋯ menu's actions. */
  canWrite: boolean;
  readOnly: boolean;
  authorName: string;
  authorImage: string | null;
  contacts?: LinkedContact[];
  /** Who is on it and what it needs (Upcoming only). */
  people?: EntryPeopleRead;
  memberRows: MemberRow[];
  roleNames?: RoleNames;
  rescheduled?: RescheduledTarget;
  tags?: Parameters<typeof UpcomingEntryCard>[0]["tags"];
  /** This tab as the entry page's opener (B-690). */
  opener: PlannerReturn;
  actions: CardActions;
};

/**
 * One event of the Planner's list: its `UpcomingEntryCard`, with the place,
 * people, footer, rescheduled link and callbacks made here from plain values,
 * so a list render that changes nothing of this entry's (a todo's tick, a
 * sheet opening) renders neither this nor the card again (`sameCardProps`).
 */
function CardItem({
  entry,
  now,
  canWrite,
  readOnly,
  contacts,
  people,
  memberRows,
  roleNames,
  rescheduled,
  opener,
  actions,
  ...shown
}: CardItemProps) {
  const words = useWords();
  const place = placeOf(entry, contacts);
  const footer = upcomingActions(entry, contacts, words);
  const event = entry.kind === "event";
  const preparable = event && !entry.cancelledAt && !entry.rescheduledTo && isUpcoming(entry, now);
  return (
    <UpcomingEntryCard
      {...shown}
      entry={entry}
      now={now}
      units={UNITS}
      providers={contacts}
      place={place && { text: placeLine(place.text), from: place.from }}
      people={
        people && (
          <CardPeople
            entryId={entry.id}
            read={people}
            members={memberRows}
            roleNames={roleNames}
            event={event}
            onGone={(region) => focusNearRow(region, entry.id)}
          />
        )
      }
      rescheduledTo={rescheduled && { id: rescheduled.id, label: rescheduledLabel(rescheduled) }}
      openState={plannerReturnState(opener)}
      footer={footer.length > 0 ? <UpcomingRowActions actions={footer} /> : undefined}
      readOnly={readOnly}
      {...(readOnly
        ? {}
        : {
            onEdit: canWrite && asksScope(entry, now) ? () => actions.edit(entry) : undefined,
            onPrepare: canWrite && preparable ? () => actions.prepare(entry) : undefined,
            onRemind: canRemind(entry, now) ? () => actions.remind(entry) : undefined,
            cancel:
              canWrite && event
                ? {
                    cancelled: !!entry.cancelledAt,
                    onCancel: () => actions.cancel(entry),
                    onUncancel: () => actions.uncancel(entry),
                    onReschedule: canReschedule(entry) ? () => actions.reschedule(entry) : undefined,
                  }
                : undefined,
            onDelete: canWrite ? () => actions.remove(entry) : undefined,
          })}
    />
  );
}

/** Two props the same: the same value, or objects (rows the list read again) with the same contents. */
const sameValue = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  // A Map has no own keys for JSON to see.
  if (a instanceof Map || b instanceof Map) {
    return a instanceof Map && b instanceof Map && JSON.stringify([...a]) === JSON.stringify([...b]);
  }
  return JSON.stringify(a) === JSON.stringify(b);
};

/**
 * Whether a card's props show the same: the list reads its entries, tags,
 * contacts and people again on every change to their tables, as new
 * objects, so they are compared by what they hold.
 */
export const sameCardProps = (before: CardItemProps, after: CardItemProps) =>
  Object.keys(before).length === Object.keys(after).length &&
  (Object.keys(after) as (keyof CardItemProps)[]).every((key) => sameValue(before[key], after[key]));

export const UpcomingCardItem = memo(CardItem, sameCardProps);
