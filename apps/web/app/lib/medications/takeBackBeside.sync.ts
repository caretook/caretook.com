import type { SavedBeside } from "../core/api";
import type { DeviceRow, medicationPasses } from "../sync/schema";
import type { SyncDb } from "../sync/index";
import type { UndoStays } from "./undoStays";

import { PASS_UNDO_ADD_METADATA, recordTagId, TAG_UNDO_ADD_METADATA } from "@caretook/data/schema";
import { sql } from "drizzle-orm";
import { removeProviders } from "../providers/providers.sync";
import { canWrite, nowTimestamp } from "../timeline/timeline.sync";

/**
 * The rest of an Undo of a medication's add, once the medication is gone: the contacts, med times and tags its
 * save made with it (`made`, ids) are deleted too, each only if nobody has changed or used it since, judged by the
 * delete itself, for a use may sync in until then. The server judges again at the upload, by what this device
 * hasn't synced (the flag on each delete). Gives the names of those that stay, to say.
 */
export const takeBackBeside = async (
  db: SyncDb,
  groupId: string,
  medicationId: string,
  made: SavedBeside["made"],
): Promise<UndoStays> => {
  if (made.contacts.length) await removeProviders(db, { ids: made.contacts, links: [] });
  const medTimes = JSON.stringify(made.medTimes);
  const writer = await canWrite(db, groupId);
  if (made.medTimes.length && writer) {
    const now = nowTimestamp();
    // `_metadata` is PowerSync's, outside the Drizzle table. The row was written once: an edit moves `updated_at`,
    // here or as the server stamps it. A schedule names its med times by id, whatever its shape.
    await db.drizzle.run(
      sql`UPDATE medication_pass SET name = '', deleted_at = ${now}, updated_at = ${now}, updated_by = ${db.userId},
            _metadata = ${PASS_UNDO_ADD_METADATA}
          WHERE id IN (SELECT value FROM json_each(${medTimes})) AND group_id = ${groupId}
            AND created_by = ${db.userId} AND deleted_at IS NULL AND updated_at = created_at
            AND NOT EXISTS (SELECT 1 FROM medication m WHERE m.deleted_at IS NULL
                  AND m.group_id = ${groupId} AND instr(m.schedule, medication_pass.id))`,
    );
  }
  if (made.tags.length && writer) {
    // A hard delete with its flag. The medication's own link is no use of it: the server takes that one, and the
    // row must go here too, or a name added again before the next sync would find it and never be uploaded.
    const own = JSON.stringify(made.tags.map((tag) => recordTagId(tag, medicationId)));
    await db.drizzle.run(
      sql`UPDATE tag SET _deleted = TRUE, _metadata = ${TAG_UNDO_ADD_METADATA}
          WHERE id IN (SELECT value FROM json_each(${JSON.stringify(made.tags)})) AND group_id = ${groupId}
            AND created_by = ${db.userId} AND updated_at = created_at
            AND NOT EXISTS (SELECT 1 FROM record_tag r WHERE r.tag_id = tag.id
                  AND r.id NOT IN (SELECT value FROM json_each(${own})))`,
    );
  }
  const left = (table: "provider" | "medication_pass" | "tag", ids: readonly string[]) =>
    ids.length
      ? db.powersync.getAll<DeviceRow<typeof medicationPasses, "name">>(
          `SELECT name FROM ${table} WHERE ${table === "tag" ? "" : "deleted_at IS NULL AND "}id IN (SELECT value FROM json_each(?)) ORDER BY name, id`,
          [JSON.stringify(ids)],
        )
      : [];
  const names = (rows: readonly { name: string | null }[]) => rows.map((row) => row.name ?? "");
  return {
    contacts: names(await left("provider", made.contacts)),
    medTimes: names(await left("medication_pass", made.medTimes)),
    tags: names(await left("tag", made.tags)),
  };
};
