import type { NoteSectionLine } from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";
import type { Language } from "@caretook/data/language";
import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { TimedEntry } from "~/lib/appointments/upcoming";
import type { ContactRow } from "~/lib/appointments/upcomingQueries.sync";
import type { EntryRow } from "~/lib/timeline/timeline.sync";
import type { TodoRow } from "~/lib/todos/todos.sync";

import { todoOrder } from "@caretook/data/domain";
import { bookletLogs, visitText } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { VisitPrepLines } from "~/components/visitPrep/VisitPrepLines";
import { cachedSettings } from "~/lib/app-shell/me";
import { useGroup } from "~/lib/app-shell/group";
import { shownPlace } from "~/lib/appointments/entryPlace";
import { isUpcoming, listedDay, upcomingOrderIn } from "~/lib/appointments/upcoming";
import { upcomingQueries } from "~/lib/appointments/upcomingQueries.sync";
import { timeRange, upcomingTitle } from "~/lib/appointments/upcomingLabels";
import { visitPrepSection } from "~/lib/appointments/visitPrep";
import { loadVisitPrepData, loadVisitWindow } from "~/lib/appointments/visitPrep.sync";
import { localeFor } from "~/lib/i18n/locale";
import { activeLanguage, textOf } from "~/lib/i18n/text";
import { useFormat } from "~/lib/i18n/useFormat";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { activeWords } from "~/lib/i18n/useWords";
import { readRows, toTimelineEntries } from "~/lib/timeline/timeline.sync";
import { entryTodosQuery } from "~/lib/todos/entryTodos.sync";
import { toTodos } from "~/lib/todos/todos.sync";
import { BookletPageHeader } from "../BookletPageHeader";
import { MarksLine, MedicationChangeRows, WriteInLines } from "../WriteIn";

// The booklet's visit notes: one sheet of paper per Event in the next two
// weeks (not cancelled), soonest first, to take to the visit and write on.
// Each sheet: the Event (title, day and time, place, providers); visit
// prep's "Since your last visit" summary when it has something to say;
// Questions (the Event's open linked todos, each with answer lines, then
// blank question and answer pairs); medication change rows; follow-up lines.
// With no Events, one blank sheet to fill in by hand. Read once at open: the
// summary is worked out then, as the visit prep sheet does it.

/** How far ahead the sheet looks for Events, in days. */
export const VISIT_NOTES_DAYS = 14;
const DAY_MS = 86_400_000;
/** Answer lines under each question. */
export const ANSWER_LINES = 2;
/** Blank question and answer pairs after the Event's todos. */
export const BLANK_QUESTIONS = 3;
/** Medication change rows on each sheet. */
export const VISIT_MED_CHANGE_ROWS = 3;
/** Follow-up lines at the foot of each sheet. */
export const FOLLOW_UP_LINES = 4;

/** One upcoming Event's sheet, as read at open. */
export type VisitNote = {
  entry: TimedEntry & { title: string | null; place: string | null };
  /** Its live linked providers' names and addresses, in link order. */
  providers: { name: string; address: string | null }[];
  /** "Since your last visit", or null when it has nothing beyond the heading and the current medications. */
  summary: NoteSectionLine[] | null;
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
  const day = new Intl.DateTimeFormat(localeFor(language), {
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

/** The blank sheet's lines, by their key in `bookletLogs` (`visitNotes.blank`). */
const BLANK_FIELDS = ["event", "when", "place", "provider"] as const;
const EVENT_KIND = "event";

function Label({ children }: { children: string }) {
  return <p className="text-base-content/70 pt-2 text-xs font-semibold uppercase">{children}</p>;
}

/** A question and its answer lines: a written one (a todo's title) or a blank one to write in. */
function Question({ todo }: { todo?: { id: string; title: string } }) {
  const t = useText(bookletLogs);
  return (
    <div className="break-inside-avoid" data-visit-question={todo?.id ?? ""}>
      {todo ? (
        <p className="pt-2 font-medium" data-visit-field="question">
          {todo.title}
        </p>
      ) : (
        <>
          <Label>{t("visitNotes.question")}</Label>
          <WriteInLines count={1} />
        </>
      )}
      <Label>{t("visitNotes.answer")}</Label>
      <WriteInLines count={ANSWER_LINES} />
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
  note: VisitNote | null;
  headingId: string;
  now: Date;
  timeZone: string;
  first: boolean;
}) {
  const t = useText(bookletLogs);
  const heading = useText(visitText)("heading");
  const language = useLanguage();
  const { list } = useFormat();
  const place = note ? shownPlace(note.entry.place, note.providers) : null;
  const providers = note?.providers.map((p) => p.name) ?? [];
  return (
    <section
      className={`space-y-3 ${first ? "" : "pt-6 print:break-before-page print:pt-0"}`}
      aria-labelledby={headingId}
      data-visit-notes={note?.entry.id ?? ""}
    >
      <BookletPageHeader title={t("visitNotes.title")} headingId={headingId} now={now} />
      <MarksLine marks={t("visitNotes.marks")} />
      {note ? (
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
      ) : (
        <div data-visit-event="">
          {BLANK_FIELDS.map((field) => (
            <div key={field}>
              <Label>{t(`visitNotes.blank.${field}`)}</Label>
              <WriteInLines count={1} />
            </div>
          ))}
        </div>
      )}
      {note?.summary && (
        <div className="break-inside-avoid" data-visit-summary="" aria-label={heading}>
          <VisitPrepLines lines={note.summary} />
        </div>
      )}
      <div data-visit-questions="">
        <h4 className="font-semibold">{t("visitNotes.questions")}</h4>
        {note?.questions.map((todo) => (
          <Question key={todo.id} todo={todo} />
        ))}
        {Array.from({ length: BLANK_QUESTIONS }, (_, n) => (
          <Question key={`blank-${n}`} />
        ))}
      </div>
      <div className="break-inside-avoid space-y-1" data-visit-med-changes="">
        <h4 className="font-semibold">{t("visitNotes.medicationChanges")}</h4>
        <MedicationChangeRows count={VISIT_MED_CHANGE_ROWS} />
      </div>
      <div className="break-inside-avoid" data-visit-follow-ups="">
        <h4 className="font-semibold">{t("visitNotes.followUps")}</h4>
        <WriteInLines count={FOLLOW_UP_LINES} />
      </div>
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
  const sheets: (VisitNote | null)[] = notes.length ? notes : [null];

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-3 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={`${baseId}-0`}
      data-booklet-visit-notes=""
    >
      {sheets.map((note, i) => (
        <VisitSheet
          key={note?.entry.id ?? "blank"}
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
  // Read each time, so they follow the language.
  get title() {
    return textOf(bookletLogs)("visitNotes.title");
  },
  get purpose() {
    return textOf(bookletLogs)("visitNotes.purpose");
  },
  get marks() {
    return textOf(bookletLogs)("visitNotes.marks");
  },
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
        const [prep, todoRows] = await Promise.all([
          loadVisitPrepData(db, { groupId, appointmentId: entry.id, window: visitWindow, units, now }),
          readRows<TodoRow>(db, entryTodosQuery(entry.id)),
        ]);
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
          summary: filledSummary(visitPrepSection(prep, visitWindow, undefined, words), words),
          questions: todoOrder(open, now, prep.timeZone).map((t) => ({ id: t.id, title: t.title })),
        };
      }),
    );
    return { notes };
  },
  Sheet: VisitNotesSheet,
};
