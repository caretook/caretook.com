import type { InferSelectModel } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

import { getTableName } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// The device's local copy of the synced tables, as SQLite holds them. These
// mirror the columns powersync/sync-config.yaml selects; a column missing
// here is dropped on the device, and one missing there is always null.
//
// SQLite has no uuid, timestamptz or jsonb: ids are text, timestamps are
// PowerSync's ISO text ("2026-11-17T10:00:00.000000Z", see `toLocalTimestamp`),
// and JSON is text. Every table needs a text `id` primary key.

type ColumnsOf<T extends SQLiteTable> = T["_"]["columns"];

/** A table's column names as SQLite holds them (snake_case): what a raw query selects. */
export type DeviceColumn<T extends SQLiteTable> = ColumnsOf<T>[keyof ColumnsOf<T>]["_"]["name"];

/**
 * The row a raw query (`readRows`, `useLiveQuery`) returns from a table:
 * snake_case keys, each typed and nullable as the table declares it. Name
 * the columns the query selects, or none for `SELECT *`. A computed column
 * (`… AS place_name`) is added with `&`.
 */
export type DeviceRow<T extends SQLiteTable, C extends DeviceColumn<T> = DeviceColumn<T>> = {
  [
    K in keyof ColumnsOf<T> & keyof InferSelectModel<T> as ColumnsOf<T>[K]["_"]["name"] extends C
      ? ColumnsOf<T>[K]["_"]["name"]
      : never
  ]: InferSelectModel<T>[K];
};

export const careGroups = sqliteTable("care_group", {
  id: text("id").primaryKey(),
  name: text("name"),
  // How easy mode picks its tiles (JSON text: `EasyTiles`; null: learned).
  easyTiles: text("easy_tiles"),
  // The owners' Assistants switch (connectors; 1 or 0): whether members may connect their own AI assistant.
  connectorsEnabled: integer("connectors_enabled"),
  // The owners' "Details outside Caretook" switch (1 or 0): whether members may opt in to details.
  detailsOutsideAllowed: integer("details_outside_allowed"),
  // The owners' read-only choice for assistants (1 or 0). Synced, never uploaded.
  connectorsReadOnly: integer("connectors_read_only"),
  // The owners' choice that assistants see files (1 or 0). Synced, never uploaded.
  connectorsFilesEnabled: integer("connectors_files_enabled"),
  // The audiences a new profile document and a new file on a note or event start at (FILE_AUDIENCES).
  documentAudience: text("document_audience"),
  entryFileAudience: text("entry_file_audience"),
});

export const careGroupMembers = sqliteTable(
  "care_group_member",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    userId: text("user_id"),
    role: text("role"),
    invitedBy: text("invited_by"),
    createdAt: text("created_at"),
    // Profiles: the member's relationship to the recipient, the group's own
    // contact details for them (`contact_phones` is JSON text; what the group
    // sees is `member_contact_share`), and the emergency list
    // (`is_primary_contact` is 1 or 0).
    relationship: text("relationship"),
    sharedFields: text("shared_fields"),
    contactPhones: text("contact_phones"),
    contactEmail: text("contact_email"),
    contactAddress: text("contact_address"),
    emergencyRank: integer("emergency_rank"),
    isPrimaryContact: integer("is_primary_contact"),
    // When they fell off the list by having no phone left in the group (the managers' note).
    emergencyDroppedAt: text("emergency_dropped_at"),
  },
  (t) => [index("care_group_member_group").on(t.groupId), index("care_group_member_user").on(t.userId)],
);

export const careRecipients = sqliteTable(
  "care_recipient",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    name: text("name"),
    preferredName: text("preferred_name"),
    // The recipient's IANA zone (schedule times are in it) and "YYYY-MM-DD" date of birth.
    timeZone: text("time_zone"),
    dateOfBirth: text("date_of_birth"),
    // The medical basics and the note for helpers (profiles).
    codeStatus: text("code_status"),
    bloodType: text("blood_type"),
    primaryLanguage: text("primary_language"),
    pronouns: text("pronouns"),
    notes: text("notes"),
    // When "No known allergies" was recorded (cleared when an allergy is added).
    noKnownAllergiesAt: text("no_known_allergies_at"),
    // When "No known conditions" was recorded (cleared when a condition is added).
    noKnownConditionsAt: text("no_known_conditions_at"),
    // The daily routine (meals, mobility, sleep) and likes and dislikes (profiles).
    routineMeals: text("routine_meals"),
    routineMobility: text("routine_mobility"),
    routineSleep: text("routine_sleep"),
    likes: text("likes"),
    dislikes: text("dislikes"),
  },
  (t) => [index("care_recipient_group").on(t.groupId)],
);

/**
 * Where the recipient lives (City, State), one row per recipient, on every
 * member's device. The server writes it; the time zone is `care_recipient`'s.
 */
export const careRecipientHomes = sqliteTable(
  "care_recipient_home",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    recipientId: text("recipient_id"),
    city: text("city"),
    state: text("state"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("care_recipient_home_group").on(t.groupId)],
);

export const timelineEntries = sqliteTable(
  "timeline_entry",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    recipientId: text("recipient_id"),
    kind: text("kind"),
    occurredAt: text("occurred_at"),
    timeZone: text("time_zone"),
    title: text("title"),
    body: text("body"),
    details: text("details"),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    // Appointments and reminders. `all_day` is 1 or 0.
    endsAt: text("ends_at"),
    allDay: integer("all_day"),
    place: text("place"),
    cancelledAt: text("cancelled_at"),
    cancelledBy: text("cancelled_by"),
    cancelReason: text("cancel_reason"),
    rescheduledTo: text("rescheduled_to"),
    // Written through a member's AI assistant ("via Claude"; connectors). Only the server sets it.
    via: text("via"),
    // A repeating series' visit: its series, the local day the
    // rule made it for ("YYYY-MM-DD"), and whether it was changed on its own (1 or 0).
    seriesId: text("series_id"),
    seriesDay: text("series_day"),
    seriesDetached: integer("series_detached"),
    // A symptom's catalog row: symptomTypeId(group, name),
    // written locally with the entry; the server derives its own copy.
    symptomTypeId: text("symptom_type_id"),
  },
  (t) => [
    index("timeline_entry_group_occurred").on(t.groupId, t.occurredAt),
    index("timeline_entry_series").on(t.seriesId),
    // The symptom-type filter, and the types a group has entries of.
    index("timeline_entry_group_symptom_type").on(t.groupId, t.symptomTypeId),
  ],
);

/**
 * A live document on a note or event, a provider, a medication or a care
 * period. `id` is the owner's id; `subject` says which (`entry` with
 * `entry_id`, `provider` with `provider_id`, `medication` with
 * `medication_id`, `carePeriod` with `care_period_id`, or `todo` with `todo_id`, each equal to `id`). Snapshot, text and `editors` (JSON
 * `{ [userId]: lastEditAt }`) are the server's.
 */
export const noteDocuments = sqliteTable(
  "note_document",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    snapshot: text("snapshot"),
    text: text("text"),
    editors: text("editors"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    subject: text("subject"),
    entryId: text("entry_id"),
    providerId: text("provider_id"),
    medicationId: text("medication_id"),
    carePeriodId: text("care_period_id"),
    todoId: text("todo_id"),
  },
  (t) => [index("note_document_group").on(t.groupId)],
);

/** Yjs updates (base64) not yet compacted into the document's snapshot. Devices only ever insert. */
export const noteUpdates = sqliteTable(
  "note_update",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    documentId: text("document_id"),
    data: text("data"),
    createdAt: text("created_at"),
    createdBy: text("created_by"),
  },
  (t) => [index("note_update_document").on(t.documentId)],
);

/** Co-members' public profiles only (no email): see the `member_profiles` stream. */
export const users = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name"),
  image: text("image"),
  avatarColor: text("avatar_color"),
  avatarIcon: text("avatar_icon"),
});

/** The group's provider directory. `phones` is JSON text; `is_primary` is 1 or 0. Deletes are soft. */
export const providers = sqliteTable(
  "provider",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    type: text("type"),
    name: text("name"),
    specialty: text("specialty"),
    phones: text("phones"),
    email: text("email"),
    address: text("address"),
    website: text("website"),
    hours: text("hours"),
    status: text("status"),
    isPrimary: integer("is_primary"),
    /** The account this person has; it counts only while that account is a member of the group. */
    memberUserId: text("member_user_id"),
    /** Their place in the emergency order, or null. */
    emergencyRank: integer("emergency_rank"),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("provider_group").on(t.groupId)],
);

/**
 * The places a person or a lab works at, many to many. The id comes from the
 * pair (`providerPlaceId`); unlinking deletes the row. Readers join live
 * places (`providerPlaces.sync.ts`).
 */
export const providerPlaces = sqliteTable(
  "provider_place",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    providerId: text("provider_id"),
    placeId: text("place_id"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("provider_place_provider").on(t.providerId), index("provider_place_place").on(t.placeId)],
);

/** Which providers an event or note was with. The id comes from the pair (`entryProviderId`). */
export const timelineEntryProviders = sqliteTable(
  "timeline_entry_provider",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    entryId: text("entry_id"),
    providerId: text("provider_id"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [
    index("timeline_entry_provider_entry").on(t.entryId),
    index("timeline_entry_provider_provider").on(t.providerId),
  ],
);

/**
 * The group's medication list. `schedule` is JSON text; the dates are
 * "YYYY-MM-DD". Deletes are soft. Doses and changes are timeline entries.
 */
export const medications = sqliteTable(
  "medication",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    recipientId: text("recipient_id"),
    name: text("name"),
    ingredients: text("ingredients"),
    form: text("form"),
    dose: text("dose"),
    directions: text("directions"),
    reason: text("reason"),
    schedule: text("schedule"),
    status: text("status"),
    startedOn: text("started_on"),
    stoppedOn: text("stopped_on"),
    stopReason: text("stop_reason"),
    stopNote: text("stop_note"),
    prescriberId: text("prescriber_id"),
    pharmacyId: text("pharmacy_id"),
    lastFilledOn: text("last_filled_on"),
    quantity: text("quantity"),
    refillsLeft: integer("refills_left"),
    rxNumber: text("rx_number"),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    // Prescription, otc, supplement or other; null when not set.
    type: text("type"),
  },
  (t) => [index("medication_group").on(t.groupId)],
);

/**
 * What each member shares with the group (profiles): only the values they
 * chose, null for the rest. `phones` is JSON text. Its id is the membership's.
 */
export const memberContactShares = sqliteTable(
  "member_contact_share",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    userId: text("user_id"),
    phones: text("phones"),
    email: text("email"),
    address: text("address"),
    updatedAt: text("updated_at"),
  },
  (t) => [index("member_contact_share_group").on(t.groupId)],
);

/**
 * The recipient's sensitive details (profiles), on owners', admins' and
 * caretakers' devices only (the `care_group_writers` stream). `phones` and
 * `insurance` are JSON text. Its id is the recipient's.
 */
export const careRecipientDetails = sqliteTable(
  "care_recipient_details",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    recipientId: text("recipient_id"),
    phones: text("phones"),
    email: text("email"),
    insurance: text("insurance"),
    updatedAt: text("updated_at"),
  },
  (t) => [index("care_recipient_details_group").on(t.groupId)],
);

/**
 * The street address and ZIP of the recipient's home, one row per home, on
 * every member's device. The server writes it.
 */
export const careRecipientHomeAddresses = sqliteTable(
  "care_recipient_home_address",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    homeId: text("home_id"),
    street: text("street"),
    zip: text("zip"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("care_recipient_home_address_group").on(t.groupId)],
);

/**
 * The group's medication passes (Morning, Evening…): `time` is "HH:MM" in the
 * recipient's zone. Deletes are soft. Schedules name them (`{ passId }` slots).
 */
export const medicationPasses = sqliteTable(
  "medication_pass",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    recipientId: text("recipient_id"),
    name: text("name"),
    time: text("time"),
    // JSON text; null: at its clock `time`.
    timing: text("timing"),
    sortOrder: integer("sort_order"),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("medication_pass_group").on(t.groupId)],
);

/** The recipient's allergies. Deletes are soft. */
export const recipientAllergies = sqliteTable(
  "recipient_allergy",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    recipientId: text("recipient_id"),
    substance: text("substance"),
    reaction: text("reaction"),
    severity: text("severity"),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("recipient_allergy_group").on(t.groupId)],
);

/**
 * The group's care periods (where care happens, over time): one track,
 * stored by start only. `date_only` is 1 or 0. Deletes are soft.
 */
export const carePeriods = sqliteTable(
  "care_period",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    recipientId: text("recipient_id"),
    type: text("type"),
    label: text("label"),
    placeProviderId: text("place_provider_id"),
    placeDetail: text("place_detail"),
    startedAt: text("started_at"),
    dateOnly: integer("date_only"),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("care_period_group").on(t.groupId)],
);

/**
 * The group's todos. `due_on` is "YYYY-MM-DD" and `due_time`
 * "HH:MM", wall-clock in the recipient's zone. Done ⇔ `done_at` and
 * `done_by` are set. Deletes are soft.
 */
export const todos = sqliteTable(
  "todo",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    recipientId: text("recipient_id"),
    title: text("title"),
    assigneeId: text("assignee_id"),
    assigneeName: text("assignee_name"),
    dueOn: text("due_on"),
    dueTime: text("due_time"),
    doneAt: text("done_at"),
    doneBy: text("done_by"),
    providerId: text("provider_id"),
    medicationId: text("medication_id"),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    // Added through a member's AI assistant (connectors). Only the server sets it.
    via: text("via"),
    // Repeating: RRULE text, the anchor day and the chain's id; all or none.
    repeatRule: text("repeat_rule"),
    repeatStartsOn: text("repeat_starts_on"),
    repeatId: text("repeat_id"),
    // A subtask's parent todo; set on create only.
    parentId: text("parent_id"),
    // 1: the assignee took it themselves.
    claimed: integer("claimed"),
    // A step's place among its siblings; null keeps the date order.
    position: integer("position"),
    // The saved person (a provider) it's assigned to, in place of a member or a name.
    contactId: text("contact_id"),
  },
  (t) => [index("todo_group").on(t.groupId), index("todo_parent").on(t.parentId)],
);

/**
 * The recipient's conditions. `status` is active or
 * resolved; the since and the end (a resolved one's) are integer years and
 * months. Deletes are soft.
 */
export const recipientConditions = sqliteTable(
  "recipient_condition",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    recipientId: text("recipient_id"),
    name: text("name"),
    status: text("status"),
    sinceYear: integer("since_year"),
    sinceMonth: integer("since_month"),
    endYear: integer("end_year"),
    endMonth: integer("end_month"),
    note: text("note"),
    diagnosedById: text("diagnosed_by_id"),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("recipient_condition_group").on(t.groupId)],
);

/**
 * What a medication is for: medication ↔ condition
 * links. The id comes from the pair (`medicationConditionId`); unlinking
 * deletes the row.
 */
export const medicationConditions = sqliteTable(
  "medication_condition",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    medicationId: text("medication_id"),
    conditionId: text("condition_id"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [
    index("medication_condition_medication").on(t.medicationId),
    index("medication_condition_condition").on(t.conditionId),
  ],
);

/**
 * Who manages a condition: condition ↔ provider links.
 * The id comes from the pair (`conditionManagerId`); unlinking deletes the
 * row (after a PATCH of its `updated_at`: see `conditions.sync.ts`).
 */
export const conditionManagers = sqliteTable(
  "condition_manager",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    conditionId: text("condition_id"),
    providerId: text("provider_id"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [
    index("condition_manager_condition").on(t.conditionId),
    index("condition_manager_provider").on(t.providerId),
  ],
);

/**
 * Repeating appointments and reminders. `rule` is RRULE
 * text; `starts_on` and `topped_up_through` are "YYYY-MM-DD" and
 * `start_time` "HH:MM" (null when all day), wall-clock in `time_zone`;
 * `provider_ids` is JSON text; `all_day` is 1 or 0. Deletes are soft.
 */
export const appointmentSeries = sqliteTable(
  "appointment_series",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    recipientId: text("recipient_id"),
    kind: text("kind"),
    rule: text("rule"),
    startsOn: text("starts_on"),
    startTime: text("start_time"),
    allDay: integer("all_day"),
    timeZone: text("time_zone"),
    title: text("title"),
    durationMinutes: integer("duration_minutes"),
    place: text("place"),
    providerIds: text("provider_ids"),
    toppedUpThrough: text("topped_up_through"),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("appointment_series_group").on(t.groupId)],
);

/**
 * The group's symptom catalog: the names the symptom
 * sheet suggests. `name_key` folds case and spaces (`symptomKey`), and the
 * id comes from the group and the key (`symptomTypeId`). Rows are added,
 * never changed or removed.
 */
export const symptomTypes = sqliteTable(
  "symptom_type",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    name: text("name"),
    nameKey: text("name_key"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    // Server-set: when a writer archived it, and a merged row's replacement.
    archivedAt: text("archived_at"),
    replacedById: text("replaced_by_id"),
  },
  (t) => [index("symptom_type_group").on(t.groupId)],
);

/**
 * Which todos a note or event links: entry ↔ todo links, many
 * to many. The id comes from the pair (`entryTodoId`); unlinking deletes the
 * row. Readers join live entries and todos.
 */
export const timelineEntryTodos = sqliteTable(
  "timeline_entry_todo",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    entryId: text("entry_id"),
    todoId: text("todo_id"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("timeline_entry_todo_entry").on(t.entryId), index("timeline_entry_todo_todo").on(t.todoId)],
);

/**
 * Which events an entry belongs to: entry ↔ event links, many to many, both
 * ends timeline entries. The id comes from the ordered pair (`entryEventId`);
 * unlinking deletes the row. Readers join live entries at both ends.
 */
export const timelineEntryEvents = sqliteTable(
  "timeline_entry_event",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    entryId: text("entry_id"),
    eventId: text("event_id"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [
    index("timeline_entry_event_entry").on(t.entryId),
    index("timeline_entry_event_event").on(t.eventId),
  ],
);

/**
 * Which medications a paper names: entry ↔ medication links, many to many.
 * The id comes from the ordered pair (`entryMedicationId`); unlinking deletes
 * the row. Readers join live rows at both ends.
 */
export const timelineEntryMedications = sqliteTable(
  "timeline_entry_medication",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    entryId: text("entry_id"),
    medicationId: text("medication_id"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [
    index("timeline_entry_medication_entry").on(t.entryId),
    index("timeline_entry_medication_medication").on(t.medicationId),
  ],
);

/**
 * What each printed sheet showed, by the code on it (lib/booklet/printedSheets.sync.ts). `shown` is JSON text.
 * Rows are added, never changed or removed.
 */
export const printedSheets = sqliteTable(
  "printed_sheet",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    kind: text("kind"),
    code: text("code"),
    layoutVersion: integer("layout_version"),
    shown: text("shown"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("printed_sheet_group_code").on(t.groupId, t.code)],
);

/**
 * What the group's printed Timeline sheet shows (lib/booklet/sheetChoice.sync.ts): one row at most, none being the
 * standard sheet. `choice` is JSON text (`SheetChoice`). Saved by the server (`booklet.saveSheetChoice`), never uploaded.
 */
export const sheetChoices = sqliteTable(
  "sheet_choice",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    choice: text("choice"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("sheet_choice_group").on(t.groupId)],
);

/**
 * A care group's shared tags (tags). The id comes from the group, the folded
 * name and a counter (`tagId`); `name_key` is the folded name. Hard deletes.
 */
export const tags = sqliteTable(
  "tag",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    name: text("name"),
    nameKey: text("name_key"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    // A palette id (`TAG_COLORS`); null or unknown is the neutral chip.
    color: text("color"),
  },
  (t) => [index("tag_group").on(t.groupId)],
);

/**
 * Which records carry which tags (tags): exactly one of the target columns
 * is set. The id comes from the tag and the record (`recordTagId`);
 * untagging deletes the row. Readers join live records.
 */
export const recordTags = sqliteTable(
  "record_tag",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    tagId: text("tag_id"),
    entryId: text("entry_id"),
    todoId: text("todo_id"),
    providerId: text("provider_id"),
    medicationId: text("medication_id"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [
    index("record_tag_tag").on(t.tagId),
    index("record_tag_entry").on(t.entryId),
    index("record_tag_todo").on(t.todoId),
    index("record_tag_provider").on(t.providerId),
    index("record_tag_medication").on(t.medicationId),
  ],
);

/**
 * Who an entry was with, and as what: a member (`user_id`), a saved person
 * (`contact_id`) or a typed name, one of them. A member's or saved person's id
 * is derived (`entryPersonId`), a typed name's is random; removing someone deletes the
 * row. A deleted entry's typed names are ''. Readers join live entries.
 */
export const timelineEntryMembers = sqliteTable(
  "timeline_entry_member",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    entryId: text("entry_id"),
    role: text("role"),
    userId: text("user_id"),
    name: text("name"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    // 1: the member took the role themselves.
    claimed: integer("claimed"),
    contactId: text("contact_id"),
  },
  (t) => [index("timeline_entry_member_entry").on(t.entryId)],
);

/**
 * The roles an event needs someone in. The id comes from the entry and role
 * (`entryNeedId`); unmarking deletes the row. Whether one is still open is
 * worked out (`openRoles`). Readers join live entries.
 */
export const timelineEntryNeeds = sqliteTable(
  "timeline_entry_need",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    entryId: text("entry_id"),
    role: text("role"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("timeline_entry_need_entry").on(t.entryId)],
);

/**
 * A care group's own roles, beside the built-in ones. The id comes from the
 * group and the folded name (`groupRoleId`); a person or need in one stores
 * `customRole(id)`. A row with `builtin` set stands for that built-in and
 * only carries whether it's hidden (`builtInRoleRowId`). A row with
 * `entry_id` set is a role for that entry alone (`hereOnlyRoleId`), its name
 * blanked while the entry is deleted. Rows are never removed (but a
 * here-only one with its entry).
 */
export const groupRoles = sqliteTable(
  "group_role",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    name: text("name"),
    hidden: integer("hidden"),
    builtin: text("builtin"),
    entryId: text("entry_id"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("group_role_group").on(t.groupId)],
);

/**
 * A repeating event's roles on every visit, which new visits copy: a need
 * (no `user_id` or `contact_id`) or a member's or saved person's standing claim (`from_series_id`:
 * the series a split copied it from). The id comes from the series, role and person
 * (`seriesHolderRoleId`); removing one deletes the row. Never read as a visit's own
 * needs or people.
 */
export const appointmentSeriesRoles = sqliteTable(
  "appointment_series_role",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    seriesId: text("series_id"),
    role: text("role"),
    userId: text("user_id"),
    contactId: text("contact_id"),
    fromSeriesId: text("from_series_id"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("appointment_series_role_series").on(t.seriesId)],
);

/**
 * The recipient's documents (an ID, an insurance card, a DNR or advance
 * directive, another paper), once stored: a directive or "other" on every
 * member's device, an ID or insurance card on writers' only. Down only: the
 * services add and remove them. `file_key` and `preview_key` are the store's
 * random ids; `wrapped_key` is the file's key wrapped by the group's key,
 * which never reaches the local database. Deletes are soft.
 */
export const recipientDocuments = sqliteTable(
  "recipient_document",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    recipientId: text("recipient_id"),
    kind: text("kind"),
    // What the file is on (`fileOwnerOf`): one of these, or none for the profile's.
    entryId: text("entry_id"),
    providerId: text("provider_id"),
    medicationId: text("medication_id"),
    carePeriodId: text("care_period_id"),
    todoId: text("todo_id"),
    name: text("name"),
    mime: text("mime"),
    fileBytes: integer("file_bytes"),
    previewBytes: integer("preview_bytes"),
    fileKey: text("file_key"),
    previewKey: text("preview_key"),
    wrappedKey: text("wrapped_key"),
    state: text("state"),
    disturbingReason: text("disturbing_reason"),
    // Who among the members sees the file, beyond its kind's rule (FILE_AUDIENCES).
    audience: text("audience"),
    // The id its file and preview were sealed under (`sealedIdOf`); null for its own.
    sealedAs: text("sealed_as"),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("recipient_document_group").on(t.groupId)],
);

/**
 * The text read from a file, under the file's own id: only for the files this
 * member sees, and read through a live file (`documentText.sync.ts`). Comes
 * down only: the documents service writes it.
 */
export const recipientDocumentTexts = sqliteTable(
  "recipient_document_text",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id"),
    // The file's own, held equal by the server.
    kind: text("kind"),
    audience: text("audience"),
    text: text("text"),
    // Both null for a picture.
    pages: integer("pages"),
    pagesRead: integer("pages_read"),
    // 1 when the text stops at DOCUMENT_TEXT_MAX.
    cut: integer("cut"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (t) => [index("recipient_document_text_group").on(t.groupId)],
);

/**
 * Local only (never synced, never uploaded; cleared with the local copy): one
 * row per change the server didn't save (B-285). `outcome` is
 * `refused` (a 4xx: the server's `code` and `issues`, JSON text) or
 * `set_aside` (tried too often). `data` is the op's data (JSON
 * text), `label` the row's title or name when the device knew it, and
 * `line_key` what the "Changes not saved" page groups by (a note's document
 * and its updates share one; so do a multi-op write's ops, B-294), and
 * `write_id` the write it was sent in (its local transaction id), null when it
 * went without one; `write_seq` its place among the records written with it
 * (one recording shares one `recorded_at`, so this keeps a write's op order
 * for the page's first op and Try again); `metadata` the flag the op was sent
 * with, so Try again sends it too; `upload_key` the key it was sent with (none on a
 * record kept before the column), so the server knows a change it already
 * applied. Written by `lib/sync/uploader.ts`.
 */
export const unsavedChanges = sqliteTable(
  "unsaved_change",
  {
    id: text("id").primaryKey(),
    recordedAt: text("recorded_at"),
    tableName: text("table_name"),
    rowId: text("row_id"),
    op: text("op"),
    data: text("data"),
    code: text("code"),
    issues: text("issues"),
    outcome: text("outcome"),
    label: text("label"),
    lineKey: text("line_key"),
    writeId: integer("write_id"),
    writeSeq: integer("write_seq"),
    metadata: text("metadata"),
    uploadKey: text("upload_key"),
  },
  (t) => [index("unsaved_change_line").on(t.lineKey)],
);

export const drizzleSchema = {
  careGroups,
  careGroupMembers,
  careRecipients,
  careRecipientHomes,
  timelineEntries,
  noteDocuments,
  noteUpdates,
  users,
  providers,
  timelineEntryProviders,
  medications,
  memberContactShares,
  careRecipientDetails,
  careRecipientHomeAddresses,
  medicationPasses,
  recipientAllergies,
  carePeriods,
  todos,
  recipientConditions,
  medicationConditions,
  conditionManagers,
  appointmentSeries,
  symptomTypes,
  timelineEntryTodos,
  tags,
  recordTags,
  timelineEntryMembers,
  timelineEntryNeeds,
  groupRoles,
  appointmentSeriesRoles,
  recipientDocuments,
  recipientDocumentTexts,
  timelineEntryEvents,
  timelineEntryMedications,
  printedSheets,
  sheetChoices,
  providerPlaces,
  unsavedChanges,
};

/**
 * The tables as PowerSync gets them (`DrizzleAppSchema`): `drizzleSchema`,
 * with per-table options. `todo` tracks metadata, so a write can flag itself
 * for the upload through its `_metadata` column (an Undo's delete of the
 * next occurrence, B-382); so does `medication` (a pass delete's schedule
 * rewrite, B-1006) and `timeline_entry_member` (the people a reschedule
 * copies, and a claim), `recipient_condition` (an Undo's kept change
 * history, `keptSummaries`), `medication_pass` (an Undo's kept schedules) and `timeline_entry` (an event's place filled from a provider's office) and
 * `provider` (an Undo of saving a new person), `tag` (an Undo of a record that made it) and `care_period` (an Undo of a stay a paper's save made). Drizzle queries keep `drizzleSchema`.
 * `unsaved_change` is local only: no stream, no upload, no sync-matrix row
 * (`LOCAL_ONLY_TABLES`, which the agreement tests skip).
 */
export const powerSyncSchema = {
  ...drizzleSchema,
  todos: { tableDefinition: todos, options: { trackMetadata: true } },
  medications: { tableDefinition: medications, options: { trackMetadata: true } },
  timelineEntryMembers: { tableDefinition: timelineEntryMembers, options: { trackMetadata: true } },
  recipientConditions: { tableDefinition: recipientConditions, options: { trackMetadata: true } },
  medicationPasses: { tableDefinition: medicationPasses, options: { trackMetadata: true } },
  timelineEntries: { tableDefinition: timelineEntries, options: { trackMetadata: true } },
  providers: { tableDefinition: providers, options: { trackMetadata: true } },
  tags: { tableDefinition: tags, options: { trackMetadata: true } },
  carePeriods: { tableDefinition: carePeriods, options: { trackMetadata: true } },
  unsavedChanges: { tableDefinition: unsavedChanges, options: { localOnly: true } },
};

/** The device tables that never sync (`localOnly`): tests of the synced tables skip them. */
export const LOCAL_ONLY_TABLES: readonly string[] = Object.values(powerSyncSchema).flatMap((entry) =>
  "tableDefinition" in entry && entry.options && "localOnly" in entry.options && entry.options.localOnly
    ? [getTableName(entry.tableDefinition)]
    : [],
);
