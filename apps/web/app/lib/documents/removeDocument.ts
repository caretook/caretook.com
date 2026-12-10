import type { LocalDocument } from "./documents.sync";

import { profilePages } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { rpc } from "../core/rpc";
import { errorText } from "../i18n/errorText";
import { textOf } from "../i18n/text";

/**
 * Remove a document at once (no confirm), online, as `forUser`, and record
 * the action ("Removed: DNR 2026") whose Undo restores it on the server. The
 * band drops it when the removal syncs down, and shows it again when the
 * restore does. Throws what the call threw (no connection, a refusal).
 */
export async function removeDocument(
  document: Pick<LocalDocument, "id" | "groupId" | "name">,
  forUser: string,
): Promise<void> {
  const { id, groupId, name } = document;
  const context = { context: { forUser } };
  await rpc.documents.remove({ id }, context);
  recordAction({
    groupId,
    label: textOf(profilePages)("undo.documentRemoved", { name }),
    toastData: { "data-document-removed": id },
    undo: async () => {
      try {
        await rpc.documents.restore({ id }, context);
        return { ok: true };
      } catch (e) {
        console.error(`Couldn't restore document ${id}`, e);
        return { ok: false, error: errorText(e) };
      }
    },
  });
}
