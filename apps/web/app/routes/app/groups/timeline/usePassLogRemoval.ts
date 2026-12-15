import type { ActionResult } from "~/lib/core/api";
import type { SyncDb } from "~/lib/sync";
import type { EntryRow } from "~/lib/timeline/timeline.sync";

import { timeline } from "@caretook/data/i18n";
import { useCallback, useState } from "react";
import { activeWords } from "~/lib/i18n/useWords";
import { deleteDoses } from "~/lib/medications/deleteDoses";
import { isDoseEntry, toMedicationEntry } from "~/lib/medications/medications.sync";
import { passLogDosesQuery } from "~/lib/medications/passLogs.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { getSync } from "~/lib/sync";

/**
 * Deleting a whole round, the same from the timeline's ⋯ menu and the pass
 * sheet: no confirm, every live dose of the round read from the local
 * database (`passLogDosesQuery`, so a tag or search filter hiding some of
 * them changes nothing) and soft-deleted at once (`removeDoses`, a local
 * write), then the action recorded ("Morning log deleted") with Undo, which
 * brings the same doses back as they were (`restorePassLog`). A refusal (no
 * permission) is the result. A round with no dose left records nothing. The
 * label is in the language in use when it is made (`words`).
 */
export async function deletePassLog(
  db: SyncDb,
  groupId: string,
  passLogId: string,
  passName: string | null,
  words = activeWords(),
): Promise<ActionResult> {
  const t = words.of(timeline);
  const name = passName?.trim();
  const rows = await readRows<EntryRow>(db, passLogDosesQuery(groupId, passLogId));
  const doses = rows.flatMap((r) => {
    const entry = toMedicationEntry(r);
    return entry && isDoseEntry(entry) ? [entry] : [];
  });
  return deleteDoses(db, doses, {
    groupId,
    label: name ? t("pass.deleted", { name }) : t("pass.deletedUnnamed"),
    toastData: { "data-pass-log-removed": passLogId },
  });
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
