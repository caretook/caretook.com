import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync";

import { providers as providersText } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { textOf } from "../i18n/text";
import { removeProvider, restoreProvider } from "./providers.sync";

/** The contacts deleted here since the app was opened: their own pages may still stand behind the list. */
const deletedHere = new Set<string>();

/** Whether this device deleted the contact since the app was opened. */
export const isDeletedHere = (id: string) => deletedHere.has(id);

/**
 * Delete a provider at once and record the action ("Deleted: Dr. Brooks"),
 * whose Undo brings it back as it was, with its notes (`restoreProvider`).
 * A refusal (no permission, a practice providers still name) is the result,
 * and nothing is recorded; neither is a provider already gone.
 */
export async function deleteProvider(db: SyncDb, id: string): Promise<ActionResult> {
  const result = await removeProvider(db, id);
  if (!result.ok) return result;
  deletedHere.add(id);
  const { kept } = result;
  if (kept)
    recordAction({
      groupId: kept.groupId,
      label: textOf(providersText)("sheets.deleted", { name: kept.name }),
      toastData: { "data-provider-deleted": kept.id },
      undo: () => restoreProvider(db, kept),
    });
  return { ok: true };
}
