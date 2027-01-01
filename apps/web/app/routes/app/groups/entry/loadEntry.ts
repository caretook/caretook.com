import type { TimelineEntryKind } from "@caretook/data/schema";
import type { SyncDb } from "~/lib/sync";
import type { NoteDocParts } from "~/lib/live-notes/notes.sync";
import type { EntryPageRow } from "~/lib/timeline/entryPage.sync";

import { entryKind } from "@caretook/data/labels/timeline";
import { entryTiming } from "~/lib/appointments/upcoming";
import { canHaveNoteDocument } from "@caretook/data/schema";
import { data } from "react-router";
import { startAtFrom } from "~/lib/timeline/urls";
import { WHEN_PICK } from "~/lib/live-notes/urls";
import { isFlagOn } from "~/lib/app-shell/flags";
import { localTimeZone } from "~/lib/core/format";
import { activeWords } from "~/lib/i18n/useWords";
import { labelWords } from "@caretook/data/i18n";
import { isLiveEntryKind, NEW_ENTRY } from "~/lib/live-notes/liveEntry";
import { readNoteStart } from "~/lib/live-notes/notes.sync";
import { readEntryRows, readLiveProviderId } from "~/lib/timeline/entryPage.sync";
import { toTimelineEntry } from "~/lib/timeline/timeline.sync";
import { entryHeading } from "./entryPage";

/** What the page starts from: a stored entry, or a draft with an id made here. */
export type EntryDraft = {
  id: string;
  kind: TimelineEntryKind;
  title: string | null;
  occurredAt: string;
  timeZone: string;
  /** An event draft's all day and place (quick entry's, `withEventDraft`); a stored entry's are live. */
  allDay: boolean;
  place: string | null;
};

export type EntryPageData = {
  isNew: boolean;
  /** A draft opened as `?when=pick` (Add appointment, Add reminder): the time chip opens first. */
  pickDay: boolean;
  /**
   * A new appointment's providers, linked once it's saved: `?provider=` (from
   * their page), and a quick entry draft's (`withEventDraft`). Empty for none.
   */
  withProviders: string[];
  entry: EntryDraft;
  heading: string;
  hasDocument: boolean;
  initial: NoteDocParts;
  /** Starting rows for the live query (stable, so it doesn't reset each render). */
  entryRows: EntryPageRow[];
};

const notFound = () => data("Not found", { status: 404 });

/**
 * The entry, its document and pending updates, or a new draft
 * (`entryId` = `new`, `kind` from `?kind=`, `?when=pick` to ask for the
 * day first, `?provider=` for an appointment with them, and `?at=` to start at that time). Anything not on the device, not
 * a kind with a page, or (for a draft) not allowed (a paper's while its flag is off), is a 404.
 */
export async function loadEntry(
  db: SyncDb,
  {
    groupId,
    entryId,
    kind,
    when = null,
    withProvider = null,
    at = null,
    canLog,
  }: {
    groupId: string;
    entryId: string;
    kind: string | null;
    when?: string | null;
    withProvider?: string | null;
    /** A draft's start time (`?at=<ISO>`, a past day's +); now when missing or not a time. */
    at?: string | null;
    /** The group context's `canLog`: a draft is only for someone who logs care. */
    canLog: boolean;
  },
): Promise<EntryPageData> {
  // The heading is for the tab's title (the page builds its own where it shows it): the words in use as it loads.
  const words = activeWords();
  if (entryId === NEW_ENTRY) {
    // A paper is started only while its flag is on; one that exists always opens (below).
    if (!isLiveEntryKind(kind) || !canLog || (kind === "paperwork" && !isFlagOn("paperwork")))
      throw notFound();
    // Only a live provider in this group; anything else is dropped.
    const provider =
      kind === "event" && withProvider ? await readLiveProviderId(db, withProvider, groupId) : null;
    return {
      isNew: true,
      // Only events are dated ahead, so only they open the picker.
      pickDay: when === WHEN_PICK && kind === "event",
      withProviders: provider ? [provider] : [],
      entry: {
        id: crypto.randomUUID(),
        kind,
        title: null,
        occurredAt: startAtFrom(at ? { at } : undefined) ?? new Date().toISOString(),
        timeZone: localTimeZone(),
        allDay: false,
        place: null,
      },
      heading: entryHeading(labelWords({ entryKind }, kind, words), null, true, undefined, words),
      hasDocument: false,
      initial: { snapshot: null, updates: [] },
      entryRows: [],
    };
  }

  const entryRows = await readEntryRows(db, entryId, groupId);
  const entry = entryRows[0] ? toTimelineEntry(entryRows[0]) : null;
  if (!entry || !canHaveNoteDocument(entry.kind)) throw notFound();

  const { hasDocument, initial } = await readNoteStart(db, entryId, groupId);

  const { id, title, occurredAt, timeZone } = entry;
  return {
    isNew: false,
    pickDay: false,
    withProviders: [],
    entry: {
      id,
      kind: entry.kind,
      title,
      occurredAt,
      timeZone,
      allDay: !!entry.allDay,
      place: entry.place ?? null,
    },
    heading: entryHeading(
      labelWords({ entryKind }, entry.kind, words),
      title,
      false,
      entry.kind === "event" ? entryTiming(entry, new Date()) : undefined,
      words,
    ),
    hasDocument,
    initial,
    entryRows,
  };
}
