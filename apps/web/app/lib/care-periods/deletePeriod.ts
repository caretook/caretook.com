import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync";

import { carePeriods } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { textOf } from "../i18n/text";
import { removeCarePeriod, restoreCarePeriod } from "./carePeriods.sync";
import { periodTitle } from "./periodDisplay";

/**
 * Delete a care period at once (no confirm) and record the action
 * ("Deleted: Hospital · Cardiac unit"), whose Undo brings it back as it was:
 * its label, place and notes (`restoreCarePeriod`). A refusal (no permission)
 * is the result. A period already gone records nothing.
 */
export async function deletePeriod(db: SyncDb, periodId: string): Promise<ActionResult> {
  const result = await removeCarePeriod(db, periodId);
  if (!result.ok) return result;
  const { kept } = result;
  if (kept)
    recordAction({
      groupId: kept.groupId,
      label: textOf(carePeriods)("delete.done", { period: periodTitle(kept.period) }),
      undo: () => restoreCarePeriod(db, kept),
      toastData: { "data-period-removed": kept.id },
    });
  return { ok: true };
}
