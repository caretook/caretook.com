import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync";

import { profilePages } from "@caretook/data/i18n";
import { textOf } from "../i18n/text";
import { recordAction } from "../app-shell/recentActions";
import { removeAllergy, restoreAllergy } from "./allergies.sync";

/**
 * Delete an allergy at once (`removeAllergy`, a local write) and record the
 * action ("Deleted: Penicillin") with Undo, which brings it back as it was
 * (`restoreAllergy`). A refusal (no permission) is the result. An allergy
 * already gone records nothing.
 */
export async function deleteAllergy(db: SyncDb, allergyId: string): Promise<ActionResult> {
  const result = await removeAllergy(db, allergyId);
  if (!result.ok) return result;
  const { kept } = result;
  if (kept)
    recordAction({
      groupId: kept.groupId,
      label: textOf(profilePages)("undo.allergyDeleted", { substance: kept.substance }),
      toastData: { "data-allergy-removed": kept.id },
      undo: () => restoreAllergy(db, kept),
    });
  return { ok: true };
}
