import { nextTodoId } from "../domain/appointments/todoRepeat";
import { seriesVisitFallbackId, seriesVisitId } from "../domain/appointments";
import {
  builtInRoleRowId,
  conditionChangeId,
  conditionManagerId,
  doseSlotId,
  entryEventId,
  entryMedicationId,
  entryPersonId,
  entryNeedId,
  entryProviderId,
  providerPlaceId,
  entryTodoId,
  groupRoleId,
  hereOnlyRoleId,
  medicationChangeId,
  medicationConditionId,
  medicationKey,
  momentSlotKey,
  passKey,
  passMovedId,
  passRoundId,
  recordTagId,
  seriesHolderRoleId,
  symptomTypeId,
  TAG_COUNTER_LIMIT,
  tagId,
} from "../db/schema";

// How the demo copier (`demoCopyService`) treats each table with a `group_id`
// column. The coverage test fails on a table with that column and no entry
// here, so a new group table is classified before a demo copies it.

/** A template row as Postgres's `to_json` gives it: column names, ISO dates and times. */
export type TemplateRow = Record<string, unknown>;

/**
 * How a copy moves one row's dates: an instant (keeping its wall-clock time in
 * the row's zone), a calendar day, and a repeat rule (RRULE text), each by the
 * copy's days.
 */
export type DateMover = {
  instant: (iso: string) => string;
  date: (day: string) => string;
  rule: (rule: string) => string;
};

/** The mover that moves nothing: the template's own dates. */
export const UNMOVED: DateMover = { instant: (v) => v, date: (v) => v, rule: (v) => v };

/**
 * One way a row's id could be built: from the values `at` gives it and the
 * dates `move` gives it. With values and dates unchanged it must give the
 * template row's id (that's how the copier knows the row's id was built this
 * way); with each id in them swapped for its copy's and each date moved, it
 * gives the copy's id. `at` maps a whole value, so a stored role naming a group
 * role (`custom-<id>`) or a pass key (`pass:<id>`) maps too.
 */
export type Candidate = (at: (value: string) => string, move: DateMover) => string;

/**
 * A copied table's date and time columns (`date`, `timestamp`): each moved
 * with the copy or kept as it is. Times of day ("08:00") aren't dates. `json`
 * names, per JSON column, the paths of the dates inside it: dot-separated keys,
 * `*` for any one key or array element, `**` for any depth. `rules` names the
 * columns holding a repeat rule (RRULE text).
 */
export type DateRule = {
  move: readonly string[];
  keep?: readonly string[];
  json?: Readonly<Record<string, readonly string[]>>;
  rules?: readonly string[];
};

/** An id inside a row that no row holds (a dose round's, a repeating todo chain's), and how it could be built. */
export type LocalId = { id: string; candidates: Candidate[] };

export type CopyRule =
  | { how: "copy"; dates: DateRule }
  | {
      how: "derive";
      dates: DateRule;
      /** How the id is built (for readers; `candidates` does it). */
      derivation: string;
      /** The ways this row's id could be built; none matching: a fresh id. */
      candidates: (row: TemplateRow) => Candidate[];
      /** Ids inside the row that belong to the group though no row holds them. */
      localIds?: (row: TemplateRow) => LocalId[];
    }
  | { how: "skip"; why: string };

const text = (row: TemplateRow, column: string): string | null => {
  const value = row[column];
  return typeof value === "string" && value ? value : null;
};

const details = (row: TemplateRow): Record<string, unknown> => {
  const value = row.details;
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
};

const detail = (row: TemplateRow, key: string): string | null => {
  const value = details(row)[key];
  return typeof value === "string" && value ? value : null;
};

/** Every non-null of `values`. */
const present = <T>(values: readonly (T | null | undefined)[]): T[] =>
  values.filter((v): v is T => v !== null && v !== undefined);

/** The times a change entry's id may have been keyed by: its occurrence, then its row's own times. */
const changeTimes = (row: TemplateRow) => present([text(row, "occurred_at"), text(row, "created_at")]);

/** The days a dose's slot or round may be keyed by: two either side of its UTC day (a zone moves it by one, a slot's window by one more). */
const daysAround = (at: string): string[] => {
  const ms = new Date(at).getTime();
  if (Number.isNaN(ms)) return [];
  return [-2, -1, 0, 1, 2].map((d) => new Date(ms + d * 86_400_000).toISOString().slice(0, 10));
};

/** The minute `at` falls in, as ISO 8601 (an interval dose's or an as-needed round's moment). */
const minuteOf = (at: string): string | null => {
  const ms = new Date(at).getTime();
  return Number.isNaN(ms) ? null : new Date(Math.floor(ms / 60_000) * 60_000).toISOString();
};

/** The pattern of one uuid, for the demo copier's regexes. */
export const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** The uuid values at the top of an entry's details: the medication, condition or pass a change entry is about. */
const detailIds = (row: TemplateRow) =>
  Object.values(details(row)).filter(
    (v): v is string => typeof v === "string" && new RegExp(`^${UUID_PATTERN}$`, "i").test(v),
  );

/** A change entry's ids: the medication's, condition's or pass's change at one of its times. */
const changeCandidates = (row: TemplateRow): Candidate[] =>
  detailIds(row).flatMap((source) =>
    changeTimes(row).flatMap((time): Candidate[] => [
      (at, move) => medicationChangeId(at(source), move.instant(time)),
      (at, move) => conditionChangeId(at(source), move.instant(time)),
      (at, move) => passMovedId(at(source), move.instant(time)),
    ]),
  );

/** A dose's slot ids: its medication, a day near it, its slot (its pass, time or moment) and its answer. */
const doseCandidates = (row: TemplateRow): Candidate[] => {
  const medication = detail(row, "medicationId");
  const status = detail(row, "status");
  const occurred = text(row, "occurred_at");
  if (row.kind !== "dose" || !medication || !status || !occurred) return [];
  const pass = detail(row, "passId");
  const time = detail(row, "scheduledFor");
  const moment = minuteOf(occurred);
  const slots = present<Candidate>([
    pass ? (at) => at(pass) : null,
    time ? () => time : null,
    moment ? (_, move) => momentSlotKey(move.instant(moment)) : null,
  ]);
  return daysAround(occurred).flatMap((day) =>
    slots.map(
      (slot): Candidate =>
        (at, move) =>
          doseSlotId(
            at(medication),
            move.date(day),
            slot(at, move),
            status as Parameters<typeof doseSlotId>[3],
          ),
    ),
  );
};

/** A dose's round (`passLogId`): its pass key (the pass's, or its medication's at its time or moment) on a day near it. */
const roundIds = (row: TemplateRow): LocalId[] => {
  const round = detail(row, "passLogId");
  const occurred = text(row, "occurred_at");
  if (!round || !occurred) return [];
  const pass = detail(row, "passId");
  const medication = detail(row, "medicationId");
  const time = detail(row, "scheduledFor");
  const moment = minuteOf(occurred);
  const keys = present<Candidate>([
    pass ? (at) => passKey(at(pass)) : null,
    pass && moment ? (at, move) => passKey(at(pass), move.instant(moment)) : null,
    medication && time ? (at) => medicationKey(at(medication), time) : null,
    medication && moment ? (at, move) => medicationKey(at(medication), move.instant(moment)) : null,
  ]);
  const candidates = daysAround(occurred).flatMap((day) =>
    keys.map(
      (key): Candidate =>
        (at, move) =>
          passRoundId(key(at, move), move.date(day)),
    ),
  );
  return [{ id: round, candidates }];
};

/** A series visit's ids: its series and day. */
const visitCandidates = (row: TemplateRow): Candidate[] => {
  const series = text(row, "series_id");
  const day = text(row, "series_day");
  if (!series || !day) return [];
  return [
    (at, move) => seriesVisitId(at(series), move.date(day)),
    (at, move) => seriesVisitFallbackId(at(series), move.date(day)),
  ];
};

const link =
  (build: (a: string, b: string) => string, a: string, b: string) =>
  (row: TemplateRow): Candidate[] => {
    const first = text(row, a);
    const second = text(row, b);
    return first && second ? [(at) => build(at(first), at(second))] : [];
  };

const skip = (why: string): CopyRule => ({ how: "skip", why });

/** A date rule moving every row's `created_at` and `updated_at`, and `more`. */
const moved = (more: readonly string[] = [], rest: Omit<DateRule, "move"> = {}): DateRule => ({
  move: ["created_at", "updated_at", ...more],
  ...rest,
});

const copy = (dates: DateRule = moved()): CopyRule => ({ how: "copy", dates });

/** The template group's own row's (`care_group`, copied by its id, not a `group_id`). */
export const DEMO_GROUP_DATES: DateRule = moved();

/** Whether `path` (keys and array indexes) inside a JSON value matches one of `patterns` (`DateRule.json`). */
export const namesDatePath = (patterns: readonly string[], path: readonly string[]) => {
  const matches = (pattern: readonly string[], at: readonly string[]): boolean => {
    if (!pattern.length) return !at.length;
    const [head, ...rest] = pattern;
    if (head === "**") return matches(rest, at) || (at.length > 0 && matches(pattern, at.slice(1)));
    return at.length > 0 && (head === "*" || head === at[0]) && matches(rest, at.slice(1));
  };
  return patterns.some((p) => matches(p.split("."), path));
};

/** An ISO date-time ("2026-12-16T09:30…"). */
export const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
/** An ISO calendar date ("2026-12-16"). */
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Every table with a `group_id` column, by name. */
export const DEMO_COPY_REGISTRY: Readonly<Record<string, CopyRule>> = {
  appointment_series: copy(moved(["deleted_at", "starts_on", "topped_up_through"], { rules: ["rule"] })),
  appointment_series_role: {
    how: "derive",
    dates: moved(),
    derivation: "seriesHolderRoleId(series, role, member, saved person or neither)",
    candidates: (row) => {
      const series = text(row, "series_id");
      const role = text(row, "role");
      const user = text(row, "user_id");
      const contact = text(row, "contact_id");
      if (!series || !role) return [];
      return [
        (at) =>
          seriesHolderRoleId(at(series), at(role) as never, {
            userId: user && at(user),
            contactId: contact && at(contact),
          }),
      ];
    },
  },
  care_group_member: copy(moved(["emergency_dropped_at"])),
  care_period: copy(moved(["deleted_at", "started_at"])),
  care_recipient: copy(
    moved(["no_known_allergies_at", "no_known_conditions_at"], { keep: ["date_of_birth"] }),
  ),
  care_recipient_details: copy(),
  care_recipient_home: copy(),
  care_recipient_home_address: copy(),
  condition_manager: {
    how: "derive",
    dates: moved(),
    derivation: "conditionManagerId(condition, provider)",
    candidates: link(conditionManagerId, "condition_id", "provider_id"),
  },
  // Keyed afresh by the copier: a new group key for each copy group, wrapped for it.
  group_file_key: copy({ move: ["created_at"] }),
  group_role: {
    how: "derive",
    dates: moved(),
    derivation:
      "groupRoleId(group, name), hereOnlyRoleId(group, entry, name) or builtInRoleRowId(group, built-in)",
    candidates: (row) => {
      const group = text(row, "group_id");
      const name = text(row, "name");
      const entry = text(row, "entry_id");
      const builtin = text(row, "builtin");
      if (!group) return [];
      return [
        ...(name ? [(at: (v: string) => string) => groupRoleId(at(group), name)] : []),
        ...(name && entry ? [(at: (v: string) => string) => hereOnlyRoleId(at(group), at(entry), name)] : []),
        ...(builtin ? [(at: (v: string) => string) => builtInRoleRowId(at(group), builtin as never)] : []),
      ];
    },
  },
  medication: copy(
    moved(["deleted_at", "started_on", "stopped_on", "last_filled_on"], { json: { schedule: ["startsAt"] } }),
  ),
  medication_condition: {
    how: "derive",
    dates: moved(),
    derivation: "medicationConditionId(medication, condition)",
    candidates: link(medicationConditionId, "medication_id", "condition_id"),
  },
  medication_pass: copy(moved(["deleted_at"], { json: { timing: ["startsAt"] } })),
  member_contact_notice: skip("unanswered notices of the template's members"),
  member_contact_share: copy(),
  note_document: {
    how: "derive",
    dates: moved([], { json: { editors: ["*"] } }),
    derivation: "its owner's id (entry, provider, medication, care period or todo)",
    candidates: (row) =>
      present(
        ["entry_id", "provider_id", "medication_id", "care_period_id", "todo_id"].map((c) => text(row, c)),
      ).map(
        (owner): Candidate =>
          (at) =>
            at(owner),
      ),
  },
  note_update: copy(),
  provider: copy(moved(["deleted_at"])),
  provider_place: {
    how: "derive",
    dates: moved(),
    derivation: "providerPlaceId(provider, place)",
    candidates: link(providerPlaceId, "provider_id", "place_id"),
  },
  recipient_allergy: copy(moved(["deleted_at"])),
  recipient_condition: copy(moved(["deleted_at"])),
  // Each file key wrapped again by the copier for the copy's group and id; the copy
  // shares the template's stored bytes, naming the id they were sealed under.
  recipient_document: copy(moved(["deleted_at"])),
  // Under its file's id, so it maps with the file's.
  recipient_document_text: copy(),
  record_tag: {
    how: "derive",
    dates: moved(),
    derivation: "recordTagId(tag, entry, todo, provider or medication)",
    candidates: (row) => {
      const tag = text(row, "tag_id");
      const record = present(
        ["entry_id", "todo_id", "provider_id", "medication_id"].map((c) => text(row, c)),
      )[0];
      return tag && record ? [(at) => recordTagId(at(tag), at(record))] : [];
    },
  },
  symptom_type: {
    how: "derive",
    dates: moved(["archived_at"]),
    derivation: "symptomTypeId(group, name)",
    candidates: (row) => {
      const group = text(row, "group_id");
      const name = text(row, "name");
      return group && name ? [(at) => symptomTypeId(at(group), name)] : [];
    },
  },
  tag: {
    how: "derive",
    dates: moved(),
    derivation: "tagId(group, name key, counter): a renamed tag's id, from a former name, is fresh",
    candidates: (row) => {
      const group = text(row, "group_id");
      const key = text(row, "name_key");
      if (!group || !key) return [];
      return Array.from(
        { length: TAG_COUNTER_LIMIT },
        (_, counter): Candidate =>
          (at) =>
            tagId(at(group), key, counter),
      );
    },
  },
  timeline_entry: {
    how: "derive",
    dates: moved(["deleted_at", "occurred_at", "ends_at", "cancelled_at", "series_day"], {
      json: { details: ["**"] },
    }),
    derivation:
      "a change entry's medicationChangeId, conditionChangeId or passMovedId (its subject and time); " +
      "a dose's doseSlotId (medication, day, slot, answer); a series visit's seriesVisitId " +
      "(or its fallback); others fresh. A dose's round (passLogId) is passRoundId(pass key, day)",
    candidates: (row) => [...changeCandidates(row), ...doseCandidates(row), ...visitCandidates(row)],
    localIds: roundIds,
  },
  timeline_entry_member: {
    how: "derive",
    dates: moved(),
    derivation: "entryPersonId(entry, role, member or saved person); a typed name: fresh",
    candidates: (row) => {
      const entry = text(row, "entry_id");
      const role = text(row, "role");
      const user = text(row, "user_id");
      const contact = text(row, "contact_id");
      if (!entry || !role || (!user && !contact)) return [];
      return [
        (at) =>
          entryPersonId(at(entry), at(role) as never, {
            userId: user && at(user),
            contactId: contact && at(contact),
          })!,
      ];
    },
  },
  timeline_entry_need: {
    how: "derive",
    dates: moved(),
    derivation: "entryNeedId(entry, role)",
    candidates: (row) => {
      const entry = text(row, "entry_id");
      const role = text(row, "role");
      return entry && role ? [(at) => entryNeedId(at(entry), at(role) as never)] : [];
    },
  },
  timeline_entry_provider: {
    how: "derive",
    dates: moved(),
    derivation: "entryProviderId(entry, provider)",
    candidates: link(entryProviderId, "entry_id", "provider_id"),
  },
  timeline_entry_todo: {
    how: "derive",
    dates: moved(),
    derivation: "entryTodoId(entry, todo)",
    candidates: link(entryTodoId, "entry_id", "todo_id"),
  },
  timeline_entry_event: {
    how: "derive",
    dates: moved(),
    derivation: "entryEventId(entry, event)",
    candidates: link(entryEventId, "entry_id", "event_id"),
  },
  timeline_entry_medication: {
    how: "derive",
    dates: moved(),
    derivation: "entryMedicationId(entry, medication)",
    candidates: link(entryMedicationId, "entry_id", "medication_id"),
  },
  todo: {
    how: "derive",
    dates: moved(["deleted_at", "done_at", "due_on", "repeat_starts_on"], { rules: ["repeat_rule"] }),
    derivation:
      "a later occurrence's nextTodoId(chain, due day); others fresh. The chain id maps as a todo's",
    candidates: (row) => {
      const chain = text(row, "repeat_id");
      const due = text(row, "due_on");
      return chain && due ? [(at, move) => nextTodoId(at(chain), move.date(due))] : [];
    },
    localIds: (row) => present([text(row, "repeat_id")]).map((id) => ({ id, candidates: [] })),
  },

  // Its symptoms' ids are in its JSON, where each is swapped for its copy's too.
  sheet_choice: copy(),
  printed_sheet: skip("sheets printed from the template: a visitor holds no such paper"),
  access_code_redemption: skip("a staff code's use by its redeemer: evidence, not care data"),
  assistant_request: skip("a member's own assistant requests (no assistant in the demo)"),
  calendar_sync_job: skip("Google Calendar work (no Google in the demo)"),
  care_group_consent: skip("a joiner's consent: evidence of a real join"),
  care_group_invite: skip("invites (none in the demo)"),
  care_group_join_request: skip("join requests (none in the demo)"),
  connector_grant: skip("a member's AI connector (none in the demo)"),
  connector_import: skip("an assistant's imports (no assistant in the demo)"),
  connector_import_key: skip("an assistant's import ids (no assistant in the demo)"),
  google_calendar_connection: skip("Google Calendar (none in the demo)"),
  google_oauth_state: skip("a Google sign-in in progress (none in the demo)"),
  member_calendar_setting: skip("a member's calendar feed and reminders (none in the demo)"),
  app_invite: skip("invites through an app (no apps in the demo)"),
  registered_app_group: skip("apps turned on for a group (no apps in the demo)"),
  registered_app_member: skip("roles in an app (no apps in the demo)"),
  reminder_override: skip("a member's own reminder choices (no reminders in the demo)"),
  usage_event: skip("usage counts, not care data"),
};
