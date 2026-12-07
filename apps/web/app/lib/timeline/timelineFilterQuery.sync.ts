import type { EntryCondition } from "./timeline.sync";
import type { TIMELINE_KINDS } from "./timelineFilters";

import { ENTRY_DEFAULT_ROLES } from "@caretook/data/domain";
import { toLocalTimestamp } from "./timeline.sync";

// The timeline's filter choices as one SQL condition over `timeline_entry`
// (`EntryFilters.narrow`), and the When choice as a time range. Any of within
// a section, all of across sections. Pure, so web:unit tests it.

/** A time range: ISO 8601, `from` inclusive, `to` exclusive; null for no bound. */
export type WhenRange = { from: string | null; to: string | null };

/** One Involved choice: a member by user id, or a typed name (no account). */
export type InvolvedChoice = { userId: string } | { name: string };

/** The timeline's filter choices. An empty list is "any"; a narrowing counts only while its kind is chosen. */
export type TimelineChoices = {
  /** The kinds, any of; empty for every kind. */
  kinds: readonly (typeof TIMELINE_KINDS)[number][];
  /** Vital types (a reading's `type`), any of, narrowing only the vital kind. */
  vitals: readonly string[];
  /** Symptom catalog rows (`symptom_type_id`), any of, narrowing only the symptom kind. */
  symptoms: readonly string[];
  /** Logged by: user ids (`created_by`), any of. */
  loggedBy: readonly string[];
  /** Involved: anyone holding a role on the entry, any of. */
  involved: readonly InvolvedChoice[];
  /** Tag ids (`record_tag`), any of. */
  tags: readonly string[];
  /** When, already resolved to a range (`whenRange`); null for any time. */
  when: WhenRange | null;
};

export const NO_CHOICES: TimelineChoices = {
  kinds: [],
  vitals: [],
  symptoms: [],
  loggedBy: [],
  involved: [],
  tags: [],
  when: null,
};

const marks = (values: readonly unknown[]) => values.map(() => "?").join(", ");

/** A person's role row on the entry (`timeline_entry_member`, the entry's group). */
const MEMBER_ROW =
  "FROM timeline_entry_member m WHERE m.entry_id = timeline_entry.id AND m.group_id = timeline_entry.group_id";

/** The kinds whose one default role (Gave, Measured) is the logger's while no row holds it. */
const LOGGER_KINDS = ["dose", "vital"] as const;

const kindsCondition = ({ kinds, vitals, symptoms }: TimelineChoices): EntryCondition | null => {
  if (!kinds.length) return null;
  const plain = kinds.filter(
    (k) => !(k === "vital" && vitals.length) && !(k === "symptom" && symptoms.length),
  );
  const terms: string[] = [];
  const params: unknown[] = [];
  if (plain.length) {
    terms.push(`timeline_entry.kind IN (${marks(plain)})`);
    params.push(...plain);
  }
  if (kinds.includes("vital") && vitals.length) {
    terms.push(
      `(timeline_entry.kind = 'vital' AND EXISTS (SELECT 1 FROM json_each(timeline_entry.details, '$.readings') r WHERE json_extract(r.value, '$.type') IN (${marks(vitals)})))`,
    );
    params.push(...vitals);
  }
  if (kinds.includes("symptom") && symptoms.length) {
    terms.push(
      `(timeline_entry.kind = 'symptom' AND timeline_entry.symptom_type_id IN (${marks(symptoms)}))`,
    );
    params.push(...symptoms);
  }
  return { sql: terms.length > 1 ? `(${terms.join(" OR ")})` : terms[0]!, params };
};

/**
 * Involved: a role row naming one of the members, or one of the typed names
 * (trimmed, in any letter case: SQLite's `lower` folds ASCII letters only);
 * or a dose or vital one of the members logged, with no Gave or Measured row.
 */
const involvedCondition = (involved: readonly InvolvedChoice[]): EntryCondition | null => {
  const users = involved.flatMap((c) => ("userId" in c ? [c.userId] : []));
  const names = involved.flatMap((c) => ("name" in c && c.name.trim() ? [c.name.trim()] : []));
  const terms: string[] = [];
  const params: unknown[] = [];
  if (users.length) {
    terms.push(
      `EXISTS (SELECT 1 ${MEMBER_ROW} AND m.user_id IN (${marks(users)}))`,
      `(timeline_entry.kind IN (${marks(LOGGER_KINDS)}) AND timeline_entry.created_by IN (${marks(users)}) AND NOT EXISTS (SELECT 1 ${MEMBER_ROW} AND m.role IN (${marks(ENTRY_DEFAULT_ROLES)})))`,
    );
    params.push(...users, ...LOGGER_KINDS, ...users, ...ENTRY_DEFAULT_ROLES);
  }
  if (names.length) {
    terms.push(
      `EXISTS (SELECT 1 ${MEMBER_ROW} AND m.user_id IS NULL AND lower(trim(m.name)) IN (${names.map(() => "lower(?)").join(", ")}))`,
    );
    params.push(...names);
  }
  if (!terms.length) return null;
  return { sql: `(${terms.join(" OR ")})`, params };
};

/** An `occurred_at` range (`WhenRange`), or null when it has neither bound. */
const whenCondition = (when: WhenRange | null): EntryCondition | null => {
  const terms: string[] = [];
  const params: unknown[] = [];
  if (when?.from) {
    terms.push("timeline_entry.occurred_at >= ?");
    params.push(toLocalTimestamp(when.from));
  }
  if (when?.to) {
    terms.push("timeline_entry.occurred_at < ?");
    params.push(toLocalTimestamp(when.to));
  }
  return terms.length ? { sql: terms.join(" AND "), params } : null;
};

/**
 * The choices as one condition (`EntryFilters.narrow`): kinds ORed, each with
 * its own narrowing; Logged by on `created_by`; Involved; tags through
 * `record_tag`; When on `occurred_at`. Sections are ANDed. Null when no
 * choice is on.
 */
export const choicesCondition = (choices: TimelineChoices): EntryCondition | null => {
  const parts = [
    kindsCondition(choices),
    choices.loggedBy.length
      ? { sql: `timeline_entry.created_by IN (${marks(choices.loggedBy)})`, params: [...choices.loggedBy] }
      : null,
    involvedCondition(choices.involved),
    choices.tags.length
      ? {
          sql: `timeline_entry.id IN (SELECT l.entry_id FROM record_tag l WHERE l.tag_id IN (${marks(choices.tags)}) AND l.group_id = timeline_entry.group_id)`,
          params: [...choices.tags],
        }
      : null,
    whenCondition(choices.when),
  ].filter((p): p is EntryCondition => p !== null);
  if (!parts.length) return null;
  return { sql: parts.map((p) => p.sql).join(" AND "), params: parts.flatMap((p) => p.params) };
};

/** The When presets (`?when=`), rolling back from now. */
export const WHEN_PRESETS = ["7d", "30d", "3m"] as const;
export type WhenPreset = (typeof WHEN_PRESETS)[number];

/**
 * The When choice: a preset; custom whole days (`YYYY-MM-DD`, either may be
 * missing); or a care period (its range resolved by the screen).
 */
export type TimelineWhen =
  { preset: WhenPreset } | { from: string | null; to: string | null } | { period: string };

const DAY_MS = 86_400_000;

/** Midnight starting `day` (`YYYY-MM-DD`) on this device's calendar, or null for a malformed day. */
const deviceMidnight = (day: string | null, plusDays = 0) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? "");
  if (!m) return null;
  const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + plusDays);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
};

/** `now` moved back whole calendar months (UTC), the day kept or clamped to the month's last. */
const monthsBack = (now: Date, months: number) => {
  const at = new Date(now);
  const day = at.getUTCDate();
  at.setUTCDate(1);
  at.setUTCMonth(at.getUTCMonth() - months);
  const last = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate();
  at.setUTCDate(Math.min(day, last));
  return at;
};

/**
 * The range a When choice covers: a preset from `now` back (no end, so
 * nothing just logged falls outside); custom days from the first's midnight
 * to the midnight after the last, on this device's calendar (a range given
 * backwards is turned round); a care period's `periodRange`, handed in (null
 * when it isn't known). Null for no choice.
 */
export const whenRange = (
  when: TimelineWhen | null,
  now: Date,
  periodRange: WhenRange | null = null,
): WhenRange | null => {
  if (!when) return null;
  if ("period" in when) return periodRange;
  if ("preset" in when) {
    const from =
      when.preset === "3m"
        ? monthsBack(now, 3)
        : new Date(now.getTime() - (when.preset === "7d" ? 7 : 30) * DAY_MS);
    return { from: from.toISOString(), to: null };
  }
  const [first, last] =
    when.from && when.to && when.from > when.to ? [when.to, when.from] : [when.from, when.to];
  const range = { from: deviceMidnight(first), to: deviceMidnight(last, 1) };
  return range.from || range.to ? range : null;
};
