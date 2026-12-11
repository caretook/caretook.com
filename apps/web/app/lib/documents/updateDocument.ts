import type { FileAudience } from "@caretook/data/domain";
import type { LocalDocument } from "./documents.sync";

import { recordEdit, editUndoGuard } from "../app-shell/editUndo";
import { rpc } from "../core/rpc";

/** What `documents.update` changes: a new name, a reason (marking a picture disturbing), or null (clearing the mark), or an audience. */
export type DocumentChange = { name?: string; disturbingReason?: string | null; audience?: FileAudience };

/**
 * Rename a document, set or clear its disturbing mark or change its audience, online, as
 * `forUser`, then record Undo (the old values back, through the same call;
 * changes while its toast is up join one action). Throws what the call threw
 * (no connection, a refusal); callers turn it into text with
 * `failedProfileSave`. Nothing is recorded once someone else holds the device.
 * The row shows the change when it syncs down.
 */
export async function updateDocument(
  document: Pick<LocalDocument, "id" | "groupId" | "name" | "disturbingReason" | "audience">,
  change: DocumentChange,
  forUser: string,
): Promise<void> {
  const { id, groupId } = document;
  const context = { context: { forUser } };
  const undoable = editUndoGuard(forUser);
  const saved = await rpc.documents.update({ id, ...change }, context);
  if (!undoable()) return;
  recordEdit<DocumentChange>({
    groupId,
    name: saved.name ?? change.name ?? document.name,
    key: `document:${id}`,
    before: {
      name: document.name,
      disturbingReason: document.disturbingReason,
      // The audience goes back only when this change moved it, so a rename's Undo never resends it.
      ...(change.audience === undefined ? {} : { audience: document.audience }),
    },
    after: change,
    write: async (prior) => {
      try {
        await rpc.documents.update({ id, ...prior }, context);
        return { ok: true };
      } catch (e) {
        console.error(`Couldn't undo the change to document ${id}`, e);
        return { ok: false };
      }
    },
  });
}
