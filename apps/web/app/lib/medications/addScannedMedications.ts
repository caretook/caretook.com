import type { MedicationContentInput } from "@caretook/data/schema";
import type { RecentAction } from "../app-shell/recentActions";
import type { SyncDb } from "../sync";
import type { MedicationsWriteResult } from "./medications.sync";

import { scan } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { textOf } from "../i18n/text";
import { createMedications, removeMedications } from "./medications.sync";

/**
 * Add a scanned list's medications (`createMedications`: all or none) and record the one action
 * ("9 medications added") with its Undo, which takes every one back with its "started" entry. `shown`: the
 * screen shows that Undo itself (Jot's line), so there is no toast.
 */
export async function addScannedMedications(
  db: SyncDb,
  groupId: string,
  inputs: readonly MedicationContentInput[],
  shown?: (action: RecentAction) => void,
): Promise<MedicationsWriteResult> {
  const result = await createMedications(db, groupId, inputs);
  if (!result.ok) return result;
  const { medications, entries } = result;
  const action = recordAction({
    groupId,
    quiet: !!shown,
    label: textOf(scan)("list.added", { count: medications.length }),
    toastData: { "data-medications-scanned": String(medications.length) },
    undo: () => removeMedications(db, groupId, { medications, entries }),
  });
  shown?.(action);
  return result;
}
