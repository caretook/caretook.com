import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync";

import { medicationPages } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { textOf } from "../i18n/text";
import { removeMedication, restoreMedication } from "./medications.sync";

/**
 * Delete a medication (`removeMedication`, a local write, after its confirm)
 * and record the action ("Deleted: Metformin 500 mg") with Undo, which
 * brings it back as it was, with its notes and its history's wording
 * (`restoreMedication`). A refusal (no permission) is the result. A
 * medication already gone records nothing.
 */
export async function deleteMedication(db: SyncDb, medicationId: string): Promise<ActionResult> {
  const result = await removeMedication(db, medicationId);
  if (!result.ok) return result;
  const { kept } = result;
  if (kept)
    recordAction({
      groupId: kept.groupId,
      label: textOf(medicationPages)("deleted", { name: kept.name }),
      toastData: { "data-medication-deleted": kept.id },
      undo: () => restoreMedication(db, kept),
    });
  return { ok: true };
}
