import type { TagTarget } from "@caretook/data/schema";
import type { ActionResult, Refusal } from "../core/api";
import type { PlannedOwner } from "../providers/providers.sync";
import type { SyncDb } from "../sync/index";
import type { Filled } from "../sync/deviceRow";
import type { DeviceRow, medications, providers, timelineEntries, todos } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";
import type { HeldTag } from "./heldTags";

import {
  TAG_TARGET_COLUMNS,
  TAG_TARGET_FIELDS,
  canCreateTag,
  canDeleteTag,
  canRenameTag,
  canTagRecord,
  nextTagId,
  pickTagColor,
  recordTagId,
  tagColorZSchema,
  tagKey,
  tagNameZSchema,
} from "@caretook/data/schema";
import { and, eq } from "drizzle-orm";
import { refuse } from "../core/api";
import { recordTags, tags } from "../sync/schema";
import { forbidden, groupFor, nowTimestamp, readRows } from "../timeline/timeline.sync";

// A group's tags on this device: the shared list (`tag`) and which
// records carry them (`record_tag`). Writes queue for upload, where
// tagService and recordTagService check them again. Ids are derived
// (`nextTagId`, `recordTagId`), never random, so two devices adding the same
// tag to one record offline converge on one tag and one link.
//
// Soft-deleting a record keeps its links; every read here joins live
// records only. One live query per list, never one per row.

/** A record's table and its `record_tag` column, by target. */
const TARGET_TABLES = {
  entry: "timeline_entry",
  todo: "todo",
  provider: "provider",
  medication: "medication",
} as const satisfies Record<TagTarget, string>;

/** `color` is a palette id (`TAG_COLORS`), or null or unknown for the neutral chip. */
export type TagRow = Filled<
  DeviceRow<typeof tags, "id" | "group_id" | "name" | "name_key" | "created_by" | "color">,
  "group_id" | "name" | "name_key" | "created_by"
>;

/** A taggable record of any target: the two columns the tagging rules read. */
type TargetRow =
  | DeviceRow<typeof timelineEntries, "group_id" | "created_by">
  | DeviceRow<typeof todos, "group_id" | "created_by">
  | DeviceRow<typeof providers, "group_id" | "created_by">
  | DeviceRow<typeof medications, "group_id" | "created_by">;

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** The group's tags, A to Z. */
export const tagsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT id, group_id, name, name_key, created_by, color FROM tag WHERE group_id = ? ORDER BY name_key, id`,
  params: [groupId],
});

/** A `taggedRecordIdsQuery` row: one link's id. */
export type TaggedRecordIdRow = DeviceRow<typeof recordTags, "id">;

/**
 * The ids of the group's links (`record_tag`) to any of the tags in
 * `tagIdsJson` (a JSON array of tag ids), in id order: a live query on it
 * reruns when something is tagged or untagged with one of them.
 */
export const taggedRecordIdsQuery = (groupId: string, tagIdsJson: string): LocalQuery => ({
  sql: "SELECT id FROM record_tag WHERE group_id = ? AND tag_id IN (SELECT value FROM json_each(?)) ORDER BY id",
  params: [groupId, tagIdsJson],
});

/** A live record's tags, A to Z (none when the record is deleted or missing). */
export const recordTagsQuery = (target: TagTarget, recordId: string): LocalQuery => {
  const column = TAG_TARGET_COLUMNS[target];
  return {
    sql: `SELECT t.id, t.group_id, t.name, t.name_key, t.created_by, t.color FROM record_tag l
          JOIN tag t ON t.id = l.tag_id AND t.group_id = l.group_id
          JOIN ${TARGET_TABLES[target]} r ON r.id = l.${column} AND r.group_id = l.group_id
          WHERE l.${column} = ? AND r.deleted_at IS NULL
          ORDER BY t.name_key, t.id`,
    params: [recordId],
  };
};

/**
 * The tags every one of several live records carries, A to Z (none when one
 * is deleted or missing): the picker's toggles, for one record or a round's
 * doses. `recordIds`: distinct ids.
 */
export const sharedRecordTagsQuery = (target: TagTarget, recordIds: readonly string[]): LocalQuery => {
  const column = TAG_TARGET_COLUMNS[target];
  return {
    sql: `SELECT t.id, t.group_id, t.name, t.name_key, t.created_by, t.color FROM record_tag l
          JOIN tag t ON t.id = l.tag_id AND t.group_id = l.group_id
          JOIN ${TARGET_TABLES[target]} r ON r.id = l.${column} AND r.group_id = l.group_id
          WHERE l.${column} IN (SELECT value FROM json_each(?)) AND r.deleted_at IS NULL
          GROUP BY t.id
          HAVING count(*) = ?
          ORDER BY t.name_key, t.id`,
    params: [JSON.stringify(recordIds), recordIds.length],
  };
};

/** A tag on one record; `record_id` is the link's target column. */
export type GroupTagRow = Filled<
  DeviceRow<typeof tags, "id" | "name" | "name_key" | "color">,
  "name" | "name_key"
> & { record_id: string };

/** Every live record's tags of one type in the group, for a list (sort or group by `record_id`). */
export const groupRecordTagsQuery = (groupId: string, target: TagTarget): LocalQuery => {
  const column = TAG_TARGET_COLUMNS[target];
  return {
    sql: `SELECT l.${column} AS record_id, t.id, t.name, t.name_key, t.color FROM record_tag l
          JOIN tag t ON t.id = l.tag_id AND t.group_id = l.group_id
          JOIN ${TARGET_TABLES[target]} r ON r.id = l.${column} AND r.group_id = l.group_id
          WHERE l.group_id = ? AND r.deleted_at IS NULL
          ORDER BY t.name_key, t.id`,
    params: [groupId],
  };
};

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

const recordMissing = refuse("That record is gone. It may have been deleted.");
const tagMissing = refuse("That tag is gone. It may have been deleted.");
const notAllowed = forbidden as Refusal;

/** A live record's group and creator, or null. */
const liveRecord = async (db: SyncDb, target: TagTarget, id: string) => {
  const [row] = await readRows<TargetRow>(db, {
    sql: `SELECT group_id, created_by FROM ${TARGET_TABLES[target]} WHERE id = ? AND deleted_at IS NULL`,
    params: [id],
  });
  return row?.group_id ? { groupId: row.group_id, createdBy: row.created_by } : null;
};

const mayTag = async (db: SyncDb, groupId: string, target: TagTarget, createdBy: string | null) =>
  canTagRecord((await groupFor(db, groupId))?.role, { target, createdBy }, db.userId);

/**
 * `createTag`'s checks and rule, without writing: the tag the group already has under the name, in any case or
 * spacing (`row` null), or a new one's row, for a caller that writes it in its own transaction. A new one takes
 * the next free counter among every tag on the device (`nextTagId`), so a name freed by a rename is used again
 * under a new id, and a color no group tag on the device has (`pickTagColor`), written locally so the server
 * keeps it.
 */
export const newTagRow = async (
  db: SyncDb,
  groupId: string,
  name: string,
): Promise<{ ok: true; id: string; row: (typeof tags.$inferInsert & { id: string }) | null } | Refusal> => {
  const parsed = tagNameZSchema.safeParse(name);
  if (!parsed.success)
    return {
      ok: false,
      error: "The tag is invalid",
      issues: parsed.error.issues.map(({ message }) => ({ path: "name", message })),
    };
  if (!canCreateTag((await groupFor(db, groupId))?.role)) return notAllowed;

  const known = await readRows<DeviceRow<typeof tags, "id" | "name_key" | "color">>(db, {
    sql: "SELECT id, name_key, color FROM tag WHERE group_id = ?",
    params: [groupId],
  });
  const key = tagKey(parsed.data);
  const same = known.find((t) => t.name_key === key);
  if (same) return { ok: true, id: same.id, row: null };

  const id = nextTagId(groupId, key, new Set(known.map((t) => t.id)));
  if (!id) return refuse("This group has too many tags with that name.");
  const now = nowTimestamp();
  return {
    ok: true,
    id,
    row: {
      id,
      groupId,
      name: parsed.data,
      nameKey: key,
      color: pickTagColor(known.map((t) => t.color)),
      createdAt: now,
      updatedAt: now,
      createdBy: db.userId,
      updatedBy: db.userId,
    },
  };
};

/**
 * Add a tag to the group's list (anyone who may log). A name the group
 * already has returns that tag; a new one is written as `newTagRow` makes it.
 */
export const createTag = async (
  db: SyncDb,
  groupId: string,
  name: string,
): Promise<{ ok: true; id: string; made: boolean } | Refusal> => {
  const planned = await newTagRow(db, groupId, name);
  if (!planned.ok) return planned;
  if (planned.row) await db.drizzle.insert(tags).values(planned.row);
  return { ok: true, id: planned.id, made: !!planned.row };
};

/** The row a link inserts (also for writers that tag inside their own transaction). */
export const recordTagRow = (
  db: SyncDb,
  groupId: string,
  tagId: string,
  target: TagTarget,
  recordId: string,
) => {
  const now = nowTimestamp();
  return {
    id: recordTagId(tagId, recordId),
    groupId,
    tagId,
    entryId: null,
    todoId: null,
    providerId: null,
    medicationId: null,
    [TAG_TARGET_FIELDS[target]]: recordId,
    createdAt: now,
    updatedAt: now,
    createdBy: db.userId,
    updatedBy: db.userId,
  };
};

/**
 * Put a tag on a record (`canTagRecord`: writers any, an Easy helper their
 * own entries). Both must be live, in one group. Idempotent: tagging a
 * record that has the tag changes nothing. `owner` is the record when it may
 * not be here yet: written in the same transaction, first.
 */
export const tagRecord = async (
  db: SyncDb,
  tagId: string,
  target: TagTarget,
  recordId: string,
  owner: PlannedOwner | null = null,
): Promise<ActionResult> => {
  // One not written yet is this user's own.
  const record = owner?.write
    ? { groupId: owner.groupId, createdBy: db.userId }
    : await liveRecord(db, target, recordId);
  if (!record) return recordMissing;
  const [tag] = await readRows<DeviceRow<typeof tags, "group_id">>(db, {
    sql: "SELECT group_id FROM tag WHERE id = ?",
    params: [tagId],
  });
  if (tag?.group_id !== record.groupId) return tagMissing;
  if (!(await mayTag(db, record.groupId, target, record.createdBy))) return forbidden;

  const row = recordTagRow(db, record.groupId, tagId, target, recordId);
  const [linked] = await readRows<DeviceRow<typeof recordTags, "id">>(db, {
    sql: "SELECT id FROM record_tag WHERE id = ?",
    params: [row.id],
  });
  await db.drizzle.transaction(async (tx) => {
    await owner?.write?.(tx);
    if (!linked) await tx.insert(recordTags).values(row);
  });
  return { ok: true };
};

/** The tags put on the records, and those of them the write itself made. */
export type TagsPutOn = { tagIds: string[]; newTagIds: string[] };

/**
 * Put the tags a form held (`HeldTag`) on the records it has just made: each
 * new name becomes a tag, or the one the group has under it (`createTag`); a
 * stored tag that's gone is skipped. `canTagRecord` is asked of each record,
 * before any name is added. A refused name doesn't stop the rest: they're put
 * on, and the answer is that refusal, `some` saying whether any tag went on.
 * `tagIds`: the tags now on the records, as written, and `newTagIds` those of them that were new names (for an
 * Undo of the add).
 * All the links are one transaction, after the
 * records, so uploads arrive in order. No tags held: no write.
 */
export const tagNewRecords = async (
  db: SyncDb,
  groupId: string,
  target: TagTarget,
  recordIds: readonly string[],
  held: readonly HeldTag[],
): Promise<({ ok: true } & TagsPutOn) | (Refusal & { some?: boolean } & Partial<TagsPutOn>)> => {
  if (!held.length || !recordIds.length) return { ok: true, tagIds: [], newTagIds: [] };
  const role = (await groupFor(db, groupId))?.role;
  const records = await readRows<DeviceRow<typeof timelineEntries, "id" | "created_by">>(db, {
    sql: `SELECT id, created_by FROM ${TARGET_TABLES[target]}
          WHERE group_id = ? AND id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY id`,
    params: [groupId, JSON.stringify(recordIds)],
  });
  if (!records.length) return recordMissing;
  if (!records.every((r) => canTagRecord(role, { target, createdBy: r.created_by }, db.userId)))
    return forbidden as Refusal;

  const tagIds = new Set<string>();
  const fresh = new Set<string>();
  let refused: Refusal | null = null;
  for (const tag of held) {
    if ("id" in tag) {
      tagIds.add(tag.id);
      continue;
    }
    const made = await createTag(db, groupId, tag.name);
    if (!made.ok) {
      refused ??= made;
      continue;
    }
    tagIds.add(made.id);
    if (made.made) fresh.add(made.id);
  }
  const live = await readRows<DeviceRow<typeof tags, "id">>(db, {
    sql: "SELECT id FROM tag WHERE group_id = ? AND id IN (SELECT value FROM json_each(?)) ORDER BY id",
    params: [groupId, JSON.stringify([...tagIds])],
  });
  const rows = live.flatMap((tag) => records.map((r) => recordTagRow(db, groupId, tag.id, target, r.id)));
  // A round logged twice in a minute is one round, its doses tagged already.
  const linked = new Set(
    (
      await readRows<DeviceRow<typeof recordTags, "id">>(db, {
        sql: "SELECT id FROM record_tag WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id",
        params: [JSON.stringify(rows.map((r) => r.id))],
      })
    ).map((r) => r.id),
  );
  const links = rows.filter((r) => !linked.has(r.id));
  if (links.length)
    await db.drizzle.transaction(async (tx) => {
      await tx.insert(recordTags).values(links);
    });
  const on = live.map((tag) => tag.id);
  const put: TagsPutOn = { tagIds: on, newTagIds: on.filter((id) => fresh.has(id)) };
  return refused ? { ...refused, some: rows.length > 0, ...put } : { ok: true, ...put };
};

/** Take a tag off a record (the same rule; a hard delete, so it uploads as a DELETE). Untagging what isn't tagged is fine. */
export const untagRecord = async (
  db: SyncDb,
  tagId: string,
  target: TagTarget,
  recordId: string,
): Promise<ActionResult> => {
  const id = recordTagId(tagId, recordId);
  const [link] = await readRows<DeviceRow<typeof recordTags, "group_id">>(db, {
    sql: "SELECT group_id FROM record_tag WHERE id = ?",
    params: [id],
  });
  if (!link) return { ok: true };
  const [record] = await readRows<Pick<TargetRow, "created_by">>(db, {
    sql: `SELECT created_by FROM ${TARGET_TABLES[target]} WHERE id = ?`,
    params: [recordId],
  });
  if (!link.group_id || !(await mayTag(db, link.group_id, target, record?.created_by ?? null)))
    return forbidden;
  await db.drizzle.delete(recordTags).where(eq(recordTags.id, id));
  return { ok: true };
};

/** How many live records carry a tag (what Delete's confirmation names). */
export const tagUsesQuery = (tagId: string): LocalQuery => ({
  sql: `SELECT count(*) AS uses FROM record_tag l
        LEFT JOIN timeline_entry e ON e.id = l.entry_id AND e.group_id = l.group_id
        LEFT JOIN todo t ON t.id = l.todo_id AND t.group_id = l.group_id
        LEFT JOIN provider p ON p.id = l.provider_id AND p.group_id = l.group_id
        LEFT JOIN medication m ON m.id = l.medication_id AND m.group_id = l.group_id
        WHERE l.tag_id = ?
          AND COALESCE(e.deleted_at, t.deleted_at, p.deleted_at, m.deleted_at) IS NULL
          AND COALESCE(e.id, t.id, p.id, m.id) IS NOT NULL`,
  params: [tagId],
});

/** A tag's id and its live-record count. */
export type TagUseRow = Filled<DeviceRow<typeof recordTags, "tag_id">, "tag_id"> & { uses: number };

/**
 * How many live records carry each of the group's tags, in one query for the
 * Tags page (`tagUsesQuery`'s count, by tag); a tag on none has no row.
 */
export const groupTagUsesQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT l.tag_id, count(*) AS uses FROM record_tag l
        LEFT JOIN timeline_entry e ON e.id = l.entry_id AND e.group_id = l.group_id
        LEFT JOIN todo t ON t.id = l.todo_id AND t.group_id = l.group_id
        LEFT JOIN provider p ON p.id = l.provider_id AND p.group_id = l.group_id
        LEFT JOIN medication m ON m.id = l.medication_id AND m.group_id = l.group_id
        WHERE l.group_id = ?
          AND COALESCE(e.deleted_at, t.deleted_at, p.deleted_at, m.deleted_at) IS NULL
          AND COALESCE(e.id, t.id, p.id, m.id) IS NOT NULL
        GROUP BY l.tag_id`,
  params: [groupId],
});

const tagRow = async (db: SyncDb, tagId: string) => {
  const [row] = await readRows<DeviceRow<typeof tags, "group_id" | "created_by">>(db, {
    sql: "SELECT group_id, created_by FROM tag WHERE id = ?",
    params: [tagId],
  });
  return row?.group_id ? { groupId: row.group_id, createdBy: row.created_by } : null;
};

/**
 * Change a tag's name, color or both in one write (`canRenameTag`: writers
 * any, an Easy helper one they created); every record carrying it follows. What
 * isn't given isn't written. A name another tag holds, in any case or spacing,
 * is refused, the color with it (`mergeTags` joins two). The key is the
 * device's copy: the server derives its own. A color is a palette id
 * (`TAG_COLORS`), or null to clear it (the neutral chip, what Undo puts back on
 * a tag that had none).
 */
export const editTag = async (
  db: SyncDb,
  tagId: string,
  { name, color }: { name?: string; color?: string | null },
): Promise<ActionResult> => {
  const named = tagNameZSchema.optional().safeParse(name);
  if (!named.success)
    return refuse(
      "The tag is invalid",
      named.error.issues.map(({ message }) => ({ path: "name", message })),
    );
  const colored = tagColorZSchema.nullable().optional().safeParse(color);
  if (!colored.success) return refuse("Choose one of the tag colors.");
  const tag = await tagRow(db, tagId);
  if (!tag) return tagMissing;
  if (!canRenameTag((await groupFor(db, tag.groupId))?.role, tag, db.userId)) return notAllowed;

  const key = named.data === undefined ? undefined : tagKey(named.data);
  if (key !== undefined) {
    const [holder] = await readRows<DeviceRow<typeof tags, "id">>(db, {
      sql: "SELECT id FROM tag WHERE group_id = ? AND name_key = ? AND id != ?",
      params: [tag.groupId, key, tagId],
    });
    if (holder) {
      const taken = "The group already has a tag with that name.";
      return refuse(taken, [{ path: "name", message: taken }]);
    }
  }
  // Drizzle leaves an undefined column alone.
  await db.drizzle
    .update(tags)
    .set({
      name: named.data,
      nameKey: key,
      color: colored.data,
      updatedAt: nowTimestamp(),
      updatedBy: db.userId,
    })
    .where(and(eq(tags.id, tagId), eq(tags.groupId, tag.groupId)));
  return { ok: true };
};

/** Rename a tag: `editTag`'s name alone (the picker's editor). */
export const renameTag = (db: SyncDb, tagId: string, name: string) => editTag(db, tagId, { name });

/**
 * Delete a tag (owners only): its links and the tag go in one local
 * transaction, so it comes off every record at once; the records stay.
 */
export const deleteTag = async (db: SyncDb, tagId: string): Promise<ActionResult> => {
  const tag = await tagRow(db, tagId);
  if (!tag) return { ok: true };
  if (!canDeleteTag((await groupFor(db, tag.groupId))?.role)) return notAllowed;
  await db.drizzle.transaction(async (tx) => {
    await tx.delete(recordTags).where(eq(recordTags.tagId, tagId));
    await tx.delete(tags).where(eq(tags.id, tagId));
  });
  return { ok: true };
};

type FromLink = DeviceRow<typeof recordTags, "entry_id" | "todo_id" | "provider_id" | "medication_id">;

/**
 * Merge one tag into another (owners only, `canDeleteTag`; both in one
 * group): every live record carrying `from` gets `into` (under its derived
 * link id, so a record that had both keeps one link), then `from` and its
 * links go, all in one local transaction. Uploads are the ordinary
 * `record_tag` PUTs and the `tag` DELETE, so the server checks each again.
 */
export const mergeTags = async (db: SyncDb, fromId: string, intoId: string): Promise<ActionResult> => {
  if (fromId === intoId) return refuse("Choose another tag to merge into.");
  const [from, into] = await Promise.all([tagRow(db, fromId), tagRow(db, intoId)]);
  if (!from || !into || from.groupId !== into.groupId) return tagMissing;
  if (!canDeleteTag((await groupFor(db, from.groupId))?.role)) return notAllowed;

  const links = await readRows<FromLink>(db, {
    sql: `SELECT l.entry_id, l.todo_id, l.provider_id, l.medication_id FROM record_tag l
          LEFT JOIN timeline_entry e ON e.id = l.entry_id AND e.group_id = l.group_id
          LEFT JOIN todo t ON t.id = l.todo_id AND t.group_id = l.group_id
          LEFT JOIN provider p ON p.id = l.provider_id AND p.group_id = l.group_id
          LEFT JOIN medication m ON m.id = l.medication_id AND m.group_id = l.group_id
          WHERE l.tag_id = ? AND l.group_id = ?
            AND COALESCE(e.deleted_at, t.deleted_at, p.deleted_at, m.deleted_at) IS NULL
            AND COALESCE(e.id, t.id, p.id, m.id) IS NOT NULL`,
    params: [fromId, from.groupId],
  });
  const existing = new Set(
    (
      await readRows<DeviceRow<typeof recordTags, "id">>(db, {
        sql: "SELECT id FROM record_tag WHERE tag_id = ?",
        params: [intoId],
      })
    ).map((r) => r.id),
  );
  const rows = links.flatMap((link) =>
    (Object.keys(TARGET_TABLES) as TagTarget[]).flatMap((target) => {
      const recordId = link[TAG_TARGET_COLUMNS[target]];
      if (!recordId || existing.has(recordTagId(intoId, recordId))) return [];
      return [recordTagRow(db, from.groupId, intoId, target, recordId)];
    }),
  );

  await db.drizzle.transaction(async (tx) => {
    if (rows.length) await tx.insert(recordTags).values(rows);
    await tx.delete(recordTags).where(eq(recordTags.tagId, fromId));
    await tx.delete(tags).where(eq(tags.id, fromId));
  });
  return { ok: true };
};
