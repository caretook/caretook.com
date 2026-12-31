import type { TimelineEntryKind } from "@caretook/data/schema";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { EntryRow, MemberRow } from "~/lib/timeline/timeline.sync";

import { entrySections as sectionText } from "@caretook/data/i18n";
import { DEFAULT_UNITS } from "@caretook/data/schema";
import { Link2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useGroupRecordTags } from "~/components/tags";
import { Button, IconButton, List, Message, holdSheets } from "~/components/ui";
import { recordAction } from "~/lib/app-shell/recentActions";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { entrySummary } from "~/lib/timeline/entryDisplay";
import {
  entryEventsQuery,
  linkableEventsNearQuery,
  linkToEvent,
  unlinkFromEvent,
} from "~/lib/timeline/entryEvents.sync";
import { entryLabel } from "~/lib/timeline/entryLabels";
import { entryOpen, withOpener } from "~/lib/timeline/entryOpen";
import { useEntryOpenerState } from "~/lib/timeline/entryOrigin";
import { membersQuery, toMember, toTimelineEntries } from "~/lib/timeline/timeline.sync";
import { EventLinkPicker, KindIcon, TimelineEntryRow } from "~/components/entry";
import { EntrySection } from "./EntrySection";

const NO_ROWS: EntryRow[] = [];
const NO_MEMBERS: MemberRow[] = [];

/**
 * The events an entry (a vital, dose, symptom, note or lab results) belongs
 * to, in the page's one section format (`EntrySection`, its `sheet` look
 * under an edit sheet's form): each event as the timeline's row, soonest
 * first, live, opening its page (a cancelled one struck through). Closed, its
 * line shows the first event's name and how many more. Writers get Link an
 * event (`EventLinkPicker`, the closest in time to the entry first, open for
 * several picks) and each row's Remove, which takes off the link only and
 * offers Undo; with none linked, "None" and Link an event on its right.
 * Others see it only while there's an event. Each tap is its own local
 * write, never part of a form's Save (an edit sheet keeps it in its
 * `data-sheet-aside`). Here, beside `EntryFiles`, for the same reason: the
 * entry page and the timeline's edit sheet both show it, in `EntrySection`.
 */
export function EntryEvents({
  entry,
  look,
}: {
  entry: { id: string; kind: TimelineEntryKind; occurredAt: string; allDay: boolean } & Parameters<
    typeof entryLabel
  >[0];
  look?: "sheet";
}) {
  const t = useText(sectionText);
  const words = useWords();
  const group = useGroup();
  const { canWrite } = group;
  const query = entryEventsQuery(entry.id);
  const { rows, fresh } = useLiveRows<EntryRow>(query.sql, query.params, NO_ROWS);
  const membersSql = membersQuery(group.id);
  const members = useLiveRows<MemberRow>(membersSql.sql, membersSql.params, NO_MEMBERS);
  const eventTags = useGroupRecordTags(group.id, "entry");
  const opener = useEntryOpenerState();
  const events = useMemo(() => toTimelineEntries(rows), [rows]);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const linkButton = useRef<HTMLButtonElement>(null);
  // Escape in the picker, or a Remove (its row goes), puts focus on Link an event.
  const [refocus, setRefocus] = useState(0);
  useEffect(() => {
    if (refocus) linkButton.current?.focus();
  }, [refocus]);

  // Nothing until the events are read, so "None" never flashes before them.
  if (!fresh || (!canWrite && events.length === 0)) return null;

  const nameOfEvent = (event: TimelineEntry) =>
    entrySummary(event, DEFAULT_UNITS, words).heading ?? entryLabel(event);
  const people = members.rows.map(toMember);
  const nameOf = (id: string) => people.find((m) => m.userId === id)?.name ?? t("todos.former");
  const imageOf = (id: string) => people.find((m) => m.userId === id)?.image ?? null;
  const report = (res: { ok: boolean; error?: string }) => setError(res.ok ? null : (res.error ?? null));
  const link = async (eventId: string) => report(await holdSheets(linkToEvent(getSync(), entry.id, eventId)));
  const remove = async (event: TimelineEntry) => {
    const db = getSync();
    const res = await holdSheets(unlinkFromEvent(db, entry.id, event.id));
    report(res);
    if (!res.ok) return;
    setRefocus((n) => n + 1);
    recordAction({
      groupId: group.id,
      label: t("entryEvents.removed", { event: nameOfEvent(event), name: entryLabel(entry) }),
      toastData: { "data-entry-event-removed": event.id },
      undo: () => linkToEvent(db, entry.id, event.id),
    });
  };
  const linkControl = canWrite && (
    <Button
      ref={linkButton}
      variant="ghost"
      size="sm"
      icon={Link2}
      onClick={() => setPicking((p) => !p)}
      expanded={picking}
      data-entry-events-link=""
    >
      {t("entryEvents.link")}
    </Button>
  );
  const [first] = events;

  return (
    <div className="space-y-2" data-entry-events="">
      <EntrySection
        region="events"
        look={look}
        title={t("entryEvents.title")}
        empty={events.length === 0}
        showEmpty={canWrite}
        action={linkControl}
        summary={
          first && (
            <span className="flex min-w-0 items-center gap-1.5">
              <KindIcon kind="event" size="sm" />
              <span className="truncate">{nameOfEvent(first)}</span>
              {events.length > 1 && <span className="text-muted">+{events.length - 1}</span>}
            </span>
          )
        }
      >
        {events.length > 0 && members.fresh && (
          <List>
            {events.map((event) => (
              <TimelineEntryRow
                key={event.id}
                entry={event}
                authorName={nameOf(event.createdBy)}
                authorImage={imageOf(event.createdBy)}
                units={DEFAULT_UNITS}
                open={withOpener(
                  entryOpen({ groupId: group.id, entry: event, canWrite, search: "" }),
                  opener,
                )}
                tags={eventTags.get(event.id)}
                elsewhere
                trailing={
                  canWrite && (
                    <IconButton
                      label={t("entryEvents.remove", { name: nameOfEvent(event) })}
                      icon={X}
                      onPress={() => void remove(event)}
                      data-entry-event-remove=""
                    />
                  )
                }
                data-entry-event={event.id}
              />
            ))}
          </List>
        )}
        {events.length > 0 && linkControl}
      </EntrySection>
      {canWrite && picking && (
        <EventLinkPicker
          label={t("entryEvents.picker.label")}
          placeholder={t("entryEvents.picker.placeholder")}
          noMatch={t("entryEvents.picker.noMatch")}
          none={t("entryEvents.picker.none")}
          candidates={(match) =>
            linkableEventsNearQuery(group.id, entry.id, { at: entry.occurredAt, allDay: entry.allDay }, match)
          }
          onPick={(id) => void link(id)}
          onClose={(reason) => {
            setPicking(false);
            if (reason === "escape") setRefocus((n) => n + 1);
          }}
        />
      )}
      {error && <Message tone="error">{error}</Message>}
    </div>
  );
}
