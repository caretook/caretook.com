import type { TimelineEntryKind } from "@caretook/data/schema";
import type { EntryTiming } from "../../../../lib/appointments/upcoming";
import type { EventDraft } from "../../../../lib/assistant/quickEntryDraft";
import type { LiveEntryKind } from "../../../../lib/live-notes/liveEntry";
import type { EntryPageData } from "./loadEntry";

import type { TFunction } from "i18next";
import type { Words } from "@caretook/data/i18n";

import { entryPage, ENGLISH, labelWords } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { isLiveEntryKind, isUnnamedEvent, titleField } from "../../../../lib/live-notes/liveEntry";

// The entry page's pure decisions: what it's called, what the title region
// shows, and when the title chips appear. No React or database; unit-tested
// in web:unit (so imports stay relative).

/** The kind whose words the page uses (`actionsLabel`, `saved`, …): its own, else a note's. */
export const wordsKind = (kind: TimelineEntryKind): LiveEntryKind => (isLiveEntryKind(kind) ? kind : "note");

/**
 * The page's heading (and the read-only title): the title, else "New note"
 * on a draft, else the kind's label ("Note"). A saved, unnamed event says
 * when it is ("Upcoming event", "Past event"); `timing` is an event's only.
 * `words` default to English, the language of the tests and the server.
 */
export const entryHeading = (
  label: string,
  title: string | null | undefined,
  draft: boolean,
  timing?: EntryTiming,
  words: Words = ENGLISH,
): string => {
  const say = words.of(entryPage);
  if (!draft && timing && timing !== "now" && isUnnamedEvent("event", title))
    return say(timing === "upcoming" ? "heading.upcoming" : "heading.past");
  if (title || !draft) return title || label;
  // A draft's kind is the one whose label it was given: one of the kinds with a page.
  const isFor = (kind: LiveEntryKind) => label === labelWords({ entryKind }, kind, words);
  if (isFor("event")) return say("heading.newEvent");
  return say(isFor("labResults") ? "heading.newLabResults" : "heading.newNote");
};

/** What the title region shows: an editable field (and what's in it), or the heading as text. */
export type TitleState =
  | { editable: true; value: string; placeholder: string; required?: true }
  | { editable: false; value?: undefined; placeholder?: undefined; required?: undefined };

/**
 * Writers name notes, events and lab results here, until the entry is deleted. An unnamed
 * event (saved as "Event") shows an empty field asking for a title. A draft
 * event's title is required (it's what saves it).
 */
export const titleState = ({
  kind,
  title,
  saved,
  canWrite,
  deleted,
  t,
}: {
  kind: TimelineEntryKind;
  title: string | null;
  /** Whether the entry is stored (not a draft). */
  saved: boolean;
  /** Whether you may change its title (`LiveEntry.canEditFields`). */
  canWrite: boolean;
  deleted: boolean;
  /** The words of the title's placeholder (`entryShell`); English without. */
  t?: TFunction<"entryShell">;
}): TitleState => {
  if (!canWrite || deleted || !isLiveEntryKind(kind)) return { editable: false };
  return {
    editable: true,
    ...titleField(kind, title, saved, t),
    ...(kind === "event" && !saved && { required: true }),
  };
};

/** Suggested names show while an editable event is unnamed and nothing is typed in the field. */
export const showTitleChips = ({
  editable,
  kind,
  title,
  typed,
}: {
  editable: boolean;
  kind: TimelineEntryKind;
  title: string | null;
  typed: string;
}): boolean => editable && isUnnamedEvent(kind, title) && typed.trim() === "";

/**
 * The field a page opened by quick entry's save puts the cursor in: the one
 * with nothing in it, the title first. An unnamed event's title field is
 * empty ("Event" isn't shown in it). Null when both are filled.
 */
export const landingField = ({
  kind,
  title,
  hasText,
}: {
  kind: TimelineEntryKind;
  title: string | null;
  /** Whether its document has text. */
  hasText: boolean;
}): "title" | "text" | null => {
  if (!title?.trim() || isUnnamedEvent(kind, title)) return "title";
  return hasText ? null : "text";
};

/**
 * A new event's page opened from quick entry (its draft in history state):
 * the draft's id, title, time, all day, place and providers, on top of
 * `?provider=`'s. Anything else (a stored entry, a note, no draft) is the
 * page's data as it was. Nothing is written here.
 */
export const withEventDraft = (
  data: EntryPageData,
  draft: EventDraft | null,
  words: Words = ENGLISH,
): EntryPageData =>
  !draft || !data.isNew || data.entry.kind !== "event"
    ? data
    : {
        ...data,
        withProviders: [...new Set([...data.withProviders, ...draft.providerIds])],
        entry: {
          ...data.entry,
          id: draft.id ?? data.entry.id,
          title: draft.title,
          occurredAt: draft.occurredAt,
          timeZone: draft.timeZone,
          allDay: draft.allDay,
          place: draft.place,
        },
        heading: entryHeading(labelWords({ entryKind }, "event", words), draft.title, true, undefined, words),
      };

/**
 * The outline of the header's ghost buttons (People, when it happened, how it
 * repeats): dashed. Their hover fill is the kit's ghost one.
 */
export const ENTRY_OUTLINE = "border-base-300 border border-dashed";

/**
 * The header's small tappable facts (when it happened, how it repeats): on
 * the kit's small ghost pill (a `Button`, a `Popover`'s trigger), the People
 * button's `ENTRY_OUTLINE`, growing taller when a long date wraps.
 */
export const ENTRY_CHIP = `${ENTRY_OUTLINE} h-auto min-h-8 gap-1 text-start`;
