import type { TimelineEntryKind } from "@caretook/data/schema";

import { TAG_PARAM } from "@caretook/data/schema";
import { SEARCH_MAX_LENGTH } from "@caretook/data/domain";

// The timeline's URL: its search (`?q=<text>`) and the jump to one day
// (`?day=`), read and changed here, and the names of the parameters its
// filter choices are in. The choices themselves (kinds, authors, types, tags,
// When) are read and changed in `timelineFilterSet.ts`, each parameter
// repeated for any of. No React or database here. Unit-tested in web:unit.
//
// - A change keeps every choice, and every parameter this module doesn't own,
//   as it stands.
// - A change that changes nothing returns the search as it was.

export const KIND_PARAM = "kind";
export const AUTHOR_PARAM = "author";
export const QUERY_PARAM = "q";
export const VITAL_PARAM = "vital";
export const SYMPTOM_PARAM = "symptom";
export const PERIOD_PARAM = "period";
/** A jump to one day (`?day=YYYY-MM-DD`, the viewer's): read by `readDay`, not a filter. */
export const DAY_PARAM = "day";

/**
 * The kinds the timeline lists and filters by. A kind left out of here is
 * stored and synced but skipped by the timeline (`SHOWN_KINDS_SQL`), until it
 * can render it. New kinds are appended.
 */
export const TIMELINE_KINDS = [
  "note",
  "symptom",
  "event",
  "vital",
  "dose",
  "medicationChange",
  "conditionChange",
  "nutrition",
  "labResults",
  "paperwork",
] as const satisfies readonly TimelineEntryKind[];

/** The kinds whose Kind choice shows only while there are entries of it (`filterChoices`); the rest always show. */
export const KINDS_SHOWN_WHEN_USED = [
  "nutrition",
  "labResults",
  "paperwork",
] as const satisfies readonly TimelineEntryKind[];

export const isTimelineKind = (value: string | null): value is (typeof TIMELINE_KINDS)[number] =>
  (TIMELINE_KINDS as readonly string[]).includes(value ?? "");

const ROW_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A row id in a URL (a UUID, any case): an author or a care period. Whether it exists isn't checked here. */
export const isRowId = (value: string | null | undefined): value is string => !!value && ROW_ID.test(value);

/** Search text as the URL keeps it: trimmed, capped, with runs of spaces as one. */
export const normalizeQuery = (value: string | null | undefined) =>
  (value ?? "").replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX_LENGTH).trim();

/** The search text in a search string (`location.search`, with or without the `?`), or "" for none. */
export const readQuery = (search: string) => normalizeQuery(new URLSearchParams(search).get(QUERY_PARAM));

const BEFORE_QUERY = [KIND_PARAM, AUTHOR_PARAM];
const AFTER_QUERY = [PERIOD_PARAM, VITAL_PARAM, SYMPTOM_PARAM, TAG_PARAM];

/**
 * `search` with its text replaced: kinds, authors, then the text, the period, the types and the tags, every value as
 * it stands, then whatever else was there, but the day: a changed search starts again from the newest entry.
 */
const withQuery = (search: string, q: string) => {
  const params = new URLSearchParams(search);
  const out = new URLSearchParams();
  const move = (key: string) => {
    for (const value of params.getAll(key)) out.append(key, value);
    params.delete(key);
  };
  BEFORE_QUERY.forEach(move);
  if (q) out.set(QUERY_PARAM, q);
  AFTER_QUERY.forEach(move);
  params.delete(QUERY_PARAM);
  params.delete(DAY_PARAM);
  for (const [key, value] of params) out.append(key, value);
  const text = out.toString();
  return text ? `?${text}` : "";
};

/** Search for `q` (trimmed and capped); blank text clears the search. Every choice stays. */
export const setQuery = (search: string, q: string) => {
  const next = normalizeQuery(q);
  return next === readQuery(search) ? search : withQuery(search, next);
};

/** No search; every choice (a care period too) stays. */
export const clearQuery = (search: string) => setQuery(search, "");

/** A real calendar day written `YYYY-MM-DD` ("2026-02-30" isn't). */
const isCalendarDay = (value: string | null): value is string => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

/**
 * The day the timeline is jumped to, or null. A malformed or impossible date
 * reads as no jump, as does a day after `today` (the viewer's) or a `?day=`
 * beside a search, since a jump ends a search.
 */
export const readDay = (search: string, today: string) => {
  const params = new URLSearchParams(search);
  const day = params.get(DAY_PARAM);
  return isCalendarDay(day) && day <= today && !normalizeQuery(params.get(QUERY_PARAM)) ? day : null;
};

/** Jump to `day`: every choice (a care period too) stays, the search ends. An invalid day changes nothing. */
export const setDay = (search: string, day: string) => {
  if (!isCalendarDay(day)) return search;
  const params = new URLSearchParams(withQuery(search, ""));
  params.set(DAY_PARAM, day);
  return `?${params.toString()}`;
};

/** Back to the newest entries; the filters stay. */
export const clearDay = (search: string) => {
  const params = new URLSearchParams(search);
  if (!params.has(DAY_PARAM)) return search;
  params.delete(DAY_PARAM);
  const text = params.toString();
  return text ? `?${text}` : "";
};
