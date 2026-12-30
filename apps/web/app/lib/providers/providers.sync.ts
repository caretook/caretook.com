import type {
  ProviderContent,
  ProviderContentInput,
  ProviderPhone,
  ProviderStatus,
  ProviderType,
  ProviderUpdateInput,
} from "@caretook/data/schema";
import type { ActionResult, Refusal } from "../core/api";
import type { Filled } from "../sync/deviceRow";
import type { SyncTx } from "../medications/medications.sync";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, timelineEntries, users } from "../sync/schema";
import type { EntryFilters, LocalQuery } from "../timeline/timeline.sync";
import type { ImportPlan, ImportResult, ImportSource } from "./providerImport";
import type { PlacesInput } from "./providerPlaces";
import type { ProviderRow } from "./providerPlaces.sync";

import {
  canLinkProviders,
  entryProviderId,
  canBeAt,
  canHavePlaces,
  isOnEmergencyList,
  isPlaceType,
  LINKED_TO_MEMBER_MESSAGE,
  memberContactId,
  ON_EMERGENCY_LIST_MESSAGE,
  parseProviderPhones,
  PRACTICE_HAS_PROVIDERS_MESSAGE,
  PRACTICE_IN_USE_ISSUE,
  PROVIDER_LIMITS,
  PROVIDER_STATUSES,
  PROVIDER_TYPES,
  providerContentZSchema,
  providerPlaceId,
  providerUpdateZSchema,
} from "@caretook/data/schema";
import { MEMBER_CONTACT_METADATA, providerUndoAddManyMetadata, scrubbedColumns } from "@caretook/data/domain";
import { isGroupRoleName, type GroupRoleName } from "@caretook/data/permissions";
import type { SQL } from "drizzle-orm";
import { and, eq, getTableColumns, sql } from "drizzle-orm";
import { members as memberText, scan as scanText } from "@caretook/data/i18n";
import { invalid, refuse } from "../core/api";
import { textOf } from "../i18n/text";
import { changedColumns } from "../core/changedColumns";
import {
  noteDocuments,
  noteUpdates,
  providers,
  timelineEntryProviders,
  type providerPlaces,
} from "../sync/schema";
import {
  canWrite,
  forbidden,
  fromLocalTimestamp,
  groupFor,
  historyWindow,
  nowTimestamp,
  readRows,
} from "../timeline/timeline.sync";
import { mayEditContact } from "./contactAccess";
import { linkTimes } from "./entryProviders";
import { planImport } from "./providerImport";
import { mergedPlaces } from "./providerPlaces";
import { addPlaceLinks, parsePlaceList, providerColumns, setPlaces } from "./providerPlaces.sync";

// The provider directory and entry links on this device: local queries for
// `useLiveQuery` and loaders, and local writes that validate with the shared
// Zod schemas and check the role, like timeline.ts. Writes queue for upload
// (sync.upload), where providerService and entryProviderService check them
// again.

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

export type { ProviderRow } from "./providerPlaces.sync";

export type LocalProvider = {
  id: string;
  groupId: string;
  type: ProviderType;
  name: string;
  specialty: string | null;
  /** The live places they work at. */
  placeIds: string[];
  phones: ProviderPhone[];
  email: string | null;
  address: string | null;
  website: string | null;
  /** When a place is open; null for a person. */
  hours: string | null;
  status: ProviderStatus;
  isPrimary: boolean;
  /** The member of the group they are (their user id), or null. */
  memberId: string | null;
  /** That member's role in the group. */
  memberRole: GroupRoleName | null;
  /** Their stored place in the emergency order, or null. */
  emergencyRank: number | null;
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
 * it): screens name it "Removed contact".
 */
export const toProvider = (row: ProviderRow): LocalProvider | null => {
  if (!isProviderType(row.type) || !row.group_id || (!row.name && !row.deleted_at)) return null;
  return {
    id: row.id,
    groupId: row.group_id,
    type: row.type,
    name: row.name ?? "",
    specialty: row.specialty,
    placeIds: parsePlaceList(row.place_ids),
    phones: parseProviderPhones(row.phones),
    email: row.email,
    address: row.address,
    website: row.website,
    hours: row.hours ?? null,
    status: (PROVIDER_STATUSES as readonly (string | null)[]).includes(row.status)
      ? (row.status as ProviderStatus)
      : "current",
    isPrimary: !!row.is_primary,
    memberId: row.member_id,
    memberRole: isGroupRoleName(row.member_role) ? row.member_role : null,
    emergencyRank: row.emergency_rank,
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
  sql: `SELECT ${providerColumns("p")} FROM provider p
        WHERE group_id = ? ${opts.includeDeleted ? "" : "AND deleted_at IS NULL"}
        ORDER BY ${DISPLAY_ORDER}`,
  params: [groupId],
});

/** One provider, deleted or not (screens decide: a deleted one's page is a 404). */
export const providerQuery = (id: string): LocalQuery => ({
  sql: `SELECT ${providerColumns("p")} FROM provider p WHERE id = ?`,
  params: [id],
});

/**
 * An entry's providers, in the order they were linked. Deleted providers are
 * included, so the entry can show their name greyed.
 */
export const entryProvidersQuery = (entryId: string): LocalQuery => ({
  sql: `SELECT ${providerColumns("p")} FROM timeline_entry_provider l JOIN provider p ON p.id = l.provider_id
        WHERE l.entry_id = ? ORDER BY l.created_at, l.id`,
  params: [entryId],
});

/** The saved contacts linked to a member, live, in the order they were saved: the first one's notes and tags are the member's. */
export const linkedContactsQuery = (groupId: string, userId: string): LocalQuery => ({
  sql: `SELECT ${providerColumns("p")} FROM provider p
        WHERE p.group_id = ? AND p.member_user_id = ? AND p.deleted_at IS NULL
        ORDER BY p.created_at, p.id`,
  params: [groupId, userId],
});

/** The linked events and notes (not deleted) of a provider, or of a member's several contacts, each once, newest first. */
export const providerEntriesQuery = (providerIds: readonly string[]): LocalQuery => ({
  sql: `SELECT e.* FROM timeline_entry e
        WHERE e.deleted_at IS NULL
          AND e.id IN (SELECT entry_id FROM timeline_entry_provider WHERE provider_id IN (SELECT value FROM json_each(?)))
        ORDER BY e.occurred_at DESC, e.id DESC`,
  params: [JSON.stringify(providerIds)],
});

/**
 * The documents of those linked notes and events, with their pending
 * updates, like `windowDocumentsQuery`'s rows (their previews are the rows' text).
 */
export const providerEntryDocumentsQuery = (providerIds: readonly string[]): LocalQuery => ({
  sql: `SELECT d.id, d.snapshot, d.text,
               (SELECT json_group_array(u.data) FROM note_update u WHERE u.document_id = d.id) AS updates
        FROM note_document d
        WHERE d.id IN (SELECT entry_id FROM timeline_entry_provider WHERE provider_id IN (SELECT value FROM json_each(?)))
        ORDER BY d.id`,
  params: [JSON.stringify(providerIds)],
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

const PROVIDER_INVALID = "The contact is invalid";

const providerMissing = refuse("That contact is gone. They may have been deleted.");
const memberMissing = refuse("They aren't a member of this group anymore");
const entryMissing = refuse("That entry is gone. It may have been deleted.");
const BAD_PLACE_MESSAGE = "Choose a place in this care group that they can work at";
const badPlace = refuse(BAD_PLACE_MESSAGE, [{ path: "placeIds", message: BAD_PLACE_MESSAGE }]);

/**
 * A place can't become something the live people at it can't be at (the server
 * refuses it too, as providerService:practiceInUse). `here`: the types of
 * whoever is at it.
 */
export const placeInUseRefusal = (to: ProviderType, here: readonly ProviderType[]) =>
  here.some((type) => !canBeAt(type, to))
    ? refuse(PRACTICE_IN_USE_ISSUE.message, [{ ...PRACTICE_IN_USE_ISSUE }])
    : null;

/**
 * A place can't be deleted while live people are at it (the server refuses it
 * too, as providerService:practiceHasProviders). `here`: how many are.
 */
export const placeHasPeopleRefusal = (here: number) =>
  here > 0 ? refuse(PRACTICE_HAS_PROVIDERS_MESSAGE) : null;

/** The live people (and labs) in the group who work at this place, in display order. */
export const peopleHereQuery = (groupId: string, placeId: string): LocalQuery => ({
  sql: `SELECT ${providerColumns("p")} FROM provider p
        WHERE p.group_id = ? AND p.deleted_at IS NULL
          AND p.id IN (SELECT provider_id FROM provider_place WHERE place_id = ?)
        ORDER BY ${DISPLAY_ORDER}`,
  params: [groupId, placeId],
});

/** The live places a provider (or any of a member's contacts) works at, A to Z. */
export const placesOfQuery = (groupId: string, providerIds: readonly string[]): LocalQuery => ({
  sql: `SELECT ${providerColumns("p")} FROM provider p
        WHERE p.group_id = ? AND p.deleted_at IS NULL
          AND p.id IN (SELECT place_id FROM provider_place WHERE provider_id IN (SELECT value FROM json_each(?)))
        ORDER BY name COLLATE NOCASE, id`,
  params: [groupId, JSON.stringify(providerIds)],
});

const readPeopleHere = async (db: SyncDb, place: LocalProvider) =>
  toProviders(await readRows<ProviderRow>(db, peopleHereQuery(place.groupId, place.id)));

const liveProvider = async (db: SyncDb, id: string) => {
  const [row] = await readRows<ProviderRow>(db, providerQuery(id));
  const provider = row ? toProvider(row) : null;
  return provider && !provider.deletedAt ? provider : null;
};

/** Whether this device's user may edit or delete them (`mayEditContact`). */
const mayEdit = async (db: SyncDb, provider: LocalProvider) =>
  mayEditContact((await groupFor(db, provider.groupId))?.role, db.userId, provider);

/** The places a save gives someone, ready to write: the rows of the ones typed, and every place's id. */
type PlannedPlaces = { rows: NewProviderRow[]; placeIds: string[] };

/**
 * The places a provider of `type` is saved with, checked: each a live place
 * in the group that they can be at (never the provider itself, which was a
 * place until this save), and each typed name a new place whose kind isn't set.
 */
const planPlaces = async (
  db: SyncDb,
  { id: providerId, groupId, type }: { id: string; groupId: string; type: ProviderType },
  { placeIds = [], newPlaces = [] }: PlacesInput,
): Promise<PlannedPlaces | Refusal> => {
  const ids = [...new Set(placeIds)];
  for (const id of ids) {
    const place = await liveProvider(db, id);
    if (id === providerId || place?.groupId !== groupId || !canBeAt(type, place.type)) return badPlace;
  }
  const rows: NewProviderRow[] = [];
  for (const name of newPlaces) {
    if (!name.trim()) continue;
    if (!canHavePlaces(type)) return badPlace;
    const row = await newProviderRow(db, groupId, { type: "place", name });
    if ("ok" in row) {
      const [issue] = row.issues;
      return issue ? { ...row, issues: [{ ...issue, path: "placeIds" }] } : row;
    }
    rows.push(row);
  }
  return { rows, placeIds: [...ids, ...rows.map((r) => r.id)] };
};

const contentColumns = (content: ProviderContent) => ({
  type: content.type,
  name: content.name,
  specialty: content.specialty,
  phones: JSON.stringify(content.phones),
  email: content.email,
  address: content.address,
  website: content.website,
  hours: content.hours,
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

/** Who links places, and when: what their rows are stamped with. */
const linkedNow = (db: SyncDb, groupId: string) => ({ groupId, userId: db.userId, now: nowTimestamp() });

/** A new provider's row, not written yet. */
export type NewProviderRow = Exclude<Awaited<ReturnType<typeof newProviderRow>>, Refusal>;

/**
 * Add a provider on this device, with the places they work at, in one local
 * transaction. It syncs when the device is online.
 */
export const createProvider = async (
  db: SyncDb,
  groupId: string,
  { placeIds, placesBefore: _, newPlaces, ...input }: ProviderContentInput & PlacesInput,
): Promise<ProviderWriteResult> => {
  const row = await newProviderRow(db, groupId, input);
  if ("ok" in row) return row;
  const places = await planPlaces(db, { id: row.id, groupId, type: row.type }, { placeIds, newPlaces });
  if ("ok" in places) return places;
  await db.drizzle.transaction(async (tx) => {
    for (const each of [row, ...places.rows]) await tx.insert(providers).values(each);
    await setPlaces(tx, linkedNow(db, groupId), { id: row.id, placeIds: [] }, places.placeIds);
  });
  return { ok: true, id: row.id };
};

/**
 * Edit a provider. The group is fixed; the merged provider must be valid.
 * Only the columns and places that changed are written, in one local
 * transaction, so an edit that changes nothing queues nothing. A new type
 * leaves behind the places it can't be at.
 */
export const updateProvider = async (
  db: SyncDb,
  id: string,
  { placeIds, placesBefore, newPlaces, ...patch }: ProviderUpdateInput & PlacesInput,
): Promise<ProviderWriteResult> => {
  const existing = await liveProvider(db, id);
  if (!existing) return providerMissing;
  if (!(await mayEdit(db, existing))) return forbidden as Refusal;

  const shape = providerUpdateZSchema.safeParse(patch);
  if (!shape.success) return invalid(PROVIDER_INVALID, shape.error);
  const defined = Object.fromEntries(Object.entries(shape.data).filter(([, v]) => v !== undefined));
  const stored = {
    type: existing.type,
    name: existing.name,
    specialty: existing.specialty,
    phones: existing.phones,
    email: existing.email,
    address: existing.address,
    website: existing.website,
    hours: existing.hours,
    status: existing.status,
    isPrimary: existing.isPrimary,
  };
  const merged = providerContentZSchema.safeParse({
    ...stored,
    // A place that turns out to be a person leaves its hours behind.
    ...(!isPlaceType(shape.data.type ?? existing.type) && { hours: null }),
    ...defined,
  });
  if (!merged.success) return invalid(PROVIDER_INVALID, merged.error);
  const { type } = merged.data;
  if (existing.memberId && isPlaceType(type)) return refuse(LINKED_TO_MEMBER_MESSAGE);
  if (isOnEmergencyList(existing) && isPlaceType(type)) return refuse(ON_EMERGENCY_LIST_MESSAGE);
  if (type !== existing.type) {
    const here = await readPeopleHere(db, existing);
    const inUse = placeInUseRefusal(
      type,
      here.map((p) => p.type),
    );
    if (inUse) return inUse;
  }
  let places: PlannedPlaces = { rows: [], placeIds: existing.placeIds };
  if (placeIds ?? newPlaces) {
    const planned = await planPlaces(
      db,
      { id, groupId: existing.groupId, type },
      {
        placeIds: canHavePlaces(type) ? mergedPlaces(existing.placeIds, { placeIds, placesBefore }) : [],
        newPlaces,
      },
    );
    if ("ok" in planned) return planned;
    places = planned;
  } else if (type !== existing.type) {
    const kept: string[] = [];
    for (const placeId of existing.placeIds)
      if (canBeAt(type, (await liveProvider(db, placeId))?.type ?? "")) kept.push(placeId);
    places = { rows: [], placeIds: kept };
  }

  // Only what changed: the phones rewritten unchanged would be re-sent and
  // overwrite a co-member's newer ones on the server.
  const changed = changedColumns(contentColumns(stored), contentColumns(merged.data), ["phones"]);
  const by = linkedNow(db, existing.groupId);
  await db.drizzle.transaction(async (tx) => {
    if (Object.keys(changed).length)
      await tx
        .update(providers)
        .set({ ...changed, updatedAt: by.now, updatedBy: db.userId })
        .where(eq(providers.id, id));
    for (const row of places.rows) await tx.insert(providers).values(row);
    await setPlaces(tx, by, existing, places.placeIds);
  });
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
  content: Pick<ProviderRow, "name" | "specialty" | "phones" | "email" | "address" | "website" | "hours">;
  /** The document's whole state (base64), or null. */
  document: string | null;
};

export type RemoveProviderResult = { ok: true; kept: KeptProvider | null } | Refusal;

/** The provider table's columns on this device. */
const DEVICE_COLUMNS = new Set(Object.values(getTableColumns(providers)).map((c) => c.name));

/**
 * The columns a delete clears (`SCRUB_SPECS.provider`), as the server's trigger
 * leaves them, but the one office of before (`practice_id`), which no device has.
 */
const SCRUBBED_PROVIDER = Object.entries(scrubbedColumns("provider"))
  .filter(([column]) => DEVICE_COLUMNS.has(column))
  .map(
    ([column, value]) =>
      sql`${sql.identifier(column)} = ${Array.isArray(value) ? JSON.stringify(value) : value}`,
  );

/**
 * What a provider's row has when nothing is written, tagged or filed on it and nothing live names it: a
 * condition for `removeProvider`'s `onlyIf`. `ownPlaces`: links to the places they are at that came with
 * them, so don't count.
 */
export const unusedProvider = (
  ownPlaces: readonly string[] = [],
) => sql`NOT EXISTS (SELECT 1 FROM note_document WHERE id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM record_tag WHERE provider_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM recipient_document WHERE provider_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM provider_place WHERE provider_id = provider.id
    AND id NOT IN (SELECT value FROM json_each(${JSON.stringify(ownPlaces)})))
  AND NOT EXISTS (SELECT 1 FROM timeline_entry_provider l WHERE l.provider_id = provider.id
    AND NOT EXISTS (SELECT 1 FROM timeline_entry e WHERE e.id = l.entry_id AND e.deleted_at IS NOT NULL))
  AND NOT EXISTS (SELECT 1 FROM timeline_entry_member WHERE contact_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM appointment_series_role WHERE contact_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM todo WHERE deleted_at IS NULL AND provider.id IN (contact_id, provider_id))
  AND NOT EXISTS (SELECT 1 FROM medication WHERE deleted_at IS NULL AND provider.id IN (prescriber_id, pharmacy_id))
  AND NOT EXISTS (SELECT 1 FROM care_period WHERE deleted_at IS NULL AND place_provider_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM condition_manager WHERE provider_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM recipient_condition WHERE deleted_at IS NULL AND diagnosed_by_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM appointment_series WHERE deleted_at IS NULL AND instr(provider_ids, provider.id))`;

/**
 * Soft delete, so the deletion syncs and linked entries keep their link.
 * This device's copy is scrubbed as the server's trigger scrubs it, and what
 * that clears is returned (`kept`) for `restoreProvider`. A place that live
 * people are at is refused here, not left for the upload to reject
 * (which would bring it back on the next sync with no reason given), and so is
 * a person linked to a member.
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
  if (!(await mayEdit(db, existing))) return forbidden as Refusal;
  const inUse = placeHasPeopleRefusal((await readPeopleHere(db, existing)).length);
  if (inUse) return inUse;
  if (existing.memberId) return refuse(LINKED_TO_MEMBER_MESSAGE);
  const kept: KeptProvider = {
    id,
    groupId: existing.groupId,
    name: existing.name,
    content: {
      name: row.name,
      specialty: row.specialty ?? null,
      phones: row.phones,
      email: row.email ?? null,
      address: row.address ?? null,
      website: row.website ?? null,
      hours: row.hours ?? null,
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
 * so the server has a live owner for it). Their places need nothing: the links
 * stayed.
 * Refused as `removeProvider` refuses; a provider live again, or deleted
 * since by someone else, is left alone.
 */
export const restoreProvider = async (db: SyncDb, kept: KeptProvider): Promise<ActionResult> => {
  const [row] = await readRows<ProviderRow>(db, providerQuery(kept.id));
  if (!row) return providerMissing;
  if (!(await canWrite(db, kept.groupId))) return forbidden;
  if (!row.deleted_at || row.updated_by !== db.userId) return { ok: true };

  const now = nowTimestamp();
  await db.drizzle.transaction(async (tx) => {
    await tx
      .update(providers)
      .set({
        name: kept.content.name,
        specialty: kept.content.specialty ?? null,
        phones: kept.content.phones,
        email: kept.content.email ?? null,
        address: kept.content.address ?? null,
        website: kept.content.website ?? null,
        hours: kept.content.hours ?? null,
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
  if (!canLinkProviders(entry.kind ?? "")) return refuse("Only notes and events can be linked to contacts");
  return { id: entry.id, groupId: entry.group_id };
};

const latestLink = async (db: SyncDb, entryId: string) => {
  const [latest] = await readRows<DeviceRow<typeof timelineEntryProviders, "created_at">>(db, {
    sql: "SELECT created_at FROM timeline_entry_provider WHERE entry_id = ? ORDER BY created_at DESC LIMIT 1",
    params: [entryId],
  });
  return latest?.created_at;
};

const newLinkRow = (db: SyncDb, groupId: string, entryId: string, providerId: string, linkedAt: string) => ({
  id: entryProviderId(entryId, providerId),
  groupId,
  entryId,
  providerId,
  createdAt: linkedAt,
  updatedAt: linkedAt,
  createdBy: db.userId,
  updatedBy: db.userId,
});

/** A new link's row, timed after the entry's latest link so it reads back last (`linkTimes`). */
const linkRow = async (groupId: string, entryId: string, providerId: string, db: SyncDb) => {
  const now = nowTimestamp();
  const [linkedAt = now] = linkTimes(now, 1, await latestLink(db, entryId));
  return newLinkRow(db, groupId, entryId, providerId, linkedAt);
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
 * (the picker's "Add … as a contact"), so the upload queue has the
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

type Tx = Parameters<Parameters<SyncDb["drizzle"]["transaction"]>[0]>[0];

/** What a first note or tag hangs on, checked: `write` puts it here in the same write (null: it's here). */
export type PlannedOwner = {
  ok: true;
  id: string;
  groupId: string;
  write: ((tx: Tx) => Promise<unknown>) | null;
};

/** Asked at each first note or tag: the owner to write with it, or null where it's surely here. */
export type PlanOwner = () => Promise<PlannedOwner | Refusal | null>;

/**
 * The contact that holds what is written or tagged on a member nobody saved
 * (`memberContactId`), to be written with the first of it: a person with their
 * name. One that's here already is left alone; one deleted while they were
 * away from the group comes back, flagged, as the server lets only this one.
 */
export const planMemberContact = async (
  db: SyncDb,
  { groupId, userId }: { groupId: string; userId: string },
): Promise<PlannedOwner | Refusal> => {
  if (!(await canWrite(db, groupId))) return forbidden as Refusal;
  const id = memberContactId(groupId, userId);
  const [row] = await readRows<ProviderRow>(db, providerQuery(id));
  // One the group linked to someone else since isn't theirs to write on.
  if (row && !row.deleted_at)
    return row.member_user_id === userId ? { ok: true, id, groupId, write: null } : providerMissing;
  const [member] = await readRows<DeviceRow<typeof users, "name">>(db, {
    sql: `SELECT u.name FROM care_group_member m LEFT JOIN "user" u ON u.id = m.user_id
          WHERE m.group_id = ? AND m.user_id = ? LIMIT 1`,
    params: [groupId, userId],
  });
  if (!member) return memberMissing;
  const named = member.name?.trim() || textOf(memberText)("fallbackName");
  const parsed = providerContentZSchema.safeParse({
    type: "person",
    name: named.slice(0, PROVIDER_LIMITS.name).trim(),
  });
  if (!parsed.success) return invalid(PROVIDER_INVALID, parsed.error);
  const now = nowTimestamp();
  if (row) {
    // `_metadata` is PowerSync's, outside the Drizzle table.
    const write = (tx: Tx) =>
      tx.run(
        sql`UPDATE ${providers} SET deleted_at = NULL, name = ${parsed.data.name}, type = 'person',
            member_user_id = ${userId}, updated_at = ${now}, updated_by = ${db.userId},
            _metadata = ${MEMBER_CONTACT_METADATA} WHERE ${eq(providers.id, id)}`,
      );
    return { ok: true, id, groupId, write };
  }
  const values = {
    id,
    groupId,
    ...contentColumns(parsed.data),
    memberUserId: userId,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: db.userId,
    updatedBy: db.userId,
  };
  const write = async (tx: Tx) => {
    // Another first write may have made it since.
    const [made] = await tx.select({ id: providers.id }).from(providers).where(eq(providers.id, id));
    if (!made) await tx.insert(providers).values(values);
  };
  return { ok: true, id, groupId, write };
};

/** `planMemberContact`, written by itself: for a file, which uploads and so shares no local write. */
export const ensureMemberContact = async (
  db: SyncDb,
  who: { groupId: string; userId: string },
): Promise<ProviderWriteResult> => {
  const planned = await planMemberContact(db, who);
  if (!planned.ok) return planned;
  const { id, write } = planned;
  if (write) await db.drizzle.transaction(async (tx) => void (await write(tx)));
  return { ok: true, id };
};

/**
 * Give a provider their shared live notes: the provider's document (its id
 * is the provider's). Written on the first real change on their page, as a
 * draft entry's is. Idempotent: a document that's already here (made on
 * another device, or a moment ago) is left alone, and the server merges two
 * devices' creates into one row. `owner` is the provider when it may not be
 * here yet: written in the same transaction, first.
 */
export const createProviderDocument = async (
  db: SyncDb,
  providerId: string,
  owner: PlannedOwner | null = null,
): Promise<ActionResult> => {
  const provider = owner ?? (await liveProvider(db, providerId));
  if (!provider) return providerMissing;
  if (!(await canWrite(db, provider.groupId))) return forbidden;
  const existing = await readRows<DeviceRow<typeof noteDocuments, "id">>(db, {
    sql: "SELECT id FROM note_document WHERE id = ?",
    params: [providerId],
  });
  if (existing.length && !owner?.write) return { ok: true };
  const now = nowTimestamp();
  const values = {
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
  };
  await db.drizzle.transaction(async (tx) => {
    await owner?.write?.(tx);
    if (!existing.length) await tx.insert(noteDocuments).values(values);
  });
  return { ok: true };
};

/** A planned import's rows, validated, or the refusal. */
const importRows = (db: SyncDb, groupId: string, plan: Pick<ImportPlan, "rows">, now: string) => {
  const rows: (typeof providers.$inferInsert)[] = [];
  for (const { id, content } of plan.rows) {
    const parsed = providerContentZSchema.safeParse(content);
    if (!parsed.success) return invalid(PROVIDER_INVALID, parsed.error);
    rows.push({
      id,
      groupId,
      ...contentColumns(parsed.data),
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: db.userId,
      updatedBy: db.userId,
    });
  }
  return rows;
};

/**
 * Import providers from another of the user's groups (`providerImport`'s
 * plan: a copy with new ids, and links to their places) in one local
 * transaction. They upload as ordinary creates, so the server checks them
 * again. Only writers in the target may; `sourceProviders` are the source
 * group's, as the device holds them.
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
  const by = linkedNow(db, targetGroupId);
  const rows = importRows(db, targetGroupId, plan, by.now);
  if ("ok" in rows) return rows;
  if (rows.length)
    await db.drizzle.transaction(async (tx) => {
      // The rows first, then the links: the upload queue keeps that order.
      for (const row of rows) await tx.insert(providers).values(row);
      await addPlaceLinks(tx, by, plan.links);
    });
  return { ok: true, results: plan.results };
};

/**
 * What `addScannedProviders` added, for its Undo (`removeProviders`): people first, the places they are at
 * last, and the links it made between them.
 */
export type AddedProviders = { ids: string[]; links: string[] };
/** `row`: which of the chosen contacts was refused. */
export type ProvidersWriteResult = ({ ok: true } & AddedProviders) | (Refusal & { row?: number });

/**
 * A read page's contacts (`planScannedContacts`'s rows and place links) checked, and the write that adds them, all or
 * none, inside the caller's own local transaction: the rows first, places before the people at them, then the links,
 * as an import writes its own. One bad row refuses them all, naming it. Only writers may.
 */
export const plannedProviders = async (
  db: SyncDb,
  groupId: string,
  plan: Pick<ImportPlan, "rows" | "links">,
): Promise<
  { ok: true; added: AddedProviders; write: (tx: SyncTx) => Promise<void> } | (Refusal & { row?: number })
> => {
  if (!(await canWrite(db, groupId))) return forbidden as Refusal;
  for (const { content, sourceId } of plan.rows) {
    const parsed = providerContentZSchema.safeParse(content);
    if (!parsed.success)
      return { ...invalid(PROVIDER_INVALID, parsed.error), ...(sourceId && { row: Number(sourceId) }) };
  }
  const by = linkedNow(db, groupId);
  const rows = importRows(db, groupId, plan, by.now);
  if ("ok" in rows) return rows;
  const places = new Set(plan.rows.filter((row) => isPlaceType(row.content.type)).map((row) => row.id));
  const ids = plan.rows.map((row) => row.id);
  return {
    ok: true,
    added: {
      ids: [...ids.filter((id) => !places.has(id)), ...ids.filter((id) => places.has(id))],
      links: plan.links.map(({ providerId, placeId }) => providerPlaceId(providerId, placeId)),
    },
    write: async (tx) => {
      for (const row of rows) await tx.insert(providers).values(row);
      await addPlaceLinks(tx, by, plan.links);
    },
  };
};

/** Add a scanned page's contacts (`plannedProviders`) in one local transaction of their own. */
export const addScannedProviders = async (
  db: SyncDb,
  groupId: string,
  plan: ImportPlan,
): Promise<ProvidersWriteResult> => {
  const planned = await plannedProviders(db, groupId, plan);
  if (!planned.ok) return planned;
  if (planned.added.ids.length) await db.drizzle.transaction(planned.write);
  return { ok: true, ...planned.added };
};

/** The rows that link one entry to each of these contacts, in their order, timed after its latest link. */
export const entryProviderRows = async (
  db: SyncDb,
  groupId: string,
  entryId: string,
  providerIds: readonly string[],
) => {
  const now = nowTimestamp();
  const times = linkTimes(now, providerIds.length, await latestLink(db, entryId));
  return providerIds.map((providerId, i) => newLinkRow(db, groupId, entryId, providerId, times[i] ?? now));
};

/**
 * Undo `addScannedProviders`: each contact deleted as `removeProvider` deletes one, in the order given (the
 * people before the places they are at, which can't go while someone is there). Only one nobody has changed
 * or used since goes, judged by the delete itself, for an edit or a use may sync in until then; the server
 * judges again at the upload, by what this device hasn't synced. One that stays is said.
 */
export const removeProviders = async (db: SyncDb, { ids, links }: AddedProviders): Promise<ActionResult> => {
  // Its row was written once: an edit moves `updated_at`, here or as the server stamps it.
  const onlyIf = sql`updated_at = created_at AND ${unusedProvider(links)}`;
  // Each contact's flag names the link it was added with: the server excuses that one alone.
  const own = await db.powersync.getAll<DeviceRow<typeof providerPlaces, "id" | "provider_id">>(
    "SELECT id, provider_id FROM provider_place WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id",
    [JSON.stringify(links)],
  );
  const linkOf = new Map(own.map((link) => [link.provider_id, link.id]));
  for (const id of ids) {
    const metadata = providerUndoAddManyMetadata(linkOf.get(id));
    const removed = await removeProvider(db, id, { onlyIf, metadata });
    // Any other refusal is a place a kept person is at: said below, for the person is why.
    if (removed === forbidden) return removed;
  }
  const left = await db.powersync.getAll<DeviceRow<typeof providers, "id">>(
    "SELECT id FROM provider WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?)) ORDER BY id",
    [JSON.stringify(ids)],
  );
  return left.length ? refuse(textOf(scanText)("undoKept")) : { ok: true };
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

/** The providers linked to the entries with these ids (a JSON array of them), in link order. */
export const entriesLinksQuery = (entryIds: string): LocalQuery =>
  windowLinksQuery({
    sql: "FROM timeline_entry WHERE id IN (SELECT value FROM json_each(?))",
    params: [entryIds],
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
 * Import one provider from another of the user's groups (with its places,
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
  const by = linkedNow(db, entry.groupId);
  const rows = importRows(db, entry.groupId, plan, by.now);
  if ("ok" in rows) return rows;
  const link = await linkRow(entry.groupId, entryId, result.id, db);
  const linked = await isLinked(db, link.id);
  await db.drizzle.transaction(async (tx) => {
    // The providers first, then the links: the upload queue keeps that order.
    for (const row of rows) await tx.insert(providers).values(row);
    await addPlaceLinks(tx, by, plan.links);
    if (!linked) await tx.insert(timelineEntryProviders).values(link);
  });
  return { ok: true, id: result.id };
};
