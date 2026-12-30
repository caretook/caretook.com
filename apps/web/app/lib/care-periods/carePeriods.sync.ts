import type { CarePeriodContent, CarePeriodContentInput, CarePeriodUpdateInput } from "@caretook/data/schema";
import type { ActionResult, Refusal } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, careRecipients } from "../sync/schema";
import type { ProviderRow } from "../providers/providers.sync";
import type { LocalQuery } from "../timeline/timeline.sync";

import {
  BAD_PLACE_ISSUE,
  carePeriodContentOf,
  carePeriodContentZSchema,
  carePeriodStartIssue,
  carePeriodUpdateZSchema,
  isCarePeriodType,
} from "@caretook/data/schema";
import { eq } from "drizzle-orm";
import { invalid, refuse } from "../core/api";
import { readNoteStart } from "../live-notes/noteStart.sync";
import { newProviderRow, providerQuery, providersQuery } from "../providers/providers.sync";
import { flaggedUpdate } from "../sync/flaggedUpdate";
import { carePeriods, noteDocuments, noteUpdates, providers } from "../sync/schema";
import {
  forbidden,
  fromLocalTimestamp,
  groupFor,
  nowTimestamp,
  readRows,
  toLocalTimestamp,
  WRITER_ROLES,
} from "../timeline/timeline.sync";
import type { PeriodSpan } from "@caretook/data/domain";
import { DEVICE_FUTURE_SKEW_MS, periodSpans, scrubbedColumns } from "@caretook/data/domain";

// Care periods on this device: local queries for `useLiveQuery` and loaders,
// and local writes that validate with the shared Zod schema and check the
// role, like medications.ts. Writes queue for upload (sync.upload), where
// carePeriodService checks them again. The track (ends, the current period,
// "day N") is worked out by `periodSpans` and friends, never stored.

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

/** A `care_period` row as `SELECT *` returns it. */
export type CarePeriodRow = DeviceRow<typeof carePeriods>;

export type LocalCarePeriod = CarePeriodContent & {
  id: string;
  groupId: string;
  recipientId: string;
  /** ISO 8601, or null. */
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
};

/**
 * A local row as a period, or null for a half-synced one. A type this build
 * doesn't know (from a newer app version) shows as Other.
 */
export const toCarePeriod = (row: CarePeriodRow): LocalCarePeriod | null => {
  if (!row.group_id || !row.started_at) return null;
  return {
    id: row.id,
    groupId: row.group_id,
    recipientId: row.recipient_id ?? "",
    type: isCarePeriodType(row.type) ? row.type : "other",
    label: row.label,
    placeProviderId: row.place_provider_id,
    placeDetail: row.place_detail,
    startedAt: fromLocalTimestamp(row.started_at),
    dateOnly: row.date_only === 1,
    deletedAt: row.deleted_at ? fromLocalTimestamp(row.deleted_at) : null,
    createdAt: row.created_at ? fromLocalTimestamp(row.created_at) : "",
    updatedAt: row.updated_at ? fromLocalTimestamp(row.updated_at) : "",
    createdBy: row.created_by ?? "",
    updatedBy: row.updated_by ?? "",
  };
};

export const toCarePeriods = (rows: CarePeriodRow[]) =>
  rows.map(toCarePeriod).filter((p): p is LocalCarePeriod => p !== null);

/** A group's track from its local rows: live periods, oldest first, each with its derived end. */
export const toPeriodSpans = (rows: CarePeriodRow[]): PeriodSpan<LocalCarePeriod>[] =>
  periodSpans(toCarePeriods(rows));

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** A group's periods in track order (start, then created, then id), oldest first. Deleted ones only when asked for. */
export const carePeriodsQuery = (groupId: string, opts: { includeDeleted?: boolean } = {}): LocalQuery => ({
  sql: `SELECT * FROM care_period WHERE group_id = ?${opts.includeDeleted ? "" : " AND deleted_at IS NULL"}
        ORDER BY started_at, created_at, id`,
  params: [groupId],
});

/** One period, deleted or not (screens decide: a deleted one's page is a 404). */
export const carePeriodQuery = (id: string): LocalQuery => ({
  sql: "SELECT * FROM care_period WHERE id = ?",
  params: [id],
});

/** What the place picker offers and names: the group's providers, deleted ones too (a removed place keeps its name). */
export const placeChoicesQuery = (groupId: string): LocalQuery =>
  providersQuery(groupId, { includeDeleted: true });

/** One period, unless it is deleted or not on the device. */
const livePeriod = async (db: SyncDb, id: string) => {
  const [row] = await readRows<CarePeriodRow>(db, carePeriodQuery(id));
  const period = row ? toCarePeriod(row) : null;
  return period && !period.deletedAt ? period : null;
};

/**
 * What a period's page shows: the period, the group's track (for its end and
 * its neighbours), its place, and its notes document with pending updates.
 * Null for a period that isn't on the device, is deleted, or is in another
 * group.
 */
export const readCarePeriodPage = async (db: SyncDb, groupId: string, periodId: string) => {
  const period = await livePeriod(db, periodId);
  if (!period || period.groupId !== groupId) return null;
  const [trackRows, placeRows, { hasDocument, initial }] = await Promise.all([
    readRows<CarePeriodRow>(db, carePeriodsQuery(groupId)),
    period.placeProviderId
      ? readRows<ProviderRow>(db, providerQuery(period.placeProviderId))
      : Promise.resolve([]),
    readNoteStart(db, periodId, groupId),
  ]);
  return { period, trackRows, placeRows, hasDocument, initial };
};

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export type CarePeriodWriteResult = { ok: true; id: string } | Refusal;

const periodMissing = refuse("That care period is gone. It may have been deleted.");
const badPlace = refuse("The place must be a contact in this care group", [{ ...BAD_PLACE_ISSUE }]);

const writerGroup = async (db: SyncDb, groupId: string) => {
  const group = await groupFor(db, groupId);
  return group?.role && WRITER_ROLES.includes(group.role) ? group : null;
};

const recipientZone = async (db: SyncDb, groupId: string) => {
  const [row] = await readRows<DeviceRow<typeof careRecipients, "id" | "time_zone">>(db, {
    sql: "SELECT id, time_zone FROM care_recipient WHERE group_id = ?",
    params: [groupId],
  });
  return row ? { id: row.id, timeZone: row.time_zone ?? "UTC" } : null;
};

/** A live provider in the group (any type): see `carePeriodService`'s `checkPlace`. */
const placeOk = async (db: SyncDb, groupId: string, id: string) => {
  const [row] = await readRows<DeviceRow<typeof providers, "group_id" | "deleted_at">>(db, {
    sql: "SELECT group_id, deleted_at FROM provider WHERE id = ?",
    params: [id],
  });
  return !!row && !row.deleted_at && row.group_id === groupId;
};

/** A start in the future (past the device's 5 minutes), or a date-only start off its day's start. */
const startRefusal = (content: CarePeriodContent, timeZone: string) => {
  const issue = carePeriodStartIssue(content, { now: new Date(), skewMs: DEVICE_FUTURE_SKEW_MS, timeZone });
  return issue ? refuse("The care period is invalid", [{ ...issue }]) : null;
};

/**
 * A place to add with the period, by name (the picker's "Add "<typed>" as a
 * new place"): a practice in the directory, written in the period's
 * transaction, first, so it uploads before the period that names it.
 */
export type NewPlace = { name: string } | null;

const newPlaceRow = async (db: SyncDb, groupId: string, place: NewPlace) => {
  if (!place) return null;
  const row = await newProviderRow(db, groupId, { type: "practice", name: place.name });
  if (!("ok" in row)) return row;
  if (!row.issues.length) return row;
  return refuse("The new place is invalid", [
    { path: "placeProviderId", message: row.issues[0]?.message ?? "Check the place's name" },
  ]);
};

const contentColumns = (content: CarePeriodContent) => ({
  type: content.type,
  label: content.label,
  placeProviderId: content.placeProviderId,
  placeDetail: content.placeDetail,
  startedAt: toLocalTimestamp(content.startedAt),
  dateOnly: content.dateOnly ? 1 : 0,
});

type PeriodTx = Parameters<Parameters<SyncDb["drizzle"]["transaction"]>[0]>[0];

/**
 * A new period, checked and not written: `write` puts it in the caller's transaction, after a new place. `adding`:
 * contacts that transaction adds first, which the period may name though none is here yet.
 */
export const plannedCarePeriod = async (
  db: SyncDb,
  groupId: string,
  input: CarePeriodContentInput,
  { newPlace = null, adding }: { newPlace?: NewPlace; adding?: ReadonlySet<string> } = {},
): Promise<{ ok: true; id: string; write: (tx: PeriodTx) => Promise<void> } | Refusal> => {
  if (!(await writerGroup(db, groupId))) return forbidden as Refusal;
  const recipient = await recipientZone(db, groupId);
  if (!recipient) return refuse("This care group has no care recipient yet");

  const place = await newPlaceRow(db, groupId, newPlace);
  if (place && "ok" in place) return place;
  const parsed = carePeriodContentZSchema.safeParse({
    ...input,
    ...(place ? { placeProviderId: place.id } : {}),
  });
  if (!parsed.success) return invalid("The care period is invalid", parsed.error);
  const start = startRefusal(parsed.data, recipient.timeZone);
  if (start) return start;
  const { placeProviderId } = parsed.data;
  if (
    !place &&
    placeProviderId &&
    !adding?.has(placeProviderId) &&
    !(await placeOk(db, groupId, placeProviderId))
  )
    return badPlace;

  const id = crypto.randomUUID();
  const now = nowTimestamp();
  return {
    ok: true,
    id,
    write: async (tx) => {
      if (place) await tx.insert(providers).values(place);
      await tx.insert(carePeriods).values({
        id,
        groupId,
        recipientId: recipient.id,
        ...contentColumns(parsed.data),
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: db.userId,
        updatedBy: db.userId,
      });
    },
  };
};

/**
 * Start a period on this device (it ends the current one, by coming after it
 * on the track), or add one in the past. `newPlace` adds a place to the
 * directory in the same transaction. It syncs when the device is online.
 */
export const createCarePeriod = async (
  db: SyncDb,
  groupId: string,
  input: CarePeriodContentInput,
  newPlace: NewPlace = null,
): Promise<CarePeriodWriteResult> => {
  const planned = await plannedCarePeriod(db, groupId, input, { newPlace });
  if (!planned.ok) return planned;
  await db.drizzle.transaction(planned.write);
  return { ok: true, id: planned.id };
};

/**
 * Edit a period: its type, label, place or start (a moved start moves the
 * end of the period before it). The merged period must be valid; a changed
 * place or start is checked.
 */
export const updateCarePeriod = async (
  db: SyncDb,
  id: string,
  patch: CarePeriodUpdateInput,
  newPlace: NewPlace = null,
): Promise<CarePeriodWriteResult> => {
  const existing = await livePeriod(db, id);
  if (!existing) return periodMissing;
  if (!(await writerGroup(db, existing.groupId))) return forbidden as Refusal;

  const shape = carePeriodUpdateZSchema.safeParse(patch);
  if (!shape.success) return invalid("The care period is invalid", shape.error);
  const place = await newPlaceRow(db, existing.groupId, newPlace);
  if (place && "ok" in place) return place;
  const defined = Object.fromEntries(
    Object.entries({ ...shape.data, ...(place ? { placeProviderId: place.id } : {}) }).filter(
      ([, v]) => v !== undefined,
    ),
  );
  const before = carePeriodContentOf(existing);
  const merged = carePeriodContentZSchema.safeParse({ ...before, ...defined });
  if (!merged.success) return invalid("The care period is invalid", merged.error);

  const startChanged =
    new Date(merged.data.startedAt).getTime() !== new Date(existing.startedAt).getTime() ||
    merged.data.dateOnly !== existing.dateOnly;
  if (startChanged) {
    const recipient = await recipientZone(db, existing.groupId);
    const start = startRefusal(merged.data, recipient?.timeZone ?? "UTC");
    if (start) return start;
  }
  if (
    !place &&
    merged.data.placeProviderId &&
    merged.data.placeProviderId !== existing.placeProviderId &&
    !(await placeOk(db, existing.groupId, merged.data.placeProviderId))
  )
    return badPlace;

  await db.drizzle.transaction(async (tx) => {
    if (place) await tx.insert(providers).values(place);
    await tx
      .update(carePeriods)
      .set({ ...contentColumns(merged.data), updatedAt: nowTimestamp(), updatedBy: db.userId })
      .where(eq(carePeriods.id, id));
  });
  return { ok: true, id };
};

/**
 * What a period's delete took away, kept on this device for its Undo
 * (`restoreCarePeriod`): the period as it was (its title names the action),
 * the columns the delete scrubbed as stored here, and its live document's
 * whole state (base64), or null when it has none.
 */
export type KeptCarePeriod = {
  id: string;
  groupId: string;
  period: LocalCarePeriod;
  content: Pick<CarePeriodRow, "label" | "place_provider_id" | "place_detail">;
  document: string | null;
};

export type RemoveCarePeriodResult = { ok: true; kept: KeptCarePeriod | null } | Refusal;

/** The columns a delete clears (`SCRUB_SPECS.care_period`), as the server's trigger leaves them. */
const SCRUBBED_PERIOD = Object.fromEntries(
  Object.entries(scrubbedColumns("care_period")).map(([column, value]) => [
    column.replace(/_(\w)/g, (_, c: string) => c.toUpperCase()),
    value,
  ]),
) as Partial<typeof carePeriods.$inferInsert>;

/**
 * Soft delete (a period recorded by mistake): the period before it runs on.
 * This device's copy is scrubbed as the server's trigger scrubs it, and what
 * that clears is returned (`kept`). Deleting what's gone is fine (no `kept`).
 * `metadata` flags the upload.
 */
export const removeCarePeriod = async (
  db: SyncDb,
  id: string,
  { metadata }: { metadata?: string } = {},
): Promise<RemoveCarePeriodResult> => {
  const [row] = await readRows<CarePeriodRow>(db, carePeriodQuery(id));
  const period = row ? toCarePeriod(row) : null;
  if (!row || !period || period.deletedAt) return { ok: true, kept: null };
  if (!(await writerGroup(db, period.groupId))) return forbidden as Refusal;
  const kept: KeptCarePeriod = {
    id,
    groupId: period.groupId,
    period,
    content: { label: row.label, place_provider_id: row.place_provider_id, place_detail: row.place_detail },
    // Loaded here, not with this module: yjs stays out of the /app shell.
    document: await (await import("../live-notes/notes.sync")).documentState(db, id),
  };
  const now = nowTimestamp();
  const gone = { ...SCRUBBED_PERIOD, deletedAt: now, updatedAt: now, updatedBy: db.userId };
  if (metadata) await flaggedUpdate(db.drizzle, carePeriods, gone, metadata, eq(carePeriods.id, id));
  else await db.drizzle.update(carePeriods).set(gone).where(eq(carePeriods.id, id));
  return { ok: true, kept };
};

/**
 * Undo a delete on this device (`removeCarePeriod`'s `kept`), in one local
 * transaction: the period live again with the words and place it had (they
 * upload with it: the server's `restoreOwn` takes them back, for the member
 * who deleted it), then its document as an ordinary `note_update` (after the
 * row, so the server has a live owner for it). Refused as the delete is; a
 * period live again, or deleted since by someone else, is left alone.
 */
export const restoreCarePeriod = async (db: SyncDb, kept: KeptCarePeriod): Promise<ActionResult> => {
  const [row] = await readRows<CarePeriodRow>(db, carePeriodQuery(kept.id));
  if (!row) return periodMissing;
  if (!(await writerGroup(db, kept.groupId))) return forbidden;
  if (!row.deleted_at || row.updated_by !== db.userId) return { ok: true };

  const now = nowTimestamp();
  await db.drizzle.transaction(async (tx) => {
    await tx
      .update(carePeriods)
      .set({
        label: kept.content.label,
        placeProviderId: kept.content.place_provider_id,
        placeDetail: kept.content.place_detail,
        deletedAt: null,
        updatedAt: now,
        updatedBy: db.userId,
      })
      .where(eq(carePeriods.id, kept.id));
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
 * The period's notes document (its id is the period's), made on the first
 * real change on its page, like a medication's. Making one that's already
 * there is fine. The period must be live and the user a writer.
 */
export const createCarePeriodDocument = async (db: SyncDb, periodId: string): Promise<ActionResult> => {
  const period = await livePeriod(db, periodId);
  if (!period) return periodMissing;
  if (!(await writerGroup(db, period.groupId))) return forbidden;
  const existing = await readRows<DeviceRow<typeof noteDocuments, "id">>(db, {
    sql: "SELECT id FROM note_document WHERE id = ?",
    params: [periodId],
  });
  if (existing.length) return { ok: true };
  const now = nowTimestamp();
  await db.drizzle.insert(noteDocuments).values({
    id: periodId,
    groupId: period.groupId,
    subject: "carePeriod",
    entryId: null,
    providerId: null,
    medicationId: null,
    carePeriodId: periodId,
    snapshot: null,
    text: "",
    createdAt: now,
    updatedAt: now,
    createdBy: db.userId,
    updatedBy: db.userId,
  });
  return { ok: true };
};
