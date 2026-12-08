import type { EntryCondition } from "./timeline.sync";

import { ENTRY_DEFAULT_ROLES, rolesFor, takesCustomRoles } from "@caretook/data/domain";
import { historyCutoff } from "../appointments/upcoming";
import { toLocalTimestamp } from "./timeline.sync";
import { TIMELINE_KINDS } from "./timelineFilters";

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

const quoted = (values: readonly string[]) => values.map((v) => `'${v}'`).join(", ");

/** A dose that was given: only it has a Gave (`rolesForEntry`). */
const DOSE_GIVEN = "json_extract(timeline_entry.details, '$.status') = 'given'";

/**
 * A role row `m` that fits its entry, as `peopleOf` reads rows (`rolesFor`):
 * any role on a note (each reads as With); on an event its roles or a
 * group's own; on a dose Gave only while it was given; nothing on a kind
 * that takes no people.
 */
export const FITTING_ROW = `(${TIMELINE_KINDS.flatMap((kind) => {
  if (kind === "note") return ["timeline_entry.kind = 'note'"];
  const always = rolesFor(kind, { doseGiven: false });
  const givenOnly = rolesFor(kind).filter((role) => !always.includes(role));
  const fits = [
    ...(always.length ? [`m.role IN (${quoted(always)})`] : []),
    ...(givenOnly.length ? [`(m.role IN (${quoted(givenOnly)}) AND ${DOSE_GIVEN})`] : []),
    ...(takesCustomRoles(kind) ? ["m.role GLOB 'custom-*'"] : []),
  ];
  return fits.length ? [`(timeline_entry.kind = '${kind}' AND (${fits.join(" OR ")}))`] : [];
}).join(" OR ")})`;

/**
 * A dose or vital whose Gave or Measured is its logger's (`peopleOf`): a
 * vital, or a given dose, with no row in that role.
 */
export const LOGGERS_OWN = `((timeline_entry.kind = 'vital' OR (timeline_entry.kind = 'dose' AND ${DOSE_GIVEN})) AND NOT EXISTS (SELECT 1 ${MEMBER_ROW} AND m.role IN (${quoted(ENTRY_DEFAULT_ROLES)})))`;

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
 * in a role that fits the entry; or a vital or given dose one of the members
 * logged, with no Gave or Measured row.
 */
const involvedCondition = (involved: readonly InvolvedChoice[]): EntryCondition | null => {
  const users = involved.flatMap((c) => ("userId" in c ? [c.userId] : []));
  const names = involved.flatMap((c) => ("name" in c && c.name.trim() ? [c.name.trim()] : []));
  const terms: string[] = [];
  const params: unknown[] = [];
  if (users.length) {
    terms.push(
      `EXISTS (SELECT 1 ${MEMBER_ROW} AND m.user_id IN (${marks(users)}) AND ${FITTING_ROW})`,
      `(timeline_entry.created_by IN (${marks(users)}) AND ${LOGGERS_OWN})`,
    );
    params.push(...users, ...users);
  }
  if (names.length) {
    terms.push(
      `EXISTS (SELECT 1 ${MEMBER_ROW} AND m.user_id IS NULL AND lower(trim(m.name)) IN (${names.map(() => "lower(?)").join(", ")}) AND ${FITTING_ROW})`,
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

/** The When presets (`?when=`), the last 7 days, 30 days or 3 months. */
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

/**
 * `now` moved back whole months on this device's calendar, as custom days are
 * read: the clock time kept, the day kept or clamped to the month's last.
 */
const monthsBack = (now: Date, months: number) => {
  const [year, month] = [now.getFullYear(), now.getMonth() - months];
  const last = new Date(year, month + 1, 0).getDate();
  return new Date(
    year,
    month,
    Math.min(now.getDate(), last),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    now.getMilliseconds(),
  );
};

/**
 * The range a When choice covers: a preset is "the last N", from `now` back
 * to the history's end (`historyCutoff`, where Upcoming starts; that end
 * included, as the history has it), so nothing just logged falls outside and
 * nothing ahead counts; custom days from the first's midnight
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
    return { from: from.toISOString(), to: new Date(Date.parse(historyCutoff(now)) + 1).toISOString() };
  }
  const [first, last] =
    when.from && when.to && when.from > when.to ? [when.to, when.from] : [when.from, when.to];
  const range = { from: deviceMidnight(first), to: deviceMidnight(last, 1) };
  return range.from || range.to ? range : null;
};
