import type { FileText } from "@caretook/data/domain";
import type { Computed } from "../sync/deviceRow";
import type { DeviceRow, recipientDocumentTexts } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import { GROUP_TEXT_LIMIT, isTextFull } from "@caretook/data/domain";
import { useMemo } from "react";
import { useLiveQuery } from "../sync/index";
import { useLiveRows } from "../sync/useLiveRows";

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

/** The texts search reads, as the server adds them up (`groupTextLength`): of live, stored files on a live entry. */
const SEARCHED = `FROM recipient_document_text x
        JOIN recipient_document d ON d.id = x.id
        JOIN timeline_entry e ON e.id = d.entry_id
        WHERE x.group_id = ? AND d.deleted_at IS NULL AND d.state = 'ready' AND e.deleted_at IS NULL`;

/** How many characters of its files' texts the group has here. */
export const groupTextQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT coalesce(sum(length(x.text)), 0) AS length ${SEARCHED}`,
  params: [groupId],
});

/** How many files `mostWordsQuery` lists. */
export const MOST_WORDS = 20;

export type WordyFile = Computed<{ id: string; name: string | null; entry_id: string; length: number }>;

/** The group's files with the longest texts, the longest first. */
export const mostWordsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT d.id, d.name, d.entry_id, length(x.text) AS length ${SEARCHED}
        ORDER BY length(x.text) DESC, d.name, d.id LIMIT ${MOST_WORDS}`,
  params: [groupId],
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
const NO_LENGTH: Computed<{ length: number }>[] = [];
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

/**
 * How full the group's search is, live: `share` of the most words it keeps (over 1 when the last file went past it),
 * and whether it takes no more. By the texts on this device: all of them for an owner or admin; another member adds
 * up those they see, so near the limit theirs may say there is room where the server says there is none. `known`: once
 * the device has answered.
 */
export function useSearchFull(groupId: string) {
  const query = groupTextQuery(groupId);
  const { rows, fresh } = useLiveRows(query.sql, query.params, NO_LENGTH);
  const length = rows[0]?.length ?? 0;
  return { full: isTextFull(length), share: length / GROUP_TEXT_LIMIT, known: fresh };
}

/** Whether the stored file `documentId` has a text here; null until the device has answered. */
export function useHasText(documentId: string): boolean | null {
  const { rows, fresh } = useLiveRows(
    "SELECT length(text) AS length FROM recipient_document_text WHERE id = ?",
    [documentId],
    NO_LENGTH,
  );
  return fresh ? !!rows[0]?.length : null;
}
