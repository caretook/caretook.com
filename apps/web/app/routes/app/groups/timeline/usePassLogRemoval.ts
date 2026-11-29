import type { LoggedDose } from "~/lib/medications/passLogs.sync";
import type { TimelineEntry } from "~/lib/core/rpc";

import { useCallback, useState } from "react";
import { isDoseDetails } from "@caretook/data/schema";
import { toast } from "~/components/ui";
import { removeDoses } from "~/lib/medications/medications.sync";
import { relogPassLog } from "~/lib/medications/passLogs.sync";
import { getSync } from "~/lib/sync";

/**
 * Deleting a whole round from the timeline's ⋯ menu: no confirm, its doses
 * soft-deleted at once (`removeDoses`, a local write), then a "Morning log
 * deleted" toast whose Undo logs them again as they were (`relogPassLog`).
 * `error` is the last refusal (no permission, a medication gone), shown by
 * the list.
 */
export function usePassLogRemoval(groupId: string) {
  const [error, setError] = useState<string | null>(null);
  const remove = useCallback(
    async (passLogId: string, passName: string | null, doses: readonly TimelineEntry[]) => {
      setError(null);
      // Kept before the delete: the server scrubs a deleted dose's words.
      const kept: LoggedDose[] = doses.flatMap((d) =>
        isDoseDetails(d.details)
          ? [{ occurredAt: d.occurredAt, timeZone: d.timeZone, details: d.details }]
          : [],
      );
      const db = getSync();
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
