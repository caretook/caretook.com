import type { TagTarget } from "@caretook/data/schema";
import type { GroupContext } from "~/lib/app-shell/group";

import { canTagRecord } from "@caretook/data/schema";

/** A record the tag controls act on, and who created it (`canTagRecord`: an Easy helper tags their own entries). */
export type ManagedRecord = { id: string; createdBy: string | null | undefined };

/**
 * What a tag control acts on, one record (its id and creator) or several
 * together (a round's doses), as a list; and whether this person may tag
 * them: `canTagRecord` on every one, never on none.
 */
export function taggable(
  group: Pick<GroupContext, "role" | "userId">,
  target: TagTarget,
  which: string | readonly ManagedRecord[],
  createdBy?: string | null,
): { records: readonly ManagedRecord[]; allowed: boolean } {
  const records = typeof which === "string" ? [{ id: which, createdBy }] : which;
  const allowed =
    records.length > 0 &&
    records.every((r) => canTagRecord(group.role, { target, createdBy: r.createdBy }, group.userId));
  return { records, allowed };
}
