import type { LastEntryRow } from "~/lib/timeline/easyEntries.sync";

import { Undo2 } from "lucide-react";
import { useMemo } from "react";
import { useEntryRemoval } from "~/components/entry";
import { Button, ICON_LG, Message } from "~/components/ui";
import { useLiveQuery } from "~/lib/sync";
import { lastOwnEntryQuery } from "~/lib/timeline/easyEntries.sync";
import { isEntryKind } from "~/lib/timeline/entryDisplay";
import { removableEntry } from "./removeLast";

// One array for every render: `useLiveQuery` treats a new `initial` as new loader data.
const NO_ROWS: LastEntryRow[] = [];

/**
 * Easy mode's "Remove my last entry" (loggers): the latest entry you added
 * in the last 30 minutes, deleted at once with the toast's Undo, as a row's
 * ⋯ Delete is (`useEntryRemoval`). Then the one before it, while it's in the
 * window too. No button shows when there's none.
 */
export function RemoveLastEntry({ groupId, userId, now }: { groupId: string; userId: string; now: Date }) {
  const query = useMemo(() => lastOwnEntryQuery(groupId, userId), [groupId, userId]);
  const [latest] = useLiveQuery<LastEntryRow>(query.sql, query.params, NO_ROWS);
  const entry = removableEntry(latest, now);
  const { remove, isRemoving, error } = useEntryRemoval();
  const id = entry?.id;
  const kind = entry?.kind ?? null;

  return (
    <div className="space-y-1" data-remove-last="">
      {id && isEntryKind(kind) && (
        <Button
          variant="ghost"
          className="text-base"
          disabled={isRemoving(id)}
          onClick={() => void remove({ id, kind })}
        >
          <Undo2 aria-hidden="true" className={ICON_LG} />
          Remove my last entry
        </Button>
      )}
      <Message tone="error">{error}</Message>
    </div>
  );
}
