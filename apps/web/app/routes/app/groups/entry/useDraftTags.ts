import type { HeldTag } from "~/lib/tags/heldTags";

import { useCallback, useRef, useState } from "react";
import { toast } from "~/components/ui";
import { getSync } from "~/lib/sync";
import { putHeldTags } from "~/lib/tags/saveHeldTags";
import { untagRecord } from "~/lib/tags/tags.sync";

const NONE: readonly HeldTag[] = [];

/** A draft's tags: held on the page, and written only once its entry is (`put`). */
export type DraftTags = {
  /** What's held; it stays after the save, for the page to show until the stored tags are read. */
  held: readonly HeldTag[];
  /** Holds these instead; once the entry is stored, they're written to it. */
  hold: (tags: readonly HeldTag[]) => void;
};

/**
 * A draft entry's tags. Holding one saves nothing: they go on with the
 * draft's first save, which calls `put` once its entry is stored, and a draft
 * that's left leaves nothing, not even a new tag's name. What changes while
 * they're being written is written after it.
 */
export function useDraftTags(entryId: string, groupId: string): DraftTags & { put: () => Promise<void> } {
  const [held, setHeld] = useState(NONE);
  const wanted = useRef(NONE);
  const written = useRef(NONE);
  /** The tags this page's writes have put on. */
  const on = useRef<readonly string[]>([]);
  const stored = useRef(false);
  const putting = useRef<Promise<void> | null>(null);

  const put = useCallback(() => {
    stored.current = true;
    const write = async () => {
      const db = getSync();
      while (wanted.current !== written.current) {
        const tags = wanted.current;
        written.current = tags;
        const { tagIds } = await putHeldTags(db, groupId, "entry", [entryId], tags);
        // None on where some were held is a write that failed (it has said so): those on already stay.
        if (tags.length && !tagIds.length) continue;
        for (const id of on.current.filter((one) => !tagIds.includes(one))) {
          const res = await untagRecord(db, id, "entry", entryId).catch((error: unknown) => {
            console.error("Held tags: couldn't take a tag off the new entry", error);
            return null;
          });
          if (res && !res.ok) toast({ message: res.error });
        }
        on.current = tagIds;
      }
      // None went on: there are no stored ones to wait for.
      if (!on.current.length) setHeld(NONE);
    };
    putting.current ??= write().finally(() => {
      putting.current = null;
    });
    return putting.current;
  }, [entryId, groupId]);

  const hold = (tags: readonly HeldTag[]) => {
    wanted.current = tags;
    setHeld(tags);
    if (stored.current) void put();
  };
  return { held, hold, put };
}
