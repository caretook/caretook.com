import { nextTodoId } from "../domain/appointments/todoRepeat";
import { seriesVisitFallbackId, seriesVisitId } from "../domain/appointments";
import {
  builtInRoleRowId,
  conditionChangeId,
  conditionManagerId,
  doseSlotId,
  entryMemberId,
  entryNeedId,
  entryProviderId,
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
  seriesRoleId,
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
 * One way a row's id could be built: from the values `at` gives it. With
 * values unchanged it must give the template row's id (that's how the copier
 * knows the row's id was built this way); with each id in them swapped for its
 * copy's, it gives the copy's id. `at` maps a whole value, so a stored role
 * naming a group role (`custom-<id>`) or a pass key (`pass:<id>`) maps too.
 */
export type Candidate = (at: (value: string) => string) => string;

/** An id inside a row that no row holds (a dose round's, a repeating todo chain's), and how it could be built. */
export type LocalId = { id: string; candidates: Candidate[] };

export type CopyRule =
  | { how: "copy" }
  | {
      how: "derive";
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
      (at) => medicationChangeId(at(source), time),
      (at) => conditionChangeId(at(source), time),
      (at) => passMovedId(at(source), time),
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
    moment ? () => momentSlotKey(moment) : null,
  ]);
  return daysAround(occurred).flatMap((day) =>
    slots.map(
      (slot): Candidate =>
        (at) =>
          doseSlotId(at(medication), day, slot(at), status as Parameters<typeof doseSlotId>[3]),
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
    pass && moment ? (at) => passKey(at(pass), moment) : null,
    medication && time ? (at) => medicationKey(at(medication), time) : null,
    medication && moment ? (at) => medicationKey(at(medication), moment) : null,
  ]);
  const candidates = daysAround(occurred).flatMap((day) =>
    keys.map(
      (key): Candidate =>
        (at) =>
          passRoundId(key(at), day),
    ),
  );
  return [{ id: round, candidates }];
};

/** A series visit's ids: its series and day. */
const visitCandidates = (row: TemplateRow): Candidate[] => {
  const series = text(row, "series_id");
  const day = text(row, "series_day");
  if (!series || !day) return [];
  return [(at) => seriesVisitId(at(series), day), (at) => seriesVisitFallbackId(at(series), day)];
};

const link =
  (build: (a: string, b: string) => string, a: string, b: string) =>
  (row: TemplateRow): Candidate[] => {
    const first = text(row, a);
    const second = text(row, b);
    return first && second ? [(at) => build(at(first), at(second))] : [];
  };

const skip = (why: string): CopyRule => ({ how: "skip", why });
const copy: CopyRule = { how: "copy" };

/** Every table with a `group_id` column, by name. */
export const DEMO_COPY_REGISTRY: Readonly<Record<string, CopyRule>> = {
  appointment_series: copy,
  appointment_series_role: {
    how: "derive",
    derivation: "seriesRoleId(series, role, member or null)",
    candidates: (row) => {
      const series = text(row, "series_id");
      const role = text(row, "role");
      const user = text(row, "user_id");
      return series && role ? [(at) => seriesRoleId(at(series), at(role) as never, user && at(user))] : [];
    },
  },
  care_group_member: copy,
  care_period: copy,
  care_recipient: copy,
  care_recipient_details: copy,
  condition_manager: {
    how: "derive",
    derivation: "conditionManagerId(condition, provider)",
    candidates: link(conditionManagerId, "condition_id", "provider_id"),
  },
  group_role: {
    how: "derive",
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
  medication: copy,
  medication_condition: {
    how: "derive",
    derivation: "medicationConditionId(medication, condition)",
    candidates: link(medicationConditionId, "medication_id", "condition_id"),
  },
  medication_pass: copy,
  member_contact_share: copy,
  note_document: {
    how: "derive",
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
  note_update: copy,
  provider: copy,
  recipient_allergy: copy,
  recipient_condition: copy,
  record_tag: {
    how: "derive",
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
    derivation: "symptomTypeId(group, name)",
    candidates: (row) => {
      const group = text(row, "group_id");
      const name = text(row, "name");
      return group && name ? [(at) => symptomTypeId(at(group), name)] : [];
    },
  },
  tag: {
    how: "derive",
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
    derivation:
      "a change entry's medicationChangeId, conditionChangeId or passMovedId (its subject and time); " +
      "a dose's doseSlotId (medication, day, slot, answer); a series visit's seriesVisitId " +
      "(or its fallback); others fresh. A dose's round (passLogId) is passRoundId(pass key, day)",
    candidates: (row) => [...changeCandidates(row), ...doseCandidates(row), ...visitCandidates(row)],
    localIds: roundIds,
  },
  timeline_entry_member: {
    how: "derive",
    derivation: "entryMemberId(entry, role, member); a name without a member: fresh",
    candidates: (row) => {
      const entry = text(row, "entry_id");
      const role = text(row, "role");
      const user = text(row, "user_id");
      return entry && role && user ? [(at) => entryMemberId(at(entry), at(role) as never, at(user))] : [];
    },
  },
  timeline_entry_need: {
    how: "derive",
    derivation: "entryNeedId(entry, role)",
    candidates: (row) => {
      const entry = text(row, "entry_id");
      const role = text(row, "role");
      return entry && role ? [(at) => entryNeedId(at(entry), at(role) as never)] : [];
    },
  },
  timeline_entry_provider: {
    how: "derive",
    derivation: "entryProviderId(entry, provider)",
    candidates: link(entryProviderId, "entry_id", "provider_id"),
  },
  timeline_entry_todo: {
    how: "derive",
    derivation: "entryTodoId(entry, todo)",
    candidates: link(entryTodoId, "entry_id", "todo_id"),
  },
  todo: {
    how: "derive",
    derivation:
      "a later occurrence's nextTodoId(chain, due day); others fresh. The chain id maps as a todo's",
    candidates: (row) => {
      const chain = text(row, "repeat_id");
      const due = text(row, "due_on");
      return chain && due ? [(at) => nextTodoId(at(chain), due)] : [];
    },
    localIds: (row) => present([text(row, "repeat_id")]).map((id) => ({ id, candidates: [] })),
  },

  access_code_redemption: skip("a staff code's use by its redeemer: evidence, not care data"),
  assistant_request: skip("a member's own assistant requests (no assistant in the demo)"),
  calendar_sync_job: skip("Google Calendar work (no Google in the demo)"),
  care_group_consent: skip("a joiner's consent: evidence of a real join"),
  care_group_invite: skip("invites (none in the demo)"),
  care_group_join_request: skip("join requests (none in the demo)"),
  connector_grant: skip("a member's AI connector (none in the demo)"),
  google_calendar_connection: skip("Google Calendar (none in the demo)"),
  google_oauth_state: skip("a Google sign-in in progress (none in the demo)"),
  group_file_key: skip("the group's file key: a copy is keyed afresh with its documents"),
  member_calendar_setting: skip("a member's calendar feed and reminders (none in the demo)"),
  recipient_document: skip("stored files: a copy's documents are keyed afresh for its group"),
  reminder_override: skip("a member's own reminder choices (no reminders in the demo)"),
};
