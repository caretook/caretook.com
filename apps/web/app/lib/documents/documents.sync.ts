import type {
  DocumentMime,
  FileAudience,
  FileOwner,
  FileOwnerColumns,
  GroupFileAudiences,
  StoredDocumentKind,
} from "@caretook/data/domain";
import type { GroupRoleName } from "@caretook/data/permissions";
import type { Computed } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, careGroups, recipientDocuments } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import {
  DOCUMENT_KINDS,
  DOCUMENT_MIMES,
  FILE_AUDIENCES,
  fileOwnerColumns,
  fileOwnerOf,
  fileVisibleTo,
  isRestorable,
  SHEET_FILE_KINDS,
  STORED_DOCUMENT_KINDS,
} from "@caretook/data/domain";
import { useMemo } from "react";
import { useLiveQuery } from "../sync/index";
import { fromLocalTimestamp } from "../timeline/timestamps.sync";

// The recipient's documents on this device: the rows the streams bring (the
// files `fileVisibleTo` lets the member see: by kind, an ID or insurance card
// for writers only; by audience, everyone, writers and up, or admins and up), read for the profile's Documents
// section and the Files of an entry or a record. Down only: adding and removing go through the
// server. The bytes are never here, only the store's keys and the file's
// wrapped key.

/** A `recipient_document` row as `SELECT *` returns it. */
export type DocumentRow = DeviceRow<typeof recipientDocuments>;

export type LocalDocument = {
  id: string;
  groupId: string;
  recipientId: string;
  kind: StoredDocumentKind;
  /** The entry or record the file is on; null for a profile document. */
  owner: FileOwner | null;
  name: string;
  mime: DocumentMime;
  fileBytes: number;
  previewBytes: number | null;
  fileKey: string;
  previewKey: string | null;
  /** The file's key, wrapped by the group's key (base64). */
  wrappedKey: string;
  /** Why the picture is marked disturbing; null when it isn't marked. */
  disturbingReason: string | null;
  /** Who among the group's members sees the file. */
  audience: FileAudience;
  /** The id its file and preview were sealed under, when it shares another document's stored bytes (`sealedIdOf`). */
  sealedAs: string | null;
  /** ISO 8601. */
  createdAt: string;
  createdBy: string;
};

const isKind = (value: string | null): value is StoredDocumentKind =>
  STORED_DOCUMENT_KINDS.some((kind) => kind === value);
const isAudience = (value: string | null): value is FileAudience =>
  FILE_AUDIENCES.some((audience) => audience === value);
const isMime = (value: string | null): value is DocumentMime => DOCUMENT_MIMES.some((mime) => mime === value);

/**
 * A local row as a document, or null for a half-synced or deleted one, or one
 * this build can't open (a file type it doesn't know). A kind from a newer
 * build shows as Other; an audience it doesn't know, as the narrowest it knows.
 */
export const toDocument = (row: DocumentRow): LocalDocument | null => {
  if (row.deleted_at || !row.group_id || !row.name || !row.file_key || !row.wrapped_key) return null;
  if (!isMime(row.mime) || !row.file_bytes) return null;
  return {
    id: row.id,
    groupId: row.group_id,
    recipientId: row.recipient_id ?? "",
    kind: isKind(row.kind) ? row.kind : "other",
    owner: fileOwnerOf({
      entryId: row.entry_id,
      providerId: row.provider_id,
      medicationId: row.medication_id,
      carePeriodId: row.care_period_id,
      todoId: row.todo_id,
    }),
    name: row.name,
    mime: row.mime,
    fileBytes: row.file_bytes,
    previewBytes: row.preview_key ? row.preview_bytes : null,
    fileKey: row.file_key,
    previewKey: row.preview_key,
    wrappedKey: row.wrapped_key,
    disturbingReason: row.disturbing_reason ?? null,
    audience: isAudience(row.audience) ? row.audience : (FILE_AUDIENCES.at(-1) ?? "admins"),
    sealedAs: row.sealed_as ?? null,
    createdAt: row.created_at ? fromLocalTimestamp(row.created_at) : "",
    createdBy: row.created_by ?? "",
  };
};

export const toDocuments = (rows: readonly DocumentRow[]) =>
  rows.map(toDocument).filter((d): d is LocalDocument => d !== null);

/** The profile's kinds as SQL literals (the profile lists no other files). */
const PROFILE_KINDS_SQL = DOCUMENT_KINDS.map((kind) => `'${kind}'`).join(", ");

/** The group's live, stored profile documents, newest first. */
export const documentsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT * FROM recipient_document
        WHERE group_id = ? AND kind IN (${PROFILE_KINDS_SQL}) AND deleted_at IS NULL AND state = 'ready'
        ORDER BY created_at DESC, id DESC`,
  params: [groupId],
});

/** Each owner column's name on the device, and the table of what it names. */
const OWNER_SQL = {
  entryId: { column: "entry_id", table: "timeline_entry" },
  providerId: { column: "provider_id", table: "provider" },
  medicationId: { column: "medication_id", table: "medication" },
  carePeriodId: { column: "care_period_id", table: "care_period" },
  todoId: { column: "todo_id", table: "todo" },
} as const satisfies Record<keyof FileOwnerColumns, { column: string; table: string }>;

/** The column that names `owner`, its table and its id. */
const ownerSql = (owner: FileOwner) => {
  const columns = fileOwnerColumns(owner);
  for (const key of Object.keys(OWNER_SQL) as (keyof FileOwnerColumns)[]) {
    const id = columns[key];
    if (id !== null) return { ...OWNER_SQL[key], id };
  }
  throw new Error("A file's owner has no id");
};

/** The entry's or record's own row, while it is live in the group. */
export const liveOwnerQuery = (groupId: string, owner: FileOwner): LocalQuery => {
  const { table, id } = ownerSql(owner);
  return {
    sql: `SELECT * FROM ${table} WHERE id = ? AND group_id = ? AND deleted_at IS NULL`,
    params: [id, groupId],
  };
};

/** The live, stored files on an entry or a record, newest first. */
export const ownerFilesQuery = (owner: FileOwner): LocalQuery => {
  const { column, id } = ownerSql(owner);
  return {
    sql: `SELECT * FROM recipient_document
        WHERE ${column} = ? AND deleted_at IS NULL AND state = 'ready'
        ORDER BY created_at DESC, id DESC`,
    params: [id],
  };
};

/**
 * The removed, stored files of an entry or a record, or (`owner` null) of the group's
 * profile, last removed first. `toRemovedDocuments` leaves out those past
 * the 30 days and those the role doesn't see.
 */
export const removedDocumentsQuery = (groupId: string, owner: FileOwner | null): LocalQuery => {
  const on = owner && ownerSql(owner);
  return {
    sql: `SELECT * FROM recipient_document
        WHERE group_id = ? AND ${on ? `${on.column} = ?` : `kind IN (${PROFILE_KINDS_SQL})`}
          AND deleted_at IS NOT NULL AND state = 'ready'
        ORDER BY deleted_at DESC, id DESC`,
    params: on ? [groupId, on.id] : [groupId],
  };
};

/** A removed document, with when (ISO 8601) and by whom. */
export type RemovedDocument = LocalDocument & { removedAt: string; removedBy: string };

/** The rows a member with `role` may bring back at `now`: removed inside the 30 days, and theirs to see. */
export const toRemovedDocuments = (
  rows: readonly DocumentRow[],
  role: GroupRoleName | null,
  now: number,
): RemovedDocument[] =>
  rows.flatMap((row) => {
    const document = toDocument({ ...row, deleted_at: null });
    if (!document || !row.deleted_at) return [];
    const removedAt = fromLocalTimestamp(row.deleted_at);
    if (!isRestorable(removedAt, now) || !fileVisibleTo(document, role)) return [];
    return [{ ...document, removedAt, removedBy: row.updated_by ?? "" }];
  });

/** `SHEET_FILE_KINDS` as SQL literals. */
const SHEET_FILE_KINDS_SQL = SHEET_FILE_KINDS.map((kind) => `'${kind}'`).join(", ");

/** The live, stored files on the group's live symptoms, vitals and doses, newest first (`ownerFilesQuery`'s rows, for them all). */
export const sheetFilesQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT d.* FROM recipient_document d
        JOIN timeline_entry e ON e.id = d.entry_id AND e.group_id = d.group_id
        WHERE d.group_id = ? AND e.kind IN (${SHEET_FILE_KINDS_SQL}) AND e.deleted_at IS NULL
          AND d.deleted_at IS NULL AND d.state = 'ready'
        ORDER BY d.created_at DESC, d.id DESC`,
  params: [groupId],
});

/** Every live, stored document on the device, in every group: what it keeps for offline is chosen from these. */
export const readyDocumentsQuery = (): LocalQuery => ({
  sql: `SELECT * FROM recipient_document WHERE state = 'ready' AND deleted_at IS NULL ORDER BY created_at, id`,
  params: [],
});

const NO_ROWS: DocumentRow[] = [];

/** The group's documents, live (another member's add or remove shows at once). */
export function useDocuments(groupId: string, initial: DocumentRow[] = NO_ROWS): LocalDocument[] {
  const query = documentsQuery(groupId);
  const rows = useLiveQuery<DocumentRow>(query.sql, query.params, initial);
  return useMemo(() => toDocuments(rows), [rows]);
}

/** The files on an entry or a record, live (another member's add or remove shows at once). */
export function useOwnerFiles(owner: FileOwner, initial: DocumentRow[] = NO_ROWS): LocalDocument[] {
  const query = ownerFilesQuery(owner);
  const rows = useLiveQuery<DocumentRow>(query.sql, query.params, initial);
  return useMemo(() => toDocuments(rows), [rows]);
}

export type AudienceDefaultsRow = DeviceRow<typeof careGroups, "document_audience" | "entry_file_audience">;

/** The audiences the group's new profile documents and entry files start at. */
export const audienceDefaultsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT document_audience, entry_file_audience FROM care_group WHERE id = ? LIMIT 1`,
  params: [groupId],
});

/** The group's two starting audiences from its row; null unless the row has both. */
export const toAudienceDefaults = (row: AudienceDefaultsRow | undefined): GroupFileAudiences | null => {
  const documentAudience = row?.document_audience ?? null;
  const entryFileAudience = row?.entry_file_audience ?? null;
  if (!isAudience(documentAudience) || !isAudience(entryFileAudience)) return null;
  return { documentAudience, entryFileAudience };
};

const NO_DEFAULTS: AudienceDefaultsRow[] = [];

/**
 * The group's two starting audiences, live (an owner's change elsewhere shows
 * at once); null until the group's row has both.
 */
export function useAudienceDefaults(
  groupId: string,
  initial: AudienceDefaultsRow[] = NO_DEFAULTS,
): GroupFileAudiences | null {
  const query = audienceDefaultsQuery(groupId);
  const rows = useLiveQuery<AudienceDefaultsRow>(query.sql, query.params, initial);
  const row = rows[0];
  return useMemo(() => toAudienceDefaults(row), [row]);
}

/** The group's two starting audiences as this device has them now (null until the group's row has both). */
export const loadAudienceDefaults = async (
  db: SyncDb,
  groupId: string,
): Promise<GroupFileAudiences | null> => {
  const query = audienceDefaultsQuery(groupId);
  const [row] = await db.powersync.getAll<AudienceDefaultsRow>(query.sql, query.params);
  return toAudienceDefaults(row);
};

const POLL_MS = 150;

/**
 * After adding, wait (up to `ms`) for the ready document to sync down, so the
 * band shows it when the sheet closes. True once it is on the device; false
 * on a timeout (it shows when it lands).
 */
export const waitForDocument = async (db: SyncDb, id: string, ms = 5_000): Promise<boolean> => {
  const end = Date.now() + ms;
  for (;;) {
    const rows = await db.powersync.getAll<DeviceRow<typeof recipientDocuments, "id">>(
      "SELECT id FROM recipient_document WHERE id = ? AND state = 'ready' AND deleted_at IS NULL",
      [id],
    );
    if (rows.length) return true;
    if (Date.now() >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};

/** Whether document `id`'s row is on this device, in any state. */
export const documentOnDevice = async (db: SyncDb, id: string) =>
  (
    await db.powersync.getAll<DeviceRow<typeof recipientDocuments, "id">>(
      "SELECT id FROM recipient_document WHERE id = ?",
      [id],
    )
  ).length > 0;

/** How many changes wait in PowerSync's upload queue (`ps_crud`). */
export const uploadQueueLength = (db: SyncDb) =>
  db.powersync.get<Computed<{ n: number }>>("SELECT count(*) AS n FROM ps_crud").then((row) => Number(row.n));

/**
 * Whether the entry or record `owner` may still reach the server from this device: changes
 * wait in the upload queue, or the one that creates it was set aside
 * ("Changes not saved", where Try again can send it). One statement, so a
 * change the uploader is moving from the queue to the list is seen in one of
 * them. A refused or dismissed create is never coming; with a later change set
 * aside, the server has it.
 */
export const ownerOnItsWay = async (db: SyncDb, owner: FileOwner): Promise<boolean> => {
  const { table, id } = ownerSql(owner);
  const row = await db.powersync.get<Computed<{ waits: number }>>(
    `SELECT EXISTS (SELECT 1 FROM ps_crud) OR EXISTS (
       SELECT 1 FROM unsaved_change
       WHERE table_name = ? AND row_id = ? AND op = 'PUT' AND outcome = 'set_aside'
     ) AS waits`,
    [table, id],
  );
  return Boolean(row.waits);
};
