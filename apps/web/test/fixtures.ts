import type {
  CarePeriodType,
  ConditionChangeDetails,
  ConditionChangeType,
  DoseStatus,
  MedicationChangeType,
  MedicationIngredients,
  MedicationSchedule,
  NutritionDetails,
  SheetChoice,
  SymptomDetails,
  VitalReading,
} from "@caretook/data/schema";
import type { EntryRole } from "@caretook/data/domain";

import {
  conditionManagerId,
  entryPersonId,
  entryNeedId,
  entryProviderId,
  entryEventId,
  entryMedicationId,
  providerPlaceId,
  entryTodoId,
  groupRoleId,
  recordTagId,
  tagId,
  tagKey,
  tagName,
  medicationConditionId,
  withStrength,
  seriesHolderRoleId,
  symptomTypeRow,
} from "@caretook/data/schema";
import { getTableColumns, getTableName } from "drizzle-orm";
import { drizzleSchema } from "~/lib/sync/schema";
import { toLocalTimestamp } from "~/lib/timeline/timeline.sync";
import { encodeNoteDoc, noteDocFromText } from "@caretook/data/domain";

// Fixture builders for the test device: rows as the device holds them after
// a sync (the device schema's columns, PowerSync's timestamp text, JSON as
// text). Every builder takes camelCase overrides and fills the rest with
// stable, fictional defaults in the default group (`TEST_GROUP`). A builder's
// result carries its `id`, and `with` for rows that come along (a note's
// document, a member's user row). Pass them, nested as you like, to
// `renderWithDevice({ fixtures })` or `device.sync(...)`.
//
// All names, places and readings are made up.

type Tables = typeof drizzleSchema;
type TableKey = keyof Tables;
type Values<K extends TableKey> = Partial<Tables[K]["$inferSelect"]> & { id: string };

/** One device row, ready to insert. `with` rows go in with it. */
export type Fixture = {
  table: string;
  id: string;
  row: Record<string, unknown> & { id: string };
  with?: Fixture[];
};

/** What `fixtures` accepts: fixtures, nested arrays of them, and nothing (for `cond && fx…`). */
export type Fixtures = Fixture | readonly Fixtures[] | null | undefined | false;

/** Fixtures in insert order, `with` rows after their owner. */
export const flattenFixtures = (fixtures: Fixtures): Fixture[] => {
  if (!fixtures) return [];
  if (Array.isArray(fixtures)) return (fixtures as readonly Fixtures[]).flatMap(flattenFixtures);
  const fixture = fixtures as Fixture;
  return [fixture, ...flattenFixtures(fixture.with ?? [])];
};

const row = <K extends TableKey>(key: K, values: Values<K>, extra: Fixture[] = []): Fixture => {
  const table = drizzleSchema[key];
  const columns = getTableColumns(table) as Record<string, { name: string }>;
  const out: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(values)) {
    if (value === undefined) continue;
    const column = columns[field];
    if (!column) throw new Error(`fixtures: ${getTableName(table)} has no field "${field}"`);
    out[column.name] = value;
  }
  return { table: getTableName(table), id: values.id, row: out as Fixture["row"], with: extra };
};

/**
 * JSON as Postgres sends a jsonb column down (what a synced row holds): keys
 * shortest first, then by code point, with `", "` and `": "` between, not
 * `JSON.stringify`'s compact form. Seed JSON columns with it so a device
 * write that rewrites the text unchanged shows in the upload queue.
 */
export const pgJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(pgJson).join(", ")}]`;
  if (value && typeof value === "object") {
    const keys = Object.keys(value)
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0));
    return `{${keys.map((k) => `${JSON.stringify(k)}: ${pgJson((value as Record<string, unknown>)[k])}`).join(", ")}}`;
  }
  return JSON.stringify(value);
};

/** A new random id (UUID v4). */
export const newId = () => crypto.randomUUID();

/** PowerSync's timestamp text for a moment (an ISO string, a Date, or "now"). */
export const at = (when: string | Date = new Date()) => toLocalTimestamp(when);

/** `hours` before now, as PowerSync's timestamp text. */
export const hoursAgo = (hours: number) => at(new Date(Date.now() - hours * 3_600_000));

// --- The default world -------------------------------------------------------

export const TEST_TIME_ZONE = "America/Los_Angeles";

/** The signed-in user unless a test says otherwise. */
export const TEST_USER = {
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a01",
  name: "Alex Moreno",
  email: "alex.moreno@example.com",
  image: null,
} as const;

export const TEST_GROUP = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b01", name: "Moreno Family" } as const;

export const TEST_RECIPIENT = {
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c01",
  name: "June Moreno",
  preferredName: "Grandma June",
} as const;

export type GroupRole = "owner" | "admin" | "caretaker" | "viewer" | "easy_helper" | "easy_viewer";

const groupId = TEST_GROUP.id;
const recipientId = TEST_RECIPIENT.id;

// --- Groups and people -------------------------------------------------------

// The switches as the server defaults them (not null there, so never null on a synced row).
const group = (v: Partial<Values<"careGroups">> = {}) =>
  row("careGroups", {
    id: TEST_GROUP.id,
    name: TEST_GROUP.name,
    connectorsEnabled: 0,
    connectorsReadOnly: 0,
    connectorsFilesEnabled: 0,
    detailsOutsideAllowed: 1,
    documentAudience: "writers",
    entryFileAudience: "everyone",
    ...v,
  });

const recipient = (v: Partial<Values<"careRecipients">> = {}) =>
  row("careRecipients", {
    id: recipientId,
    groupId,
    name: TEST_RECIPIENT.name,
    preferredName: TEST_RECIPIENT.preferredName,
    timeZone: TEST_TIME_ZONE,
    ...v,
  });

const user = (v: Partial<Values<"users">> = {}) =>
  row("users", { id: newId(), name: "Sam Okafor", image: null, ...v });

const member = (v: Partial<Values<"careGroupMembers">> & { userId: string }) =>
  row("careGroupMembers", {
    id: newId(),
    groupId,
    role: "caretaker",
    createdAt: hoursAgo(24 * 30),
    isPrimaryContact: 0,
    ...v,
  });

/**
 * A co-member: their public profile (`user`) and membership. The fixture's
 * id is the user's, which is what entries' `createdBy` and filters use.
 */
const person = ({
  id = newId(),
  name = "Sam Okafor",
  role = "caretaker",
  groupId: inGroup = groupId,
}: { id?: string; name?: string; role?: GroupRole; groupId?: string } = {}): Fixture => {
  const profile = user({ id, name });
  return { ...profile, with: [member({ userId: id, role, groupId: inGroup })] };
};

// --- Timeline entries --------------------------------------------------------

type EntryValues = Partial<Values<"timelineEntries">>;

const entryBase = (kind: string, v: EntryValues) => {
  const occurredAt = v.occurredAt ?? hoursAgo(1);
  return {
    id: newId(),
    groupId,
    recipientId,
    kind,
    occurredAt,
    timeZone: TEST_TIME_ZONE,
    createdAt: occurredAt,
    updatedAt: occurredAt,
    createdBy: TEST_USER.id,
    updatedBy: v.createdBy ?? TEST_USER.id,
    allDay: 0,
    ...v,
  };
};

/** A live document (Yjs) holding `text`, owned by an entry, provider, medication or period. */
const document = ({
  ownerId,
  subject = "entry",
  text = "",
  editedBy = TEST_USER.id,
  editedAt = hoursAgo(1),
  ...v
}: Partial<Values<"noteDocuments">> & {
  ownerId: string;
  subject?: "entry" | "provider" | "medication" | "carePeriod" | "todo";
  text?: string;
  editedBy?: string;
  editedAt?: string;
}) => {
  const ownerField = {
    entry: "entryId",
    provider: "providerId",
    medication: "medicationId",
    carePeriod: "carePeriodId",
    todo: "todoId",
  }[subject];
  return row("noteDocuments", {
    id: ownerId,
    groupId,
    snapshot: encodeNoteDoc(noteDocFromText(text)),
    text,
    editors: JSON.stringify({ [editedBy]: editedAt }),
    createdAt: editedAt,
    updatedAt: editedAt,
    createdBy: editedBy,
    updatedBy: editedBy,
    subject,
    [ownerField]: ownerId,
    ...v,
  });
};

/** A note's row, or lab results' (kept as a note is); with `text`, its live document too. Neither has a body. */
const noteLike = (
  kind: "note" | "labResults" | "paperwork",
  { text, ...v }: EntryValues & { text?: string },
) => {
  const entry = entryBase(kind, { title: null, body: null, ...v });
  const doc =
    text === undefined
      ? []
      : [
          document({
            ownerId: entry.id,
            groupId: entry.groupId,
            text,
            editedBy: entry.createdBy ?? TEST_USER.id,
          }),
        ];
  return row("timelineEntries", entry, doc);
};

const note = (v: EntryValues & { text?: string } = {}) => noteLike("note", v);

/** Lab results: untitled unless named. */
const labResults = (v: EntryValues & { text?: string } = {}) => noteLike("labResults", v);

/** A paper: untitled unless named; with `summary`, its details. */
const paperwork = ({ summary, ...v }: EntryValues & { text?: string; summary?: string } = {}) =>
  noteLike("paperwork", { ...(summary ? { details: pgJson({ summary }) } : {}), ...v });

/** An event (a future one is an appointment); with `text`, its document. */
const event = ({ text, ...v }: EntryValues & { text?: string } = {}) => {
  const entry = entryBase("event", { title: "Visit with Dr. Lark", body: null, ...v });
  const doc =
    text === undefined
      ? []
      : [
          document({
            ownerId: entry.id,
            groupId: entry.groupId,
            text,
            editedBy: entry.createdBy ?? TEST_USER.id,
          }),
        ];
  return row("timelineEntries", entry, doc);
};

/** A symptom, pointing at its name's catalog row as the server sets it. */
const symptom = ({ name = "Headache", severity = 3, ...v }: EntryValues & Partial<SymptomDetails> = {}) =>
  row(
    "timelineEntries",
    entryBase("symptom", {
      details: pgJson({ name, severity } satisfies SymptomDetails),
      symptomTypeId: symptomTypeRow(v.groupId ?? groupId, name).id,
      ...v,
    }),
  );

const vital = ({
  readings = [{ type: "heartRate", value: 72 }],
  ...v
}: EntryValues & { readings?: VitalReading[] } = {}) =>
  row("timelineEntries", entryBase("vital", { details: pgJson({ readings }), ...v }));

/** What was eaten or drunk (`food`, as the nutrition spec stores it): half a food by default. */
const nutrition = ({
  food = { item: "food", portion: "half" },
  ...v
}: EntryValues & { food?: NutritionDetails } = {}) =>
  row("timelineEntries", entryBase("nutrition", { details: pgJson(food), ...v }));

const dose = ({
  medicationId,
  status = "given",
  amount = "1 tablet",
  scheduledFor = null,
  note: doseNote = null,
  ...v
}: EntryValues & {
  medicationId: string;
  status?: DoseStatus;
  amount?: string | null;
  scheduledFor?: string | null;
  note?: string | null;
}) =>
  row(
    "timelineEntries",
    entryBase("dose", {
      title: null,
      details: pgJson({ medicationId, status, amount, scheduledFor, note: doseNote }),
      ...v,
    }),
  );

const medicationChange = ({
  medicationId,
  change = "started",
  ...v
}: EntryValues & { medicationId: string; change?: MedicationChangeType }) =>
  row(
    "timelineEntries",
    entryBase("medicationChange", { title: null, details: pgJson({ medicationId, change }), ...v }),
  );

// --- Providers, medications, periods -----------------------------------------

/** `placeIds`: the places they work at, each a `providerPlace` row that comes with theirs. */
const provider = ({
  phones = [{ label: "Office", number: "555-0100" }],
  placeIds = [],
  id = newId(),
  ...v
}: Partial<Omit<Values<"providers">, "phones">> & {
  phones?: { label: string; number: string }[];
  placeIds?: readonly string[];
} = {}) => {
  const created = hoursAgo(24 * 60);
  const places = placeIds.map((placeId) =>
    providerPlace(id, placeId, v.groupId ? { groupId: v.groupId } : {}),
  );
  const values: Values<"providers"> = {
    id,
    groupId,
    type: "clinician",
    name: "Dr. Mira Lark",
    specialty: "Family medicine",
    phones: pgJson(phones),
    status: "current",
    isPrimary: 0,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  };
  return row("providers", values, places);
};

/** A note or event linked to a provider (the "with …" line). */
const link = (entryId: string, providerId: string, v: Partial<Values<"timelineEntryProviders">> = {}) => {
  const created = hoursAgo(1);
  return row("timelineEntryProviders", {
    id: entryProviderId(entryId, providerId),
    groupId,
    entryId,
    providerId,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

/** `strength` is a text as people give it, stored as the one ingredient line; `ingredients` for named ones. */
const medication = ({
  schedule = { type: "scheduled", slots: [{ time: "08:00" }] },
  strength = "10 mg",
  ingredients = withStrength(null, strength),
  ...v
}: Partial<Omit<Values<"medications">, "schedule" | "ingredients">> & {
  schedule?: MedicationSchedule;
  strength?: string | null;
  ingredients?: MedicationIngredients | null;
} = {}) => {
  const created = hoursAgo(24 * 30);
  return row("medications", {
    id: newId(),
    groupId,
    recipientId,
    name: "Lisinopril",
    ingredients: ingredients && pgJson(ingredients),
    form: "tablet",
    dose: "1 tablet",
    // `type: null` for one added before types.
    type: "prescription",
    schedule: pgJson(schedule),
    status: "current",
    startedOn: created.slice(0, 10),
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

const period = ({ type = "home", ...v }: Partial<Values<"carePeriods">> & { type?: CarePeriodType } = {}) => {
  const started = v.startedAt ?? hoursAgo(24 * 14);
  return row("carePeriods", {
    id: newId(),
    groupId,
    recipientId,
    type,
    startedAt: started,
    dateOnly: 0,
    createdAt: started,
    updatedAt: started,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

/** The builders. Each returns a `Fixture` with defaults in `TEST_GROUP`. */
export const fx = {
  group,
  recipient,
  user,
  member,
  person,
  note,
  labResults,
  paperwork,
  event,
  symptom,
  vital,
  nutrition,
  dose,
  medicationChange,
  document,
  provider,
  link,
  medication,
  period,
};

// --- Medication passes -------------------------------------------------------

/** A medication pass (a named round, such as "Morning"), for pass logs: doses whose details carry its id. */
export const medicationPass = (v: Partial<Values<"medicationPasses">> = {}) => {
  const created = hoursAgo(24 * 30);
  return row("medicationPasses", {
    id: newId(),
    groupId,
    recipientId,
    name: "Morning",
    time: "08:00",
    sortOrder: 0,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Allergies ---------------------------------------------------------------

/** One of the recipient's allergies. "No known allergies" is the recipient's `noKnownAllergiesAt`. */
export const allergy = (v: Partial<Values<"recipientAllergies">> = {}) => {
  const created = hoursAgo(24 * 30);
  return row("recipientAllergies", {
    id: newId(),
    groupId,
    recipientId,
    substance: "Penicillin",
    reaction: null,
    severity: "unknown",
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- The recipient's profile -------------------------------------------------

type Phone = { label: string; number: string };

/**
 * The recipient's writers-only details (only writers' devices have the row):
 * phones, email and insurance plans, as JSON text.
 */
export const recipientDetails = ({
  phones = [],
  insurance = [],
  ...v
}: Partial<Omit<Values<"careRecipientDetails">, "phones" | "insurance">> & {
  phones?: Phone[];
  insurance?: Record<string, unknown>[];
} = {}) =>
  row("careRecipientDetails", {
    id: recipientId,
    groupId,
    recipientId,
    phones: JSON.stringify(phones),
    insurance: JSON.stringify(insurance),
    updatedAt: hoursAgo(24),
    ...v,
  });

/** Where the recipient lives (`care_recipient_home`). */
export const recipientHome = (v: Partial<Values<"careRecipientHomes">> = {}) =>
  row("careRecipientHomes", {
    id: newId(),
    groupId,
    recipientId,
    city: "Springfield",
    state: "OR",
    createdAt: hoursAgo(24),
    updatedAt: hoursAgo(24),
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });

/** The home's street address and ZIP (`care_recipient_home_address`; only writers' devices have the row). */
export const recipientHomeAddress = (v: Partial<Values<"careRecipientHomeAddresses">> = {}) =>
  row("careRecipientHomeAddresses", {
    id: newId(),
    groupId,
    homeId: newId(),
    street: "1428 Elm Street",
    zip: "97477",
    createdAt: hoursAgo(24),
    updatedAt: hoursAgo(24),
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });

/** What a member shares with the group (`member_contact_share`; its id is the membership's). */
export const contactShare = ({
  memberId,
  userId,
  phones = [],
  ...v
}: Partial<Omit<Values<"memberContactShares">, "phones">> & {
  memberId: string;
  userId: string;
  phones?: Phone[];
}) =>
  row("memberContactShares", {
    id: memberId,
    groupId,
    userId,
    phones: JSON.stringify(phones),
    updatedAt: hoursAgo(24),
    ...v,
  });

// --- Todos --------------------------------------------------------------------

/** A todo in the default group: open, unassigned and undated unless overridden (`dueOn` "YYYY-MM-DD", `doneAt` timestamp text). */
export const todo = (v: Partial<Values<"todos">> = {}) => {
  const created = v.createdAt ?? hoursAgo(24 * 3);
  return row("todos", {
    id: newId(),
    groupId,
    recipientId,
    title: "Call the pharmacy",
    assigneeId: null,
    assigneeName: null,
    contactId: null,
    dueOn: null,
    dueTime: null,
    doneAt: null,
    doneBy: null,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Conditions --------------------------------------------------------------

/** One of the recipient's conditions: active, with no since, unless overridden. "No known conditions" is the recipient's `noKnownConditionsAt`. */
export const condition = (v: Partial<Values<"recipientConditions">> = {}) => {
  const created = hoursAgo(24 * 30);
  return row("recipientConditions", {
    id: newId(),
    groupId,
    recipientId,
    name: "High blood pressure",
    status: "active",
    sinceYear: null,
    sinceMonth: null,
    note: null,
    diagnosedById: null,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Condition changes -------------------------------------------------------

/**
 * A condition's change on the timeline (written with the condition, never by
 * hand): "added" unless `details` says otherwise (`conditionId`,
 * `conditionName` and `change` are filled in).
 */
export const conditionChangeEntry = ({
  conditionId,
  conditionName = "High blood pressure",
  change = "added",
  details = {},
  ...v
}: Omit<EntryValues, "details"> & {
  conditionId: string;
  conditionName?: string;
  change?: ConditionChangeType;
  details?: Partial<Omit<ConditionChangeDetails, "conditionId" | "conditionName" | "change">>;
}) =>
  row(
    "timelineEntries",
    entryBase("conditionChange", {
      title: null,
      details: JSON.stringify({ conditionId, conditionName, change, ...details }),
      ...v,
    }),
  );

// --- Medications for a condition ---------------------------------------------

/** A medication said to be for a condition (the medication's "For" row). */
export const medicationCondition = (
  medicationId: string,
  conditionId: string,
  v: Partial<Values<"medicationConditions">> = {},
) => {
  const created = hoursAgo(24);
  return row("medicationConditions", {
    id: medicationConditionId(medicationId, conditionId),
    groupId,
    medicationId,
    conditionId,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Condition managers ------------------------------------------------------

/** A provider who manages a condition (who diagnosed it is the condition's `diagnosedById`). */
export const conditionManager = (
  conditionId: string,
  providerId: string,
  v: Partial<Values<"conditionManagers">> = {},
) => {
  const created = hoursAgo(24);
  return row("conditionManagers", {
    id: conditionManagerId(conditionId, providerId),
    groupId,
    conditionId,
    providerId,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Series --------------------------------------------------------------------

/**
 * A repeating series in the default group (an appointment series unless
 * overridden): weekly on Mon, Wed and Fri at 6:00 for 4 h, from Wed
 * 2026-11-18, in Los Angeles. Its visits are ordinary events or notes with
 * `seriesId` and `seriesDay`.
 */
export const series = (v: Partial<Values<"appointmentSeries">> = {}) => {
  const created = v.createdAt ?? hoursAgo(24 * 3);
  return row("appointmentSeries", {
    id: newId(),
    groupId,
    recipientId,
    kind: "event",
    rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR",
    startsOn: "2026-11-18",
    startTime: "06:00",
    allDay: 0,
    timeZone: TEST_TIME_ZONE,
    title: "Dialysis",
    durationMinutes: 240,
    place: null,
    providerIds: "[]",
    toppedUpThrough: "2027-02-16",
    deletedAt: null,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

/**
 * A role on every visit of a series (its derived id): needed (no one named),
 * or a member's or saved person's standing claim.
 */
export const seriesRole = (
  seriesId: string,
  role: EntryRole,
  v: Partial<Values<"appointmentSeriesRoles">> = {},
) => {
  const created = hoursAgo(24);
  const userId = v.userId ?? null;
  const contactId = v.contactId ?? null;
  return row("appointmentSeriesRoles", {
    id: seriesHolderRoleId(seriesId, role, { userId, contactId }),
    groupId,
    seriesId,
    role,
    userId,
    contactId,
    fromSeriesId: null,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Symptom catalog ---------------------------------------------------------

/** A row of the group's symptom catalog, with its derived id and key ("Nausea" unless given). */
export const symptomType = (name = "Nausea", v: Partial<Values<"symptomTypes">> = {}) => {
  const created = hoursAgo(24 * 30);
  const base = symptomTypeRow(v.groupId ?? groupId, name);
  return row("symptomTypes", {
    ...base,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Entry todos -------------------------------------------------------------

/** A timeline entry linking a todo (the entry's Todos, the todo's About). */
export const entryTodo = (entryId: string, todoId: string, v: Partial<Values<"timelineEntryTodos">> = {}) => {
  const created = hoursAgo(1);
  return row("timelineEntryTodos", {
    id: entryTodoId(entryId, todoId),
    groupId,
    entryId,
    todoId,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Entry events ------------------------------------------------------------

/** A timeline entry linked to an event (the event's Linked entries, the entry's Events). */
export const entryEvent = (
  entryId: string,
  eventId: string,
  v: Partial<Values<"timelineEntryEvents">> = {},
) => {
  const created = hoursAgo(1);
  return row("timelineEntryEvents", {
    id: entryEventId(entryId, eventId),
    groupId,
    entryId,
    eventId,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Entry medications -------------------------------------------------------

/** A paper linked to a medication it names. */
export const entryMedication = (
  entryId: string,
  medicationId: string,
  v: Partial<Values<"timelineEntryMedications">> = {},
) => {
  const created = hoursAgo(1);
  return row("timelineEntryMedications", {
    id: entryMedicationId(entryId, medicationId),
    groupId,
    entryId,
    medicationId,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Printed sheets ----------------------------------------------------------

/** What the group's Timeline sheet shows: nothing but what `choice` says. */
export const sheetChoice = (choice: Partial<SheetChoice> = {}, v: Partial<Values<"sheetChoices">> = {}) => {
  const created = hoursAgo(1);
  return row("sheetChoices", {
    id: newId(),
    groupId,
    choice: JSON.stringify({ pain: false, symptoms: [], vitals: [], ...choice }),
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

/** A to-do sheet printed an hour ago, with no to-dos on it. */
export const printedSheet = (v: Partial<Values<"printedSheets">> = {}) => {
  const created = hoursAgo(1);
  return row("printedSheets", {
    id: newId(),
    groupId,
    kind: "todos",
    code: "7KQ4M2XP",
    layoutVersion: 1,
    shown: JSON.stringify({ locale: "en", people: [], sheets: [{ rows: [], newTodosTop: 300 }] }),
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Provider places ---------------------------------------------------------

/** A person (or a lab) works at a place. */
export const providerPlace = (
  providerId: string,
  placeId: string,
  v: Partial<Values<"providerPlaces">> = {},
) => {
  const created = hoursAgo(1);
  return row("providerPlaces", {
    id: providerPlaceId(providerId, placeId),
    groupId,
    providerId,
    placeId,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Tags --------------------------------------------------------------------

/** A tag in the group's list, with its derived id and key ("Care home move" unless given). */
export const tag = (name = "Care home move", v: Partial<Values<"tags">> = {}) => {
  const created = hoursAgo(24 * 7);
  return row("tags", {
    id: tagId(v.groupId ?? groupId, tagKey(name)),
    groupId,
    name: tagName(name),
    nameKey: tagKey(name),
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

/** A tag on a record: `target` names its column (`entryId` unless given). */
export const recordTag = (
  tagIdValue: string,
  recordId: string,
  target: "entryId" | "todoId" | "providerId" | "medicationId" = "entryId",
  v: Partial<Values<"recordTags">> = {},
) => {
  const created = hoursAgo(1);
  return row("recordTags", {
    id: recordTagId(tagIdValue, recordId),
    groupId,
    tagId: tagIdValue,
    entryId: null,
    todoId: null,
    providerId: null,
    medicationId: null,
    [target]: recordId,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- The people on an entry --------------------------------------------------

/** Someone on an entry, in a role (a built-in or the group's own): a member (its derived id) or a typed name (a random one). */
export const entryMember = (
  entryId: string,
  role: EntryRole,
  person: { userId: string } | { contactId: string } | { name: string },
  v: Partial<Values<"timelineEntryMembers">> = {},
) => {
  const created = hoursAgo(1);
  return row("timelineEntryMembers", {
    id: entryPersonId(entryId, role, { userId: null, contactId: null, ...person }) ?? newId(),
    groupId,
    entryId,
    role,
    userId: null,
    name: null,
    contactId: null,
    ...person,
    claimed: 0,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

/** A role an event needs someone in, a built-in or the group's own (its derived id). */
export const entryNeed = (
  entryId: string,
  role: EntryRole,
  v: Partial<Values<"timelineEntryNeeds">> = {},
) => {
  const created = hoursAgo(1);
  return row("timelineEntryNeeds", {
    id: entryNeedId(entryId, role),
    groupId,
    entryId,
    role,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

/** One of the group's own roles (its derived id). */
export const groupRole = (name = "Interpreter", v: Partial<Values<"groupRoles">> = {}) => {
  const created = hoursAgo(24);
  return row("groupRoles", {
    id: groupRoleId(v.groupId ?? groupId, name),
    groupId,
    name,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

// --- Documents ---------------------------------------------------------------

/**
 * A stored document (a DNR unless given): its store keys and wrapped key are
 * made-up text, with no bytes behind them.
 */
export const recipientDocument = (v: Partial<Values<"recipientDocuments">> = {}) => {
  const created = hoursAgo(24);
  const id = v.id ?? newId();
  return row("recipientDocuments", {
    id,
    groupId,
    recipientId,
    kind: "directive",
    entryId: null,
    providerId: null,
    medicationId: null,
    carePeriodId: null,
    todoId: null,
    name: "DNR 2026",
    mime: "image/jpeg",
    fileBytes: 120_000,
    previewBytes: 8_000,
    fileKey: `file-${id}`,
    previewKey: `preview-${id}`,
    wrappedKey: "d3JhcHBlZC1rZXk=",
    state: "ready",
    disturbingReason: null,
    audience: "everyone",
    deletedAt: null,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};

/** The text read from the file `id`. */
export const recipientDocumentText = (v: Partial<Values<"recipientDocumentTexts">> & { id: string }) => {
  const created = hoursAgo(24);
  return row("recipientDocumentTexts", {
    groupId,
    kind: "entry",
    audience: "everyone",
    text: "Follow up with your primary care doctor.",
    pages: null,
    pagesRead: null,
    cut: 0,
    createdAt: created,
    updatedAt: created,
    createdBy: TEST_USER.id,
    updatedBy: TEST_USER.id,
    ...v,
  });
};
