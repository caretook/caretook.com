import type { LocalDocument } from "./documents.sync";
import type { WaitingEntry } from "./uploadOutbox";

import { profilePages } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { rpc } from "../core/rpc";
import { errorText } from "../i18n/errorText";
import { textOf } from "../i18n/text";
import { discardWaiting, rewait } from "./uploadOutbox";

/** Bring back a removed document, online, as `forUser`. Throws what the call threw. */
export const restoreDocument = ({ id }: Pick<LocalDocument, "id">, forUser: string) =>
  rpc.documents.restore({ id }, { context: { forUser } });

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
        await restoreDocument({ id }, forUser);
        return { ok: true };
      } catch (e) {
        console.error(`Couldn't restore document ${id}`, e);
        return { ok: false, error: errorText(e) };
      }
    },
  });
}

/**
 * Remove a file waiting on this device to upload (a refused one, say), with
 * no confirm, and record the action whose Undo puts it back as it was.
 */
export async function removeWaiting(entry: Pick<WaitingEntry, "id" | "groupId" | "name">): Promise<void> {
  const { id, groupId, name } = entry;
  const removed = await discardWaiting(id);
  if (!removed) return;
  const t = textOf(profilePages);
  recordAction({
    groupId,
    label: t("undo.documentRemoved", { name }),
    toastData: { "data-waiting-removed": id },
    // False only once this user's files were wiped (signed out meanwhile).
    undo: async () => ((await rewait(removed)) ? { ok: true } : { ok: false, error: t("errors.wentWrong") }),
  });
}
