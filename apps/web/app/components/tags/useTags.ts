import type { TagTarget } from "@caretook/data/schema";
import type { GroupTagRow, TagRow, TagUseRow } from "~/lib/tags/tags.sync";

import { useMemo } from "react";
import { useLiveQuery } from "~/lib/sync";
import {
  groupRecordTagsQuery,
  groupTagUsesQuery,
  recordTagsQuery,
  sharedRecordTagsQuery,
  tagsQuery,
} from "~/lib/tags/tags.sync";

const NO_TAGS: TagRow[] = [];
/** `useRecordTagsOnce`'s marker for "not answered yet" (`useLiveQuery` returns `initial` until then). */
const NOT_YET: TagRow[] = [];
const NO_LINKS: GroupTagRow[] = [];
const NO_USES: TagUseRow[] = [];

/** The group's tags, A to Z, live; `initial` is a loader's first rows. */
export function useGroupTags(groupId: string, initial: TagRow[] = NO_TAGS) {
  const q = tagsQuery(groupId);
  return useLiveQuery<TagRow>(q.sql, q.params, initial);
}

/** One live record's tags, A to Z, live (none once it's deleted). */
export function useRecordTags(target: TagTarget, recordId: string) {
  const q = recordTagsQuery(target, recordId);
  return useLiveQuery<TagRow>(q.sql, q.params, NO_TAGS);
}

/**
 * The tags all of `recordIds` carry (one record's, or a round's doses'
 * shared ones), but null until its query has first answered, for a screen
 * that must not show "none" for records whose tags just haven't loaded yet
 * (the picker's toggles: an unticked box for a tag that's on would tag it
 * again on a tap, a no-op, rather than untag it).
 */
export function useLoadedRecordTags(target: TagTarget, recordIds: readonly string[]): TagRow[] | null {
  const q = sharedRecordTagsQuery(target, recordIds);
  const rows = useLiveQuery<TagRow>(q.sql, q.params, NOT_YET);
  return rows === NOT_YET ? null : rows;
}

/**
 * Every live record's tags of one type in the group, by record id, live: one
 * query for a whole list, never one per row. `initial`: a loader's rows.
 */
export function useGroupRecordTags(groupId: string, target: TagTarget, initial: GroupTagRow[] = NO_LINKS) {
  const q = groupRecordTagsQuery(groupId, target);
  const rows = useLiveQuery<GroupTagRow>(q.sql, q.params, initial);
  return useMemo(() => {
    const byRecord = new Map<string, GroupTagRow[]>();
    for (const row of rows) {
      const list = byRecord.get(row.record_id);
      if (list) list.push(row);
      else byRecord.set(row.record_id, [row]);
    }
    return byRecord;
  }, [rows]);
}

/**
 * How many live records carry each group tag, by tag id, live (a tag on none
 * is missing: 0). One query for the whole list. `initial`: a loader's rows.
 */
export function useGroupTagUses(groupId: string, initial: TagUseRow[] = NO_USES) {
  const q = groupTagUsesQuery(groupId);
  const rows = useLiveQuery<TagUseRow>(q.sql, q.params, initial);
  return useMemo(() => new Map(rows.map((r) => [r.tag_id, Number(r.uses)])), [rows]);
}
