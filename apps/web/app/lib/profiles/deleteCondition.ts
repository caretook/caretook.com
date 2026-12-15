import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync";

import { setup } from "@caretook/data/i18n";
import { textOf } from "../i18n/text";
import { recordAction } from "../app-shell/recentActions";
import { removeCondition, restoreCondition } from "./conditions.sync";

/**
 * Delete a condition (`removeCondition`, a local write, after its confirm)
 * and record the action ("Deleted: Asthma") with Undo, which brings it back
 * as it was, with its history's wording (`restoreCondition`). A refusal (no
 * permission) is the result. A condition already gone records nothing.
 */
export async function deleteCondition(db: SyncDb, conditionId: string): Promise<ActionResult> {
  const result = await removeCondition(db, conditionId);
  if (!result.ok) return result;
  const { kept } = result;
  if (kept)
    recordAction({
      groupId: kept.groupId,
      label: textOf(setup)("conditions.undo.deleted", { name: kept.name }),
      toastData: { "data-condition-removed": kept.id },
      undo: () => restoreCondition(db, kept),
    });
  return { ok: true };
}
