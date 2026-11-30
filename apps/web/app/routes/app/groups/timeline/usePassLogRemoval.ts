import type { ActionResult } from "~/lib/core/api";
import type { LoggedDose } from "~/lib/medications/passLogs.sync";
import type { SyncDb } from "~/lib/sync";
import type { EntryRow } from "~/lib/timeline/timeline.sync";

import { useCallback, useState } from "react";
import { recordAction } from "~/lib/app-shell/recentActions";
import { isDoseEntry, removeDoses, toMedicationEntry } from "~/lib/medications/medications.sync";
import { passLogDosesQuery, restorePassLog } from "~/lib/medications/passLogs.sync";
import { typedNames } from "~/lib/timeline/entryMemberNames.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { getSync } from "~/lib/sync";

/**
 * Deleting a whole round, the same from the timeline's ⋯ menu and the pass
 * sheet: no confirm, every live dose of the round read from the local
 * database (`passLogDosesQuery`, so a tag or search filter hiding some of
 * them changes nothing) and soft-deleted at once (`removeDoses`, a local
 * write), then the action recorded ("Morning log deleted") with Undo, which
 * brings the same doses back as they were (`restorePassLog`). A refusal (no
 * permission) is the result. A round with no dose left records nothing.
 */
export async function deletePassLog(
  db: SyncDb,
  groupId: string,
  passLogId: string,
  passName: string | null,
): Promise<ActionResult> {
  const rows = await readRows<EntryRow>(db, passLogDosesQuery(groupId, passLogId));
  const doses = rows.flatMap((r) => {
    const entry = toMedicationEntry(r);
    return entry && isDoseEntry(entry) ? [entry] : [];
  });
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
  recordAction({
    groupId,
    label: `${passName?.trim() || "Medication"} log deleted`,
    undo: () => restorePassLog(db, kept),
    toastData: { "data-pass-log-removed": passLogId },
  });
  return result;
}

/** `deletePassLog` for the timeline's list; `error` is the last delete's refusal, for the list to show. */
export function usePassLogRemoval(groupId: string) {
  const [error, setError] = useState<string | null>(null);
  const remove = useCallback(
    async (passLogId: string, passName: string | null) => {
      setError(null);
      const result = await deletePassLog(getSync(), groupId, passLogId, passName);
      if (!result.ok) setError(result.error);
    },
    [groupId],
  );
  return { remove, error };
}
