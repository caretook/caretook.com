import type {
  DoseDetails,
  DoseInput,
  DueDosesInput,
  MedicationChangeDetails,
  MedicationContent,
  MedicationAddLinks,
  MedicationContentInput,
  MedicationSchedule,
  MedicationStatus,
  MedicationUpdateInput,
  PassLike,
  MedicationFillField,
} from "@caretook/data/schema";
import type { KeptSummary } from "@caretook/data/domain";
import type { ActionResult, MadeBeside, Refusal } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { Filled } from "../sync/deviceRow";
import type { careRecipients, DeviceRow } from "../sync/schema";
import type { EntryRow, LocalQuery } from "../timeline/timeline.sync";
import type { NewPassRow, PassRow } from "./passRows.sync";

import {
  BAD_PHARMACY_ISSUE,
  BAD_PRESCRIBER_ISSUE,
  doseDetailsZSchema,
  doseSlotIdFor,
  intervalPassMixIssue,
  isPharmacyType,
  isPrescriberType,
  MEDICATION_FILL_FIELDS,
  MEDICATION_FORMS,
  MEDICATION_STATUSES,
  MEDICATION_STOP_REASONS,
  medicationChange,
  medicationChangeDetailsZSchema,
  medicationChangeId,
  medicationConditionId,
  medicationContentOf,
  medicationContentZSchema,
  medicationStrength,
  medicationTitle,
  medicationUndoAddMetadata,
  medicationUpdateZSchema,
  ingredientsAfter,
  markPlain,
  parseIngredients,
  parseMedicationSchedule,
  recordTagId,
  schedulePassIds,
  scheduleWithPasses,
  slotIdReach,
  FILL_UNDO_METADATA,
  STARTED_MOVE_METADATA,
  takesRefillBack,
  MEDICATION_UNDO_ADD_METADATA,
  timelineEntryContentZSchema,
  withoutPass,
} from "@caretook/data/schema";
import {
  MEDICATION_TYPES,
  dayInZone,
  startedEntryTime,
  keptSummariesMetadata,
  scrubEntryDetails,
  scrubbedColumns,
} from "@caretook/data/domain";
import { and, eq, isNull, sql } from "drizzle-orm";
import { scan as scanText } from "@caretook/data/i18n";
import { textOf } from "../i18n/text";
import { changedColumns } from "../core/changedColumns";
import { newProviderRow } from "../providers/providers.sync";
import {
  medicationPasses,
  medications,
  noteDocuments,
  noteUpdates,
  providers,
  timelineEntries,
} from "../sync/schema";
import { parseJson } from "../core/json";
import { refuse, invalid } from "../core/api";
import { blankNames } from "../timeline/entryMemberNames.sync";
import { newPassRow, passesQuery, toPasses } from "./passRows.sync";
import { toPassTiming } from "./passTiming";
import { loadDueDoses, toDueDosesInput } from "./dueDoses.sync";
import { namedSlotId } from "../assistant/doseSlotWritten";
import {
  canWrite,
  forbidden,
  fromLocalTimestamp,
  nowTimestamp,
  readRows,
  toLocalTimestamp,
  mayChangeEntry,
  mayLog,
} from "../timeline/timeline.sync";
import { flaggedUpdate } from "../sync/flaggedUpdate";

// The medication list, doses and medication changes on this device: local
// queries for `useLiveQuery` and loaders, and local writes that validate with
// the shared Zod schemas and check the role, like timeline.ts and
// providers.ts. Writes queue for upload (sync.upload), where
// medicationService and timelineEntryService check them again.
//
// Doses and changes are timeline entries (kinds `dose` and
// `medicationChange`). A change entry is written here in the same local
// transaction as the medication, with the id the server derives for the same
// save (`medicationChangeId`), so the two are one row.

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

export type MedicationRow = DeviceRow<typeof medications>;

export type LocalMedication = MedicationContent & {
  /** Made from its ingredients where the row is read (`medicationStrength`); never stored. */
  strength: string | null;
  id: string;
  groupId: string;
  recipientId: string;
  /** ISO 8601, or null. Deleted medications only reach screens through their doses and changes. */
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
};

const oneOf = <T extends string>(values: readonly T[], value: string | null): T | null =>
  (values as readonly (string | null)[]).includes(value) ? (value as T) : null;

/** A local row's type and status as this build reads them: an unknown status is current. */
export const typeAndStatus = (row: { type: string | null; status: string | null }) => ({
  type: oneOf(MEDICATION_TYPES, row.type),
  status: oneOf(MEDICATION_STATUSES, row.status) ?? "current",
});

/**
 * A local row as a medication, or null for one this build can't show (a
 * schedule from a newer app version, a half-synced row).
 */
export const toMedication = (row: MedicationRow): LocalMedication | null => {
  const schedule = parseMedicationSchedule(row.schedule);
  if (!schedule || !row.group_id || !row.name) return null;
  const ingredients = parseIngredients(row.ingredients);
  return {
    id: row.id,
    groupId: row.group_id,
    recipientId: row.recipient_id ?? "",
    name: row.name,
    strength: medicationStrength({ name: row.name, ingredients }),
    ingredients,
    form: oneOf(MEDICATION_FORMS, row.form),
    dose: row.dose,
    directions: row.directions,
    reason: row.reason,
    schedule,
    startedOn: row.started_on,
    stoppedOn: row.stopped_on,
    stopReason: oneOf(MEDICATION_STOP_REASONS, row.stop_reason),
    stopNote: row.stop_note,
    prescriberId: row.prescriber_id,
    pharmacyId: row.pharmacy_id,
    lastFilledOn: row.last_filled_on,
    quantity: row.quantity,
    refillsLeft: row.refills_left,
    rxNumber: row.rx_number,
    ...typeAndStatus(row),
    deletedAt: row.deleted_at ? fromLocalTimestamp(row.deleted_at) : null,
    createdAt: row.created_at ? fromLocalTimestamp(row.created_at) : "",
    updatedAt: row.updated_at ? fromLocalTimestamp(row.updated_at) : "",
    createdBy: row.created_by ?? "",
    updatedBy: row.updated_by ?? "",
  };
};

export const toMedications = (rows: MedicationRow[]) =>
  rows.map(toMedication).filter((m): m is LocalMedication => m !== null);

type EntryBase = {
  id: string;
  groupId: string;
  /** ISO 8601. */
  occurredAt: string;
  timeZone: string;
  createdAt: string;
  createdBy: string;
};
export type DoseEntry = EntryBase & { kind: "dose"; details: DoseDetails };
export type MedicationChangeEntry = EntryBase & {
  kind: "medicationChange";
  details: MedicationChangeDetails;
};
export type MedicationEntry = DoseEntry | MedicationChangeEntry;

/** A local timeline row as a dose or a medication change, or null for anything else or malformed. */
export const toMedicationEntry = (row: EntryRow): MedicationEntry | null => {
  if (!row.occurred_at || !row.group_id) return null;
  const base: EntryBase = {
    id: row.id,
    groupId: row.group_id,
    occurredAt: fromLocalTimestamp(row.occurred_at),
    timeZone: row.time_zone ?? "UTC",
    createdAt: row.created_at ? fromLocalTimestamp(row.created_at) : "",
    createdBy: row.created_by ?? "",
  };
  if (row.kind === "dose") {
    const details = doseDetailsZSchema.safeParse(parseJson(row.details));
    return details.success ? { ...base, kind: "dose", details: details.data } : null;
  }
  if (row.kind === "medicationChange") {
    const details = medicationChangeDetailsZSchema.safeParse(parseJson(row.details));
    return details.success ? { ...base, kind: "medicationChange", details: details.data } : null;
  }
  return null;
};

export const toMedicationEntries = (rows: EntryRow[]) =>
  rows.map(toMedicationEntry).filter((e): e is MedicationEntry => e !== null);

export const isDoseEntry = (entry: MedicationEntry): entry is DoseEntry => entry.kind === "dose";

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** `%` and `_` are LIKE's wildcards: escape them (with `\`) so typed text matches itself. */
const likePattern = (word: string) => `%${word.replace(/[\\%_]/g, "\\$&")}%`;

export type MedicationListOptions = {
  /** One status, or every status when null or left out. */
  status?: MedicationStatus | null;
  /** Search text: every word must be in the name or the reason (case ignored). */
  q?: string | null;
  includeDeleted?: boolean;
};

/**
 * A group's medications: current ones first, then the rest, each by name.
 * Deleted ones are left out unless asked for.
 */
export const medicationsQuery = (groupId: string, opts: MedicationListOptions = {}): LocalQuery => {
  const words = (opts.q ?? "").trim().split(/\s+/).filter(Boolean);
  const where = [
    "group_id = ?",
    ...(opts.includeDeleted ? [] : ["deleted_at IS NULL"]),
    ...(opts.status ? ["status = ?"] : []),
    ...words.map(() => `(name LIKE ? ESCAPE '\\' OR IFNULL(reason, '') LIKE ? ESCAPE '\\')`),
  ];
  return {
    sql: `SELECT * FROM medication WHERE ${where.join(" AND ")}
          ORDER BY status = 'current' DESC, name COLLATE NOCASE, id`,
    params: [
      groupId,
      ...(opts.status ? [opts.status] : []),
      ...words.flatMap((word) => [likePattern(word), likePattern(word)]),
    ],
  };
};

/** One medication, deleted or not (screens decide: a deleted one's page is a 404). */
export const medicationQuery = (id: string): LocalQuery => ({
  sql: "SELECT * FROM medication WHERE id = ?",
  params: [id],
});

export type MedicationEntryKind = MedicationEntry["kind"];

/**
 * A medication's history: its doses and changes (not deleted), newest
 * first. `kind` narrows it to one of the two.
 */
export const medicationEntriesQuery = (medicationId: string, kind?: MedicationEntryKind): LocalQuery => ({
  sql: `SELECT * FROM timeline_entry
        WHERE ${kind ? "kind = ?" : "kind IN ('dose', 'medicationChange')"}
          AND deleted_at IS NULL AND json_extract(details, '$.medicationId') = ?
        ORDER BY occurred_at DESC, id DESC`,
  params: kind ? [kind, medicationId] : [medicationId],
});

/**
 * The group's doses (not deleted) that happened from `from` up to, but not
 * including, `to`, oldest first: one day's, when the caller passes the
 * recipient's day (see `dayBounds`).
 */
export const groupDosesQuery = (groupId: string, from: string | Date, to: string | Date): LocalQuery => ({
  sql: `SELECT * FROM timeline_entry
        WHERE group_id = ? AND kind = 'dose' AND deleted_at IS NULL
          AND occurred_at >= ? AND occurred_at < ?
        ORDER BY occurred_at, id`,
  params: [groupId, toLocalTimestamp(from), toLocalTimestamp(to)],
});

export type MedicationNameRow = Filled<DeviceRow<typeof medications, "name">, "name"> & {
  last_used: string | null;
  /** The types it was saved under, joined by commas; "" among them for none. */
  types?: string | null;
};

/**
 * Every name the group has used (any status, deleted ones left out), most
 * recently saved first, one row per name whatever its case: the history
 * behind name suggestions.
 */
export const medicationNamesQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT name, MAX(updated_at) AS last_used, GROUP_CONCAT(DISTINCT COALESCE(type, '')) AS types FROM medication
        WHERE group_id = ? AND deleted_at IS NULL AND name IS NOT NULL
        GROUP BY name COLLATE NOCASE
        ORDER BY last_used DESC, name COLLATE NOCASE`,
  params: [groupId],
});

export type RecipientRow = DeviceRow<
  typeof careRecipients,
  "id" | "group_id" | "name" | "preferred_name" | "time_zone" | "date_of_birth"
>;

/** The group's care recipient, with the time zone schedule times are in and the date of birth. */
export const recipientQuery = (groupId: string): LocalQuery => ({
  sql: "SELECT id, group_id, name, preferred_name, time_zone, date_of_birth FROM care_recipient WHERE group_id = ?",
  params: [groupId],
});

// ---------------------------------------------------------------------------
// Days in the recipient's zone
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/**
 * `entry`: the "started" entry a new medication was written with, if any. `made`: the new contacts and med times
 * a new medication was written with, if any. `tookRefillBack`: an edit took a refill back, and its line with it.
 */
export type MedicationWriteResult =
  { ok: true; id: string; entry?: string; made?: MadeBeside; tookRefillBack?: true } | Refusal;

/** Said of a medication that is deleted, or not on this device: this very object, so a caller can tell it apart. */
export const medicationMissing = refuse("That medication is gone. It may have been deleted.");
const doseMissing = refuse("That entry is gone. It may have been deleted.");
const badPrescriber = refuse("The prescriber must be a clinician or practice in this care group", [
  { ...BAD_PRESCRIBER_ISSUE },
]);
const badPharmacy = refuse("The pharmacy must be a pharmacy in this care group", [{ ...BAD_PHARMACY_ISSUE }]);

const localMedication = async (db: SyncDb, id: string) => {
  const [row] = await readRows<MedicationRow>(db, medicationQuery(id));
  return row ? toMedication(row) : null;
};

/** A medication on this device, unless it is deleted or this build can't read it. */
export const liveMedication = async (db: SyncDb, id: string) => {
  const medication = await localMedication(db, id);
  return medication && !medication.deletedAt ? medication : null;
};

/**
 * `liveMedication` read inside a local transaction: what the row holds at the write, for a save that must
 * write only while the values it checked still stand.
 */
export const liveMedicationIn = async (tx: SyncTx, id: string) => {
  const [row] = await tx.all<MedicationRow>(sql`SELECT * FROM medication WHERE id = ${id}`);
  const medication = row ? toMedication(row) : null;
  return medication && !medication.deletedAt ? medication : null;
};

const recipientOf = async (db: SyncDb, groupId: string) => {
  const [row] = await readRows<RecipientRow>(db, recipientQuery(groupId));
  return row ?? null;
};

const noRecipient = refuse("This care group has no care recipient yet");

/** A live provider of an allowed type in the group (see `medicationService`'s `checkProviders`). */
const providerOk = async (db: SyncDb, groupId: string, id: string, allowed: (type: string) => boolean) => {
  const [row] = await readRows<DeviceRow<typeof providers, "group_id" | "type" | "deleted_at">>(db, {
    sql: "SELECT group_id, type, deleted_at FROM provider WHERE id = ?",
    params: [id],
  });
  return !!row && !row.deleted_at && row.group_id === groupId && allowed(row.type ?? "");
};

/**
 * The prescriber and pharmacy are checked when set or changed; one deleted
 * later stays linked. `added` are providers written in the same transaction
 * (new, so not on the device yet, and of the right type by construction).
 */
const checkProviders = async (
  db: SyncDb,
  groupId: string,
  { prescriberId, pharmacyId }: { prescriberId: string | null; pharmacyId: string | null },
  added: ReadonlySet<string> = new Set(),
) => {
  if (
    prescriberId &&
    !added.has(prescriberId) &&
    !(await providerOk(db, groupId, prescriberId, isPrescriberType))
  )
    return badPrescriber;
  if (pharmacyId && !added.has(pharmacyId) && !(await providerOk(db, groupId, pharmacyId, isPharmacyType)))
    return badPharmacy;
  return null;
};

const badPass = refuse("Choose med times in this care group", [
  { path: "schedule", message: "Choose med times in this care group" },
]);

/**
 * The schedule's passes must be the group's (see `medicationService`'s
 * `checkPasses`). One deleted since this form opened becomes a time of its
 * own (an interval one's, the medication's own rule), as the pass's deletion
 * made every other medication's. A live interval one can't be beside another
 * slot, unless it already was in `stored`, the schedule being replaced.
 * `pending` stands for passes as writes in the same transaction leave them:
 * ones added with the medication, or one being edited.
 */
const checkPasses = async (
  db: SyncDb,
  groupId: string,
  { schedule, dose }: Pick<MedicationContent, "schedule" | "dose">,
  stored: MedicationSchedule | null = null,
  pending: readonly PendingPass[] = [],
): Promise<MedicationSchedule | Refusal> => {
  const passes: Omit<PassLike, "sortOrder">[] = [];
  for (const passId of schedulePassIds(schedule)) {
    const written = pending.find((p) => p.id === passId);
    if (written) {
      passes.push({ ...written, deletedAt: null });
      continue;
    }
    const [row] = await readRows<
      DeviceRow<typeof medicationPasses, "group_id" | "name" | "time" | "timing" | "deleted_at">
    >(db, {
      sql: "SELECT group_id, name, time, timing, deleted_at FROM medication_pass WHERE id = ?",
      params: [passId],
    });
    if (!row?.time || row.group_id !== groupId) return badPass;
    passes.push({
      id: passId,
      name: row.name ?? "",
      time: row.time,
      timing: toPassTiming(row.timing),
      deletedAt: row.deleted_at,
    });
  }
  const mix = intervalPassMixIssue(schedule, passes, stored);
  if (mix) return refuse(mix.message, [mix]);
  return passes
    .filter((p) => p.deletedAt)
    .reduce<MedicationSchedule>((s, pass) => withoutPass(s, pass, dose), schedule);
};

/**
 * A prescriber or pharmacy to add with the medication, by name (the form's
 * "Add "<typed>" as a new prescriber"): a clinician, and a pharmacy. They're
 * written in the medication's transaction, first, so neither is ever left
 * without the other, and they upload before the medication that names them.
 */
export type NewMedicationProviders = { prescriber?: string; pharmacy?: string };

type ProviderRowToAdd = Exclude<Awaited<ReturnType<typeof newProviderRow>>, Refusal>;

/** The new providers' rows, validated, and the ids the medication takes; or the refusal, on its field. */
const newProviderRows = async (db: SyncDb, groupId: string, names: NewMedicationProviders) => {
  const rows: ProviderRowToAdd[] = [];
  const ids: { prescriberId?: string; pharmacyId?: string } = {};
  const wanted = [
    ["prescriberId", names.prescriber, "clinician"],
    ["pharmacyId", names.pharmacy, "pharmacy"],
  ] as const;
  for (const [field, name, type] of wanted) {
    if (name === undefined) continue;
    const row = await newProviderRow(db, groupId, { type, name });
    if ("ok" in row) {
      if (!row.issues.length) return row;
      const what = field === "prescriberId" ? "prescriber" : "pharmacy";
      return refuse(`The new ${what} is invalid`, [
        { path: field, message: row.issues[0]?.message ?? `Check the ${what}'s name` },
      ]);
    }
    rows.push(row);
    ids[field] = row.id;
  }
  return { rows, ids, added: new Set(rows.map((r) => r.id)) };
};

/**
 * A clock med time to add with the medication, for the whole group. Its id is
 * made by the caller, so the medication's schedule can name it (`{ passId }`).
 */
export type NewMedicationPass = { id: string; name: string; time: string };

/** What a medication's save adds beside it: new providers, and new med times. */
export type NewWithMedication = NewMedicationProviders & { passes?: readonly NewMedicationPass[] };

/**
 * The new med times' rows, each checked against the group's live ones and the
 * new ones before it (`newPassRow`); or the refusal, with every one's issues
 * at `passes.<id>.name` or `passes.<id>.time` (a full group's on the name).
 */
const newPassRows = async (db: SyncDb, groupId: string, wanted: readonly NewMedicationPass[]) => {
  const rows: NewPassRow[] = [];
  if (!wanted.length) return rows;
  const recipient = await recipientOf(db, groupId);
  if (!recipient) return noRecipient;
  const live = toPasses(await readRows<PassRow>(db, passesQuery(groupId)));
  const now = nowTimestamp();
  const refusals: Refusal[] = [];
  for (const { id, name, time } of wanted) {
    const row = newPassRow(
      // Clock ones all, so their timing stays null.
      [...live, ...rows.map((r) => ({ ...r, timing: null }))],
      { name, time },
      { id, now, groupId, recipientId: recipient.id, userId: db.userId },
    );
    if (!("ok" in row)) {
      rows.push(row);
      continue;
    }
    const issues = row.issues.length ? row.issues : [{ path: "name", message: row.error }];
    refusals.push(
      refuse(
        row.error,
        issues.map((i) => ({ ...i, path: `passes.${id}.${i.path}` })),
      ),
    );
  }
  const [first] = refusals;
  return first
    ? refuse(
        first.error,
        refusals.flatMap((r) => r.issues),
      )
    : rows;
};

/** Everything a medication's save adds beside it, validated, with the ids and passes the medication is checked against. */
const newRowsBeside = async (db: SyncDb, groupId: string, { passes = [], ...names }: NewWithMedication) => {
  const added = await newProviderRows(db, groupId, names);
  if ("ok" in added) return added;
  const passRows = await newPassRows(db, groupId, passes);
  if ("ok" in passRows) return passRows;
  return {
    ids: added.ids,
    providerIds: added.added,
    passes: passRows.map(({ id, name, time }): PendingPass => ({ id, name, time, timing: null })),
    any: added.rows.length + passRows.length > 0,
    /** Before the medication, so they upload before the row that names them. */
    write: async (tx: SyncTx) => {
      for (const provider of added.rows) await tx.insert(providers).values(provider);
      for (const pass of passRows) await tx.insert(medicationPasses).values(pass);
    },
  };
};

const contentColumns = (content: MedicationContent) => ({
  name: content.name,
  ingredients: content.ingredients && JSON.stringify(content.ingredients),
  form: content.form,
  dose: content.dose,
  directions: content.directions,
  reason: content.reason,
  schedule: JSON.stringify(content.schedule),
  status: content.status,
  startedOn: content.startedOn,
  stoppedOn: content.stoppedOn,
  stopReason: content.stopReason,
  stopNote: content.stopNote,
  prescriberId: content.prescriberId,
  pharmacyId: content.pharmacyId,
  lastFilledOn: content.lastFilledOn,
  quantity: content.quantity,
  refillsLeft: content.refillsLeft,
  rxNumber: content.rxNumber,
  type: content.type,
});

/** The fill's columns, by their field: the table's own names (`MEDICATION_FILL_FIELDS`). */
const FILL_COLUMNS = Object.fromEntries(
  MEDICATION_FILL_FIELDS.map((field) => [field, medications[field].name]),
) as Record<MedicationFillField, string>;

/**
 * The timeline row for what a save did, or null when the timeline records
 * nothing for it (reason, providers). `now` is the medication's new
 * `updated_at`: the entry's time, and with the medication's id, its id.
 * `takesBack`: the save takes the last refill back, so it records no fill.
 */
const changeEntryRow = (
  userId: string,
  medication: { id: string; groupId: string; recipientId: string },
  before: MedicationContent | null,
  after: MedicationContent,
  now: string,
  timeZone: string,
  takesBack = false,
) => {
  const change = medicationChange(before, after, takesBack);
  if (!change) return null;
  return {
    id: medicationChangeId(medication.id, now),
    groupId: medication.groupId,
    recipientId: medication.recipientId,
    kind: "medicationChange",
    occurredAt: now,
    timeZone,
    title: null,
    body: null,
    details: JSON.stringify({ medicationId: medication.id, ...change }),
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: userId,
    updatedBy: userId,
  };
};

/** A medication's newest live change entry on this device that holds a fill (`refillOf`), or null. */
const lastRefillEntry = async (db: SyncDb, medicationId: string) => {
  const [row] = await readRows<EntryRow>(db, {
    sql: `SELECT * FROM timeline_entry
          WHERE kind = 'medicationChange' AND deleted_at IS NULL
            AND json_extract(details, '$.medicationId') = ?
            AND json_type(details, '$.after.lastFilledOn') IS NOT NULL
          ORDER BY occurred_at DESC, id DESC LIMIT 1`,
    params: [medicationId],
  });
  const entry = row ? toMedicationEntry(row) : null;
  return entry?.kind === "medicationChange" ? entry : null;
};

/** Who writes a new medication, when, and its id and recipient: what its rows need besides the content. */
export type NewMedicationContext = {
  id: string;
  /** Its `created_at` and `updated_at`, and its "started" entry's time (as `nowTimestamp` gives it). */
  now: string;
  groupId: string;
  recipient: { id: string; timeZone: string };
  userId: string;
};

/** A new medication's row and its "started" entry, from validated content. Pure. */
const medicationRows = (content: MedicationContent, ctx: NewMedicationContext) => {
  const medication = {
    id: ctx.id,
    groupId: ctx.groupId,
    recipientId: ctx.recipient.id,
    ...contentColumns(content),
    deletedAt: null,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    createdBy: ctx.userId,
    updatedBy: ctx.userId,
  };
  const entry = changeEntryRow(ctx.userId, medication, null, content, ctx.now, ctx.recipient.timeZone);
  // Dated the day it started when that was before today, as the server dates it; its id stays the add's.
  const occurredAt = toLocalTimestamp(
    startedEntryTime(content, fromLocalTimestamp(ctx.now), ctx.recipient.timeZone),
  );
  return { medication, entry: entry && { ...entry, occurredAt } };
};

/** A medication's row and its "started" entry, validated: what `createMedication` writes. */
export const newMedicationRows = async (
  db: SyncDb,
  groupId: string,
  input: MedicationContentInput,
  added: { providerIds?: ReadonlySet<string>; passes?: readonly PendingPass[] } = {},
) => {
  if (!(await canWrite(db, groupId))) return forbidden as Refusal;
  const recipient = await recipientOf(db, groupId);
  if (!recipient) return noRecipient;
  const parsed = medicationContentZSchema.safeParse(input);
  if (!parsed.success) return invalid("The medication is invalid", parsed.error);
  const badProviders = await checkProviders(db, groupId, parsed.data, added.providerIds);
  if (badProviders) return badProviders;
  const schedule = await checkPasses(db, groupId, parsed.data, null, added.passes);
  if ("ok" in schedule) return schedule;
  const content = { ...parsed.data, schedule };
  return medicationRows(content, {
    id: crypto.randomUUID(),
    now: nowTimestamp(),
    groupId,
    recipient: { id: recipient.id, timeZone: recipient.time_zone ?? "UTC" },
    userId: db.userId,
  });
};

/**
 * Add a medication on this device, with its "started" entry on the timeline
 * in the same transaction (the medication first, so it uploads first), and
 * any prescriber, pharmacy or med times added with it before both. It syncs
 * when the device is online.
 */
export const createMedication = async (
  db: SyncDb,
  groupId: string,
  input: MedicationContentInput,
  newWith: NewWithMedication = {},
): Promise<MedicationWriteResult> => {
  if (!(await canWrite(db, groupId))) return forbidden as Refusal;
  const added = await newRowsBeside(db, groupId, newWith);
  if ("ok" in added) return added;
  const rows = await newMedicationRows(db, groupId, { ...input, ...added.ids }, added);
  if ("ok" in rows) return rows;
  await db.drizzle.transaction(async (tx) => {
    await added.write(tx);
    await tx.insert(medications).values(rows.medication);
    if (rows.entry) await tx.insert(timelineEntries).values(rows.entry);
  });
  return {
    ok: true,
    id: rows.medication.id,
    ...(rows.entry && { entry: rows.entry.id }),
    ...(added.any && {
      made: { contacts: [...added.providerIds], medTimes: added.passes.map((pass) => pass.id) },
    }),
  };
};

/**
 * What `createMedications` added, for its Undo (`removeMedications`). `links`: by medication, the tags and
 * conditions its own save put on it (the form's), which that Undo takes back with it.
 */
export type AddedMedications = {
  medications: string[];
  entries: string[];
  links?: Readonly<Record<string, MedicationAddLinks>>;
};
/** `row`: which of the inputs was refused. */
export type MedicationsWriteResult = ({ ok: true } & AddedMedications) | (Refusal & { row?: number });

/** `createMedications`' checked write, to run in the caller's transaction. */
export type PlannedMedications =
  ({ ok: true; write: (tx: SyncTx) => Promise<void> } & AddedMedications) | (Refusal & { row?: number });

/**
 * `createMedications`' checks, without writing: each medication validated as `createMedication` validates one,
 * and one bad row refuses them all, naming it. Its write is for a caller that writes it in a transaction of
 * its own beside others (a scanned list's additions and updates): each medication before its "started" entry.
 */
export const planMedications = async (
  db: SyncDb,
  groupId: string,
  inputs: readonly MedicationContentInput[],
): Promise<PlannedMedications> => {
  if (!(await canWrite(db, groupId))) return forbidden as Refusal;
  const all: Exclude<Awaited<ReturnType<typeof newMedicationRows>>, Refusal>[] = [];
  for (const [row, input] of inputs.entries()) {
    const rows = await newMedicationRows(db, groupId, input);
    if ("ok" in rows) return { ...rows, row };
    all.push(rows);
  }
  return {
    ok: true,
    medications: all.map(({ medication }) => medication.id),
    entries: all.flatMap(({ entry }) => (entry ? [entry.id] : [])),
    write: async (tx) => {
      for (const { medication, entry } of all) {
        await tx.insert(medications).values(medication);
        if (entry) await tx.insert(timelineEntries).values(entry);
      }
    },
  };
};

/**
 * Add several medications at once (a scanned list), all or none (`planMedications`), in one local
 * transaction. Nothing is added beside them (no contact, no med time).
 */
export const createMedications = async (
  db: SyncDb,
  groupId: string,
  inputs: readonly MedicationContentInput[],
): Promise<MedicationsWriteResult> => {
  const planned = await planMedications(db, groupId, inputs);
  if (!planned.ok) return planned;
  const { write, ...added } = planned;
  await db.drizzle.transaction(async (tx) => write(tx));
  return added;
};

/**
 * Undo `createMedications`: its medications deleted as `removeMedication` deletes one, and their "started"
 * entries with them (a medication's delete leaves its entries, which would then tell of a removed medication),
 * in one local transaction. Only what this member added and nobody has changed or used since goes, judged by
 * the delete itself, for an edit or a dose may sync in until then; the server judges again at the upload, by
 * what this device hasn't synced (the flag on each delete). One that stays keeps its entry, and is said.
 * Nothing is kept, for this Undo has none of its own. A tag or condition keeps its medication unless it is
 * one of `added.links`, the save's own: those are named on the flag and the server takes them with the
 * medication. This device deletes none of them: a link deleted here would upload as a plain unlink, and be
 * lost from a medication the server keeps. A deleted medication's links show nowhere, and sync takes them.
 */
export const removeMedications = async (
  db: SyncDb,
  groupId: string,
  added: AddedMedications,
): Promise<ActionResult> => {
  if (!(await canWrite(db, groupId))) return forbidden;
  const now = nowTimestamp();
  const [ids, entries] = [JSON.stringify(added.medications), JSON.stringify(added.entries)];
  const scrubbed = SCRUBBED_MEDICATION_COLUMNS.map(
    ([column, value]) =>
      sql`${sql.identifier(column)} = ${value && typeof value === "object" ? JSON.stringify(value) : value}`,
  );
  const gone = sql`deleted_at = ${now}, updated_at = ${now}, updated_by = ${db.userId}`;
  const links = Object.entries(added.links ?? {});
  // Each medication's flag, naming its own links; the bare one where it has none.
  const flags = JSON.stringify(
    Object.fromEntries(links.map(([id, own]) => [id, medicationUndoAddMetadata(own)])),
  );
  const flag = sql`_metadata = COALESCE((SELECT f.value FROM json_each(${flags}) f WHERE f.key = medication.id),
    ${MEDICATION_UNDO_ADD_METADATA})`;
  const ownTags = JSON.stringify(links.flatMap(([id, own]) => own.tagIds.map((tag) => recordTagId(tag, id))));
  const ownConditions = JSON.stringify(
    links.flatMap(([id, own]) => own.conditionIds.map((condition) => medicationConditionId(id, condition))),
  );
  const names = sql`json_extract(e.details, '$.medicationId') = medication.id`;
  await db.drizzle.transaction(async (tx) => {
    // `_metadata` is PowerSync's, outside the Drizzle table. A medication's row was written once, with its
    // entry: an edit moves `updated_at`, here or as the server stamps it (there it is the entry's time).
    await tx.run(
      sql`UPDATE medication SET ${sql.join(scrubbed, sql`, `)}, ${gone}, ${flag}
          WHERE id IN (SELECT value FROM json_each(${ids})) AND group_id = ${groupId}
            AND created_by = ${db.userId} AND deleted_at IS NULL
            AND (updated_at = created_at OR updated_at IN (SELECT e.created_at FROM timeline_entry e
                  WHERE e.id IN (SELECT value FROM json_each(${entries})) AND ${names}))
            AND NOT EXISTS (SELECT 1 FROM timeline_entry e WHERE e.deleted_at IS NULL AND ${names}
                  AND e.kind IN ('dose', 'medicationChange')
                  AND e.id NOT IN (SELECT value FROM json_each(${entries})))
            AND NOT EXISTS (SELECT 1 FROM note_document WHERE id = medication.id)
            AND NOT EXISTS (SELECT 1 FROM record_tag WHERE medication_id = medication.id
                  AND id NOT IN (SELECT value FROM json_each(${ownTags})))
            AND NOT EXISTS (SELECT 1 FROM recipient_document WHERE medication_id = medication.id)
            AND NOT EXISTS (SELECT 1 FROM medication_condition WHERE medication_id = medication.id
                  AND id NOT IN (SELECT value FROM json_each(${ownConditions})))
            AND NOT EXISTS (SELECT 1 FROM timeline_entry_medication l JOIN timeline_entry e ON e.id = l.entry_id
                  WHERE l.medication_id = medication.id AND e.deleted_at IS NULL)
            AND NOT EXISTS (SELECT 1 FROM todo WHERE deleted_at IS NULL AND medication_id = medication.id)`,
    );
    await tx.run(
      sql`UPDATE timeline_entry SET ${gone}, _metadata = ${MEDICATION_UNDO_ADD_METADATA}
          WHERE id IN (SELECT value FROM json_each(${entries})) AND group_id = ${groupId}
            AND created_by = ${db.userId} AND deleted_at IS NULL
            AND json_extract(details, '$.medicationId') IN (SELECT m.id FROM medication m
                  WHERE m.deleted_at IS NOT NULL AND m.id IN (SELECT value FROM json_each(${ids})))`,
    );
  });
  const left = await db.powersync.getAll<DeviceRow<typeof medications, "id">>(
    "SELECT id FROM medication WHERE deleted_at IS NULL AND group_id = ? AND id IN (SELECT value FROM json_each(?)) ORDER BY id",
    [groupId, ids],
  );
  return left.length ? refuse(textOf(scanText)("undoKept")) : { ok: true };
};

/**
 * Edit a medication, including stopping and restarting it (`status`). The
 * group and recipient are fixed; the merged medication must be valid. A stop,
 * a restart, an edit to a tracked field or a refill writes its change entry
 * in the same transaction (a save that takes the last refill back deletes
 * that refill's line instead), and a prescriber, pharmacy or med times added with the
 * edit go in it first; a new start day moves the "started" entry
 * (`startedEntryTime`). Only the columns that changed are written (the
 * schedule compared as JSON), so an edit that changes nothing queues nothing.
 */
export const updateMedication = async (
  db: SyncDb,
  id: string,
  patch: MedicationUpdateInput,
  newWith: NewWithMedication = {},
  /**
   * An Undo's write, putting values back: whatever its fill says, it records no refill. Not the Undo of an
   * edit that took a refill back (`tookRefillBack`): it brings that refill back, so its line too.
   */
  undo = false,
): Promise<MedicationWriteResult> => {
  const planned = await planMedicationUpdate(db, id, patch, newWith, undefined, undo);
  if (!planned.ok) return planned;
  const { write, tookRefillBack } = planned;
  if (write) await db.drizzle.transaction(async (tx) => write(tx));
  return { ok: true, id, ...(tookRefillBack && { tookRefillBack }) };
};

/** A local transaction's handle. */
export type SyncTx = Parameters<Parameters<SyncDb["drizzle"]["transaction"]>[0]>[0];

/**
 * A pass as a save in the same transaction leaves it, before it's written:
 * a schedule naming it is checked against this (`checkPasses`).
 */
export type PendingPass = Pick<PassLike, "id" | "name" | "time" | "timing">;

/**
 * A checked write, to run in the caller's transaction; null when it changes nothing. `tookRefillBack`: it
 * deletes the last refill's line.
 */
export type PlannedWrite =
  { ok: true; id: string; write: ((tx: SyncTx) => Promise<void>) | null; tookRefillBack?: true } | Refusal;

/**
 * `updateMedication`'s checks, without writing: its write, for a caller that
 * writes it in its own transaction beside others (a Med time's edit). `pass`
 * stands for that pass as the same transaction leaves it.
 */
export const planMedicationUpdate = async (
  db: SyncDb,
  id: string,
  patch: MedicationUpdateInput,
  newWith: NewWithMedication = {},
  pass?: PendingPass,
  undo = false,
): Promise<PlannedWrite> => {
  const existing = await liveMedication(db, id);
  if (!existing) return medicationMissing;
  if (!(await canWrite(db, existing.groupId))) return forbidden as Refusal;

  const shape = medicationUpdateZSchema.safeParse(patch);
  if (!shape.success) return invalid("The medication is invalid", shape.error);
  const added = await newRowsBeside(db, existing.groupId, newWith);
  if ("ok" in added) return added;
  const { strength, ingredients, ...fields } = shape.data;
  const defined = Object.fromEntries(
    Object.entries({ ...fields, ...added.ids }).filter(([, v]) => v !== undefined),
  );
  const before = medicationContentOf(existing);
  const merged = medicationContentZSchema.safeParse({
    ...before,
    ...defined,
    ingredients: ingredientsAfter(before.ingredients, { strength, ingredients }),
  });
  if (!merged.success) return invalid("The medication is invalid", merged.error);
  const badProviders = await checkProviders(
    db,
    existing.groupId,
    {
      prescriberId: merged.data.prescriberId !== existing.prescriberId ? merged.data.prescriberId : null,
      pharmacyId: merged.data.pharmacyId !== existing.pharmacyId ? merged.data.pharmacyId : null,
    },
    added.providerIds,
  );
  if (badProviders) return badProviders;
  const schedule = await checkPasses(db, existing.groupId, merged.data, before.schedule, [
    ...added.passes,
    ...(pass ? [pass] : []),
  ]);
  if ("ok" in schedule) return schedule;
  const after = { ...merged.data, schedule };

  // Only what changed: the schedule rewritten unchanged would be re-sent and
  // overwrite a co-member's newer one on the server.
  const changed = changedColumns(contentColumns(before), contentColumns(after), ["schedule", "ingredients"]);
  // Marked for the server where this device knew no named ingredient, so it never erases ones not synced here.
  if ("ingredients" in changed) {
    const written = markPlain(before.ingredients, after.ingredients);
    changed.ingredients = written && JSON.stringify(written);
  }
  if (!Object.keys(changed).length && !added.any) return { ok: true, id, write: null };

  const recipient = await recipientOf(db, existing.groupId);
  const now = nowTimestamp();
  const timeZone = recipient?.time_zone ?? "UTC";
  // A save that puts the fill back as it was before the last refill takes that refill back: no line of its
  // own for it, and the refill's line goes with it where it holds nothing else and is this member's to delete.
  const last = await lastRefillEntry(db, id);
  const takesBack = !!last && takesRefillBack(last.details, before, after);
  const undone =
    takesBack && last.details.change === "refilled" && (await mayChangeEntry(db, last)) ? last.id : null;
  // An Undo's own write records no fill either: values put back are no refill, whatever they say.
  const entry = changeEntryRow(db.userId, existing, before, after, now, timeZone, takesBack || undo);
  // Its fill goes up flagged, in a write of its own, so the server records none for it either.
  const fill = undo ? Object.entries(FILL_COLUMNS).filter(([key]) => key in changed) : [];
  const rest = fill.length
    ? Object.fromEntries(Object.entries(changed).filter(([key]) => !(key in FILL_COLUMNS)))
    : changed;
  // A new start day moves the "started" entry, from the add, as the server's update does.
  const startedAt =
    "startedOn" in changed && existing.createdAt
      ? toLocalTimestamp(startedEntryTime(after, existing.createdAt, timeZone))
      : null;
  const write = async (tx: SyncTx) => {
    await added.write(tx);
    if (!fill.length || Object.keys(rest).length)
      await tx
        .update(medications)
        .set({ ...rest, updatedAt: now, updatedBy: db.userId })
        .where(eq(medications.id, id));
    // `_metadata` is PowerSync's, outside the Drizzle table.
    if (fill.length) {
      const set = fill.map(
        ([key, column]) =>
          sql`${sql.identifier(column)} = ${(changed as Record<string, unknown>)[key] ?? null}`,
      );
      await tx.run(
        sql`UPDATE ${medications} SET ${sql.join(set, sql`, `)}, updated_at = ${now},
              updated_by = ${db.userId}, _metadata = ${FILL_UNDO_METADATA}
            WHERE id = ${id}`,
      );
    }
    if (entry) await tx.insert(timelineEntries).values(entry);
    // After the medication's own write: the server reads the refill's line, still live, at that upload.
    if (undone)
      await tx
        .update(timelineEntries)
        .set({ deletedAt: now, updatedAt: now, updatedBy: db.userId })
        .where(eq(timelineEntries.id, undone));
    // `_metadata` is PowerSync's, outside the Drizzle table: the flag drops this PATCH on upload.
    if (startedAt)
      await tx.run(
        sql`UPDATE ${timelineEntries} SET occurred_at = ${startedAt}, updated_at = ${now},
              _metadata = ${STARTED_MOVE_METADATA}
            WHERE kind = 'medicationChange' AND json_extract(details, '$.medicationId') = ${id}
              AND json_extract(details, '$.change') = 'started'`,
      );
  };
  return { ok: true, id, write, ...(undone && { tookRefillBack: true }) };
};

export type MedicationStatusChange =
  | { status: "current" }
  | { status: "completed"; stoppedOn?: string | null; stopNote?: string | null }
  | {
      status: "discontinued";
      stopReason: MedicationUpdateInput["stopReason"];
      stoppedOn?: string | null;
      stopNote?: string | null;
    };

/**
 * Mark a medication completed or discontinued, or restart it. A stop
 * date left out is today in the recipient's time zone; null is unknown, and
 * stored as none. Writes the "stopped" or
 * "resumed" entry with it (through `updateMedication`).
 */
export const changeMedicationStatus = async (
  db: SyncDb,
  id: string,
  change: MedicationStatusChange,
): Promise<MedicationWriteResult> => {
  if (change.status === "current") return updateMedication(db, id, { status: "current" });
  const existing = await liveMedication(db, id);
  if (!existing) return medicationMissing;
  const recipient = await recipientOf(db, existing.groupId);
  return updateMedication(db, id, {
    ...change,
    stoppedOn:
      change.stoppedOn === undefined
        ? dayInZone(new Date(), recipient?.time_zone ?? "UTC")
        : change.stoppedOn,
  });
};

/** The columns a delete clears (`SCRUB_SPECS.medication`), as the server's trigger leaves them. */
const SCRUBBED_MEDICATION_COLUMNS = Object.entries(scrubbedColumns("medication"));
const SCRUBBED_MEDICATION = Object.fromEntries(
  SCRUBBED_MEDICATION_COLUMNS.map(([column, value]) => [
    column.replace(/_(\w)/g, (_, c: string) => c.toUpperCase()),
    value && typeof value === "object" ? JSON.stringify(value) : value,
  ]),
) as Partial<typeof medications.$inferInsert>;

/**
 * What a medication's delete took away (`removeMedication`), as it was on
 * this device, for its Undo (`restoreMedication`): the columns the delete
 * scrubbed (by column name, the schedule as its JSON), its live change
 * entries, newest first, whose wording the server strips, and its notes
 * document's whole state (base64), or null when it has none. Memory only,
 * like the Undo that holds it.
 */
export type KeptMedication = {
  id: string;
  groupId: string;
  name: string;
  content: Record<string, unknown>;
  entries: KeptSummary[];
  document: string | null;
};

export type MedicationRemoval = { ok: true; kept: KeptMedication | null } | Refusal;

const objectOrNull = (value: unknown): Record<string, unknown> | null => {
  const parsed = parseJson(typeof value === "string" ? value : null);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : null;
};

/** A medication's live change entries on this device, newest first. */
const changeEntriesOf = async (db: SyncDb, medicationId: string): Promise<KeptSummary[]> => {
  const rows = await readRows<DeviceRow<typeof timelineEntries, "id" | "details">>(db, {
    sql: `SELECT id, details FROM timeline_entry
          WHERE kind = 'medicationChange' AND deleted_at IS NULL
            AND json_extract(details, '$.medicationId') = ?
          ORDER BY occurred_at DESC, id DESC`,
    params: [medicationId],
  });
  return rows.flatMap((r) => {
    const details = objectOrNull(r.details);
    return details ? [{ id: r.id, details }] : [];
  });
};

/**
 * Soft delete (a medication added by mistake), so the deletion syncs and its
 * doses keep their link. No change entry. This device's copy is scrubbed as
 * the server's trigger scrubs it, and what that clears is returned (`kept`)
 * for `restoreMedication`, with the wording of its change entries (the
 * server strips them; this device's copies change when that syncs) and its
 * notes. A medication already gone is fine (`kept` null).
 */
export const removeMedication = async (db: SyncDb, id: string): Promise<MedicationRemoval> => {
  const [row] = await readRows<MedicationRow>(db, medicationQuery(id));
  const existing = row ? toMedication(row) : null;
  if (!row || !existing || existing.deletedAt) return { ok: true, kept: null };
  if (!(await canWrite(db, existing.groupId))) return forbidden as Refusal;
  const content = Object.fromEntries(
    SCRUBBED_MEDICATION_COLUMNS.map(([column]) => [column, row[column as keyof MedicationRow] ?? null]),
  );
  const kept: KeptMedication = {
    id,
    groupId: existing.groupId,
    name: medicationTitle(existing),
    content,
    entries: await changeEntriesOf(db, id),
    // Loaded here, not with this module: yjs stays out of the /app shell.
    document: await (await import("../live-notes/notes.sync")).documentState(db, id),
  };
  const now = nowTimestamp();
  await db.drizzle
    .update(medications)
    .set({ ...SCRUBBED_MEDICATION, deletedAt: now, updatedAt: now, updatedBy: db.userId })
    .where(and(eq(medications.id, id), isNull(medications.deletedAt)));
  return { ok: true, kept };
};

/** The kept schedule with any Med time deleted since made a time of its own (as the server does), or as kept. */
const restoredSchedule = async (db: SyncDb, groupId: string, kept: unknown, dose: string | null) => {
  const schedule = typeof kept === "string" ? parseMedicationSchedule(kept) : null;
  if (!schedule) return kept;
  const checked = await checkPasses(db, groupId, { schedule, dose }, schedule);
  return "ok" in checked || checked === schedule ? kept : JSON.stringify(checked);
};

/**
 * Undo a delete (`removeMedication`'s `kept`; writers), in one local
 * transaction: the medication comes back with the columns the delete
 * scrubbed (a prescriber or pharmacy no longer live here dropped, a Med time
 * deleted since a time of its own, as the server does), then its notes as an
 * ordinary `note_update` (after the row, so the server has a live owner for
 * it). The PATCH carries the kept change entries as its `_metadata`
 * (`keptSummariesMetadata`: newest first, what fits), so the server puts
 * their wording back; this device writes no entry. Nothing happens unless it
 * is still deleted, by this member; the server's `restoreOwn` decides again,
 * and a medication it keeps deleted comes back deleted by sync.
 */
export const restoreMedication = async (db: SyncDb, kept: KeptMedication): Promise<ActionResult> => {
  const [row] = await readRows<MedicationRow>(db, medicationQuery(kept.id));
  if (!row?.deleted_at || row.updated_by !== db.userId) return { ok: true };
  if (!(await canWrite(db, kept.groupId))) return forbidden;
  const linked = async (column: string, allowed: (type: string) => boolean) => {
    const id = kept.content[column];
    return typeof id === "string" && (await providerOk(db, kept.groupId, id, allowed)) ? id : null;
  };
  const content = {
    ...kept.content,
    prescriber_id: await linked("prescriber_id", isPrescriberType),
    pharmacy_id: await linked("pharmacy_id", isPharmacyType),
    schedule: await restoredSchedule(
      db,
      kept.groupId,
      kept.content.schedule,
      typeof kept.content.dose === "string" ? kept.content.dose : null,
    ),
  };
  const set = Object.entries(content).map(([column, value]) => sql`${sql.identifier(column)} = ${value}`);
  const now = nowTimestamp();
  await db.drizzle.transaction(async (tx) => {
    // `_metadata` is PowerSync's, outside the Drizzle table (as a condition's Undo).
    await tx.run(
      sql`UPDATE ${medications} SET ${sql.join(set, sql`, `)}, deleted_at = NULL,
            updated_at = ${now}, updated_by = ${db.userId}, _metadata = ${keptSummariesMetadata(kept.entries)}
          WHERE id = ${kept.id} AND deleted_at IS NOT NULL`,
    );
    if (kept.document)
      await tx.insert(noteUpdates).values({
        id: crypto.randomUUID(),
        groupId: kept.groupId,
        documentId: kept.id,
        data: kept.document,
        createdAt: now,
        createdBy: db.userId,
      });
  });
  return { ok: true };
};

/**
 * The medication's notes document (its id is the medication's), made on the
 * first real change on its page, like a provider's. Making one that's
 * already there is fine. The medication must be live and the user a writer.
 */
export const createMedicationDocument = async (db: SyncDb, medicationId: string): Promise<ActionResult> => {
  const medication = await liveMedication(db, medicationId);
  if (!medication) return medicationMissing;
  if (!(await canWrite(db, medication.groupId))) return forbidden;
  const existing = await readRows<DeviceRow<typeof noteDocuments, "id">>(db, {
    sql: "SELECT id FROM note_document WHERE id = ?",
    params: [medicationId],
  });
  if (existing.length) return { ok: true };
  const now = nowTimestamp();
  await db.drizzle.insert(noteDocuments).values({
    id: medicationId,
    groupId: medication.groupId,
    subject: "medication",
    entryId: null,
    providerId: null,
    medicationId,
    snapshot: null,
    text: "",
    createdAt: now,
    updatedAt: now,
    createdBy: db.userId,
    updatedBy: db.userId,
  });
  return { ok: true };
};

// ---------------------------------------------------------------------------
// Doses
// ---------------------------------------------------------------------------

export type { DoseInput } from "@caretook/data/schema";

const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const doseContent = (details: unknown, { occurredAt, timeZone }: { occurredAt: string; timeZone: string }) =>
  timelineEntryContentZSchema.safeParse({ kind: "dose", occurredAt, timeZone, details });

const liveMedicationEntry = async (db: SyncDb, id: string) => {
  const [row] = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [id],
  });
  return row ? toMedicationEntry(row) : null;
};

type ParsedDoseTime = { occurredAt: string; timeZone: string };
type ParsedDose = ParsedDoseTime & { details?: unknown };

/** A dose's timeline row, from its validated content (`doseContent`). Pure. */
const doseRow = (
  dose: ParsedDose,
  medication: { recipientId: string },
  ctx: { id: string; now: string; groupId: string; userId: string },
): typeof timelineEntries.$inferInsert & { id: string } => ({
  id: ctx.id,
  groupId: ctx.groupId,
  recipientId: medication.recipientId,
  kind: "dose",
  occurredAt: toLocalTimestamp(dose.occurredAt),
  timeZone: dose.timeZone,
  title: null,
  body: null,
  details: JSON.stringify(dose.details),
  deletedAt: null,
  createdAt: ctx.now,
  updatedAt: ctx.now,
  createdBy: ctx.userId,
  updatedBy: ctx.userId,
});

/** A pass as a dose's slot id reads it: a deleted one gives a schedule its interval, never its time. */
type SlotPass = Pick<PassLike, "id" | "time" | "timing" | "deletedAt">;

/** The group's passes, deleted ones too, for `plannedSlotId`. */
const slotPasses = async (db: SyncDb, groupId: string): Promise<SlotPass[]> =>
  (
    await readRows<DeviceRow<typeof medicationPasses, "id" | "time" | "timing" | "deleted_at">>(db, {
      sql: "SELECT id, time, timing, deleted_at FROM medication_pass WHERE group_id = ?",
      params: [groupId],
    })
  ).map((p) => ({
    id: p.id,
    time: p.time ?? "",
    timing: toPassTiming(p.timing),
    deletedAt: p.deleted_at,
  }));

/**
 * The slot id a planned dose of `medication` asks for (`doseSlotIdFor`), with
 * the reach of its schedule as its passes make it read (`slotIdReach`,
 * `scheduleWithPasses`): an interval dose's, an interval pass's too, is its
 * instance's, keyed by that moment. With what was due at the dose's moment
 * (`then`), a slot it has takes its id by the slot's own schedule then
 * (`namedSlotId`, as the server's quick entry), so a med time's later change
 * of timing doesn't give one past dose two ids. Null for a dose naming no
 * slot. Pure.
 */
export const plannedSlotId = (
  { occurredAt, details, slotAt }: { occurredAt: string; details: DoseDetails; slotAt?: string },
  {
    timeZone,
    passes,
    schedule,
  }: { timeZone: string; passes: readonly SlotPass[]; schedule: MedicationSchedule },
  then?: DueDosesInput,
) => {
  const names = !!(details.passId || details.scheduledFor);
  const named = then && names ? namedSlotId(then, { ...details, occurredAt, slotAt }) : undefined;
  if (named !== undefined) return named;
  return doseSlotIdFor(
    { ...details, occurredAt, slotAt },
    {
      timeZone,
      passTime: passes.find((p) => p.id === details.passId && !p.deletedAt)?.time,
      ...slotIdReach(scheduleWithPasses(schedule, passes)),
    },
  );
};

/**
 * The id a planned dose takes on this device: its slot's (`plannedSlotId`),
 * unless a row here has it, live or deleted, or the batch already used it
 * (`used`); then a random one, so a deliberate extra dose or one logged again
 * after an Undo is a new row.
 */
const plannedDoseId = async (
  db: SyncDb,
  dose: { occurredAt: string; details: DoseDetails; slotAt?: string },
  medication: Parameters<typeof plannedSlotId>[1],
  used: ReadonlySet<string>,
  then?: DueDosesInput,
) => {
  const slotId = plannedSlotId(dose, medication, then);
  if (!slotId || used.has(slotId)) return crypto.randomUUID();
  const [taken] = await readRows<DeviceRow<typeof timelineEntries, "id">>(db, {
    sql: "SELECT id FROM timeline_entry WHERE id = ?",
    params: [slotId],
  });
  return taken ? crypto.randomUUID() : slotId;
};

/**
 * Inside the write's transaction, give any dose whose id a row has taken since
 * it was planned (a double tap, a row just synced down) a random id. Changes
 * `rows` in place, so a caller's ids stay right.
 */
export const claimDoseIds = async (
  tx: Pick<SyncDb["drizzle"], "select">,
  rows: readonly (typeof timelineEntries.$inferInsert)[],
) => {
  for (const row of rows) {
    const [taken] = await tx
      .select({ id: timelineEntries.id })
      .from(timelineEntries)
      .where(eq(timelineEntries.id, row.id));
    if (taken) row.id = crypto.randomUUID();
  }
};

const writeDoseRows = (db: SyncDb, rows: readonly (typeof timelineEntries.$inferInsert)[]) =>
  db.drizzle.transaction(async (tx) => {
    await claimDoseIds(tx, rows);
    for (const row of rows) await tx.insert(timelineEntries).values(row);
  });

/**
 * Log a dose (given, skipped or refused) of one of the group's medications,
 * as a `dose` entry on the timeline. The medication must be on this device,
 * in the group and not deleted. A dose naming a slot takes that slot's id
 * (`plannedDoseId`).
 */
export const logDose = async (
  db: SyncDb,
  groupId: string,
  dose: DoseInput,
): Promise<MedicationWriteResult> => {
  if (!(await mayLog(db, groupId))) return forbidden as Refusal;
  const planned = await doseRows(db, groupId, [dose]);
  if (!planned.ok) return planned;
  await writeDoseRows(db, planned.rows);
  return { ok: true, id: planned.rows[0]!.id };
};

/**
 * The rows `logDoses` writes, checked as `logDose` checks one, without
 * writing them: for a caller that writes them in its own transaction (quick
 * entry's runner). The writer role is the caller's to check.
 */
export const doseRows = async (
  db: SyncDb,
  groupId: string,
  doses: readonly DoseInput[],
): Promise<{ ok: true; rows: (typeof timelineEntries.$inferInsert)[] } | Refusal> => {
  const now = nowTimestamp();
  const recipientZone = (await recipientOf(db, groupId))?.time_zone || "UTC";
  const passes = await slotPasses(db, groupId);
  const used = new Set<string>();
  const rows: (typeof timelineEntries.$inferInsert)[] = [];
  // What was due at each moment a dose names a slot at, read once per moment (Given all shares one).
  const dueThen = new Map<string, Promise<DueDosesInput>>();
  const dueAt = (iso: string) => {
    const at = new Date(iso);
    const key = at.toISOString();
    if (!dueThen.has(key))
      dueThen.set(
        key,
        loadDueDoses(db, groupId, at).then((r) => toDueDosesInput(r, at)),
      );
    return dueThen.get(key)!;
  };
  for (const { medicationId, occurredAt, timeZone, slotAt, ...rest } of doses) {
    const medication = await liveMedication(db, medicationId);
    if (!medication || medication.groupId !== groupId) return medicationMissing;
    const parsed = doseContent(
      { medicationId, ...rest },
      { occurredAt: occurredAt ?? new Date().toISOString(), timeZone: timeZone ?? deviceTimeZone() },
    );
    if (!parsed.success) return invalid("The dose is invalid", parsed.error);
    const details = parsed.data.details as DoseDetails;
    const then = details.passId || details.scheduledFor ? await dueAt(parsed.data.occurredAt) : undefined;
    const id = await plannedDoseId(
      db,
      { occurredAt: parsed.data.occurredAt, details, slotAt },
      { timeZone: recipientZone, passes, schedule: medication.schedule },
      used,
      then,
    );
    used.add(id);
    rows.push(doseRow(parsed.data, medication, { id, now, groupId, userId: db.userId }));
  }
  return { ok: true, rows };
};

/**
 * Log several doses at once (a pass's Given all), in one local transaction:
 * all of them or none. Each is checked as `logDose` checks one. Returns the
 * new entries' ids, in order, so they can be undone exactly.
 */
export const logDoses = async (
  db: SyncDb,
  groupId: string,
  doses: readonly DoseInput[],
): Promise<{ ok: true; ids: string[] } | Refusal> => {
  if (!(await mayLog(db, groupId))) return forbidden as Refusal;
  const planned = await doseRows(db, groupId, doses);
  if (!planned.ok) return planned;
  const { rows } = planned;
  if (rows.length) await writeDoseRows(db, rows);
  return { ok: true, ids: rows.map((r) => r.id) };
};

// ---------------------------------------------------------------------------
// A new medication with its first dose (the Dose sheet's "+ New medication")
// ---------------------------------------------------------------------------

/** What the Dose sheet's quick add asks for: the name, the dose and the type (as posted). */
export type QuickAddMedication = { name: string; dose: string | null; type: string | null };

/** A dose of a medication not written yet: everything but its medication. */
export type NewMedicationDose = Omit<DoseInput, "medicationId">;

/** The quick-added medication: what was typed, as needed with no maximum, and current. */
export const quickAddContent = ({ name, dose, type }: QuickAddMedication): MedicationContentInput => ({
  name,
  dose,
  // None chosen is no type; an unknown one is refused by the schema, on its field.
  type: (type || null) as MedicationContentInput["type"],
  schedule: { type: "asNeeded" },
  status: "current",
});

/**
 * The quick add's rows, pure: the medication's row and its "started" entry
 * (the rows `createMedication` writes, so its id is `medicationChangeId(id,
 * now)`), and the dose's row, for that medication. A refusal names every field at fault, the
 * medication's (`name`, `type`, `dose`) and the dose's (`details.amount`, `occurredAt`).
 */
export const quickAddRows = (
  { medication, dose }: { medication: QuickAddMedication; dose: NewMedicationDose & ParsedDoseTime },
  ctx: NewMedicationContext & { doseId: string },
) => {
  const content = medicationContentZSchema.safeParse(quickAddContent(medication));
  const { occurredAt, timeZone, ...details } = dose;
  const parsedDose = doseContent({ medicationId: ctx.id, ...details }, { occurredAt, timeZone });
  if (!content.success || !parsedDose.success)
    return invalid(content.success ? "The dose is invalid" : "The medication is invalid", {
      issues: [...(content.error?.issues ?? []), ...(parsedDose.error?.issues ?? [])],
    });
  const rows = medicationRows(content.data, ctx);
  const doseCtx = { id: ctx.doseId, now: ctx.now, groupId: ctx.groupId, userId: ctx.userId };
  return { ok: true as const, ...rows, dose: doseRow(parsedDose.data, rows.medication, doseCtx) };
};

/**
 * The row of a dose of a medication the caller's own transaction writes before it (so not on this device yet),
 * checked as `quickAddRows` checks its dose. The id is the caller's: a random one, claimed in the transaction
 * (`claimDoseIds`) as any dose's is.
 */
export const newMedicationDoseRow = (
  medication: { id: string; recipientId: string },
  dose: NewMedicationDose & ParsedDoseTime,
  ctx: { id: string; now: string; groupId: string; userId: string },
) => {
  const { occurredAt, timeZone, ...details } = dose;
  const parsed = doseContent({ medicationId: medication.id, ...details }, { occurredAt, timeZone });
  return parsed.success
    ? doseRow(parsed.data, medication, ctx)
    : invalid("The dose is invalid", parsed.error);
};

/**
 * Add a medication and log a dose of it (the Dose sheet's "+ New
 * medication"), in one local transaction: the medication, its "started"
 * entry, then the dose, so they upload in that order and neither is ever
 * written without the other. Returns the medication's id and the dose's.
 */
export const logDoseOfNewMedication = async (
  db: SyncDb,
  groupId: string,
  { medication, dose }: { medication: QuickAddMedication; dose: NewMedicationDose },
): Promise<{ ok: true; id: string; doseId: string } | Refusal> => {
  if (!(await canWrite(db, groupId))) return forbidden as Refusal;
  const recipient = await recipientOf(db, groupId);
  if (!recipient) return refuse("This care group has no care recipient yet");
  const planned = quickAddRows(
    {
      medication,
      dose: {
        ...dose,
        occurredAt: dose.occurredAt ?? new Date().toISOString(),
        timeZone: dose.timeZone ?? deviceTimeZone(),
      },
    },
    {
      id: crypto.randomUUID(),
      doseId: crypto.randomUUID(),
      now: nowTimestamp(),
      groupId,
      recipient: { id: recipient.id, timeZone: recipient.time_zone ?? "UTC" },
      userId: db.userId,
    },
  );
  if (!planned.ok) return planned;
  await db.drizzle.transaction(async (tx) => {
    await tx.insert(medications).values(planned.medication);
    if (planned.entry) await tx.insert(timelineEntries).values(planned.entry);
    await tx.insert(timelineEntries).values(planned.dose);
  });
  return { ok: true, id: planned.medication.id, doseId: planned.dose.id };
};

// A soft delete scrubs: this device's copy of a dose it
// deletes is left as the server's trigger leaves it (`SCRUB_SPECS`,
// `scrubEntryDetails`), so an Undo that brings it back (`restorePassLog`)
// uploads the words the server cleared.
const SCRUBBED_ENTRY = Object.fromEntries(
  Object.entries(scrubbedColumns("timeline_entry")).map(([column, value]) => [
    column.replace(/_(\w)/g, (_, c: string) => c.toUpperCase()),
    value,
  ]),
) as Partial<typeof timelineEntries.$inferInsert>;

/** The live doses among these entries, as they are on this device. */
export const liveDoses = async (db: SyncDb, ids: readonly string[]): Promise<DoseEntry[]> => {
  const live: DoseEntry[] = [];
  for (const id of ids) {
    const entry = await liveMedicationEntry(db, id);
    if (entry && isDoseEntry(entry)) live.push(entry);
  }
  return live;
};

/**
 * Soft delete exactly these doses (Given all's Undo, a round's delete), in
 * one local transaction, scrubbed as the server scrubs them, with the typed
 * names of the people on them blanked. Ones already
 * gone, or not doses, are left alone. `metadata` flags each one's upload.
 */
export const removeDoses = async (
  db: SyncDb,
  ids: readonly string[],
  { metadata }: { metadata?: (id: string) => string } = {},
): Promise<ActionResult> => {
  const live = await liveDoses(db, ids);
  for (const entry of live) if (!(await mayChangeEntry(db, entry))) return forbidden;
  if (!live.length) return { ok: true };
  const now = nowTimestamp();
  const liveMeds = new Set(
    (
      await readRows<DeviceRow<typeof medications, "id">>(db, {
        sql: `SELECT id FROM medication WHERE deleted_at IS NULL AND id IN (${live.map(() => "?").join(", ")})`,
        params: live.map((e) => e.details.medicationId),
      })
    ).map((r) => r.id),
  );
  await db.drizzle.transaction(async (tx) => {
    for (const entry of live) {
      const details = scrubEntryDetails("dose", entry.details, {
        medicationLive: liveMeds.has(entry.details.medicationId),
      });
      const gone = {
        ...SCRUBBED_ENTRY,
        details: JSON.stringify(details),
        deletedAt: now,
        updatedAt: now,
        updatedBy: db.userId,
      };
      const own = eq(timelineEntries.id, entry.id);
      if (metadata) await flaggedUpdate(tx, timelineEntries, gone, metadata(entry.id), own);
      else await tx.update(timelineEntries).set(gone).where(own);
    }
    await blankNames(
      tx,
      live.map((e) => e.id),
    );
  });
  return { ok: true };
};

export type DosePatch = Partial<Omit<DoseDetails, "medicationId">> & { occurredAt?: string };

/** Edit a logged dose: its status, amount, slot, note or time. Its medication is fixed. */
export const updateDose = async (
  db: SyncDb,
  id: string,
  patch: DosePatch,
): Promise<MedicationWriteResult> => {
  const entry = await liveMedicationEntry(db, id);
  if (!entry || !isDoseEntry(entry)) return doseMissing;
  if (!(await mayChangeEntry(db, entry))) return forbidden as Refusal;

  const { occurredAt, ...details } = Object.fromEntries(
    Object.entries(patch).filter(([, v]) => v !== undefined),
  ) as DosePatch;
  const parsed = doseContent(
    { ...entry.details, ...details },
    { occurredAt: occurredAt ?? entry.occurredAt, timeZone: entry.timeZone },
  );
  if (!parsed.success) return invalid("The dose is invalid", parsed.error);

  // Only what changed (the details as JSON values, as the server compares them).
  const changed = changedColumns(
    { occurredAt: toLocalTimestamp(entry.occurredAt), details: JSON.stringify(entry.details) },
    { occurredAt: toLocalTimestamp(parsed.data.occurredAt), details: JSON.stringify(parsed.data.details) },
    ["details"],
  );
  if (!Object.keys(changed).length) return { ok: true, id };
  await db.drizzle
    .update(timelineEntries)
    .set({ ...changed, updatedAt: nowTimestamp(), updatedBy: db.userId })
    .where(eq(timelineEntries.id, id));
  return { ok: true, id };
};

/**
 * Soft delete a dose, or a medication change (a correction: the medication
 * itself is untouched). Deleting what's already gone is fine.
 */
export const removeMedicationEntry = async (db: SyncDb, id: string): Promise<ActionResult> => {
  const entry = await liveMedicationEntry(db, id);
  if (!entry) return { ok: true };
  if (!(await mayChangeEntry(db, entry))) return forbidden;
  const now = nowTimestamp();
  await db.drizzle
    .update(timelineEntries)
    .set({ deletedAt: now, updatedAt: now, updatedBy: db.userId })
    .where(eq(timelineEntries.id, id));
  return { ok: true };
};

// ---------------------------------------------------------------------------
// A provider's medications (the provider page)
// ---------------------------------------------------------------------------

/**
 * The current medications (not deleted) that name a provider as their
 * prescriber or their pharmacy, by name: the provider page's Medications.
 */
export const providerMedicationsQuery = (groupId: string, providerIds: readonly string[]): LocalQuery => ({
  sql: `SELECT * FROM medication
        WHERE group_id = ? AND deleted_at IS NULL AND status = 'current'
          AND (prescriber_id IN (SELECT value FROM json_each(?)) OR pharmacy_id IN (SELECT value FROM json_each(?)))
        ORDER BY name COLLATE NOCASE, id`,
  params: [groupId, JSON.stringify(providerIds), JSON.stringify(providerIds)],
});
