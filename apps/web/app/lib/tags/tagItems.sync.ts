import type { TagTarget } from "@caretook/data/schema";
import type { Filled } from "../sync/deviceRow";
import type { DeviceRow, recordTags } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";
import type { TagRow } from "./tags.sync";

import { TAG_TARGET_COLUMNS, TAG_TARGETS } from "@caretook/data/schema";
import { TAGGED_SOURCES } from "../search/search.sync";

// What each of a group's tags is on: every link to a live record, read in
// one query for the whole group (never one per tag or record), then grouped
// under the tags by a pure function. The rows' order is search's tagged
// listing's (`taggedItemsQuery`): by kind, entries newest first, the rest A to Z.

/** How many items each tag shows before "See all". */
export const TAG_TAB_ITEMS = 5;

/** A link to a live record: its tag, the record and its kind, and what its list sorts by. */
export type TagItemRow = Filled<DeviceRow<typeof recordTags, "tag_id">, "tag_id"> & {
  id: string;
  type: TagTarget;
  occurred_at: string | null;
  sort_name: string | null;
};

/** Every `record_tag` link of the group on a live record of any taggable kind, in search's tagged order. */
export const tagItemsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT tag_id, id, type, occurred_at, sort_name FROM (${TAG_TARGETS.map((t) => {
    const source = TAGGED_SOURCES[t];
    return `SELECT l.tag_id, r.id, '${t}' AS type, ${source.at} AS occurred_at, ${source.name} AS sort_name
            FROM record_tag l JOIN ${source.table} r ON r.id = l.${TAG_TARGET_COLUMNS[t]} AND r.group_id = l.group_id
            WHERE l.group_id = ? AND r.deleted_at IS NULL`;
  }).join(" UNION ALL ")})
        ORDER BY type, occurred_at DESC, sort_name COLLATE NOCASE, id`,
  params: TAG_TARGETS.map(() => groupId),
});

export type TagItem = { id: string; type: TagTarget };

/** A tag with how many live records carry it and the first few of them. */
export type TagItems<T extends Pick<TagRow, "id" | "name_key"> = TagRow> = {
  tag: T;
  total: number;
  items: TagItem[];
};

/**
 * The rows under their tags: every tag, A to Z (one carried by nothing with
 * a total of 0), each with its total and its first `limit` items in the
 * rows' order. A row of a tag not in `tags` is left out.
 */
export const groupTagItems = <T extends Pick<TagRow, "id" | "name_key">>(
  tags: readonly T[],
  rows: readonly Pick<TagItemRow, "tag_id" | "id" | "type">[],
  { limit = TAG_TAB_ITEMS }: { limit?: number } = {},
): TagItems<T>[] => {
  const sorted = [...tags].sort((a, b) =>
    a.name_key === b.name_key ? (a.id < b.id ? -1 : 1) : a.name_key < b.name_key ? -1 : 1,
  );
  const byTag = new Map(sorted.map((tag): [string, TagItems<T>] => [tag.id, { tag, total: 0, items: [] }]));
  for (const row of rows) {
    const group = byTag.get(row.tag_id);
    if (!group) continue;
    group.total++;
    if (group.items.length < limit) group.items.push({ id: row.id, type: row.type });
  }
  return [...byTag.values()];
};
