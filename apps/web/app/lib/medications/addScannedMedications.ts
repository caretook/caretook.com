import type { MedicationContentInput } from "@caretook/data/schema";
import type { SyncDb } from "../sync";
import type { MedicationsWriteResult } from "./medications.sync";

import { scan } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { textOf } from "../i18n/text";
import { createMedications, removeMedications } from "./medications.sync";

/**
 * Add a scanned list's medications (`createMedications`: all or none) and record the one action
 * ("9 medications added") with its Undo, which takes every one back with its "started" entry.
 */
export async function addScannedMedications(
  db: SyncDb,
  groupId: string,
  inputs: readonly MedicationContentInput[],
): Promise<MedicationsWriteResult> {
  const result = await createMedications(db, groupId, inputs);
  if (!result.ok) return result;
  const { medications, entries } = result;
  recordAction({
    groupId,
    label: textOf(scan)("list.added", { count: medications.length }),
    toastData: { "data-medications-scanned": String(medications.length) },
    undo: () => removeMedications(db, groupId, { medications, entries }),
  });
  return result;
}
