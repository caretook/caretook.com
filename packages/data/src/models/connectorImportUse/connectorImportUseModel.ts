import type { SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import type { ConnectorImportKind, Tx } from "../../db";
import type { AppError } from "../../errors";

import { and, asc, eq, getTableColumns, inArray, isNull, sql } from "drizzle-orm";
import { dbMayFail } from "../../db";
import {
  appointmentSeriesRoleSchema,
  appointmentSeriesSchema,
  carePeriodSchema,
  conditionManagerSchema,
  medicationConditionSchema,
  medicationPassSchema,
  medicationSchema,
  noteDocumentSchema,
  noteUpdateSchema,
  normalizeSchedule,
  providerPlaceSchema,
  providerSchema,
  recipientAllergySchema,
  recipientConditionSchema,
  recipientDocumentSchema,
  recordTagSchema,
  scheduleHasPass,
  timelineEntryEventSchema,
  timelineEntryMemberSchema,
  timelineEntryNeedSchema,
  timelineEntryProviderSchema,
  timelineEntrySchema,
  timelineEntryTodoSchema,
  todoSchema,
} from "../../db/schema";
import { parseEditTime } from "../../domain/live-notes/noteEditors";
import { isError } from "../../errors";
import * as careGroupMemberModel from "../careGroupMember";
import * as careRecipientDetailsModel from "../careRecipientDetails";

// Whether the records an import added are still as it left them: what an
// undo may delete. No table of its own, nothing written, and no permission
// scope: only for the system, after the service has checked the actor.
//
// All one call writes carries one time, its transaction's start, in
// `updated_at` too. So a row whose `updated_at` is none of the import's calls'
// times was made or changed by something else.

/**
 * A record's use since its import: `gone` (deleted, or not in the group),
 * `changed` (it, or something on it, was changed since), `neededBy` (a live
 * record names it) or `free`. The first that holds, in this order.
 */
export type ConnectorImportUse = "gone" | "changed" | "neededBy" | "free";

/** The tables the imported kinds are in. Outside contacts have none. */
export const IMPORTED_TABLES = {
  entry: timelineEntrySchema,
  todo: todoSchema,
  medication: medicationSchema,
  provider: providerSchema,
  condition: recipientConditionSchema,
  allergy: recipientAllergySchema,
  carePeriod: carePeriodSchema,
  medTime: medicationPassSchema,
} as const;
type ImportedTable = keyof typeof IMPORTED_TABLES;

const TABLE_OF: Record<Exclude<ConnectorImportKind, "outsideContact">, ImportedTable> = {
  note: "entry",
  event: "entry",
  nutrition: "entry",
  labResults: "entry",
  vitals: "entry",
  symptom: "entry",
  dose: "entry",
  todo: "todo",
  medication: "medication",
  provider: "provider",
  condition: "condition",
  allergy: "allergy",
  carePeriod: "carePeriod",
  medTime: "medTime",
};

/**
 * What a row holding a foreign key to a record is to it:
 * - `part`: it hangs on the record, which is `changed` when the row is from another time;
 * - `name`: it needs the record, whenever it was made;
 * - `partAndName`: both;
 * - `document`: the record's live notes, judged by their editors' times;
 * - `ignored`: nothing, for the reason given.
 * Only live rows count, and a link only while its `otherEnd` is live too.
 */
export type ForeignKeyUse =
  | {
      as: "part" | "name" | "partAndName";
      column: AnyPgColumn;
      otherEnd?: { column: AnyPgColumn; table: PgTable };
    }
  | { as: "document"; column: AnyPgColumn }
  | { as: "ignored"; why: string };

/** Every foreign key to an imported table, by its name in the database (a test finds a missing one). */
export const FOREIGN_KEY_USES: Record<ImportedTable, Record<string, ForeignKeyUse>> = {
  entry: {
    note_document_entry_fk: { as: "document", column: noteDocumentSchema.entryId },
    record_tag_entry_fk: { as: "part", column: recordTagSchema.entryId },
    recipient_document_entry_fk: { as: "part", column: recipientDocumentSchema.entryId },
    timeline_entry_member_entry_fk: { as: "part", column: timelineEntryMemberSchema.entryId },
    timeline_entry_need_entry_fk: { as: "part", column: timelineEntryNeedSchema.entryId },
    timeline_entry_provider_entry_fk: {
      as: "part",
      column: timelineEntryProviderSchema.entryId,
      otherEnd: { column: timelineEntryProviderSchema.providerId, table: providerSchema },
    },
    timeline_entry_todo_entry_fk: {
      as: "partAndName",
      column: timelineEntryTodoSchema.entryId,
      otherEnd: { column: timelineEntryTodoSchema.todoId, table: todoSchema },
    },
    timeline_entry_event_entry_fk: {
      as: "part",
      column: timelineEntryEventSchema.entryId,
      otherEnd: { column: timelineEntryEventSchema.eventId, table: timelineEntrySchema },
    },
    // A live linked entry needs its event (as a linked todo needs its entry): undo keeps the event.
    timeline_entry_event_event_fk: {
      as: "partAndName",
      column: timelineEntryEventSchema.eventId,
      otherEnd: { column: timelineEntryEventSchema.entryId, table: timelineEntrySchema },
    },
    timeline_entry_rescheduled_to_fk: { as: "name", column: timelineEntrySchema.rescheduledTo },
    group_role_entry_fk: {
      as: "ignored",
      why: "a role for this entry alone shows only through its people and needs, which count themselves",
    },
    reminder_override_entry_fk: {
      as: "ignored",
      why: "a member's own reminder setting, not the group's work",
    },
    dose_duplicate_upload_entry_id_timeline_entry_id_fk: {
      as: "ignored",
      why: "the system's note of an upload, not a change",
    },
  },
  todo: {
    note_document_todo_fk: { as: "document", column: noteDocumentSchema.todoId },
    record_tag_todo_fk: { as: "part", column: recordTagSchema.todoId },
    recipient_document_todo_fk: { as: "part", column: recipientDocumentSchema.todoId },
    timeline_entry_todo_todo_fk: {
      as: "part",
      column: timelineEntryTodoSchema.todoId,
      otherEnd: { column: timelineEntryTodoSchema.entryId, table: timelineEntrySchema },
    },
    // Deleting a todo deletes its steps.
    todo_parent_fk: { as: "name", column: todoSchema.parentId },
  },
  medication: {
    note_document_medication_fk: { as: "document", column: noteDocumentSchema.medicationId },
    record_tag_medication_fk: { as: "part", column: recordTagSchema.medicationId },
    recipient_document_medication_fk: { as: "part", column: recipientDocumentSchema.medicationId },
    medication_condition_medication_fk: {
      as: "part",
      column: medicationConditionSchema.medicationId,
      otherEnd: { column: medicationConditionSchema.conditionId, table: recipientConditionSchema },
    },
    todo_medication_fk: { as: "name", column: todoSchema.medicationId },
  },
  provider: {
    note_document_provider_fk: { as: "document", column: noteDocumentSchema.providerId },
    record_tag_provider_fk: { as: "part", column: recordTagSchema.providerId },
    recipient_document_provider_fk: { as: "part", column: recipientDocumentSchema.providerId },
    medication_prescriber_fk: { as: "name", column: medicationSchema.prescriberId },
    medication_pharmacy_fk: { as: "name", column: medicationSchema.pharmacyId },
    recipient_condition_diagnosed_by_fk: { as: "name", column: recipientConditionSchema.diagnosedById },
    condition_manager_provider_fk: {
      as: "name",
      column: conditionManagerSchema.providerId,
      otherEnd: { column: conditionManagerSchema.conditionId, table: recipientConditionSchema },
    },
    care_period_place_fk: { as: "name", column: carePeriodSchema.placeProviderId },
    todo_provider_fk: { as: "name", column: todoSchema.providerId },
    todo_contact_fk: { as: "name", column: todoSchema.contactId },
    timeline_entry_provider_provider_fk: {
      as: "name",
      column: timelineEntryProviderSchema.providerId,
      otherEnd: { column: timelineEntryProviderSchema.entryId, table: timelineEntrySchema },
    },
    // A deleted entry's row names nobody on screen: only a live entry needs its person.
    timeline_entry_member_contact_fk: {
      as: "name",
      column: timelineEntryMemberSchema.contactId,
      otherEnd: { column: timelineEntryMemberSchema.entryId, table: timelineEntrySchema },
    },
    appointment_series_role_contact_fk: {
      as: "name",
      column: appointmentSeriesRoleSchema.contactId,
      otherEnd: { column: appointmentSeriesRoleSchema.seriesId, table: appointmentSeriesSchema },
    },
    provider_practice_fk: {
      as: "ignored",
      why: "the one place of before provider_place, which nothing reads",
    },
    // A place given to someone since they were added is work on them.
    provider_place_provider_fk: {
      as: "part",
      column: providerPlaceSchema.providerId,
      otherEnd: { column: providerPlaceSchema.placeId, table: providerSchema },
    },
    provider_place_place_fk: {
      as: "name",
      column: providerPlaceSchema.placeId,
      otherEnd: { column: providerPlaceSchema.providerId, table: providerSchema },
    },
  },
  condition: {
    condition_manager_condition_fk: {
      as: "part",
      column: conditionManagerSchema.conditionId,
      otherEnd: { column: conditionManagerSchema.providerId, table: providerSchema },
    },
    medication_condition_condition_fk: {
      as: "name",
      column: medicationConditionSchema.conditionId,
      otherEnd: { column: medicationConditionSchema.medicationId, table: medicationSchema },
    },
  },
  allergy: {},
  carePeriod: {
    note_document_care_period_fk: { as: "document", column: noteDocumentSchema.carePeriodId },
    recipient_document_care_period_fk: { as: "part", column: recipientDocumentSchema.carePeriodId },
  },
  medTime: {},
};

/** The records asked about, as SQL parameters. */
type Asked = { groupId: string; ids: SQL; times: SQL };

/** A table's columns every row here has; `deletedAt` only where rows are soft-deleted. */
const commonColumns = (table: PgTable) =>
  getTableColumns(table) as unknown as {
    id: AnyPgColumn;
    groupId: AnyPgColumn;
    updatedAt: AnyPgColumn;
    deletedAt?: AnyPgColumn;
  };

const isLive = (table: PgTable) => {
  const { deletedAt } = commonColumns(table);
  return deletedAt ? isNull(deletedAt) : sql`true`;
};

/** The rows one foreign key finds on the records: each record's id, whether a row changes it and whether it needs it. */
const rowsOf = (use: ForeignKeyUse, { groupId, ids, times }: Asked): SQL | null => {
  if (use.as === "ignored") return null;
  if (use.as === "document") {
    // Never by the document's own `updated_at`: compaction moves it.
    const d = noteDocumentSchema;
    const u = noteUpdateSchema;
    return sql`SELECT ${d.id} AS id, true AS changed, false AS needed FROM ${d}
      WHERE ${d.id} = ANY(${ids}) AND ${d.groupId} = ${groupId} AND ${use.column} = ${d.id}
        AND (EXISTS (SELECT 1 FROM ${u} WHERE ${u.documentId} = ${d.id} AND ${u.createdAt} <> ALL(${times}))
          OR EXISTS (SELECT 1 FROM jsonb_each_text(${d.editors}) AS editor
                      WHERE editor.value::timestamptz <> ALL(${times})))`;
  }
  const { column, otherEnd } = use;
  const row = commonColumns(column.table);
  const changed = use.as === "name" ? sql`false` : sql`${row.updatedAt} <> ALL(${times})`;
  const needed = use.as === "part" ? sql`false` : sql`true`;
  const otherLive = otherEnd
    ? sql`EXISTS (SELECT 1 FROM ${otherEnd.table}
        WHERE ${commonColumns(otherEnd.table).id} = ${otherEnd.column} AND ${isLive(otherEnd.table)})`
    : sql`true`;
  return sql`SELECT ${column} AS id, ${changed} AS changed, ${needed} AS needed FROM ${column.table}
    WHERE ${row.groupId} = ${groupId} AND ${column} = ANY(${ids}) AND ${isLive(column.table)} AND ${otherLive}`;
};

/** The live rows that name the records inside their JSON, where no foreign key says so. */
const JSON_NAMES: Partial<Record<ImportedTable, (asked: Asked) => SQL>> = {
  // Doses only: a medication's own change entries name it too, and go with it.
  medication: ({ groupId, ids }) => {
    const t = timelineEntrySchema;
    const named = sql`lower(${t.details}->>'medicationId')`;
    return sql`SELECT ${named}::uuid AS id, false AS changed, true AS needed FROM ${t}
      WHERE ${t.groupId} = ${groupId} AND ${t.kind} = 'dose' AND ${isLive(t)} AND ${named} = ANY(${ids}::text[])`;
  },
  // A series copies its providers to each visit it writes. And a contact that names an account is someone
  // the group merged with a member: needed.
  provider: ({ groupId, ids }) => {
    const t = appointmentSeriesSchema;
    const p = providerSchema;
    return sql`SELECT named.id::uuid AS id, false AS changed, true AS needed
      FROM ${t} CROSS JOIN LATERAL jsonb_array_elements_text(${t.providerIds}) AS named(id)
      WHERE ${t.groupId} = ${groupId} AND ${isLive(t)} AND lower(named.id) = ANY(${ids}::text[])
      UNION ALL SELECT ${p.id} AS id, false AS changed, true AS needed FROM ${p}
      WHERE ${p.groupId} = ${groupId} AND ${p.id} = ANY(${ids}) AND ${p.memberUserId} IS NOT NULL`;
  },
};

const CODE = "connectorImportUseModel:useOf";

/** Of med times `ids`, those a live medication's schedule has a slot in: all of them while one can't be read. */
const scheduledPasses = async (groupId: string, ids: readonly string[], tx: Tx) => {
  const m = medicationSchema;
  const rows = await dbMayFail(
    () =>
      tx
        .select({ schedule: m.schedule })
        .from(m)
        .where(and(eq(m.groupId, groupId), isNull(m.deletedAt))),
    CODE,
  );
  if (isError(rows)) return rows;
  // Read in any stored shape; one that can't be read may name any med time.
  const schedules = rows.map((row) => normalizeSchedule(row.schedule));
  return ids.filter((id) => schedules.some((schedule) => !schedule || scheduleHasPass(schedule, id)));
};

/**
 * The use of each outside contact since the call that added it, at `addedAt`
 * (its key's `created_at`). Contacts have no table or time of their own: they
 * live in the recipient's details, so one is `free` only while the details
 * were last saved by its own call. Any later save counts as a change to it,
 * the import's own next call too: that call's save would otherwise hide an
 * edit made between the two. So an untouched contact of an earlier call reads
 * `changed` as well. The members are locked first, as every save of the
 * contacts does.
 */
export const contactUsesOf = async (
  groupId: string,
  contacts: readonly { id: string; addedAt: string }[],
  tx: Tx,
): Promise<Map<string, ConnectorImportUse> | AppError> => {
  if (!contacts.length) return new Map();
  const members = await careGroupMemberModel.lockGroupMembers(groupId, tx);
  if (isError(members)) return members;
  const details = await careRecipientDetailsModel.lockForGroup(groupId, tx);
  if (isError(details)) return details;
  const stored = new Set(details?.outsideContacts.map((c) => c.id));
  const savedAt = parseEditTime(details?.updatedAt);
  const useSince = (addedAt: string) =>
    savedAt !== null && parseEditTime(addedAt) === savedAt ? "free" : "changed";
  return new Map(contacts.map(({ id, addedAt }) => [id, stored.has(id) ? useSince(addedAt) : "gone"]));
};

/**
 * The use of each record in `recordIds` (one kind, one group) since the
 * import whose calls ran at `importTimes` (its keys' `created_at`), locking
 * the records until `tx` ends. A new row with a foreign key to one waits for
 * the lock; a dose or a schedule, which names its record inside its JSON, does
 * not. A live record counts as naming one even when it is itself to be deleted:
 * delete what names a record before asking about it. Outside contacts are
 * asked about with `contactUsesOf`.
 */
export const useOf = async (
  groupId: string,
  kind: Exclude<ConnectorImportKind, "outsideContact">,
  recordIds: readonly string[],
  importTimes: readonly string[],
  tx: Tx,
): Promise<Map<string, ConnectorImportUse> | AppError> => {
  if (!recordIds.length) return new Map();

  const tableName = TABLE_OF[kind];
  // One type for every table: only the columns they share are read.
  const table = IMPORTED_TABLES[tableName] as typeof todoSchema;
  const times = sql`${sql.param([...importTimes])}::timestamptz[]`;
  // In id order, so two undos wait on each other instead of deadlocking.
  const locked = await dbMayFail(
    () =>
      tx
        .select({ id: table.id, changed: sql<boolean>`${table.updatedAt} <> ALL(${times})` })
        .from(table)
        .where(and(eq(table.groupId, groupId), inArray(table.id, [...recordIds]), isNull(table.deletedAt)))
        .orderBy(asc(table.id))
        .for("update"),
    CODE,
  );
  if (isError(locked)) return locked;
  const ids = locked.map((r) => r.id);
  const changed = new Set(locked.filter((r) => r.changed).map((r) => r.id));
  const needed = new Set<string>();

  // After the locks, in its own statement: it sees what committed while they were waited for.
  const asked: Asked = { groupId, ids: sql`${sql.param(ids)}::uuid[]`, times };
  const found = [
    ...Object.values(FOREIGN_KEY_USES[tableName]).map((use) => rowsOf(use, asked)),
    JSON_NAMES[tableName]?.(asked),
  ].filter((q) => !!q);
  if (ids.length && found.length) {
    const res = await dbMayFail(
      () =>
        tx.execute<{ id: string; changed: boolean; needed: boolean }>(
          sql`SELECT id, bool_or(changed) AS changed, bool_or(needed) AS needed
              FROM (${sql.join(found, sql` UNION ALL `)}) AS found GROUP BY id`,
        ),
      CODE,
    );
    if (isError(res)) return res;
    for (const row of res.rows) {
      if (row.changed) changed.add(row.id);
      if (row.needed) needed.add(row.id);
    }
  }
  if (ids.length && kind === "medTime") {
    const scheduled = await scheduledPasses(groupId, ids, tx);
    if (isError(scheduled)) return scheduled;
    for (const id of scheduled) needed.add(id);
  }

  const lives = new Set(ids);
  return new Map(
    recordIds.map((id) => [
      id,
      !lives.has(id) ? "gone" : changed.has(id) ? "changed" : needed.has(id) ? "neededBy" : "free",
    ]),
  );
};

/** The timeline's entries of a kind's own changes ("started", "added"), and the detail naming the record. */
const CHANGE_ENTRIES = {
  medication: { entryKind: "medicationChange", detail: "medicationId" },
  condition: { entryKind: "conditionChange", detail: "conditionId" },
} as const;

/**
 * The live change entries of the records in `recordIds` that the import whose
 * calls ran at `importTimes` wrote, each with its record. Their own use is
 * `useOf` any entry kind.
 */
export const changeEntriesOf = (
  groupId: string,
  kind: keyof typeof CHANGE_ENTRIES,
  recordIds: readonly string[],
  importTimes: readonly string[],
  tx: Tx,
) => {
  const t = timelineEntrySchema;
  const { entryKind, detail } = CHANGE_ENTRIES[kind];
  const recordId = sql<string>`lower(${t.details}->>${detail}::text)`;
  return dbMayFail(
    () =>
      tx
        .select({ id: t.id, recordId })
        .from(t)
        .where(
          and(
            eq(t.groupId, groupId),
            eq(t.kind, entryKind),
            isNull(t.deletedAt),
            sql`${t.createdAt} = ANY(${sql.param([...importTimes])}::timestamptz[])`,
            sql`${recordId} = ANY(${sql.param([...recordIds])}::text[])`,
          ),
        )
        .orderBy(asc(t.id)),
    "connectorImportUseModel:changeEntriesOf",
  );
};
