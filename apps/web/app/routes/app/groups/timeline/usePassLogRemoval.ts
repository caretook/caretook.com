import type { EntryRow } from "~/lib/timeline/timeline.sync";
import type { LoggedDose } from "~/lib/medications/passLogs.sync";

import { useCallback, useState } from "react";
import { toast } from "~/components/ui";
import { isDoseEntry, removeDoses, toMedicationEntry } from "~/lib/medications/medications.sync";
import { passLogDosesQuery, relogPassLog } from "~/lib/medications/passLogs.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { getSync } from "~/lib/sync";

/**
 * Deleting a whole round from the timeline's ⋯ menu: no confirm, every live
 * dose of the round read from the local database (`passLogDosesQuery`, as
 * the pass sheet reads them, so a tag or search filter hiding some of them
 * changes nothing) and soft-deleted at once (`removeDoses`, a local write),
 * then a "Morning log deleted" toast whose Undo logs them again as they were
 * (`relogPassLog`). `error` is the last refusal (no permission, a medication
 * gone), shown by the list.
 */
export function usePassLogRemoval(groupId: string) {
  const [error, setError] = useState<string | null>(null);
  const remove = useCallback(
    async (passLogId: string, passName: string | null) => {
      setError(null);
      const db = getSync();
      const rows = await readRows<EntryRow>(db, passLogDosesQuery(groupId, passLogId));
      const doses = rows.flatMap((r) => {
        const entry = toMedicationEntry(r);
        return entry && isDoseEntry(entry) ? [entry] : [];
      });
      // Kept before the delete: the server scrubs a deleted dose's words.
      const kept: LoggedDose[] = doses.map((d) => ({
        occurredAt: d.occurredAt,
        timeZone: d.timeZone,
        details: d.details,
      }));
      const result = await removeDoses(
        db,
        doses.map((d) => d.id),
      );
      if (!result.ok) return setError(result.error);
      toast({
        message: `${passName?.trim() || "Medication"} log deleted`,
        undo: () =>
          void relogPassLog(db, groupId, kept).then((back) => setError(back.ok ? null : back.error)),
        data: { "data-pass-log-removed": passLogId },
      });
    },
    [groupId],
  );
  return { remove, error };
}
