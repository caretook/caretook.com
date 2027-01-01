import type { CSSProperties, ReactNode } from "react";
import type { NoteSectionLine } from "@caretook/data/domain";
import type { Language } from "@caretook/data/language";
import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { TimedEntry } from "~/lib/appointments/upcoming";
import type { ContactRow } from "~/lib/appointments/upcomingQueries.sync";
import type { PhotoSize } from "~/components/entry/PrintNote";
import type { FlowListBand } from "~/components/print/SheetFlow";
import type { NoteBlock } from "~/lib/live-notes/noteRichText";
import type { NoteDocRow } from "~/lib/live-notes/notes.sync";
import type { EntryRow } from "~/lib/timeline/timeline.sync";
import type { TodoRow } from "~/lib/todos/todos.sync";

import { describedPage } from "~/lib/booklet/booklet";
import { dateTimeFormat, todoOrder } from "@caretook/data/domain";
import { bookletLogs, medicationPrint, visitText } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { photoIds, PrintNote, usePrintPhotos } from "~/components/entry/PrintNote";
import { useHoldPrint } from "~/components/print/controls";
import { VisitPrepLines } from "~/components/visitPrep/VisitPrepLines";
import { cachedSettings } from "~/lib/app-shell/me";
import { useGroup } from "~/lib/app-shell/group";
import { shownPlace } from "~/lib/appointments/entryPlace";
import { isUpcoming, listedDay, upcomingOrderIn } from "~/lib/appointments/upcoming";
import { upcomingQueries } from "~/lib/appointments/upcomingQueries.sync";
import { timeRange, upcomingTitle } from "~/lib/appointments/upcomingLabels";
import { coversVisit, filledSummary, visitPrepSection } from "~/lib/appointments/visitPrep";
import { loadVisitPrepData, loadVisitWindow } from "~/lib/appointments/visitPrep.sync";
import { localeFor } from "~/lib/i18n/locale";
import { activeLanguage, textOf } from "~/lib/i18n/text";
import { useFormat } from "~/lib/i18n/useFormat";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { PaperText } from "~/components/print/PaperText";
import { AGAIN, SheetFlow } from "~/components/print/SheetFlow";
import { sheetType } from "~/components/print/sheetType";
import { bandsLoad, joinPieces, textPieces } from "~/lib/booklet/sheetFlow";
import {
  COLUMN_GAP_MM,
  headHeight,
  itemHeight,
  itemOf,
  lineOf,
  scaleOf,
  SHEET_MM,
  typeStep,
} from "~/lib/booklet/typeStep";
import { activeWords } from "~/lib/i18n/useWords";
import { joinNotePieces, notePieceLoad, notePieces } from "~/lib/live-notes/notePieces";
import { documentPreviewQuery, previewRichText, previewText } from "~/lib/live-notes/notes.sync";
import { readRows, toTimelineEntries } from "~/lib/timeline/timeline.sync";
import { entryTodosQuery } from "~/lib/todos/entryTodos.sync";
import { toTodos } from "~/lib/todos/todos.sync";
import { BookletArticle } from "../BookletArticle";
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
  /** "Since your last visit", or null when it has nothing beyond the heading and the current medications, or the notes hold one that still covers it. */
  summary: NoteSectionLine[] | null;
  /** Its own notes, formatted (`blocks` null when they can't be read: `text` prints), or null when it has none. */
  notes: PrintedNotes | null;
  /** Its open linked todos, in the Todos tab's order. */
  questions: { id: string; title: string }[];
};

type VisitNotesRows = { notes: VisitNote[] };

const visitDay = (entry: TimedEntry, timeZone: string, language: Language) =>
  dateTimeFormat(localeFor(language), {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: listedDay(entry, timeZone).zone,
  }).format(new Date(entry.occurredAt));

/** An Event's day and time on paper: "Tuesday, June 9 · 10:30 AM–11:15 AM", in the recipient's zone. */
export const visitWhen = (entry: TimedEntry, timeZone: string, language: Language = activeLanguage()) =>
  textOf(bookletLogs)("visitNotes.when", {
    day: visitDay(entry, timeZone, language),
    time: timeRange(entry, { timeZone }, language),
    lng: language,
  });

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

/** A note's own text and headings at the sheet's type: an entry's print has them larger. Set on the whole note, for a bullet's mark too: one taller than its text makes the line higher than the count's. */
const NOTES_TYPE =
  "print:[&_[data-rich-text]]:leading-[1.32]! print:[&_:is(h1,h2,h3,h4,h5,h6)]:text-[length:calc(var(--type,1)*10.5pt)]! print:[&_:is(h1,h2,h3,h4,h5,h6)]:leading-[1.32]! print:[&_:is(h1,h2,h3,h4,h5,h6)]:mt-[0.6em]! print:[&_:first-child]:mt-0!";

const MM_PER_PIXEL = 25.4 / 96;
/** The tallest a photo prints (`print:max-h-[6in]`), and the height counted for one not drawn yet. */
const TALLEST_MM = 6 * 25.4;
const UNDRAWN_MM = 62;

/** An Event's notes as the sheet's bands count them: their load, and how a part of them prints. */
const notesParts = (
  notes: PrintedNotes | null,
  width: number,
  { sizes, isLine }: { sizes: ReadonlyMap<string, PhotoSize>; isLine: (id: string | null) => boolean },
  photo: (id: string | null) => ReactNode,
) => {
  if (!notes) return { items: [], render: () => null };
  const { text, blocks } = notes;
  if (!blocks) {
    const pieces = textPieces(text);
    return {
      items: pieces.map((piece, i) => itemOf([lineOf(piece.text)], i && piece.opens ? 2.2 : 0)),
      render: (from: number, to: number) => (
        <PrintNote text={joinPieces(pieces.slice(from, to))} blocks={null} photo={photo} />
      ),
    };
  }
  const pieces = notePieces(blocks);
  const heightOf = (id: string | null) => {
    const size = id ? sizes.get(id) : undefined;
    if (!size) return isLine(id) ? null : UNDRAWN_MM;
    return Math.min(TALLEST_MM, (Math.min(width, size.width * MM_PER_PIXEL) * size.height) / size.width);
  };
  return {
    items: pieces.map((piece, i) => notePieceLoad(piece, pieces[i - 1], heightOf)),
    render: (from: number, to: number) => (
      <PrintNote text={text} blocks={joinNotePieces(pieces.slice(from, to))} photo={photo} />
    ),
  };
};

/** The summary's two thirds of a printed sheet, beside the questions and notes. */
const SUMMARY_MM = ((SHEET_MM.width - COLUMN_GAP_MM) * 2) / 3;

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
  const print = useText(medicationPrint);
  const heading = useText(visitText)("heading");
  const language = useLanguage();
  const { list } = useFormat();
  const place = shownPlace(note.entry.place, note.providers);
  const providers = note.providers.map((p) => p.name);
  const when = visitWhen(note.entry, timeZone, language);
  const withText = providers.length > 0 && t("visitNotes.with", { providers: list(providers) });
  const own = note.questions.length > 0 || !!note.notes;
  const beside = (note.summary?.length ?? 0) > 1 && own;
  const [title, ...lines] = note.summary ?? [];
  const summary: FlowListBand = {
    key: "summary",
    width: beside ? SUMMARY_MM : SHEET_MM.width,
    columns: 2,
    title: itemOf([lineOf(title?.text ?? "", 9.5)], 2),
    heading: (again) =>
      title &&
      (again ? (
        <p className={`text-sm font-semibold print:pb-[2mm] ${sheetType.group} ${AGAIN}`}>
          {print("list.continued", { title: title.text })}
        </p>
      ) : (
        <VisitPrepLines lines={[title]} />
      )),
    // A part may run over to the next column between two of its bullets.
    items: lines.map((line, i) => {
      const goesOn = lines[i + 1]?.style === "bullet";
      if (line.style === "bullet") return itemOf([lineOf(`-- ${line.text}`)], goesOn ? 0 : 2);
      return { ...itemOf([lineOf(line.text)], goesOn ? 0 : 2), heading: goesOn };
    }),
    // A bullet's own subheading: the last line before it that is none.
    under: (item) => {
      let heading = item;
      while (lines[heading]?.style === "bullet") heading -= 1;
      return heading >= 0 && heading < item ? heading : undefined;
    },
    wrap: (children) => (
      <div className="min-w-0 space-y-1.5 print:space-y-0" data-visit-summary="" aria-label={heading}>
        {children}
      </div>
    ),
    screen: "space-y-1.5",
    render: (from, to, again) => (
      <>
        {again !== undefined && lines[again] && (
          <p className={`text-sm font-medium ${sheetType.group} ${AGAIN}`}>
            {print("list.continued", { title: lines[again].text })}
          </p>
        )}
        <VisitPrepLines lines={lines.slice(from, to)} />
      </>
    ),
  };
  const ownWidth = beside ? SHEET_MM.width - SUMMARY_MM - COLUMN_GAP_MM : SHEET_MM.width;
  /** A list's own heading, and as it is said again where the list goes on. */
  const headingWith = (words: string) => (again: boolean) => {
    const Heading = again ? "p" : "h4";
    return (
      <Heading className={`font-semibold ${sheetType.group} ${again ? AGAIN : ""}`}>
        {again ? print("list.continued", { title: words }) : words}
      </Heading>
    );
  };
  const { photo, settled, sizes, isLine } = usePrintPhotos(
    note.entry.id,
    note.notes?.blocks ?? null,
    "print:max-h-[6in]",
  );
  useHoldPrint(note.notes !== null && !settled);
  const questions: FlowListBand = {
    key: "questions",
    width: ownWidth,
    columns: 1,
    title: itemOf([lineOf("-", 9.5)], 0),
    heading: headingWith(t("visitNotes.questions")),
    items: note.questions.map((todo) => itemOf([lineOf(`-- ${todo.title}`)], 0)),
    wrap: (children) => <div data-visit-questions="">{children}</div>,
    screen: "",
    render: (from, to) => (
      <ul className="list-disc space-y-0.5 ps-6 print:space-y-0 print:ps-[1.3em]">
        {note.questions.slice(from, to).map((todo) => (
          <li key={todo.id} className="break-inside-avoid" data-visit-question={todo.id}>
            <PaperText>{todo.title}</PaperText>
          </li>
        ))}
      </ul>
    ),
  };
  const notes: FlowListBand = {
    key: "notes",
    width: ownWidth,
    columns: 1,
    title: itemOf([lineOf("-", 9.5)], 0),
    heading: headingWith(t("visitNotes.notes")),
    wrap: (children) => (
      <div className={NOTES_TYPE} data-visit-event-notes="">
        {children}
      </div>
    ),
    screen: "",
    ...notesParts(note.notes, ownWidth, { sizes, isLine }, photo),
  };
  const sides = [
    lines.length ? [summary] : [],
    [...(note.questions.length ? [questions] : []), ...(note.notes ? [notes] : [])],
  ].filter((bands) => bands.length > 0);
  const eventLoad = itemOf(
    [lineOf("-", 10.5), lineOf([when, place?.text, withText].filter(Boolean).join("    "), 9)],
    4.6,
  );
  const step = typeStep([[{ width: SHEET_MM.width, items: [eventLoad] }], sides.map(bandsLoad)]);
  return (
    <section
      className={`space-y-3 print:space-y-0 ${sheetType.body} ${first ? "" : "pt-6 print:break-before-page print:pt-0"}`}
      style={{ "--type": scaleOf(step) } as CSSProperties}
      aria-labelledby={headingId}
      data-visit-notes={note.entry.id}
      data-type-step={step}
    >
      <BookletPageHeader title={t("visitNotes.title")} headingId={headingId} now={now} />
      <div
        className="print:border-base-content/55 space-y-0.5 print:mt-[4mm] print:mb-[3mm] print:space-y-0 print:border-b print:pb-[1.6mm]"
        data-visit-event=""
      >
        <h3 className={`text-lg font-semibold ${sheetType.boxHeading}`} data-visit-field="title">
          {upcomingTitle({ kind: EVENT_KIND, title: note.entry.title }, language)}
        </h3>
        <div className={`print:flex print:flex-wrap print:gap-x-[4mm] ${sheetType.small}`}>
          <p data-visit-field="when">
            <PaperText>{when}</PaperText>
          </p>
          {place && <p data-visit-field="place">{place.text}</p>}
          {withText && <p data-visit-field="providers">{withText}</p>}
        </div>
      </div>
      <SheetFlow
        sides={sides}
        // Until a photo is drawn its height isn't known, so nothing is counted on to fit under it.
        spill={photoIds(note.notes?.blocks ?? null).every((id) => sizes.has(id) || isLine(id))}
        step={step}
        title={t("visitNotes.title")}
        whose={`${upcomingTitle({ kind: EVENT_KIND, title: note.entry.title }, language)} · ${visitDay(note.entry, timeZone, language)}`}
        top={headHeight(step) + itemHeight(eventLoad, SHEET_MM.width, scaleOf(step))}
        template={beside ? "print:grid-cols-[2fr_1fr]" : ""}
        gap="space-y-3"
      />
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
    <BookletArticle
      headingId={`${baseId}-0`}
      className="space-y-3 print:space-y-[4mm]"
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
    </BookletArticle>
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
          // Prepared on the Event ("Prepare for this visit") with nothing logged since, the summary is in its notes already.
          summary:
            own && coversVisit(own.text, prep, visitWindow, words)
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
