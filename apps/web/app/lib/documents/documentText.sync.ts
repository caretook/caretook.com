import type { FileText } from "@caretook/data/domain";
import type { Computed } from "../sync/deviceRow";
import type { DeviceRow, recipientDocumentTexts } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import { useMemo } from "react";
import { useLiveQuery } from "../sync/index";

// The text read from a file, on this device: it arrives by itself, for who sees the file, and is read only
// through a file that is there and not removed.

type TextRow = DeviceRow<typeof recipientDocumentTexts, "text" | "pages" | "pages_read" | "cut">;

/** The text of the live, stored file `documentId`. */
export const documentTextQuery = (documentId: string): LocalQuery => ({
  sql: `SELECT x.text, x.pages, x.pages_read, x.cut FROM recipient_document_text x
        JOIN recipient_document d ON d.id = x.id
        WHERE x.id = ? AND d.deleted_at IS NULL AND d.state = 'ready' LIMIT 1`,
  params: [documentId],
});

export type FileTextRow = Computed<{ entry_id: string; text: string | null }>;

/** The texts of the live, stored files on these entries (null: on every entry), oldest file first. */
export const fileTextsQuery = (entryIds: readonly string[] | null): LocalQuery => ({
  sql: `SELECT d.entry_id, x.text FROM recipient_document_text x
        JOIN recipient_document d ON d.id = x.id
        WHERE d.deleted_at IS NULL AND d.state = 'ready'
          AND ${entryIds ? "d.entry_id IN (SELECT value FROM json_each(?))" : "d.entry_id IS NOT NULL"}
        ORDER BY d.created_at, d.id`,
  params: entryIds ? [JSON.stringify(entryIds)] : [],
});

const NO_ROWS: TextRow[] = [];
const NO_TEXTS: FileTextRow[] = [];

/** The text read from the file, live; null when there is none here. */
export function useDocumentText(documentId: string): FileText | null {
  const query = documentTextQuery(documentId);
  const [row] = useLiveQuery<TextRow>(query.sql, query.params, NO_ROWS);
  return useMemo(
    () =>
      row?.text
        ? { text: row.text, pages: row.pages, pagesRead: row.pages_read, cut: Boolean(row.cut) }
        : null,
    [row],
  );
}

/** The texts read from an entry's files as one, live. */
export function useEntryFileText(entryId: string): string {
  const query = fileTextsQuery([entryId]);
  const rows = useLiveQuery<FileTextRow>(query.sql, query.params, NO_TEXTS);
  return useMemo(() => rows.map((row) => row.text ?? "").join("\n"), [rows]);
}
