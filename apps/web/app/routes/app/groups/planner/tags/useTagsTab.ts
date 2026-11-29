import type { ResultIds, ResultRows } from "../../search/loadSearch";
import type { SyncDb } from "~/lib/sync";
import type { TagItemRow, TagItems } from "~/lib/tags/tagItems.sync";
import type { TagRow } from "~/lib/tags/tags.sync";

import { useEffect, useMemo, useState } from "react";
import { useGroupTags } from "~/components/tags";
import { getSync, useLiveQuery } from "~/lib/sync";
import { groupTagItems, tagItemsQuery } from "~/lib/tags/tagItems.sync";
import { tagsQuery } from "~/lib/tags/tags.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { readResultRows } from "../../search/loadSearch";

// The Planner's Tags tab's read: the group's tags and every link to a live
// record (one query each for the whole tab), grouped under the tags
// (`groupTagItems`: totals, and the first few items of each), then the rows
// those items show, read through search's row reader (one query per kind,
// never one per tag or row), so a record looks as it does in search.

export type TagsTabData = {
  tags: TagRow[];
  links: TagItemRow[];
  /** The rows of the items shown, by kind and id. */
  rows: ResultRows;
};

/** The tables the shown rows are read from (`readResultRows`): a change to any reads them again. */
const ROW_TABLES = [
  "timeline_entry",
  "timeline_entry_provider",
  "provider",
  "medication",
  "medication_pass",
  "todo",
  "note_document",
  "note_update",
  "user",
];

/** The ids of the items shown under the tags, by kind, each once (a record can carry several tags). */
export const shownIds = (groups: readonly TagItems[]): ResultIds => {
  const ids: Record<string, Set<string>> = {};
  for (const { items } of groups) for (const item of items) (ids[item.type] ??= new Set()).add(item.id);
  return Object.fromEntries(Object.entries(ids).map(([type, set]) => [type, [...set].sort()]));
};

/** The tab's first read, for the route's `clientLoader`. */
export const loadTagsTab = async (db: SyncDb, groupId: string): Promise<TagsTabData> => {
  const [tags, links] = await Promise.all([
    readRows<TagRow>(db, tagsQuery(groupId)),
    readRows<TagItemRow>(db, tagItemsQuery(groupId)),
  ]);
  const rows = await readResultRows(db, groupId, shownIds(groupTagItems(tags, links)));
  return { tags, links, rows };
};

/**
 * The tab's tags with their totals and first items, and those items' rows,
 * live: the loader's first, then the tags and links as their queries change
 * (a tag, untag, rename or delete, a record deleted, here or synced), and
 * the rows read again when the items shown change or a table they're read
 * from does (an edited title, a linked provider). The previous rows stay up
 * until the next arrive, so nothing flickers; an item whose row hasn't
 * arrived yet isn't shown.
 */
export function useTagsTab(groupId: string, initial: TagsTabData) {
  const tags = useGroupTags(groupId, initial.tags);
  const q = tagItemsQuery(groupId);
  const links = useLiveQuery<TagItemRow>(q.sql, q.params, initial.links);
  const groups = useMemo(() => groupTagItems(tags, links), [tags, links]);
  const idsKey = JSON.stringify(shownIds(groups));

  const [changes, setChanges] = useState(0);
  useEffect(() => {
    let db: SyncDb;
    try {
      db = getSync();
    } catch {
      return; // Signing out: nothing left to follow.
    }
    const controller = new AbortController();
    db.powersync.onChange(
      { onChange: () => setChanges((n) => n + 1) },
      { tables: ROW_TABLES, throttleMs: 50, signal: controller.signal },
    );
    return () => controller.abort();
  }, []);

  // New loader data (a navigation) replaces whatever was read since.
  const [state, setState] = useState({ initial, rows: initial.rows });
  if (state.initial !== initial) setState({ initial, rows: initial.rows });

  useEffect(() => {
    let current = true;
    let db: SyncDb;
    try {
      db = getSync();
    } catch {
      return; // Signing out: nothing left to read.
    }
    readResultRows(db, groupId, JSON.parse(idsKey) as ResultIds)
      .then((rows) => {
        if (current) setState((s) => ({ ...s, rows }));
      })
      .catch((e: unknown) => console.error("Tags tab: couldn't read the items", e));
    return () => {
      current = false;
    };
  }, [groupId, idsKey, changes]);

  return { groups, rows: state.initial === initial ? state.rows : initial.rows };
}
