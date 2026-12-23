import type {
  ProviderContent,
  ProviderContentInput,
  ProviderPhone,
  ProviderStatus,
  ProviderType,
  ProviderUpdateInput,
} from "@caretook/data/schema";
import type { ActionResult, Refusal } from "../core/api";
import type { Computed, Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, timelineEntries } from "../sync/schema";
import type { EntryFilters, LocalQuery } from "../timeline/timeline.sync";
import type { ImportResult, ImportSource } from "./providerImport";

import {
  canLinkProviders,
  entryProviderId,
  isPracticeType,
  leavesPracticeTypes,
  parseProviderPhones,
  PRACTICE_HAS_PROVIDERS_MESSAGE,
  PRACTICE_IN_USE_ISSUE,
  PROVIDER_STATUSES,
  PROVIDER_TYPES,
  providerContentZSchema,
  providerUpdateZSchema,
} from "@caretook/data/schema";
import { scrubbedColumns } from "@caretook/data/domain";
import type { SQL } from "drizzle-orm";
import { and, eq, sql } from "drizzle-orm";
import { invalid, refuse } from "../core/api";
import { changedColumns } from "../core/changedColumns";
import { noteDocuments, noteUpdates, providers, timelineEntryProviders } from "../sync/schema";
import {
  canWrite,
  forbidden,
  fromLocalTimestamp,
  historyWindow,
  nowTimestamp,
  readRows,
} from "../timeline/timeline.sync";
import { linkTimes } from "./entryProviders";
import { planImport } from "./providerImport";

// The provider directory and entry links on this device: local queries for
// `useLiveQuery` and loaders, and local writes that validate with the shared
// Zod schemas and check the role, like timeline.ts. Writes queue for upload
// (sync.upload), where providerService and entryProviderService check them
// again.

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

export type ProviderRow = DeviceRow<typeof providers>;

export type LocalProvider = {
  id: string;
  groupId: string;
  type: ProviderType;
  name: string;
  specialty: string | null;
  practiceId: string | null;
  phones: ProviderPhone[];
  email: string | null;
  address: string | null;
  website: string | null;
  status: ProviderStatus;
  isPrimary: boolean;
  /** ISO 8601, or null. Deleted providers only reach screens through links. */
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
};

/** Whether a stored type is one this build knows. */
export const isProviderType = (value: string | null): value is ProviderType =>
  (PROVIDER_TYPES as readonly (string | null)[]).includes(value);

/**
 * A local row as a provider, or null for one this build can't show (a newer
 * type, a half-synced row). A deleted one may have no name (a delete scrubs
 * it): screens name it "Removed provider".
 */
export const toProvider = (row: ProviderRow): LocalProvider | null => {
  if (!isProviderType(row.type) || !row.group_id || (!row.name && !row.deleted_at)) return null;
  return {
    id: row.id,
    groupId: row.group_id,
    type: row.type,
    name: row.name ?? "",
    specialty: row.specialty,
    practiceId: row.practice_id,
    phones: parseProviderPhones(row.phones),
    email: row.email,
    address: row.address,
    website: row.website,
    status: (PROVIDER_STATUSES as readonly (string | null)[]).includes(row.status)
      ? (row.status as ProviderStatus)
      : "current",
    isPrimary: !!row.is_primary,
    deletedAt: row.deleted_at ? fromLocalTimestamp(row.deleted_at) : null,
    createdAt: row.created_at ? fromLocalTimestamp(row.created_at) : "",
    updatedAt: row.updated_at ? fromLocalTimestamp(row.updated_at) : "",
    createdBy: row.created_by ?? "",
    updatedBy: row.updated_by ?? "",
  };
};

export const toProviders = (rows: ProviderRow[]) =>
  rows.map(toProvider).filter((p): p is LocalProvider => p !== null);

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** The display order: primary first, then current, then past, each by name. */
const DISPLAY_ORDER = `is_primary DESC, status = 'past', name COLLATE NOCASE, id`;

/** A group's providers in display order. Deleted ones are left out unless asked for. */
export const providersQuery = (groupId: string, opts: { includeDeleted?: boolean } = {}): LocalQuery => ({
  sql: `SELECT * FROM provider WHERE group_id = ? ${opts.includeDeleted ? "" : "AND deleted_at IS NULL"}
        ORDER BY ${DISPLAY_ORDER}`,
  params: [groupId],
});

/** One provider, deleted or not (screens decide: a deleted one's page is a 404). */
export const providerQuery = (id: string): LocalQuery => ({
  sql: "SELECT * FROM provider WHERE id = ?",
  params: [id],
});

/**
 * An entry's providers, in the order they were linked. Deleted providers are
 * included, so the entry can show their name greyed.
 */
export const entryProvidersQuery = (entryId: string): LocalQuery => ({
  sql: `SELECT p.* FROM timeline_entry_provider l JOIN provider p ON p.id = l.provider_id
        WHERE l.entry_id = ? ORDER BY l.created_at, l.id`,
  params: [entryId],
});

/** The ids of a provider's linked events and notes (not deleted), newest first. */
export const providerEntriesQuery = (providerId: string): LocalQuery => ({
  sql: `SELECT e.* FROM timeline_entry_provider l JOIN timeline_entry e ON e.id = l.entry_id
        WHERE l.provider_id = ? AND e.deleted_at IS NULL
        ORDER BY e.occurred_at DESC, e.id DESC`,
  params: [providerId],
});

/**
 * The documents of a provider's linked notes and events, with their pending
 * updates, like `windowDocumentsQuery`'s rows (their previews are the rows' text).
 */
export const providerEntryDocumentsQuery = (providerId: string): LocalQuery => ({
  sql: `SELECT d.id, d.snapshot, d.text,
               (SELECT json_group_array(u.data) FROM note_update u WHERE u.document_id = d.id) AS updates
        FROM timeline_entry_provider l JOIN note_document d ON d.id = l.entry_id
        WHERE l.provider_id = ?`,
  params: [providerId],
});

export type LinkHistoryRow = Filled<
  DeviceRow<typeof timelineEntryProviders, "provider_id" | "entry_id">,
  "provider_id" | "entry_id"
> &
  DeviceRow<typeof timelineEntries, "title" | "occurred_at"> & {
    linked_at: DeviceRow<typeof timelineEntryProviders>["created_at"];
  };

/** Enough recent links to rank suggestions from; older ones would weigh almost nothing. */
const RECENT_LINKS = 500;

/**
 * The group's recent links with their entry's title and time, newest first,
 * for suggestions ("who was linked to an entry with this title", "who was
 * linked recently"). Deleted entries and providers are left out.
 */
export const linkHistoryQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT l.provider_id, l.entry_id, e.title, e.occurred_at, l.created_at AS linked_at
        FROM timeline_entry_provider l
        JOIN timeline_entry e ON e.id = l.entry_id
        JOIN provider p ON p.id = l.provider_id
        WHERE l.group_id = ? AND e.deleted_at IS NULL AND p.deleted_at IS NULL
        ORDER BY l.created_at DESC
        LIMIT ${RECENT_LINKS}`,
  params: [groupId],
});

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export type ProviderWriteResult = { ok: true; id: string } | Refusal;

const PROVIDER_INVALID = "The provider is invalid";

const providerMissing = refuse("That provider is gone. They may have been deleted.");
const entryMissing = refuse("That entry is gone. It may have been deleted.");
const badPractice = refuse("The practice must be a practice or pharmacy in this care group", [
  { path: "practiceId", message: "Choose a practice or pharmacy in this care group" },
]);

/**
 * A practice or pharmacy can't stop being one while live providers name it
 * as their practice (the server refuses it too, as providerService:practiceInUse).
 * `dependents` is how many live providers in the group point at it.
 */
export const practiceInUseRefusal = (from: ProviderType, to: ProviderType, dependents: number) =>
  leavesPracticeTypes(from, to) && dependents > 0
    ? refuse("Clinicians are linked to this practice. Move them to another practice first.", [
        { ...PRACTICE_IN_USE_ISSUE },
      ])
    : null;

/**
 * A practice or pharmacy can't be deleted while live providers name it as
 * their practice (the server refuses it too, as providerService:practiceHasProviders).
 */
export const practiceHasProvidersRefusal = (dependents: number) =>
  dependents > 0 ? refuse(PRACTICE_HAS_PROVIDERS_MESSAGE) : null;

/** How many live providers in the group name this one as their practice. */
export const practiceDependentsQuery = (groupId: string, practiceId: string): LocalQuery => ({
  sql: `SELECT COUNT(*) AS n FROM provider WHERE group_id = ? AND practice_id = ? AND deleted_at IS NULL`,
  params: [groupId, practiceId],
});

/** The live providers in the group who name this one as their practice, in display order. */
export const practiceProvidersQuery = (groupId: string, practiceId: string): LocalQuery => ({
  sql: `SELECT * FROM provider WHERE group_id = ? AND practice_id = ? AND deleted_at IS NULL
        ORDER BY ${DISPLAY_ORDER}`,
  params: [groupId, practiceId],
});

const liveProvider = async (db: SyncDb, id: string) => {
  const [row] = await readRows<ProviderRow>(db, providerQuery(id));
  const provider = row ? toProvider(row) : null;
  return provider && !provider.deletedAt ? provider : null;
};

/** The practice must be a live practice or pharmacy in the group, and not the provider itself. */
const practiceOk = async (db: SyncDb, groupId: string, id: string, practiceId: string | null) => {
  if (!practiceId) return true;
  if (practiceId === id) return false;
  const practice = await liveProvider(db, practiceId);
  return !!practice && practice.groupId === groupId && isPracticeType(practice.type);
};

const contentColumns = (content: ProviderContent) => ({
  type: content.type,
  name: content.name,
  specialty: content.specialty,
  practiceId: content.practiceId,
  phones: JSON.stringify(content.phones),
  email: content.email,
  address: content.address,
  website: content.website,
  status: content.status,
  isPrimary: content.isPrimary ? 1 : 0,
});

/**
 * A provider's row, validated: shared by `createProvider`,
 * `createAndLinkProvider` and the medication writes that add a prescriber or
 * pharmacy with the medication (`lib/medications/medications.sync.ts`).
 */
export const newProviderRow = async (db: SyncDb, groupId: string, input: ProviderContentInput) => {
  if (!(await canWrite(db, groupId))) return forbidden as Refusal;
  const parsed = providerContentZSchema.safeParse(input);
  if (!parsed.success) return invalid(PROVIDER_INVALID, parsed.error);
  const id = crypto.randomUUID();
  if (!(await practiceOk(db, groupId, id, parsed.data.practiceId))) return badPractice;
  const now = nowTimestamp();
  return {
    id,
    groupId,
    ...contentColumns(parsed.data),
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: db.userId,
    updatedBy: db.userId,
  };
};

/** Add a provider on this device. It syncs when the device is online. */
export const createProvider = async (
  db: SyncDb,
  groupId: string,
  input: ProviderContentInput,
): Promise<ProviderWriteResult> => {
  const row = await newProviderRow(db, groupId, input);
  if ("ok" in row) return row;
  await db.drizzle.insert(providers).values(row);
  return { ok: true, id: row.id };
};

/**
 * Edit a provider. The group is fixed; the merged provider must be valid.
 * Only the columns that changed are written, so an edit that changes nothing
 * queues nothing.
 */
export const updateProvider = async (
  db: SyncDb,
  id: string,
  patch: ProviderUpdateInput,
): Promise<ProviderWriteResult> => {
  const existing = await liveProvider(db, id);
  if (!existing) return providerMissing;
  if (!(await canWrite(db, existing.groupId))) return forbidden as Refusal;

  const shape = providerUpdateZSchema.safeParse(patch);
  if (!shape.success) return invalid(PROVIDER_INVALID, shape.error);
  const defined = Object.fromEntries(Object.entries(shape.data).filter(([, v]) => v !== undefined));
  const stored = {
    type: existing.type,
    name: existing.name,
    specialty: existing.specialty,
    practiceId: existing.practiceId,
    phones: existing.phones,
    email: existing.email,
    address: existing.address,
    website: existing.website,
    status: existing.status,
    isPrimary: existing.isPrimary,
  };
  const merged = providerContentZSchema.safeParse({ ...stored, ...defined });
  if (!merged.success) return invalid(PROVIDER_INVALID, merged.error);
  if (leavesPracticeTypes(existing.type, merged.data.type)) {
    const [count] = await readRows<Computed<{ n: number }>>(
      db,
      practiceDependentsQuery(existing.groupId, id),
    );
    const inUse = practiceInUseRefusal(existing.type, merged.data.type, count?.n ?? 0);
    if (inUse) return inUse;
  }
  if (
    merged.data.practiceId !== existing.practiceId &&
    !(await practiceOk(db, existing.groupId, id, merged.data.practiceId))
  ) {
    return badPractice;
  }

  // Only what changed: the phones rewritten unchanged would be re-sent and
  // overwrite a co-member's newer ones on the server.
  const changed = changedColumns(contentColumns(stored), contentColumns(merged.data), ["phones"]);
  if (!Object.keys(changed).length) return { ok: true, id };
  await db.drizzle
    .update(providers)
    .set({ ...changed, updatedAt: nowTimestamp(), updatedBy: db.userId })
    .where(eq(providers.id, id));
  return { ok: true, id };
};

/**
 * What a delete clears, kept on this device (in memory) so its Undo can
 * bring the same provider back: its words as stored here, and its live
 * notes (snapshot and pending updates) as one Yjs update, or null when it
 * has none.
 */
export type KeptProvider = {
  id: string;
  groupId: string;
  name: string;
  content: Pick<
    ProviderRow,
    "name" | "specialty" | "practice_id" | "phones" | "email" | "address" | "website"
  >;
  /** The document's whole state (base64), or null. */
  document: string | null;
};

export type RemoveProviderResult = { ok: true; kept: KeptProvider | null } | Refusal;

/** The columns a delete clears (`SCRUB_SPECS.provider`), as the server's trigger leaves them. */
const SCRUBBED_PROVIDER = Object.entries(scrubbedColumns("provider")).map(
  ([column, value]) =>
    sql`${sql.identifier(column)} = ${Array.isArray(value) ? JSON.stringify(value) : value}`,
);

/**
 * Soft delete, so the deletion syncs and linked entries keep their link.
 * This device's copy is scrubbed as the server's trigger scrubs it, and what
 * that clears is returned (`kept`) for `restoreProvider`. A practice that
 * live providers name is refused here, not left for the upload to reject
 * (which would bring it back on the next sync with no reason given).
 * `onlyIf`: a condition on the row, judged by the delete itself; not met, it stays.
 * `metadata` flags the upload.
 */
export const removeProvider = async (
  db: SyncDb,
  id: string,
  { onlyIf, metadata = null }: { onlyIf?: SQL; metadata?: string | null } = {},
): Promise<RemoveProviderResult> => {
  const [row] = await readRows<ProviderRow>(db, providerQuery(id));
  const existing = row ? toProvider(row) : null;
  if (!row || !existing || existing.deletedAt) return { ok: true, kept: null };
  if (!(await canWrite(db, existing.groupId))) return forbidden as Refusal;
  const [count] = await readRows<Computed<{ n: number }>>(db, practiceDependentsQuery(existing.groupId, id));
  const inUse = practiceHasProvidersRefusal(count?.n ?? 0);
  if (inUse) return inUse;
  const kept: KeptProvider = {
    id,
    groupId: existing.groupId,
    name: existing.name,
    content: {
      name: row.name,
      specialty: row.specialty ?? null,
      practice_id: row.practice_id ?? null,
      phones: row.phones,
      email: row.email ?? null,
      address: row.address ?? null,
      website: row.website ?? null,
    },
    // Loaded here, not with this module: yjs stays out of the /app shell.
    document: await (await import("../live-notes/notes.sync")).documentState(db, id),
  };
  const now = nowTimestamp();
  // `_metadata` is PowerSync's, outside the Drizzle table.
  await db.drizzle.run(
    sql`UPDATE ${providers} SET ${sql.join(SCRUBBED_PROVIDER, sql`, `)}, deleted_at = ${now}, updated_at = ${now},
          updated_by = ${db.userId}, _metadata = ${metadata} WHERE ${and(eq(providers.id, id), onlyIf)}`,
  );
  return { ok: true, kept };
};

/**
 * Undo a delete on this device (`removeProvider`'s `kept`), in one local
 * transaction: the same row live again with the words it had (they upload
 * with it: the server's `restoreOwn` takes them back, for the member who
 * deleted it), then its notes as an ordinary `note_update` (after the row,
 * so the server has a live owner for it). A practice that is no longer a
 * live practice or pharmacy here comes back as none, as the server does.
 * Refused as `removeProvider` refuses; a provider live again, or deleted
 * since by someone else, is left alone.
 */
export const restoreProvider = async (db: SyncDb, kept: KeptProvider): Promise<ActionResult> => {
  const [row] = await readRows<ProviderRow>(db, providerQuery(kept.id));
  if (!row) return providerMissing;
  if (!(await canWrite(db, kept.groupId))) return forbidden;
  if (!row.deleted_at || row.updated_by !== db.userId) return { ok: true };

  const practiceId = (await practiceOk(db, kept.groupId, kept.id, kept.content.practice_id ?? null))
    ? (kept.content.practice_id ?? null)
    : null;
  const now = nowTimestamp();
  await db.drizzle.transaction(async (tx) => {
    await tx
      .update(providers)
      .set({
        name: kept.content.name,
        specialty: kept.content.specialty ?? null,
        practiceId,
        phones: kept.content.phones,
        email: kept.content.email ?? null,
        address: kept.content.address ?? null,
        website: kept.content.website ?? null,
        deletedAt: null,
        updatedAt: now,
        updatedBy: db.userId,
      })
      .where(eq(providers.id, kept.id));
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

type EntryRow = DeviceRow<typeof timelineEntries, "id" | "group_id" | "kind">;

/** A live note or event, or the refusal. */
const linkableEntry = async (db: SyncDb, entryId: string) => {
  const [entry] = await readRows<EntryRow>(db, {
    sql: "SELECT id, group_id, kind FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [entryId],
  });
  if (!entry?.group_id) return entryMissing;
  if (!canLinkProviders(entry.kind ?? "")) return refuse("Only notes and events can be linked to providers");
  return { id: entry.id, groupId: entry.group_id };
};

/** A new link's row, timed after the entry's latest link so it reads back last (`linkTimes`). */
const linkRow = async (groupId: string, entryId: string, providerId: string, db: SyncDb) => {
  const now = nowTimestamp();
  const [latest] = await readRows<DeviceRow<typeof timelineEntryProviders, "created_at">>(db, {
    sql: "SELECT created_at FROM timeline_entry_provider WHERE entry_id = ? ORDER BY created_at DESC LIMIT 1",
    params: [entryId],
  });
  const [linkedAt = now] = linkTimes(now, 1, latest?.created_at);
  return {
    id: entryProviderId(entryId, providerId),
    groupId,
    entryId,
    providerId,
    createdAt: linkedAt,
    updatedAt: linkedAt,
    createdBy: db.userId,
    updatedBy: db.userId,
  };
};

const isLinked = async (db: SyncDb, id: string) =>
  (
    await readRows<DeviceRow<typeof timelineEntryProviders, "id">>(db, {
      sql: "SELECT id FROM timeline_entry_provider WHERE id = ?",
      params: [id],
    })
  ).length > 0;

/**
 * Link a provider to an event or note. Idempotent: linking a pair that's
 * already linked changes nothing (the id comes from the pair).
 */
export const linkProvider = async (
  db: SyncDb,
  entryId: string,
  providerId: string,
): Promise<ActionResult> => {
  const entry = await linkableEntry(db, entryId);
  if ("ok" in entry) return entry;
  const provider = await liveProvider(db, providerId);
  if (!provider || provider.groupId !== entry.groupId) return providerMissing;
  if (!(await canWrite(db, entry.groupId))) return forbidden;

  const row = await linkRow(entry.groupId, entryId, providerId, db);
  if (await isLinked(db, row.id)) return { ok: true };
  await db.drizzle.insert(timelineEntryProviders).values(row);
  return { ok: true };
};

/** Remove a link (a hard delete, so it uploads as a DELETE). Unlinking what isn't linked is fine. */
export const unlinkProvider = async (
  db: SyncDb,
  entryId: string,
  providerId: string,
): Promise<ActionResult> => {
  const id = entryProviderId(entryId, providerId);
  const [link] = await readRows<DeviceRow<typeof timelineEntryProviders, "group_id">>(db, {
    sql: "SELECT group_id FROM timeline_entry_provider WHERE id = ?",
    params: [id],
  });
  if (!link) return { ok: true };
  if (!link.group_id || !(await canWrite(db, link.group_id))) return forbidden;
  await db.drizzle.delete(timelineEntryProviders).where(eq(timelineEntryProviders.id, id));
  return { ok: true };
};

/**
 * Add a provider and link it to an event or note in one local transaction
 * (the picker's "Add … as a provider"), so the upload queue has the
 * provider's PUT before the link's.
 */
export const createAndLinkProvider = async (
  db: SyncDb,
  entryId: string,
  input: ProviderContentInput,
): Promise<ProviderWriteResult> => {
  const entry = await linkableEntry(db, entryId);
  if ("ok" in entry) return entry;
  const row = await newProviderRow(db, entry.groupId, input);
  if ("ok" in row) return row;
  const link = await linkRow(entry.groupId, entryId, row.id, db);
  await db.drizzle.transaction(async (tx) => {
    await tx.insert(providers).values(row);
    await tx.insert(timelineEntryProviders).values(link);
  });
  return { ok: true, id: row.id };
};

/**
 * Give a provider their shared live notes: the provider's document (its id
 * is the provider's). Written on the first real change on their page, as a
 * draft entry's is. Idempotent: a document that's already here (made on
 * another device, or a moment ago) is left alone, and the server merges two
 * devices' creates into one row.
 */
export const createProviderDocument = async (db: SyncDb, providerId: string): Promise<ActionResult> => {
  const provider = await liveProvider(db, providerId);
  if (!provider) return providerMissing;
  if (!(await canWrite(db, provider.groupId))) return forbidden;
  const existing = await readRows<DeviceRow<typeof noteDocuments, "id">>(db, {
    sql: "SELECT id FROM note_document WHERE id = ?",
    params: [providerId],
  });
  if (existing.length) return { ok: true };
  const now = nowTimestamp();
  await db.drizzle.insert(noteDocuments).values({
    id: providerId,
    groupId: provider.groupId,
    subject: "provider",
    entryId: null,
    providerId,
    snapshot: null,
    text: "",
    createdAt: now,
    updatedAt: now,
    createdBy: db.userId,
    updatedBy: db.userId,
  });
  return { ok: true };
};

/**
 * Import providers from another of the user's groups (`providerImport`'s
 * plan: a copy with new ids, practices first) in one local transaction.
 * They upload as ordinary provider creates, so the server checks them again
 * (a writer in the target, a practice in the same group). Only writers in
 * the target may; `sourceProviders` are the source group's, as the device
 * holds them.
 */
export const importProviders = async (
  db: SyncDb,
  targetGroupId: string,
  sourceProviders: readonly ImportSource[],
  chosenIds: readonly string[],
): Promise<{ ok: true; results: ImportResult[] } | Refusal> => {
  if (!(await canWrite(db, targetGroupId))) return forbidden as Refusal;
  const target = toProviders(await readRows<ProviderRow>(db, providersQuery(targetGroupId)));
  const plan = planImport(sourceProviders, target, chosenIds);
  const now = nowTimestamp();
  const rows: (typeof providers.$inferInsert)[] = [];
  for (const { id, content } of plan.rows) {
    const parsed = providerContentZSchema.safeParse(content);
    if (!parsed.success) return invalid(PROVIDER_INVALID, parsed.error);
    rows.push({
      id,
      groupId: targetGroupId,
      ...contentColumns(parsed.data),
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: db.userId,
      updatedBy: db.userId,
    });
  }
  if (rows.length)
    await db.drizzle.transaction(async (tx) => {
      // One at a time, in order: a practice's PUT queues before its clinicians'.
      for (const row of rows) await tx.insert(providers).values(row);
    });
  return { ok: true, results: plan.results };
};

// ---------------------------------------------------------------------------
// The timeline's "with …" line
// ---------------------------------------------------------------------------

/**
 * The providers linked to the entries in `window` (a `… FROM timeline_entry
 * WHERE …` tail), in link order, for one live query beside the entries
 * (never one per row). Deleted providers are included (greyed).
 */
export const windowLinksQuery = (window: LocalQuery): LocalQuery => ({
  sql: `SELECT l.entry_id, l.provider_id, p.name, p.deleted_at
        FROM timeline_entry_provider l JOIN provider p ON p.id = l.provider_id
        WHERE l.entry_id IN (SELECT id ${window.sql})
        ORDER BY l.entry_id, l.created_at, l.id`,
  params: window.params,
});

/**
 * The providers linked to the timeline's loaded entries: `historyQuery`'s
 * window (`historyWindow`: the same group, filters, limit and cutoff), so
 * paging, the filters and the clock change this query with it.
 */
export const timelineLinksQuery = (
  groupId: string,
  filters: EntryFilters,
  limit: number,
  cutoff: string,
  before?: string | null,
): LocalQuery => windowLinksQuery(historyWindow(groupId, filters, limit, cutoff, before));

/**
 * Import one provider from another of the user's groups (with its practice,
 * as `importProviders` would) and link it to an event or note, in one local
 * transaction: the pickers' "From <group>" pick on an entry. A provider
 * that's already here (the same type and name) isn't copied; that one is
 * linked instead. Returns the id here, for the chip or the mention.
 */
export const importAndLinkProvider = async (
  db: SyncDb,
  entryId: string,
  sourceProviders: readonly ImportSource[],
  sourceId: string,
): Promise<ProviderWriteResult> => {
  const entry = await linkableEntry(db, entryId);
  if ("ok" in entry) return entry;
  if (!(await canWrite(db, entry.groupId))) return forbidden as Refusal;
  const target = toProviders(await readRows<ProviderRow>(db, providersQuery(entry.groupId)));
  const plan = planImport(sourceProviders, target, [sourceId]);
  const result = plan.results[0];
  if (!result) return providerMissing;
  const now = nowTimestamp();
  const rows: (typeof providers.$inferInsert)[] = [];
  for (const { id, content } of plan.rows) {
    const parsed = providerContentZSchema.safeParse(content);
    if (!parsed.success) return invalid(PROVIDER_INVALID, parsed.error);
    rows.push({
      id,
      groupId: entry.groupId,
      ...contentColumns(parsed.data),
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: db.userId,
      updatedBy: db.userId,
    });
  }
  const link = await linkRow(entry.groupId, entryId, result.id, db);
  const linked = await isLinked(db, link.id);
  await db.drizzle.transaction(async (tx) => {
    // The practice first, then the provider, then the link: the upload queue keeps that order.
    for (const row of rows) await tx.insert(providers).values(row);
    if (!linked) await tx.insert(timelineEntryProviders).values(link);
  });
  return { ok: true, id: result.id };
};
