import type { Language } from "@caretook/data/language";
import type { TimelineEntryKind, VitalType } from "@caretook/data/schema";

import { entryWords, labelWords } from "@caretook/data/i18n";
import { entryKind, entryKinds } from "@caretook/data/labels/timeline";
import { vital as vitalLabel } from "@caretook/data/labels/vitals";

import { formatDate, formatDayLabel, formatOrList, formatTime } from "../core/format";
import { activeLanguage } from "../i18n/text";
import { activeWords } from "../i18n/useWords";
import { isUnnamedEvent } from "../live-notes/liveEntry";
import { entrySince, sinceText } from "./entrySince";
import { dayKeyIn, shiftDayKey } from "./timelineDays";

// The timeline's words for entries: link and menu names, and the empty list.
// Pure, so web:unit tests it.

type Labelled = {
  kind: TimelineEntryKind;
  title: string | null;
  occurredAt: string;
  details?: unknown;
  timeZone?: string;
};

/** A condition's since, in the long form ("2018", "March 2018"), when its entry is dated by one. */
const sinceOf = (entry: Labelled, words: ReturnType<typeof activeWords>) => {
  const since = entrySince({
    kind: entry.kind,
    details: (entry.details ?? null) as never,
    occurredAt: entry.occurredAt,
    timeZone: entry.timeZone ?? "UTC",
  });
  return since ? sinceText(since, words, "long") : null;
};

/** A sentence that names the entry by its title, else by its kind. The default title is stored in English. */
const named = (sentence: "label" | "open" | "edit", entry: Labelled, language: Language) => {
  const words = activeWords(language);
  const t = words.of(entryWords);
  const since = sinceOf(entry, words);
  if (since) return t(`${sentence}.conditionSince`, { since });
  const time = formatTime(entry.occurredAt, language);
  if (!entry.title) return t(`${sentence}.${entry.kind}`, { time });
  const title = isUnnamedEvent(entry.kind, entry.title)
    ? labelWords({ entryKind }, "event", words)
    : entry.title;
  return t(`${sentence}.titled`, { title, time });
};

/** A short name for the entry: its title, else its kind, and its time ("PT visit at 9:30 AM"). */
export const entryLabel = (entry: Labelled, language = activeLanguage()) => named("label", entry, language);

/**
 * A row's day where rows aren't grouped by day (a provider's linked entries):
 * "Today", "Yesterday" or "Tomorrow", else "Jun 9", with the year when it's
 * not this year ("Jun 9, 2025"), in `timeZone`.
 */
export const rowDayLabel = (iso: string, timeZone: string, now: Date, language = activeLanguage()) => {
  // Days and years are compared by day key, a machine format.
  const key = dayKeyIn(iso, timeZone);
  const today = dayKeyIn(now.toISOString(), timeZone);
  if ([-1, 0, 1].some((days) => shiftDayKey(today, days) === key))
    return formatDayLabel(iso, timeZone, now, language);
  const style = key.slice(0, 4) === today.slice(0, 4) ? "monthDay" : "monthDayYear";
  return formatDate(iso, style, timeZone, language);
};

/** The name of a row's open link: "Open note at 9:30 AM", or "Edit …" for an edit sheet. */
export const openLabel = (entry: Labelled, sheet: boolean, language = activeLanguage()) =>
  named(sheet ? "edit" : "open", entry, language);

/** The name of an entry's ⋯ menu: "Actions for symptom at 9:30 AM". */
export const actionsLabel = (entry: Labelled, language = activeLanguage()) => {
  const words = activeWords(language);
  const since = sinceOf(entry, words);
  if (since) return words.of(entryWords)("actions.conditionSince", { since });
  return words.of(entryWords)(`actions.${entry.kind}`, { time: formatTime(entry.occurredAt, language) });
};

/** What is on over an empty timeline, as its line names it: each list any of, empty for none. */
export type EmptyTimelineFilters = {
  kinds?: readonly TimelineEntryKind[];
  /** Vital types, named only under the vital kind alone. */
  vitals?: readonly VitalType[];
  /** The chosen catalog names, named only under the symptom kind alone. */
  symptomNames?: readonly string[];
  /** Who logged them, by name. */
  authors?: readonly string[];
  tags?: readonly string[];
  /** The search's text. */
  q?: string;
};

/**
 * What an empty timeline says, naming the filters that are on: "No symptoms
 * by Alex Rivera yet.", "No notes or doses on the timeline yet." With a
 * search: "No symptoms by Alex Rivera match “fall”." With vital types: "No
 * blood pressure readings yet." With symptom types: "No pain or nausea on the
 * timeline yet." With a tag: "No notes tagged “Knee” on the timeline yet."
 */
export const emptyTimelineText = (
  { kinds = [], vitals = [], symptomNames = [], authors = [], tags = [], q }: EmptyTimelineFilters = {},
  language = activeLanguage(),
) => {
  const words = activeWords(language);
  const t = words.of(entryWords);
  const anyOf = (names: readonly string[]) => formatOrList(names, language);
  const only = kinds.length === 1 ? kinds[0] : null;
  const what =
    only === "vital" && vitals.length
      ? t("empty.readings", {
          vital: anyOf(vitals.map((vital) => lowerFirst(labelWords({ vital: vitalLabel }, vital, words)))),
        })
      : only === "symptom" && symptomNames.length
        ? anyOf(symptomNames.map(lowerFirst))
        : kinds.length
          ? anyOf(kinds.map((kind) => labelWords({ entryKinds }, kind, words).toLowerCase()))
          : t("empty.entries");
  const author = anyOf(authors);
  const tag = anyOf(tags.map((name) => `“${name}”`));
  if (q) {
    if (tag)
      return author
        ? t("empty.matchTaggedBy", { what, tag, author, q })
        : t("empty.matchTagged", { what, tag, q });
    return author ? t("empty.matchBy", { what, author, q }) : t("empty.match", { what, q });
  }
  if (tag) return author ? t("empty.taggedBy", { what, tag, author }) : t("empty.tagged", { what, tag });
  if (author) return t("empty.by", { what, author });
  return kinds.length ? t("empty.all", { what }) : t("empty.nothing");
};

/** A label as a sentence's middle has it: "Knee pain" is "knee pain". */
const lowerFirst = (label: string) => `${label.charAt(0).toLowerCase()}${label.slice(1)}`;
