import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync";

import { medicationPages } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { textOf } from "../i18n/text";
import { removePass, restorePass } from "./medicationPasses.sync";

/**
 * Delete a Med time at once (`removePass`, a local write: its medications
 * keep its time or timing) and record the action ("Deleted: Morning") with
 * Undo, which brings it back and puts its medications on it again, each
 * unless edited since (`restorePass`). A refusal (no permission) is the
 * result. A Med time already gone records nothing.
 */
export async function deletePass(db: SyncDb, passId: string): Promise<ActionResult> {
  const result = await removePass(db, passId);
  if (!result.ok) return result;
  const { removed } = result;
  if (removed)
    recordAction({
      groupId: removed.pass.groupId,
      label: textOf(medicationPages)("deleted", { name: removed.pass.name }),
      toastData: { "data-pass-deleted": removed.pass.id },
      undo: () => restorePass(db, removed.pass, removed.rewrites),
    });
  return { ok: true };
}
