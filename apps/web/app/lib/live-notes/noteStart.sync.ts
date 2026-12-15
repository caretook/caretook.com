import type { SyncDb } from "../sync/index";
import type { DeviceRow, noteDocuments, noteUpdates } from "../sync/schema";

import { readRows } from "../timeline/timeline.sync";

// What a page's loader reads before its note editor opens. Kept apart from
// notes.sync.ts, and free of Yjs, so a device module the /app shell loads
// (carePeriods.sync.ts) can read it without pulling Yjs into the shell's
// chunks: Yjs loads with the editor (the bundle budget's `forbidden`).

export type NoteDocParts = { snapshot: string | null; updates: { id: string; data: string | null }[] };

/**
 * What a page's loader reads to open a document's editor: whether the
 * document is on the device (in this group), and its snapshot and pending
 * updates for `createNoteDoc`. Updates are read only when the document is.
 */
export const readNoteStart = async (
  db: SyncDb,
  documentId: string,
  groupId: string,
): Promise<{ hasDocument: boolean; initial: NoteDocParts }> => {
  const [doc] = await readRows<DeviceRow<typeof noteDocuments, "id" | "snapshot">>(db, {
    sql: "SELECT id, snapshot FROM note_document WHERE id = ? AND group_id = ?",
    params: [documentId, groupId],
  });
  const updates = doc
    ? await readRows<DeviceRow<typeof noteUpdates, "id" | "data">>(db, {
        sql: "SELECT id, data FROM note_update WHERE document_id = ?",
        params: [documentId],
      })
    : [];
  return { hasDocument: !!doc, initial: { snapshot: doc?.snapshot ?? null, updates } };
};
