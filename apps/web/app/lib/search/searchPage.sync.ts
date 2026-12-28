import type { SyncDb } from "../sync/index";
import type {
  DeviceRow,
  medications,
  noteDocuments,
  providers,
  recipientConditions,
  recordTags,
  timelineEntries,
  todos,
} from "../sync/schema";
import type { EntryProviderLinkRow } from "../providers/entryProviders";
import type { ProviderRow } from "../providers/providerPlaces.sync";
import type { LocalQuery } from "../timeline/timeline.sync";
import type { TodoRow } from "../todos/todos.sync";

import { MAX_TODO_DEPTH } from "@caretook/data/domain";
import { TAG_TARGET_COLUMNS, TAG_TARGETS } from "@caretook/data/schema";
import { linkedMemberSql, placeNamesColumn, providerColumns } from "../providers/providerPlaces.sync";
import { windowLinksQuery } from "../providers/providers.sync";
import { readRows } from "../timeline/timeline.sync";
import { todoRowSql } from "../todos/todoRow.sync";

// The search page's local reads (and the planner's Tags tab's, which shows the
// same result items): the rows behind the index's matches, one query per type
// (never one per result), each by a JSON array of ids (`ids`). An easy role's
// opened result reads its one row live (`openedProviderQuery` and the rest).

const inIds = (column: string) => `${column} IN (SELECT value FROM json_each(?))`;

/** A provider row with its places' names, as `providerResultsSql` reads it. */
export type ProviderResultRow = ProviderRow & { place_names: string };

/** Providers in a group (`p`, the first parameter) with their places' names, by `where` on `p`. */
const providerResultsSql = (where: string) =>
  `SELECT ${providerColumns("p")}, ${placeNamesColumn("p")} FROM provider p
   WHERE p.group_id = ? AND ${where}`;

/** A document's text as a result's snippet reads it: its snapshot, text and pending updates (`previewText`). */
export type SearchNoteRow = DeviceRow<typeof noteDocuments, "id" | "snapshot" | "text"> & { updates: string };

/**
 * The documents with these ids (an entry's, provider's or medication's
 * document has its owner's id), with their pending updates.
 */
export const readSearchNotes = (db: SyncDb, groupId: string, ids: string) =>
  db.powersync.getAll<SearchNoteRow>(
    `SELECT d.id, d.snapshot, d.text,
            (SELECT json_group_array(u.data) FROM note_update u WHERE u.document_id = d.id) AS updates
     FROM note_document d WHERE d.group_id = ? AND ${inIds("d.id")}`,
    [groupId, ids],
  );

export type SearchEntryRow = DeviceRow<typeof timelineEntries>;

/** The live entries with these ids. */
export const readSearchEntries = (db: SyncDb, groupId: string, ids: string) =>
  db.powersync.getAll<SearchEntryRow>(
    `SELECT * FROM timeline_entry WHERE group_id = ? AND deleted_at IS NULL AND ${inIds("id")}`,
    [groupId, ids],
  );

export type SearchEntryMedicationRow = DeviceRow<
  typeof medications,
  "id" | "name" | "ingredients" | "type" | "deleted_at"
>;

/** The medications with these ids that entries name, deleted ones too (a dose keeps its medication's name). */
export const readSearchEntryMedications = (db: SyncDb, groupId: string, ids: string) =>
  db.powersync.getAll<SearchEntryMedicationRow>(
    `SELECT id, name, ingredients, type, deleted_at FROM medication WHERE group_id = ? AND ${inIds("id")}`,
    [groupId, ids],
  );

/** The providers linked to the entries with these ids, in link order (`windowLinksQuery`). */
export const readSearchEntryLinks = (db: SyncDb, entryIds: string) =>
  readRows<EntryProviderLinkRow>(
    db,
    windowLinksQuery({ sql: `FROM timeline_entry WHERE ${inIds("id")}`, params: [entryIds] }),
  );

/** The live providers with these ids, with their practice's name. */
export const readSearchProviders = (db: SyncDb, groupId: string, ids: string) =>
  db.powersync.getAll<ProviderResultRow>(providerResultsSql(`p.deleted_at IS NULL AND ${inIds("p.id")}`), [
    groupId,
    ids,
  ]);

/** The ids of the saved people linked to a member of the group: search shows the member instead. */
export const readLinkedContactIds = async (db: SyncDb, groupId: string) =>
  (
    await db.powersync.getAll<DeviceRow<typeof providers, "id">>(
      `SELECT p.id FROM provider p WHERE p.group_id = ? AND p.deleted_at IS NULL
       AND p.member_user_id IS NOT NULL AND ${linkedMemberSql("p")} IS NOT NULL`,
      [groupId],
    )
  ).map((row) => row.id);

export type SearchMedicationRow = DeviceRow<typeof medications>;

/** The live medications with these ids. */
export const readSearchMedications = (db: SyncDb, groupId: string, ids: string) =>
  db.powersync.getAll<SearchMedicationRow>(
    `SELECT * FROM medication WHERE group_id = ? AND deleted_at IS NULL AND ${inIds("id")}`,
    [groupId, ids],
  );

export type SearchTodoRow = DeviceRow<typeof todos> & Pick<TodoRow, "contact">;

/** The live todos with these ids. */
export const readSearchTodos = (db: SyncDb, groupId: string, ids: string) =>
  db.powersync.getAll<SearchTodoRow>(
    `SELECT ${todoRowSql()} FROM todo WHERE group_id = ? AND deleted_at IS NULL AND ${inIds("id")}`,
    [groupId, ids],
  );

/** A todo, and one on its way up its tree. */
export type TodoRootRow = DeviceRow<typeof todos, "id"> & { root: string };

/**
 * The live todos with these ids, each with every live todo on its way up
 * (itself first), so a todo's last row has the top of its tree.
 */
export const readTodoRoots = (db: SyncDb, groupId: string, ids: string) =>
  db.powersync.getAll<TodoRootRow>(
    `WITH RECURSIVE up(id, root, depth) AS (
       SELECT id, id, 0 FROM todo WHERE group_id = ? AND deleted_at IS NULL AND ${inIds("id")}
       UNION ALL
       SELECT up.id, p.id, up.depth + 1 FROM up
         JOIN todo t ON t.id = up.root
         JOIN todo p ON p.id = t.parent_id AND p.group_id = t.group_id AND p.deleted_at IS NULL
         WHERE up.depth < ?
     )
     SELECT id, root FROM up ORDER BY depth, id`,
    [groupId, ids, MAX_TODO_DEPTH],
  );

/**
 * The whole live trees under these top todos, done steps too, once each: the
 * search page's todos. Build them with `todoTrees`.
 */
export const searchTodoTreesQuery = (groupId: string, roots: readonly string[]): LocalQuery => ({
  sql: `WITH RECURSIVE tree(id, depth) AS (
          SELECT id, 0 FROM todo WHERE group_id = ? AND deleted_at IS NULL AND ${inIds("id")}
          UNION
          SELECT t.id, tree.depth + 1 FROM todo t JOIN tree ON t.parent_id = tree.id
            WHERE t.deleted_at IS NULL AND tree.depth < ?
        )
        SELECT ${todoRowSql()} FROM todo WHERE id IN (SELECT id FROM tree) ORDER BY created_at, id`,
  params: [groupId, JSON.stringify(roots), MAX_TODO_DEPTH],
});

export type SearchConditionRow = DeviceRow<typeof recipientConditions>;

/** The live conditions with these ids. */
export const readSearchConditions = (db: SyncDb, groupId: string, ids: string) =>
  db.powersync.getAll<SearchConditionRow>(
    `SELECT * FROM recipient_condition WHERE group_id = ? AND deleted_at IS NULL AND ${inIds("id")}`,
    [groupId, ids],
  );

const LINK_TARGET = `coalesce(${TAG_TARGETS.map((t) => TAG_TARGET_COLUMNS[t]).join(", ")})`;

/** A link of a named tag to a result: the tag's id and the record it's on. */
export type SearchTagLinkRow = DeviceRow<typeof recordTags, "tag_id"> & { record_id: string };

/** The links of these tags (`tagIds`) to the records with these ids (`ids`), in one query. */
export const readSearchTagLinks = (db: SyncDb, groupId: string, tagIds: string, ids: string) =>
  db.powersync.getAll<SearchTagLinkRow>(
    `SELECT tag_id, ${LINK_TARGET} AS record_id FROM record_tag
     WHERE group_id = ? AND tag_id IN (SELECT value FROM json_each(?)) AND ${inIds(LINK_TARGET)}`,
    [groupId, tagIds, ids],
  );

// One row by id, deleted or not (a deleted row reads as gone).

/** The provider with this id, with its practice's name. */
export const openedProviderQuery = (groupId: string, id: string): LocalQuery => ({
  sql: providerResultsSql("p.id = ?"),
  params: [groupId, id],
});

/** The medication with this id. */
export const openedMedicationQuery = (groupId: string, id: string): LocalQuery => ({
  sql: "SELECT * FROM medication WHERE group_id = ? AND id = ?",
  params: [groupId, id],
});

/** The condition with this id. */
export const openedConditionQuery = (groupId: string, id: string): LocalQuery => ({
  sql: "SELECT * FROM recipient_condition WHERE group_id = ? AND id = ?",
  params: [groupId, id],
});
