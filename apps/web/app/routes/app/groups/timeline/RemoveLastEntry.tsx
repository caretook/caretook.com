import type { LastEntryRow } from "~/lib/timeline/easyEntries.sync";

import { timelineToday } from "@caretook/data/i18n";
import { Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useEntryRemoval } from "~/components/entry";
import { Button, ICON_LG, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { lastOwnEntryQuery } from "~/lib/timeline/easyEntries.sync";
import { isEntryKind } from "~/lib/timeline/entryDisplay";
import { removableEntry } from "./removeLast";

// One array for every render: `useLiveQuery` treats a new `initial` as new loader data.
const NO_ROWS: LastEntryRow[] = [];

/** How long after a tap another does nothing, so a double tap takes one entry. */
const PAUSE_MS = 1000;

/**
 * Easy mode's "Remove my last entry" (loggers): the latest entry you added
 * in the last 30 minutes, deleted at once with the toast's Undo, as a row's
 * ⋯ Delete is (`useEntryRemoval`). Then the one before it, while it's in the
 * window too. No button shows when there's none.
 * A tap starts a pause (`PAUSE_MS`, or the write if that's longer) in which another does nothing; a
 * refusal ends it. A held Enter's repeats never click, so one hold takes one entry too. The button is
 * `aria-disabled` during the pause, to keep its focus.
 */
export function RemoveLastEntry({ groupId, userId, now }: { groupId: string; userId: string; now: Date }) {
  const t = useText(timelineToday);
  const query = useMemo(() => lastOwnEntryQuery(groupId, userId), [groupId, userId]);
  const [latest] = useLiveQuery<LastEntryRow>(query.sql, query.params, NO_ROWS);
  const entry = removableEntry(latest, now);
  const { remove, error } = useEntryRemoval();
  const id = entry?.id;
  const kind = entry?.kind ?? null;
  // The ref holds from the tap itself; the state only draws it.
  const held = useRef(false);
  const timer = useRef(0);
  const [isPaused, setIsPaused] = useState(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  const pause = (on: boolean) => setIsPaused((held.current = on));
  const removeOnce = async (last: Parameters<typeof remove>[0]) => {
    if (held.current) return;
    pause(true);
    const over = new Promise((resolve) => (timer.current = window.setTimeout(resolve, PAUSE_MS)));
    try {
      if (await remove(last)) await over;
    } finally {
      clearTimeout(timer.current);
      pause(false);
    }
  };

  return (
    <div className="space-y-1" data-remove-last="">
      {id && isEntryKind(kind) && (
        <Button
          variant="outlined"
          className="min-h-11 text-base"
          aria-disabled={isPaused || undefined}
          onKeyDown={(e) => {
            if (e.repeat && e.key === "Enter") e.preventDefault();
          }}
          onClick={() => void removeOnce({ id, kind })}
        >
          <Undo2 aria-hidden="true" className={ICON_LG} />
          {t("removeLast")}
        </Button>
      )}
      <Message tone="error">{error}</Message>
    </div>
  );
}
