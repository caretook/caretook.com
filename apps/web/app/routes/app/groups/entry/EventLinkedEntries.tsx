import type { TimelineEntry } from "~/lib/core/rpc";
import type { NoteDocRow } from "~/lib/live-notes/notes.sync";
import type { EntryRow, MemberRow } from "~/lib/timeline/timeline.sync";

import { entrySections as sectionText } from "@caretook/data/i18n";
import { Link2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { EventLinkPicker, TimelineEntryRow, useOpenTodoCounts } from "~/components/entry";
import { useGroupRecordTags } from "~/components/tags";
import { Button, IconButton, List, Message, TITLE_SECTION } from "~/components/ui";
import { recordAction } from "~/lib/app-shell/recentActions";
import { useGroup } from "~/lib/app-shell/group";
import { useCachedSettings } from "~/lib/app-shell/me";
import { useText } from "~/lib/i18n/useText";
import { isLiveEntryKind } from "~/lib/live-notes/liveEntry";
import { toPreviews } from "~/lib/live-notes/notes.sync";
import { withMedication } from "~/lib/medications/medicationEntries";
import { useGroupEntryMedications } from "~/lib/medications/medicationTimeline.sync";
import { getSync } from "~/lib/sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import {
  eventEntriesQuery,
  eventEntryDocumentsQuery,
  linkableEntriesNearQuery,
  linkToEvent,
  unlinkFromEvent,
} from "~/lib/timeline/entryEvents.sync";
import { entryLabel } from "~/lib/timeline/entryLabels";
import { entryOpen, withOpener } from "~/lib/timeline/entryOpen";
import { useEntryOpenerState } from "~/lib/timeline/entryOrigin";
import { membersQuery, toMember, toTimelineEntries } from "~/lib/timeline/timeline.sync";

const NO_ROWS: EntryRow[] = [];
const NO_MEMBERS: MemberRow[] = [];
const NO_DOCUMENTS: NoteDocRow[] = [];

/**
 * A stored event's Linked entries: the vitals, doses, symptoms, notes and lab
 * results linked to it, oldest first, live, as the timeline's rows (the day
 * over the time, `elsewhere`; readings in this member's units; a note's or lab
 * results' text as its body), each opening where the timeline opens it.
 * Members' names, texts, medications and tags are one query each, never one a
 * row. Writers get Link an entry (`EventLinkPicker`, the closest in time to
 * the event first, open for several picks) and each row's Remove, which takes
 * off the link only (the entry stays) and offers Undo. Others see the section
 * only while something is linked. All local, so it works offline.
 */
export function EventLinkedEntries({
  event,
  name,
}: {
  event: { id: string; occurredAt: string; allDay: boolean };
  /** The event's heading, for the Undo's label. */
  name: string;
}) {
  const t = useText(sectionText);
  const group = useGroup();
  const { canWrite } = group;
  const { units } = useCachedSettings(group.userId);
  const query = eventEntriesQuery(event.id);
  const { rows, fresh } = useLiveRows<EntryRow>(query.sql, query.params, NO_ROWS);
  const membersSql = membersQuery(group.id);
  const members = useLiveRows<MemberRow>(membersSql.sql, membersSql.params, NO_MEMBERS);
  const documentsSql = eventEntryDocumentsQuery(event.id);
  const documents = useLiveRows<NoteDocRow>(documentsSql.sql, documentsSql.params, NO_DOCUMENTS);
  const previews = useMemo(() => toPreviews(documents.rows), [documents.rows]);
  const medicationOf = useGroupEntryMedications(group.id);
  const openTodos = useOpenTodoCounts(group.id);
  const entryTags = useGroupRecordTags(group.id, "entry");
  const opener = useEntryOpenerState();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const linkButton = useRef<HTMLButtonElement>(null);
  // Escape in the picker, or a Remove (its row goes), puts focus on Link an entry.
  const [refocus, setRefocus] = useState(0);
  useEffect(() => {
    if (refocus) linkButton.current?.focus();
  }, [refocus]);

  const linked: TimelineEntry[] = useMemo(
    () =>
      // A note's or lab results' text is its live document; a vital's or symptom's is its stored body.
      toTimelineEntries(rows).map((entry) =>
        isLiveEntryKind(entry.kind)
          ? { ...entry, body: previews.get(entry.id) || null }
          : withMedication(entry, medicationOf),
      ),
    [rows, previews, medicationOf],
  );
  if (!canWrite && linked.length === 0) return null;

  const people = members.rows.map(toMember);
  const nameOf = (id: string) => people.find((m) => m.userId === id)?.name ?? t("todos.former");
  const imageOf = (id: string) => people.find((m) => m.userId === id)?.image ?? null;
  const report = (res: { ok: boolean; error?: string }) => setError(res.ok ? null : (res.error ?? null));
  const link = async (entryId: string) => report(await linkToEvent(getSync(), entryId, event.id));
  const remove = async (entry: TimelineEntry) => {
    const db = getSync();
    const res = await unlinkFromEvent(db, entry.id, event.id);
    report(res);
    if (!res.ok) return;
    setRefocus((n) => n + 1);
    recordAction({
      groupId: group.id,
      label: t("eventEntries.removed", { event: name, name: entryLabel(entry) }),
      toastData: { "data-event-entry-removed": entry.id },
      undo: () => linkToEvent(db, entry.id, event.id),
    });
  };

  return (
    <section aria-labelledby={`event-entries-${event.id}`} className="space-y-2" data-event-entries="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`event-entries-${event.id}`} className={TITLE_SECTION}>
          {t("eventEntries.title")}
        </h2>
        {canWrite && (
          <Button
            ref={linkButton}
            variant="ghost"
            size="sm"
            icon={Link2}
            onClick={() => setPicking((p) => !p)}
            expanded={picking}
            data-event-entries-link=""
          >
            {t("eventEntries.link")}
          </Button>
        )}
      </div>
      {canWrite && picking && (
        <EventLinkPicker
          label={t("eventEntries.picker.label")}
          placeholder={t("eventEntries.picker.placeholder")}
          noMatch={t("eventEntries.picker.noMatch")}
          none={t("eventEntries.picker.none")}
          candidates={(match) =>
            linkableEntriesNearQuery(
              group.id,
              event.id,
              { at: event.occurredAt, allDay: event.allDay },
              match,
            )
          }
          onPick={(id) => void link(id)}
          onClose={(reason) => {
            setPicking(false);
            if (reason === "escape") setRefocus((n) => n + 1);
          }}
        />
      )}
      {linked.length > 0 && members.fresh ? (
        <List>
          {linked.map((entry) => (
            <TimelineEntryRow
              key={entry.id}
              entry={entry}
              authorName={nameOf(entry.createdBy)}
              authorImage={imageOf(entry.createdBy)}
              units={units}
              open={withOpener(entryOpen({ groupId: group.id, entry, canWrite, search: "" }), opener)}
              openTodos={openTodos.get(entry.id)}
              tags={entryTags.get(entry.id)}
              elsewhere
              trailing={
                canWrite && (
                  <IconButton
                    label={t("eventEntries.remove", { name: entryLabel(entry) })}
                    icon={X}
                    onPress={() => void remove(entry)}
                    data-event-entry-remove=""
                  />
                )
              }
              data-event-entry={entry.id}
            />
          ))}
        </List>
      ) : (
        canWrite &&
        fresh &&
        linked.length === 0 &&
        !picking && <p className="text-muted text-sm">{t("eventEntries.empty")}</p>
      )}
      {error && <Message tone="error">{error}</Message>}
    </section>
  );
}
