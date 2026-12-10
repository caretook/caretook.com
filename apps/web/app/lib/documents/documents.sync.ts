import type { DocumentMime, StoredDocumentKind } from "@caretook/data/domain";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, recipientDocuments } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import { DOCUMENT_KINDS, DOCUMENT_MIMES, STORED_DOCUMENT_KINDS } from "@caretook/data/domain";
import { useMemo } from "react";
import { useLiveQuery } from "../sync/index";
import { fromLocalTimestamp } from "../timeline/timeline.sync";

// The recipient's documents on this device: the rows the streams bring (a
// directive, "other" and the files on notes and events for every member, an
// ID or insurance card for writers only), read for the profile's Documents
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
  /** ISO 8601. */
  createdAt: string;
  createdBy: string;
};

const isKind = (value: string | null): value is StoredDocumentKind =>
  STORED_DOCUMENT_KINDS.some((kind) => kind === value);
const isMime = (value: string | null): value is DocumentMime => DOCUMENT_MIMES.some((mime) => mime === value);

/**
 * A local row as a document, or null for a half-synced or deleted one, or one
 * this build can't open (a file type it doesn't know). A kind from a newer
 * build shows as Other.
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

/** A note's or event's live, stored files, newest first. */
export const entryFilesQuery = (entryId: string): LocalQuery => ({
  sql: `SELECT * FROM recipient_document
        WHERE entry_id = ? AND deleted_at IS NULL AND state = 'ready'
        ORDER BY created_at DESC, id DESC`,
  params: [entryId],
});

/** One live, stored document by id. */
export const documentByIdQuery = (id: string): LocalQuery => ({
  sql: `SELECT * FROM recipient_document
        WHERE id = ? AND deleted_at IS NULL AND state = 'ready'`,
  params: [id],
});

const NO_ROWS: DocumentRow[] = [];

/** One document by id, live: null while it hasn't reached the device, or once removed. */
export function useDocument(id: string): LocalDocument | null {
  const query = documentByIdQuery(id);
  const rows = useLiveQuery<DocumentRow>(query.sql, query.params, NO_ROWS);
  return useMemo(() => toDocuments(rows)[0] ?? null, [rows]);
}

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
