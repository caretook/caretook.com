import type { EntryCondition } from "./timeline.sync";

import { ENTRY_DEFAULT_ROLES, rolesFor, takesCustomRoles } from "@caretook/data/domain";
import { historyCutoff } from "../appointments/upcoming";
import { contactMemberSql } from "../providers/heldContact.sync";
import { toLocalTimestamp } from "./timeline.sync";
import { TIMELINE_KINDS } from "./timelineFilters";

// The timeline's filter choices as one SQL condition over `timeline_entry`
// (`EntryFilters.narrow`), and the When choice as a time range. Any of within
// a section, all of across sections. Pure, so web:unit tests it.

/** A time range: ISO 8601, `from` inclusive, `to` exclusive; null for no bound. */
export type WhenRange = { from: string | null; to: string | null };

/** One Involved choice: a member or a saved person by their own id (both UUIDs, so one never reads as the other), or a typed name. */
export type InvolvedChoice = { personId: string } | { name: string };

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
 * An entry whose logger is Involved in it: a vital, or a given dose, with no
 * row in Gave or Measured that fits it (`peopleOf`; a stray Measured on a
 * dose, or Gave on a vital, names no one), or a nutrition entry with no row
 * that fits it at all.
 */
export const LOGGERS_OWN = `(((timeline_entry.kind = 'vital' OR (timeline_entry.kind = 'dose' AND ${DOSE_GIVEN})) AND NOT EXISTS (SELECT 1 ${MEMBER_ROW} AND m.role IN (${quoted(ENTRY_DEFAULT_ROLES)}) AND ${FITTING_ROW})) OR (timeline_entry.kind = 'nutrition' AND NOT EXISTS (SELECT 1 ${MEMBER_ROW} AND ${FITTING_ROW})))`;

/** Who a role row `m` names: a member, whether by account or as the saved person linked to them, else a saved person. */
export const PERSON_ID = `coalesce(m.user_id, ${contactMemberSql("m")}, m.contact_id)`;

/** The characters JS `trim()` takes off (white space and line ends), as SQLite's `char()`. */
const TRIM_CHARS = `char(${[
  0x9, 0xa, 0xb, 0xc, 0xd, 0x20, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007,
  0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
].join(", ")})`;

/** A role row's typed name `m.name`, trimmed as `foldName` trims it. */
export const TRIMMED_NAME = `trim(m.name, ${TRIM_CHARS})`;

/** A typed name as the Involved filter compares it: trimmed, in lower case (any letter, not just ASCII). */
export const foldName = (name: string) => name.trim().toLowerCase();

/**
 * A GLOB that a trimmed name matches when it folds to `folded`, a character
 * at a time (SQLite's `lower` folds ASCII letters only): a letter matches
 * itself or its capital, a GLOB sign only itself.
 */
const foldedGlob = (folded: string) =>
  [...folded]
    .map((ch) => {
      const upper = ch.toUpperCase();
      if (upper !== ch && [...upper].length === 1) return `[${ch}${upper}]`;
      return "*?[".includes(ch) ? `[${ch}]` : ch;
    })
    .join("");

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
 * Involved: a role row naming one of the members or saved people, or one of the typed names
 * (as `foldName` folds them, on both sides); in a role that fits the entry;
 * or a vital or given dose one of the members logged, with no Gave or
 * Measured row that fits it.
 */
const involvedCondition = (involved: readonly InvolvedChoice[]): EntryCondition | null => {
  const people = involved.flatMap((c) => ("personId" in c ? [c.personId] : []));
  const names = involved.flatMap((c) => ("name" in c && foldName(c.name) ? [foldName(c.name)] : []));
  const terms: string[] = [];
  const params: unknown[] = [];
  if (people.length) {
    terms.push(
      `EXISTS (SELECT 1 ${MEMBER_ROW} AND ${PERSON_ID} IN (${marks(people)}) AND ${FITTING_ROW})`,
      `(timeline_entry.created_by IN (${marks(people)}) AND ${LOGGERS_OWN})`,
    );
    params.push(...people, ...people);
  }
  if (names.length) {
    terms.push(
      `EXISTS (SELECT 1 ${MEMBER_ROW} AND m.user_id IS NULL AND m.contact_id IS NULL AND (${names.map(() => `${TRIMMED_NAME} GLOB ?`).join(" OR ")}) AND ${FITTING_ROW})`,
    );
    params.push(...names.map(foldedGlob));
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
 * Where a When preset ends at `now`: the history's cutoff (`historyCutoff`,
 * where Upcoming starts), that end included as the history has it, so
 * nothing ahead shows or counts under "the last N".
 */
export const presetEnd = (now: Date) => new Date(Date.parse(historyCutoff(now)) + 1).toISOString();

/**
 * The range a When choice covers: a preset is "the last N", from `now` back
 * to the history's end at `until` (`presetEnd`), or with no end for a null
 * `until` (the list, whose history ends at its own live cutoff, so nothing
 * logged since `now` falls outside); custom days from the first's midnight
 * to the midnight after the last, on this device's calendar (a range given
 * backwards is turned round); a care period's `periodRange`, handed in (null
 * when it isn't known). Null for no choice.
 */
export const whenRange = (
  when: TimelineWhen | null,
  now: Date,
  periodRange: WhenRange | null = null,
  until: Date | null = now,
): WhenRange | null => {
  if (!when) return null;
  if ("period" in when) return periodRange;
  if ("preset" in when) {
    const from =
      when.preset === "3m"
        ? monthsBack(now, 3)
        : new Date(now.getTime() - (when.preset === "7d" ? 7 : 30) * DAY_MS);
    return { from: from.toISOString(), to: until && presetEnd(until) };
  }
  const [first, last] =
    when.from && when.to && when.from > when.to ? [when.to, when.from] : [when.from, when.to];
  const range = { from: deviceMidnight(first), to: deviceMidnight(last, 1) };
  return range.from || range.to ? range : null;
};
