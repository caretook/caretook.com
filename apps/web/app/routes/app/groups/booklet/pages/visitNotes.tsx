import type { NoteSectionLine } from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";
import type { Language } from "@caretook/data/language";
import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { TimedEntry } from "~/lib/appointments/upcoming";
import type { ContactRow } from "~/lib/appointments/upcomingQueries.sync";
import type { NoteBlock } from "~/lib/live-notes/noteRichText";
import type { NoteDocRow } from "~/lib/live-notes/notes.sync";
import type { EntryRow } from "~/lib/timeline/timeline.sync";
import type { TodoRow } from "~/lib/todos/todos.sync";

import { describedPage } from "~/lib/booklet/booklet";
import { dateTimeFormat, todoOrder } from "@caretook/data/domain";
import { bookletLogs, visitText } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { photoIds, PrintNote, usePrintPhotos } from "~/components/entry/PrintNote";
import { VisitPrepLines } from "~/components/visitPrep/VisitPrepLines";
import { cachedSettings } from "~/lib/app-shell/me";
import { useGroup } from "~/lib/app-shell/group";
import { shownPlace } from "~/lib/appointments/entryPlace";
import { isUpcoming, listedDay, upcomingOrderIn } from "~/lib/appointments/upcoming";
import { upcomingQueries } from "~/lib/appointments/upcomingQueries.sync";
import { timeRange, upcomingTitle } from "~/lib/appointments/upcomingLabels";
import { hasVisitPrep, visitPrepSection } from "~/lib/appointments/visitPrep";
import { loadVisitPrepData, loadVisitWindow } from "~/lib/appointments/visitPrep.sync";
import { localeFor } from "~/lib/i18n/locale";
import { activeLanguage, textOf } from "~/lib/i18n/text";
import { useFormat } from "~/lib/i18n/useFormat";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { activeWords } from "~/lib/i18n/useWords";
import { documentPreviewQuery, previewRichText, previewText } from "~/lib/live-notes/notes.sync";
import { readRows, toTimelineEntries } from "~/lib/timeline/timeline.sync";
import { entryTodosQuery } from "~/lib/todos/entryTodos.sync";
import { toTodos } from "~/lib/todos/todos.sync";
import { BookletPageHeader } from "../BookletPageHeader";

// The booklet's visit notes: one sheet of paper per Event in the next two
// weeks (not cancelled), soonest first, to read at the visit. Each sheet: the
// Event (title, day and time, place, providers); visit prep's "Since your
// last visit" summary when it has something to say; Questions (the Event's
// open linked todos), before the notes, which can run long; the Event's own
// notes, as its own print shows them. A part with nothing in it is left out. With no Events, one line says so. Read once at
// open: the summary is worked out then, as the visit prep sheet does it.

/** How far ahead the sheet looks for Events, in days. */
export const VISIT_NOTES_DAYS = 14;
const DAY_MS = 86_400_000;

type PrintedNotes = { text: string; blocks: readonly NoteBlock[] | null };

/** One upcoming Event's sheet, as read at open. */
export type VisitNote = {
  entry: TimedEntry & { title: string | null; place: string | null };
  /** Its live linked providers' names and addresses, in link order. */
  providers: { name: string; address: string | null }[];
  /** "Since your last visit", or null when it has nothing beyond the heading and the current medications, or the notes hold one. */
  summary: NoteSectionLine[] | null;
  /** Its own notes, formatted (`blocks` null when they can't be read: `text` prints), or null when it has none. */
  notes: PrintedNotes | null;
  /** Its open linked todos, in the Todos tab's order. */
  questions: { id: string; title: string }[];
};

type VisitNotesRows = { notes: VisitNote[] };

/** The summary when a subsection other than the current medications is filled, else null. */
export const filledSummary = (lines: NoteSectionLine[], words: Words = activeWords()) => {
  // The subsection every summary with a current medication has, so it alone says nothing new.
  const alwaysThere = words.of(visitText)("section.medications");
  return lines.some((line) => line.style === "subheading" && line.text !== alwaysThere) ? lines : null;
};

/** An Event's day and time on paper: "Tuesday, June 9 · 10:30 AM–11:15 AM", in the recipient's zone. */
export const visitWhen = (entry: TimedEntry, timeZone: string, language: Language = activeLanguage()) => {
  const { zone } = listedDay(entry, timeZone);
  const day = dateTimeFormat(localeFor(language), {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: zone,
  }).format(new Date(entry.occurredAt));
  return textOf(bookletLogs)("visitNotes.when", {
    day,
    time: timeRange(entry, { timeZone }, language),
    lng: language,
  });
};

const safeZone = (timeZone: string | null | undefined) => {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: timeZone || "UTC" });
    return timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

/** A document's text and blocks to print, or null with nothing written or placed in it. */
const printedNotes = (row: NoteDocRow | undefined): PrintedNotes | null => {
  if (!row) return null;
  const text = previewText(row);
  const blocks = previewRichText(row);
  return text.trim() || photoIds(blocks).length ? { text, blocks } : null;
};

const EVENT_KIND = "event";

function EventNotes({ entryId, notes }: { entryId: string; notes: PrintedNotes }) {
  const t = useText(bookletLogs);
  const { photo } = usePrintPhotos(entryId, notes.blocks);
  return (
    <div data-visit-event-notes="">
      <h4 className="font-semibold">{t("visitNotes.notes")}</h4>
      <PrintNote text={notes.text} blocks={notes.blocks} photo={photo} />
    </div>
  );
}

function VisitSheet({
  note,
  headingId,
  now,
  timeZone,
  first,
}: {
  note: VisitNote;
  headingId: string;
  now: Date;
  timeZone: string;
  first: boolean;
}) {
  const t = useText(bookletLogs);
  const heading = useText(visitText)("heading");
  const language = useLanguage();
  const { list } = useFormat();
  const place = shownPlace(note.entry.place, note.providers);
  const providers = note.providers.map((p) => p.name);
  return (
    <section
      className={`space-y-3 ${first ? "" : "pt-6 print:break-before-page print:pt-0"}`}
      aria-labelledby={headingId}
      data-visit-notes={note.entry.id}
    >
      <BookletPageHeader title={t("visitNotes.title")} headingId={headingId} now={now} />
      <div className="space-y-0.5" data-visit-event="">
        <h3 className="text-lg font-semibold" data-visit-field="title">
          {upcomingTitle({ kind: EVENT_KIND, title: note.entry.title }, language)}
        </h3>
        <p data-visit-field="when">{visitWhen(note.entry, timeZone, language)}</p>
        {place && <p data-visit-field="place">{place.text}</p>}
        {providers.length > 0 && (
          <p data-visit-field="providers">{t("visitNotes.with", { providers: list(providers) })}</p>
        )}
      </div>
      {note.summary && (
        <div className="break-inside-avoid" data-visit-summary="" aria-label={heading}>
          <VisitPrepLines lines={note.summary} />
        </div>
      )}
      {note.questions.length > 0 && (
        <div data-visit-questions="">
          <h4 className="font-semibold">{t("visitNotes.questions")}</h4>
          <ul className="list-disc space-y-0.5 ps-6">
            {note.questions.map((todo) => (
              <li key={todo.id} className="break-inside-avoid" data-visit-question={todo.id}>
                {todo.title}
              </li>
            ))}
          </ul>
        </div>
      )}
      {note.notes && <EventNotes entryId={note.entry.id} notes={note.notes} />}
    </section>
  );
}

function VisitNotesSheet({ initial, now }: BookletSheetProps<VisitNotesRows>) {
  const baseId = useId();
  const group = useGroup();
  const timeZone = safeZone(group.recipient?.timeZone);
  const notes = useMemo(() => {
    const order = upcomingOrderIn(timeZone);
    return [...initial.notes].sort((a, b) => order(a.entry, b.entry));
  }, [initial.notes, timeZone]);
  const t = useText(bookletLogs);

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-3 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={`${baseId}-0`}
      data-booklet-visit-notes=""
    >
      {notes.length === 0 && (
        <>
          <BookletPageHeader title={t("visitNotes.title")} headingId={`${baseId}-0`} now={now} />
          <p data-visit-none="">{t("schedule.noEvents", { days: VISIT_NOTES_DAYS })}</p>
        </>
      )}
      {notes.map((note, i) => (
        <VisitSheet
          key={note.entry.id}
          note={note}
          headingId={`${baseId}-${i}`}
          now={now}
          timeZone={timeZone}
          first={i === 0}
        />
      ))}
    </article>
  );
}

export const page: BookletPage<VisitNotesRows> = {
  id: "visit-notes",
  order: 100,
  ...describedPage((words) => {
    const t = words.of(bookletLogs);
    return {
      title: t("visitNotes.title"),
      purpose: t("visitNotes.purpose"),
      marks: null,
    };
  }),
  orientation: "portrait",
  visible: () => true,
  load: async (db, groupId, now) => {
    // The Planner's queries (a wider window), cut to the sheet's days.
    const queries = upcomingQueries(groupId, { kind: "event", author: null }, now);
    const [entryRows, contactRows] = await Promise.all([
      readRows<EntryRow>(db, queries.entries),
      readRows<ContactRow>(db, queries.contacts),
    ]);
    const until = now.getTime() + VISIT_NOTES_DAYS * DAY_MS;
    const entries = toTimelineEntries(entryRows).filter(
      (e) => !e.cancelledAt && isUpcoming(e, now) && new Date(e.occurredAt).getTime() < until,
    );
    const units = cachedSettings(db.userId).units;
    const words = activeWords();
    const notes = await Promise.all(
      entries.map(async (entry): Promise<VisitNote> => {
        const visitWindow = await loadVisitWindow(db, entry.id, now);
        const [prep, todoRows, docRows] = await Promise.all([
          loadVisitPrepData(db, { groupId, appointmentId: entry.id, window: visitWindow, units, now }),
          readRows<TodoRow>(db, entryTodosQuery(entry.id)),
          readRows<NoteDocRow>(db, documentPreviewQuery(entry.id)),
        ]);
        const own = printedNotes(docRows[0]);
        const open = toTodos(todoRows).filter((t) => !t.doneAt);
        return {
          entry: {
            id: entry.id,
            occurredAt: entry.occurredAt,
            timeZone: entry.timeZone,
            endsAt: entry.endsAt ?? null,
            allDay: entry.allDay ?? false,
            cancelledAt: null,
            title: entry.title,
            place: entry.place ?? null,
          },
          providers: contactRows
            .filter((c) => c.entry_id === entry.id && !c.deleted_at && c.name)
            .map((c) => ({ name: c.name ?? "", address: c.address ?? null })),
          // Prepared on the Event ("Prepare for this visit"), the summary is in its notes already.
          summary:
            own && hasVisitPrep(own.text)
              ? null
              : filledSummary(visitPrepSection(prep, visitWindow, undefined, words), words),
          notes: own,
          questions: todoOrder(open, now, prep.timeZone).map((t) => ({ id: t.id, title: t.title })),
        };
      }),
    );
    return { notes };
  },
  Sheet: VisitNotesSheet,
};
