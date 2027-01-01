import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, medications, timelineEntries } from "../sync/schema";
import type { LocalQuery } from "./timeline.sync";

import { entryMedicationId } from "@caretook/data/schema";
import { eq } from "drizzle-orm";
import { refuse } from "../core/api";
import { timelineEntryMedications } from "../sync/schema";
import { canWrite, forbidden, missing, nowTimestamp, readIn, readRows } from "./timeline.sync";

// Which medications a paper (a `paperwork` entry) names, on this device: the
// entry ↔ medication links (`timeline_entry_medication`), many to many. A
// pair is always given in the order (entry, medication). Writes queue for
// upload, where entryMedicationService checks them again (PUT links, DELETE
// unlinks). A link's id comes from its pair (`entryMedicationId`), so two
// devices linking one pair offline make one row.
//
// Soft-deleting a paper or a medication keeps its link rows; every read here
// joins live rows only, so an Undo of the delete brings the links back.
// One live query per list, never one per row.

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** The live medications a paper names, by name. */
export const paperMedicationsQuery = (entryId: string): LocalQuery => ({
  sql: `SELECT m.* FROM timeline_entry_medication l
        JOIN medication m ON m.id = l.medication_id AND m.group_id = l.group_id
        WHERE l.entry_id = ? AND m.deleted_at IS NULL
        ORDER BY m.name COLLATE NOCASE, m.id`,
  params: [entryId],
});

/** The live papers that name a medication, newest first. */
export const medicationPapersQuery = (medicationId: string): LocalQuery => ({
  sql: `SELECT x.* FROM timeline_entry_medication l
        JOIN timeline_entry x ON x.id = l.entry_id AND x.group_id = l.group_id
        WHERE l.medication_id = ? AND x.deleted_at IS NULL
        ORDER BY x.occurred_at DESC, x.id DESC`,
  params: [medicationId],
});

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

const medicationMissing = refuse("That medication is gone. It may have been deleted.");
const wrongKind = refuse("Only paperwork can be linked to a medication");

/** The row a link inserts (also for writers that link inside their own transaction). */
export const entryMedicationRow = (db: SyncDb, groupId: string, entryId: string, medicationId: string) => {
  const now = nowTimestamp();
  return {
    id: entryMedicationId(entryId, medicationId),
    groupId,
    entryId,
    medicationId,
    createdAt: now,
    updatedAt: now,
    createdBy: db.userId,
    updatedBy: db.userId,
  };
};

/**
 * Link a paper to a medication (writers). Both must be live and in one group,
 * and the entry a paper. Idempotent: linking a pair that's already linked
 * changes nothing.
 */
export const linkToMedication = async (
  db: SyncDb,
  entryId: string,
  medicationId: string,
): Promise<ActionResult> => {
  const [entry] = await readRows<DeviceRow<typeof timelineEntries, "group_id" | "kind">>(db, {
    sql: "SELECT group_id, kind FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [entryId],
  });
  if (!entry?.group_id) return missing;
  const [medication] = await readRows<DeviceRow<typeof medications, "group_id">>(db, {
    sql: "SELECT group_id FROM medication WHERE id = ? AND deleted_at IS NULL",
    params: [medicationId],
  });
  if (medication?.group_id !== entry.group_id) return medicationMissing;
  if (entry.kind !== "paperwork") return wrongKind;
  if (!(await canWrite(db, entry.group_id))) return forbidden;

  const row = entryMedicationRow(db, entry.group_id, entryId, medicationId);
  // Looked up inside the write: two taps in a row make one row.
  await db.drizzle.transaction(async (tx) => {
    const [linked] = await readIn<DeviceRow<typeof timelineEntryMedications, "id">>(tx, {
      sql: "SELECT id FROM timeline_entry_medication WHERE id = ?",
      params: [row.id],
    });
    if (!linked) await tx.insert(timelineEntryMedications).values(row);
  });
  return { ok: true };
};

/**
 * Remove a link (writers; a hard delete, so it uploads as a DELETE); the
 * paper and the medication stay. Unlinking what isn't linked is fine.
 */
export const unlinkFromMedication = async (
  db: SyncDb,
  entryId: string,
  medicationId: string,
): Promise<ActionResult> => {
  const id = entryMedicationId(entryId, medicationId);
  const [link] = await readRows<DeviceRow<typeof timelineEntryMedications, "group_id">>(db, {
    sql: "SELECT group_id FROM timeline_entry_medication WHERE id = ?",
    params: [id],
  });
  if (!link) return { ok: true };
  if (!link.group_id || !(await canWrite(db, link.group_id))) return forbidden;
  await db.drizzle.delete(timelineEntryMedications).where(eq(timelineEntryMedications.id, id));
  return { ok: true };
};
