import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync";
import type { LoggedDose } from "./passLogs.sync";

import { entries } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { textOf } from "../i18n/text";
import { getSync } from "../sync";
import { typedNames } from "../timeline/entryMemberNames.sync";
import { liveDoses, removeDoses } from "./medications.sync";
import { restorePassLog } from "./passLogs.sync";

/**
 * Delete these doses at once and record the action, whose Undo brings them
 * back as they were (`restorePassLog`): a pass log's delete, and the Undo of
 * an ended offer (`passUndo.ts`, which loads this on use). A refusal (no
 * permission) is the result. With no dose, nothing is recorded.
 */
export async function deleteDoses(
  db: SyncDb,
  doses: readonly Pick<LoggedDose, "id" | "details">[],
  action: Pick<Parameters<typeof recordAction>[0], "groupId" | "label" | "toastData">,
): Promise<ActionResult> {
  if (!doses.length) return { ok: true };
  const ids = doses.map((d) => d.id);
  // Kept before the delete: the delete scrubs a dose's words and the names on it.
  const names = await typedNames(db, ids);
  const kept: LoggedDose[] = doses.map((d) => ({
    id: d.id,
    details: d.details,
    names: names.filter((n) => n.entryId === d.id),
  }));
  const result = await removeDoses(db, ids);
  if (!result.ok) return result;
  recordAction({ ...action, undo: () => restorePassLog(db, kept) });
  return result;
}

/** `deleteDoses` for logged doses by id ("Dose deleted"); ones already gone are left alone. */
export async function removeRestorable(groupId: string, doseIds: readonly string[]) {
  const db = getSync();
  return deleteDoses(db, await liveDoses(db, doseIds), { groupId, label: textOf(entries)("deleted.dose") });
}
