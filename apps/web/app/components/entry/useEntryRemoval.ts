import type { TimelineEntry } from "~/lib/core/rpc";

import { entries } from "@caretook/data/i18n";
import { useCallback, useState } from "react";
import { recordAction } from "~/lib/app-shell/recentActions";
import { isEntryKind } from "~/lib/timeline/entryDisplay";
import { textOf } from "~/lib/i18n/text";
import { removeEntry, restoreEntry } from "~/lib/timeline/timeline.sync";
import { getSync } from "~/lib/sync";

/** "Note deleted", "Event deleted", "Symptom deleted": a deleted entry's Undo. */
export const entryDeletedLabel = (kind: string) =>
  textOf(entries)(`deleted.${isEntryKind(kind) ? kind : "other"}`);

/**
 * Deleting an entry, the same on every screen with an entry's Delete (the
 * timeline's ⋯, the entry page): no confirm. `remove` soft-deletes it at
 * once (a local write; live queries show it) and records the action
 * ("Note deleted") with Undo, which brings the same entry back as it was
 * (`restoreEntry`). It resolves true once deleted. `isRemoving` fades the
 * row while that runs; `error` is the last delete's refusal (no permission),
 * for the screen to show.
 */
export function useEntryRemoval() {
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const remove = useCallback(async (entry: Pick<TimelineEntry, "id" | "kind">) => {
    setError(null);
    setRemovingId(entry.id);
    const db = getSync();
    const res = await removeEntry(db, entry.id).finally(() => setRemovingId(null));
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    const kept = res.kept;
    if (kept)
      recordAction({
        groupId: kept.groupId,
        label: entryDeletedLabel(kept.kind),
        undo: () => restoreEntry(db, kept),
        toastData: { "data-entry-removed": kept.id },
      });
    return true;
  }, []);
  return { remove, isRemoving: (entryId: string) => removingId === entryId, error };
}
