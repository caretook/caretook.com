import type {
  DocumentMime,
  FileAudience,
  GroupFileAudiences,
  StoredDocumentKind,
} from "@caretook/data/domain";
import type { Computed, Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, careGroups, recipientDocuments } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import { DOCUMENT_KINDS, DOCUMENT_MIMES, FILE_AUDIENCES, STORED_DOCUMENT_KINDS } from "@caretook/data/domain";
import { useMemo } from "react";
import { useLiveQuery } from "../sync/index";
import { fromLocalTimestamp } from "../timeline/timeline.sync";

// The recipient's documents on this device: the rows the streams bring (the
// files `fileVisibleTo` lets the member see: by kind, an ID or insurance card
// for writers only; by audience, everyone, writers and up, or admins and up), read for the profile's Documents
// section and an entry's Files. Down only: adding and removing go through the
// server. The bytes are never here, only the store's keys and the file's
// wrapped key.

/** A `recipient_document` row as `SELECT *` returns it. */
export type DocumentRow = DeviceRow<typeof recipientDocuments>;

export type LocalDocument = {
  id: string;
  groupId: string;
  recipientId: string;
  kind: StoredDocumentKind;
  /** The note or event a file of kind `entry` is on; null for a profile document. */
  entryId: string | null;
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
    entryId: row.entry_id,
    name: row.name,
    mime: row.mime,
    fileBytes: row.file_bytes,
    previewBytes: row.preview_key ? row.preview_bytes : null,
    fileKey: row.file_key,
    previewKey: row.preview_key,
    wrappedKey: row.wrapped_key,
    disturbingReason: row.disturbing_reason ?? null,
    audience: isAudience(row.audience) ? row.audience : (FILE_AUDIENCES.at(-1) ?? "admins"),
    createdAt: row.created_at ? fromLocalTimestamp(row.created_at) : "",
    createdBy: row.created_by ?? "",
  };
};

export const toDocuments = (rows: readonly DocumentRow[]) =>
  rows.map(toDocument).filter((d): d is LocalDocument => d !== null);

/** The profile's kinds as SQL literals (the profile lists no entry's files). */
const PROFILE_KINDS_SQL = DOCUMENT_KINDS.map((kind) => `'${kind}'`).join(", ");

/** The group's live, stored profile documents, newest first. */
export const documentsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT * FROM recipient_document
        WHERE group_id = ? AND kind IN (${PROFILE_KINDS_SQL}) AND deleted_at IS NULL AND state = 'ready'
        ORDER BY created_at DESC, id DESC`,
  params: [groupId],
});

/** A note's, event's or symptom's live, stored files, newest first. */
export const entryFilesQuery = (entryId: string): LocalQuery => ({
  sql: `SELECT * FROM recipient_document
        WHERE entry_id = ? AND deleted_at IS NULL AND state = 'ready'
        ORDER BY created_at DESC, id DESC`,
  params: [entryId],
});

export type SymptomFileCountRow = Filled<DeviceRow<typeof recipientDocuments, "entry_id">, "entry_id"> & {
  files: number;
};

/** The file types this build opens, as SQL literals. */
const MIMES_SQL = DOCUMENT_MIMES.map((mime) => `'${mime}'`).join(", ");

/**
 * How many files each live symptom in the group has (symptoms with none are
 * left out): the rows `entryFilesQuery` finds and `toDocument` keeps, so the
 * count is what the symptom's list shows.
 */
export const symptomFileCountsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT d.entry_id, COUNT(*) AS files FROM recipient_document d
        JOIN timeline_entry e ON e.id = d.entry_id AND e.group_id = d.group_id
        WHERE d.group_id = ? AND e.kind = 'symptom' AND e.deleted_at IS NULL
          AND d.deleted_at IS NULL AND d.state = 'ready' AND d.mime IN (${MIMES_SQL})
          AND d.name <> '' AND d.file_key <> '' AND d.wrapped_key <> '' AND d.file_bytes <> 0
        GROUP BY d.entry_id
        ORDER BY d.entry_id`,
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

/** A note's or event's files, live (another member's add or remove shows at once). */
export function useEntryFiles(entryId: string, initial: DocumentRow[] = NO_ROWS): LocalDocument[] {
  const query = entryFilesQuery(entryId);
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
 * Whether entry `entryId` may still reach the server from this device: changes
 * wait in the upload queue, or the one that creates the entry was set aside
 * ("Changes not saved", where Try again can send it). One statement, so a
 * change the uploader is moving from the queue to the list is seen in one of
 * them. A refused or dismissed create is never coming; with a later change set
 * aside, the server has the entry.
 */
export const entryOnItsWay = async (db: SyncDb, entryId: string): Promise<boolean> => {
  const row = await db.powersync.get<Computed<{ waits: number }>>(
    `SELECT EXISTS (SELECT 1 FROM ps_crud) OR EXISTS (
       SELECT 1 FROM unsaved_change
       WHERE table_name = 'timeline_entry' AND row_id = ? AND op = 'PUT' AND outcome = 'set_aside'
     ) AS waits`,
    [entryId],
  );
  return Boolean(row.waits);
};
