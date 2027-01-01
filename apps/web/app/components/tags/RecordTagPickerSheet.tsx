import type { TagTarget } from "@caretook/data/schema";
import type { ActionResult } from "~/lib/core/api";
import type { TagPicks } from "./TagPickerSheet";

import { useGroup } from "~/lib/app-shell/group";
import { getSync } from "~/lib/sync";
import { createTag, tagRecord, untagRecord } from "~/lib/tags/tags.sync";
import { TagPickerSheet } from "./TagPickerSheet";
import { useLoadedRecordTags } from "./useTags";

/**
 * What the picker tags: one record, or several of one target together (a
 * round's doses), and their name for the sheet's title.
 */
export type TagPickerTarget = { target: TagTarget; recordIds: readonly string[]; label: string };

/**
 * The picker's toggles over stored records: each tags or untags every one of
 * them at once (a local write, offline too), on for the tags they all carry; a
 * new name joins the group's list and goes on them in the same step. Who may
 * is the caller's (`canTagRecord`); the writes check it again.
 */
export function useRecordPicks(target: TagTarget, recordIds: readonly string[]): TagPicks {
  const group = useGroup();
  const linked = useLoadedRecordTags(target, recordIds);

  // One write per record, in turn; the first refusal stops and shows.
  const each = async (write: (recordId: string) => Promise<ActionResult>): Promise<ActionResult> => {
    for (const recordId of recordIds) {
      const res = await write(recordId);
      if (!res.ok) return res;
    }
    return { ok: true };
  };
  return {
    on: linked && new Set(linked.map((tag) => tag.id)),
    toggle: (tagId, checked) =>
      each((recordId) => (checked ? tagRecord : untagRecord)(getSync(), tagId, target, recordId)),
    add: async (name) => {
      const db = getSync();
      const made = await createTag(db, group.id, name);
      return made.ok ? each((recordId) => tagRecord(db, made.id, target, recordId)) : made;
    },
  };
}

/** The picker on stored records (`useRecordPicks`). */
export function RecordTagPickerSheet({
  target,
  recordIds,
  label,
  onClose,
}: TagPickerTarget & { onClose: () => void }) {
  const picks = useRecordPicks(target, recordIds);
  return <TagPickerSheet label={label} picks={picks} onClose={onClose} />;
}
