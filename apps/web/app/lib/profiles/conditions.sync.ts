import type {
  ConditionChangeSource,
  ConditionProviderRef,
  ConditionStatus,
  RecipientConditionContentInput,
} from "@caretook/data/schema";
import type { KeptSummary } from "@caretook/data/domain";
import type { ActionResult, Refusal } from "../core/api";
import type { ConditionLike, ConditionState } from "./conditions";
import type { Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import {
  BAD_CONDITION_PROVIDER_MESSAGE,
  canTreatConditions,
  CANT_TREAT_MESSAGE,
  PROVIDER_GONE_MESSAGE,
  CONDITION_STATUSES,
  conditionAddedTime,
  conditionChange,
  conditionChangeId,
  conditionEntryZone,
  conditionManagerId,
  mergeCondition,
  recipientConditionContentZSchema,
  recipientConditionUpdateZSchema,
} from "@caretook/data/schema";
import { keptSummariesMetadata, scrubbedColumns } from "@caretook/data/domain";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { useMemo } from "react";
import { invalid, refuse } from "../core/api";
import { localTimeZone } from "../core/format";
import { conditionState } from "./conditions";
import { newProviderRow } from "../providers/providers.sync";
import { useLiveQuery } from "../sync/index";
import { flaggedUpdate } from "../sync/flaggedUpdate";
import {
  careRecipients,
  conditionManagers,
  providers as providerTable,
  recipientConditions,
  timelineEntries,
} from "../sync/schema";
import { canWrite, forbidden, nowTimestamp, readRows, toLocalTimestamp } from "../timeline/timeline.sync";

// The recipient's conditions on this device: local queries
// for `useLiveQuery` and loaders, and local writes that validate with the
// shared Zod schemas and check the role, like allergies.sync.ts. Writes queue
// for upload (sync.upload), where recipientConditionService checks them
// again. Each write is one local transaction, so what a change also writes
// (its timeline entry, its links) can go in beside it.
//
// "No known conditions" is the recipient's `no_known_conditions_at`. Adding a
// condition clears it in the same local transaction (the server does the same).
//
// Adding, editing, resolving and reactivating write the condition's
// `conditionChange` timeline entry in the same transaction, after it (so it
// uploads after it), with the id the service derives for the same save
// (`conditionChangeId` of the condition and its new `updated_at`): the two
// are one row. Deleting writes none: the server strips the wording of the
// condition's entries, and its Undo (`restoreCondition`) sends back the
// wording this device kept, in the PATCH's `_metadata` (`keptSummaries`).
//
// Who diagnosed it (`diagnosed_by_id`) and who manages it (`condition_manager`
// links) are written in the same transaction, after any provider
// added from the pickers (so they upload first). Unlinking a manager first
// stamps the link's `updated_at` with the save's time, then deletes it: the
// server reads that stamp (a DELETE carries no data), so every link of one
// save lands in the save's one change entry.

export type ConditionRow = DeviceRow<typeof recipientConditions>;

export type LocalCondition = ConditionLike & {
  groupId: string;
  recipientId: string;
  /** Who diagnosed it: a provider in the group (perhaps deleted since), or null. */
  diagnosedById: string | null;
};

/** The recipient's id and "No known conditions". */
export type ConditionStatusRow = DeviceRow<typeof careRecipients, "id" | "no_known_conditions_at">;

const isStatus = (value: string | null): value is ConditionStatus =>
  (CONDITION_STATUSES as readonly (string | null)[]).includes(value);

const intOrNull = (value: unknown) => {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) ? n : null;
};

/** A local row as a condition, or null for a half-synced or deleted one. */
export const toCondition = (row: ConditionRow): LocalCondition | null => {
  if (!row.group_id || !row.name || row.deleted_at) return null;
  return {
    id: row.id,
    groupId: row.group_id,
    recipientId: row.recipient_id ?? "",
    name: row.name,
    status: isStatus(row.status) ? row.status : "active",
    sinceYear: intOrNull(row.since_year),
    sinceMonth: intOrNull(row.since_month),
    endYear: intOrNull(row.end_year),
    endMonth: intOrNull(row.end_month),
    note: row.note || null,
    diagnosedById: row.diagnosed_by_id || null,
  };
};

export const toConditions = (rows: readonly ConditionRow[]) =>
  rows.map(toCondition).filter((c): c is LocalCondition => c !== null);

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** The group's live conditions (screens order them: `sortConditions`). */
export const conditionsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT * FROM recipient_condition
        WHERE group_id = ? AND deleted_at IS NULL
        ORDER BY name COLLATE NOCASE, id`,
  params: [groupId],
});

/** One condition in the group, deleted or not (`toCondition` drops a deleted one). */
export const conditionQuery = (groupId: string, conditionId: string): LocalQuery => ({
  sql: "SELECT * FROM recipient_condition WHERE group_id = ? AND id = ?",
  params: [groupId, conditionId],
});

/** The group's recipient: its id and "No known conditions". */
export const conditionStatusQuery = (groupId: string): LocalQuery => ({
  sql: "SELECT id, no_known_conditions_at FROM care_recipient WHERE group_id = ?",
  params: [groupId],
});

/** The names the group already uses (live conditions, active or resolved), for the name field's suggestions. */
export const conditionNamesQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT DISTINCT name FROM recipient_condition
        WHERE group_id = ? AND deleted_at IS NULL AND name IS NOT NULL
        ORDER BY name COLLATE NOCASE`,
  params: [groupId],
});

export type ConditionRows = { conditionRows: ConditionRow[]; statusRows: ConditionStatusRow[] };

/** A loader's first read, so the card renders complete before the live queries take over. */
export async function loadConditions(db: SyncDb, groupId: string): Promise<ConditionRows> {
  const [conditionRows, statusRows] = await Promise.all([
    readRows<ConditionRow>(db, conditionsQuery(groupId)),
    readRows<ConditionStatusRow>(db, conditionStatusQuery(groupId)),
  ]);
  return { conditionRows, statusRows };
}

/** The group's conditions and their state, live (other members' changes, offline edits). */
export function useConditions(
  groupId: string,
  initial: ConditionRows,
): { conditions: LocalCondition[]; state: ConditionState<LocalCondition> } {
  const c = conditionsQuery(groupId);
  const conditionRows = useLiveQuery<ConditionRow>(c.sql, c.params, initial.conditionRows);
  const s = conditionStatusQuery(groupId);
  const statusRows = useLiveQuery<ConditionStatusRow>(s.sql, s.params, initial.statusRows);
  return useMemo(() => {
    const conditions = toConditions(conditionRows);
    return {
      conditions,
      state: conditionState(conditions, statusRows[0]?.no_known_conditions_at ?? null),
    };
  }, [conditionRows, statusRows]);
}

/** A loader's read of one condition: its row, or none. */
export const loadConditionRows = (db: SyncDb, groupId: string, conditionId: string) =>
  readRows<ConditionRow>(db, conditionQuery(groupId, conditionId));

/** One condition, live: null once it's deleted (here or on another device). */
export function useCondition(
  groupId: string,
  conditionId: string,
  initial: ConditionRow[],
): LocalCondition | null {
  const q = useMemo(() => conditionQuery(groupId, conditionId), [groupId, conditionId]);
  const rows = useLiveQuery<ConditionRow>(q.sql, q.params, initial);
  const row = rows[0];
  return useMemo(() => (row ? toCondition(row) : null), [row]);
}

type ConditionNameRow = Filled<DeviceRow<typeof recipientConditions, "name">, "name">;

/** A loader's read of the group's names. */
export const loadConditionNames = (db: SyncDb, groupId: string) =>
  readRows<ConditionNameRow>(db, conditionNamesQuery(groupId));

/** The group's names, live. */
export function useConditionNames(groupId: string, initial: ConditionNameRow[]): string[] {
  const q = useMemo(() => conditionNamesQuery(groupId), [groupId]);
  const rows = useLiveQuery<ConditionNameRow>(q.sql, q.params, initial);
  return useMemo(() => rows.map((r) => r.name), [rows]);
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export type ConditionWriteResult = { ok: true; id: string } | Refusal;

const CONDITION_INVALID = "Check the condition and try again";
const conditionMissing = refuse("That condition is gone. It may have been deleted.");
export const HAS_CONDITIONS_MESSAGE = "Remove the conditions on file before recording No known conditions.";

const recipientOf = async (db: SyncDb, groupId: string) => {
  const [row] = await readRows<ConditionStatusRow>(db, conditionStatusQuery(groupId));
  return row ?? null;
};

const liveCondition = async (db: SyncDb, id: string) => {
  const [row] = await readRows<ConditionRow>(db, {
    sql: "SELECT * FROM recipient_condition WHERE id = ?",
    params: [id],
  });
  return row ? toCondition(row) : null;
};

/** The recipient's time zone: a change entry's. */
const recipientZone = async (db: SyncDb, groupId: string) => {
  const [row] = await readRows<DeviceRow<typeof careRecipients, "time_zone">>(db, {
    sql: "SELECT time_zone FROM care_recipient WHERE group_id = ?",
    params: [groupId],
  });
  return conditionEntryZone(row?.time_zone, localTimeZone());
};

type ChangeSource = Parameters<typeof conditionChange>[1];

/**
 * The timeline row for what a save did, or null when it records nothing.
 * `now` is the condition's new `updated_at`: the entry's time, and with the
 * condition's id, its id.
 */
const changeEntryRow = (
  userId: string,
  condition: { id: string; groupId: string; recipientId: string },
  before: ChangeSource | null,
  after: ChangeSource,
  now: string,
  timeZone: string,
) => {
  const change = conditionChange(before, after);
  if (!change) return null;
  return {
    id: conditionChangeId(condition.id, now),
    groupId: condition.groupId,
    recipientId: condition.recipientId,
    kind: "conditionChange",
    occurredAt: now,
    timeZone,
    title: null,
    body: null,
    details: JSON.stringify({ conditionId: condition.id, ...change }),
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: userId,
    updatedBy: userId,
  };
};

/**
 * A new condition's "added" entry row: as `changeEntryRow`, dated as
 * `conditionAddedTime` says (as the service dates it), its id still from `now`.
 */
export const addedEntryRow = (
  userId: string,
  condition: { id: string; groupId: string; recipientId: string },
  after: ChangeSource,
  now: string,
  timeZone: string,
) => {
  const entry = changeEntryRow(userId, condition, null, after, now, timeZone);
  return entry && { ...entry, occurredAt: toLocalTimestamp(conditionAddedTime(after, now, timeZone)) };
};

// --- Who diagnosed it and who manages it -------------------------------------

/** Providers to add with a save, by name (the pickers' "Add "<typed>" as a contact"), and who manages it. */
export type ConditionProviders = {
  /** Who manages it, exactly; left out keeps the current managers. */
  managerIds?: readonly string[];
  /** A new clinician who diagnosed it. */
  newDiagnosedBy?: string;
  /** New clinicians who manage it (beside `managerIds`). */
  newManagers?: readonly string[];
};

const providerRefusal = (path: string, message: string) => refuse(message, [{ path, message }]);

type ProviderRowToAdd = Exclude<Awaited<ReturnType<typeof newProviderRow>>, Refusal>;
type LocalProviderRef = ConditionProviderRef & {
  type: string | null;
  groupId: string | null;
  deletedAt: string | null;
};

/** Providers on this device by id (deleted ones too: a change records names). */
const providerRefs = async (db: SyncDb, ids: readonly string[]) => {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map<string, LocalProviderRef>();
  const rows = await readRows<
    DeviceRow<typeof providerTable, "id" | "group_id" | "type" | "name" | "deleted_at">
  >(db, {
    sql: `SELECT id, group_id, type, name, deleted_at FROM provider WHERE id IN (${unique.map(() => "?").join(", ")})`,
    params: unique,
  });
  return new Map(
    rows.map((r) => [
      r.id,
      { id: r.id, type: r.type, name: r.name ?? "", groupId: r.group_id, deletedAt: r.deleted_at },
    ]),
  );
};

/** Providers newly chosen for `path` must be live, in the group and no lab (see recipientConditionService's checkProvider). */
const checkChosen = (
  known: Map<string, LocalProviderRef>,
  groupId: string,
  ids: readonly string[],
  path: string,
): Refusal | null => {
  for (const id of ids) {
    const p = known.get(id);
    if (!p || p.groupId !== groupId) return providerRefusal(path, BAD_CONDITION_PROVIDER_MESSAGE);
    if (p.deletedAt) return providerRefusal(path, PROVIDER_GONE_MESSAGE);
    if (p.type && !canTreatConditions(p.type)) return providerRefusal(path, CANT_TREAT_MESSAGE);
  }
  return null;
};

/** The new providers' rows (clinicians), validated; or the refusal, on its field. */
const newProviderRows = async (db: SyncDb, groupId: string, chosen: ConditionProviders) => {
  const rows: ProviderRowToAdd[] = [];
  const add = async (name: string, path: string) => {
    const row = await newProviderRow(db, groupId, { type: "clinician", name });
    if ("ok" in row) {
      if (!row.issues.length) return row;
      return providerRefusal(path, row.issues[0]?.message ?? "Check the contact's name");
    }
    rows.push(row);
    return row.id;
  };
  let diagnosedById: string | undefined;
  if (chosen.newDiagnosedBy?.trim()) {
    const id = await add(chosen.newDiagnosedBy, "diagnosedById");
    if (typeof id !== "string") return id;
    diagnosedById = id;
  }
  const managerIds: string[] = [];
  for (const name of chosen.newManagers ?? []) {
    if (!name.trim()) continue;
    const id = await add(name, "managedBy");
    if (typeof id !== "string") return id;
    managerIds.push(id);
  }
  return { rows, diagnosedById, managerIds };
};

/** A condition's manager links on this device. */
const currentManagers = (db: SyncDb, conditionId: string) =>
  readRows<Filled<DeviceRow<typeof conditionManagers, "id" | "provider_id">, "provider_id">>(db, {
    sql: "SELECT id, provider_id FROM condition_manager WHERE condition_id = ?",
    params: [conditionId],
  });

/** Who manages a condition on this device: their provider ids, in id order. */
export const conditionManagerIds = async (db: SyncDb, conditionId: string) =>
  (await currentManagers(db, conditionId)).map((m) => m.provider_id).sort();

const refsOf = (known: Map<string, ConditionProviderRef>, ids: readonly string[]) =>
  ids.map((id) => known.get(id) ?? { id, name: "" });

/**
 * What a save asks of the providers: the new rows, who diagnosed it, and
 * the managers before and after, checked. A provider chosen anew must be a
 * live one in the group and no lab; one already on the condition may be either since.
 */
const planProviders = async (
  db: SyncDb,
  groupId: string,
  conditionId: string | null,
  diagnosed: { before: string | null; after: string | null },
  chosen: ConditionProviders,
) => {
  const added = await newProviderRows(db, groupId, chosen);
  if ("ok" in added) return added;
  const diagnosedById = added.diagnosedById ?? diagnosed.after;
  const links = conditionId ? await currentManagers(db, conditionId) : [];
  const before = links.map((l) => l.provider_id);
  const wanted = [...new Set([...(chosen.managerIds ?? before), ...added.managerIds])];
  const newIds = new Set<string>(added.rows.map((r) => r.id));

  const known = await providerRefs(
    db,
    [...before, ...wanted, diagnosed.before, diagnosedById].filter((v): v is string => !!v),
  );
  for (const row of added.rows)
    known.set(row.id, { id: row.id, type: row.type, name: row.name, groupId, deletedAt: null });
  const diagnosedRefusal =
    diagnosedById && diagnosedById !== diagnosed.before && !newIds.has(diagnosedById)
      ? checkChosen(known, groupId, [diagnosedById], "diagnosedById")
      : null;
  if (diagnosedRefusal) return diagnosedRefusal;
  const linking = wanted.filter((id) => !before.includes(id));
  const managersRefusal = checkChosen(
    known,
    groupId,
    linking.filter((id) => !newIds.has(id)),
    "managedBy",
  );
  if (managersRefusal) return managersRefusal;

  const ref = (id: string | null) => (id ? (known.get(id) ?? { id, name: "" }) : null);
  return {
    rows: added.rows,
    diagnosedById: diagnosedById ?? null,
    unlink: links.filter((l) => !wanted.includes(l.provider_id)).map((l) => l.id),
    link: linking,
    source: {
      before: { diagnosedBy: ref(diagnosed.before), managedBy: refsOf(known, before) },
      after: { diagnosedBy: ref(diagnosedById ?? null), managedBy: refsOf(known, wanted) },
    } satisfies Record<string, Pick<ConditionChangeSource, "diagnosedBy" | "managedBy">>,
  };
};

type ProviderPlan = Exclude<Awaited<ReturnType<typeof planProviders>>, Refusal>;
type WriteTx = Parameters<Parameters<SyncDb["drizzle"]["transaction"]>[0]>[0];

/** Write a plan's links: each unlink stamped with the save's time, then deleted; each link inserted. */
const writeManagerLinks = async (
  db: SyncDb,
  tx: WriteTx,
  condition: { id: string; groupId: string },
  plan: ProviderPlan,
  now: string,
) => {
  if (plan.unlink.length) {
    await tx
      .update(conditionManagers)
      .set({ updatedAt: now, updatedBy: db.userId })
      .where(inArray(conditionManagers.id, plan.unlink));
    await tx.delete(conditionManagers).where(inArray(conditionManagers.id, plan.unlink));
  }
  for (const providerId of plan.link)
    await tx.insert(conditionManagers).values({
      id: conditionManagerId(condition.id, providerId),
      groupId: condition.groupId,
      conditionId: condition.id,
      providerId,
      createdAt: now,
      updatedAt: now,
      createdBy: db.userId,
      updatedBy: db.userId,
    });
};

/**
 * A new condition with its "added" entry, who diagnosed it and who manages it, checked and not written: `write` puts
 * them in the caller's transaction and clears "No known conditions", and says whether that was on record.
 */
export const plannedCondition = async (
  db: SyncDb,
  groupId: string,
  input: RecipientConditionContentInput,
  chosen: ConditionProviders = {},
): Promise<
  { ok: true; id: string; entry: string | null; write: (tx: WriteTx) => Promise<boolean> } | Refusal
> => {
  if (!(await canWrite(db, groupId))) return forbidden as Refusal;
  const recipient = await recipientOf(db, groupId);
  if (!recipient) return refuse("This care group has no care recipient yet");
  const parsed = recipientConditionContentZSchema.safeParse(input);
  if (!parsed.success) return invalid(CONDITION_INVALID, parsed.error);

  const id = crypto.randomUUID();
  const plan = await planProviders(
    db,
    groupId,
    null,
    { before: null, after: parsed.data.diagnosedById },
    chosen,
  );
  if ("ok" in plan) return plan;
  const content = { ...parsed.data, diagnosedById: plan.diagnosedById };
  const now = nowTimestamp();
  const entry = addedEntryRow(
    db.userId,
    { id, groupId, recipientId: recipient.id },
    { ...content, ...plan.source.after },
    now,
    await recipientZone(db, groupId),
  );
  return {
    ok: true,
    id,
    entry: entry?.id ?? null,
    write: async (tx) => {
      if (plan.rows.length) await tx.insert(providerTable).values(plan.rows);
      await tx.insert(recipientConditions).values({
        id,
        groupId,
        recipientId: recipient.id,
        ...content,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: db.userId,
        updatedBy: db.userId,
      });
      if (recipient.no_known_conditions_at)
        await tx
          .update(careRecipients)
          .set({ noKnownConditionsAt: null })
          .where(and(eq(careRecipients.id, recipient.id), isNotNull(careRecipients.noKnownConditionsAt)));
      await writeManagerLinks(db, tx, { id, groupId }, plan, now);
      if (entry) await tx.insert(timelineEntries).values(entry);
      return !!recipient.no_known_conditions_at;
    },
  };
};

/**
 * Add a condition (writers), with its "added" entry, who diagnosed it and
 * who manages it. Clears "No known conditions" in the same transaction.
 */
export const addCondition = async (
  db: SyncDb,
  groupId: string,
  input: RecipientConditionContentInput,
  chosen: ConditionProviders = {},
): Promise<ConditionWriteResult> => {
  const planned = await plannedCondition(db, groupId, input, chosen);
  if (!planned.ok) return planned;
  await db.drizzle.transaction(planned.write);
  return { ok: true, id: planned.id };
};

export type ConditionPatch = {
  name?: string;
  status?: ConditionStatus;
  sinceYear?: number | null;
  sinceMonth?: number | null;
  endYear?: number | null;
  endMonth?: number | null;
  note?: string | null;
  diagnosedById?: string | null;
};

/**
 * Change a condition (writers): what's left out keeps its value, but making
 * it active clears its end (`mergeCondition`, as the server); the merged
 * condition must be valid. Only the columns that changed are written, so an
 * edit that changes nothing queues nothing. Who manages it changes only
 * when `chosen` says. What changed is recorded on the timeline in the same
 * transaction.
 */
export const updateCondition = async (
  db: SyncDb,
  id: string,
  patch: ConditionPatch,
  chosen: ConditionProviders = {},
): Promise<ConditionWriteResult> => {
  const existing = await liveCondition(db, id);
  if (!existing) return conditionMissing;
  if (!(await canWrite(db, existing.groupId))) return forbidden as Refusal;
  const checked = recipientConditionUpdateZSchema.safeParse(patch);
  if (!checked.success) return invalid(CONDITION_INVALID, checked.error);
  const defined = Object.fromEntries(Object.entries(checked.data).filter(([, v]) => v !== undefined));
  const merged = recipientConditionContentZSchema.safeParse(mergeCondition(existing, defined));
  if (!merged.success) return invalid(CONDITION_INVALID, merged.error);

  const plan = await planProviders(
    db,
    existing.groupId,
    id,
    { before: existing.diagnosedById, after: merged.data.diagnosedById },
    chosen,
  );
  if ("ok" in plan) return plan;
  const content = { ...merged.data, diagnosedById: plan.diagnosedById };
  const changed = Object.fromEntries(
    Object.entries(content).filter(([key, value]) => existing[key as keyof LocalCondition] !== value),
  );
  if (!Object.keys(changed).length && !plan.link.length && !plan.unlink.length) return { ok: true, id };
  const now = nowTimestamp();
  const entry = changeEntryRow(
    db.userId,
    existing,
    { ...existing, ...plan.source.before },
    { ...content, ...plan.source.after },
    now,
    await recipientZone(db, existing.groupId),
  );
  await db.drizzle.transaction(async (tx) => {
    if (plan.rows.length) await tx.insert(providerTable).values(plan.rows);
    if (Object.keys(changed).length)
      await tx
        .update(recipientConditions)
        .set({ ...changed, updatedAt: now, updatedBy: db.userId })
        .where(eq(recipientConditions.id, id));
    await writeManagerLinks(db, tx, existing, plan, now);
    if (entry) await tx.insert(timelineEntries).values(entry);
  });
  return { ok: true, id };
};

/** Mark a condition resolved: it moves to Past (writers). */
export const resolveCondition = (db: SyncDb, id: string) => updateCondition(db, id, { status: "resolved" });

/** Mark a resolved condition active again, which clears its end (writers). */
export const reactivateCondition = (db: SyncDb, id: string) => updateCondition(db, id, { status: "active" });

/** The columns a delete clears (`SCRUB_SPECS.recipient_condition`), as the server's trigger leaves them. */
const SCRUBBED_CONDITION_COLUMNS = Object.entries(scrubbedColumns("recipient_condition"));
const camel = (column: string) => column.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
const SCRUBBED_CONDITION = Object.fromEntries(
  SCRUBBED_CONDITION_COLUMNS.map(([column, value]) => [camel(column), value]),
) as Partial<typeof recipientConditions.$inferInsert>;

/**
 * What a condition's delete took away (`removeCondition`), as it was on this
 * device, for its Undo (`restoreCondition`): the columns the delete scrubbed
 * (by column name) and its live change entries, newest first, whose wording
 * the server strips. Memory only, like the Undo that holds it.
 */
export type KeptCondition = {
  id: string;
  groupId: string;
  name: string;
  content: Record<string, unknown>;
  entries: KeptSummary[];
};

export type ConditionRemoval = { ok: true; kept: KeptCondition | null } | Refusal;

const objectOrNull = (text: string | null): Record<string, unknown> | null => {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

/** A condition's live change entries on this device, newest first. */
const changeEntriesOf = async (db: SyncDb, conditionId: string): Promise<KeptSummary[]> => {
  const rows = await readRows<DeviceRow<typeof timelineEntries, "id" | "details">>(db, {
    sql: `SELECT id, details FROM timeline_entry
          WHERE kind = 'conditionChange' AND deleted_at IS NULL
            AND json_extract(details, '$.conditionId') = ?
          ORDER BY occurred_at DESC, id DESC`,
    params: [conditionId],
  });
  return rows.flatMap((r) => {
    const details = objectOrNull(r.details);
    return details ? [{ id: r.id, details }] : [];
  });
};

/**
 * Soft delete (writers), for a mistake. This device's copy is scrubbed as
 * the server's trigger scrubs it, and what that clears is returned (`kept`)
 * for `restoreCondition`, with the wording of its change entries (the
 * server strips them; this device's copies change when that syncs). A
 * condition already gone is fine (`kept` null). `metadata` flags the upload.
 */
export const removeCondition = async (
  db: SyncDb,
  id: string,
  { metadata }: { metadata?: string } = {},
): Promise<ConditionRemoval> => {
  const [row] = await readRows<ConditionRow>(db, {
    sql: "SELECT * FROM recipient_condition WHERE id = ?",
    params: [id],
  });
  const existing = row ? toCondition(row) : null;
  if (!row || !existing) return { ok: true, kept: null };
  if (!(await canWrite(db, existing.groupId))) return forbidden as Refusal;
  const content = Object.fromEntries(
    SCRUBBED_CONDITION_COLUMNS.map(([column]) => [column, row[column as keyof ConditionRow] ?? null]),
  );
  const entries = await changeEntriesOf(db, id);
  const now = nowTimestamp();
  const gone = { ...SCRUBBED_CONDITION, deletedAt: now, updatedAt: now, updatedBy: db.userId };
  const live = and(eq(recipientConditions.id, id), isNull(recipientConditions.deletedAt));
  if (metadata) await flaggedUpdate(db.drizzle, recipientConditions, gone, metadata, live);
  else await db.drizzle.update(recipientConditions).set(gone).where(live);
  return { ok: true, kept: { id, groupId: existing.groupId, name: existing.name, content, entries } };
};

/**
 * Undo a delete (`removeCondition`'s `kept`; writers): the condition comes
 * back with the columns the delete scrubbed, and clears "No known
 * conditions" (recorded since), in one local transaction, as adding one
 * does. The PATCH carries the kept change entries as its `_metadata`
 * (`keptSummariesMetadata`: newest first, what fits), so the server puts
 * their wording back; this device writes no entry. Nothing happens unless it
 * is still deleted, by this member; the server's `restoreOwn` decides again,
 * and a condition it keeps deleted comes back deleted by sync.
 */
export const restoreCondition = async (db: SyncDb, kept: KeptCondition): Promise<ActionResult> => {
  const [row] = await readRows<ConditionRow>(db, {
    sql: "SELECT * FROM recipient_condition WHERE id = ?",
    params: [kept.id],
  });
  if (!row?.deleted_at || row.updated_by !== db.userId) return { ok: true };
  if (!(await canWrite(db, kept.groupId))) return forbidden;
  const now = nowTimestamp();
  const set = Object.entries(kept.content).map(
    ([column, value]) => sql`${sql.identifier(column)} = ${value}`,
  );
  await db.drizzle.transaction(async (tx) => {
    // `_metadata` is PowerSync's, outside the Drizzle table (as a todo's flags).
    await tx.run(
      sql`UPDATE ${recipientConditions} SET ${sql.join(set, sql`, `)}, deleted_at = NULL,
            updated_at = ${now}, updated_by = ${db.userId}, _metadata = ${keptSummariesMetadata(kept.entries)}
          WHERE id = ${kept.id} AND deleted_at IS NOT NULL`,
    );
    if (row.recipient_id)
      await tx
        .update(careRecipients)
        .set({ noKnownConditionsAt: null })
        .where(and(eq(careRecipients.id, row.recipient_id), isNotNull(careRecipients.noKnownConditionsAt)));
  });
  return { ok: true };
};

/**
 * Record "No known conditions" (`on`) or clear it (writers). Recording it
 * while conditions are on file is refused: remove them first.
 */
export const setNoKnownConditions = async (
  db: SyncDb,
  groupId: string,
  on: boolean,
): Promise<ActionResult> => {
  if (!(await canWrite(db, groupId))) return forbidden;
  const recipient = await recipientOf(db, groupId);
  if (!recipient) return refuse("This care group has no care recipient yet");
  if (on === !!recipient.no_known_conditions_at) return { ok: true };
  if (on) {
    const [live] = await readRows<ConditionRow>(db, conditionsQuery(groupId));
    if (live) return refuse(HAS_CONDITIONS_MESSAGE);
  }
  await db.drizzle
    .update(careRecipients)
    .set({ noKnownConditionsAt: on ? nowTimestamp() : null })
    .where(eq(careRecipients.id, recipient.id));
  return { ok: true };
};
