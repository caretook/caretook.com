import type { UnsavedRecord } from "./unsavedChanges";
import type { SyncDb } from "~/lib/sync";
import type { DeviceRow, unsavedChanges } from "~/lib/sync/schema";
import type { Computed, Filled } from "~/lib/sync/deviceRow";
import type { UploadCall, UploadOp } from "~/lib/sync/uploader";

import { SYNC_WRITE_LIMIT } from "@caretook/data/domain";
import { UPLOAD_BATCH } from "~/lib/sync/uploader";
import { inWriteOrder } from "./unsavedChanges";

// The device side of "Changes not saved": reading and dismissing the
// local-only `unsaved_change` records (the uploader writes them). Dismissing
// deletes them for good: they never sync, and sign-out's wipe clears the rest.
// "Try again" sends a set-aside change to the server once more.

/** Every record, newest first (`unsavedLines` groups them). */
export const UNSAVED_SQL = `SELECT id, recorded_at AS recordedAt, table_name AS tableName, row_id AS rowId,
  op, data, code, issues, outcome, label, line_key AS lineKey, write_id AS writeId, write_seq AS writeSeq
  FROM unsaved_change ORDER BY recorded_at DESC, write_seq DESC, id`;

export const loadUnsaved = (db: SyncDb) => db.powersync.getAll<UnsavedRecord>(UNSAVED_SQL);

/** Dismiss one line's records. */
export const dismissUnsaved = async (db: SyncDb, ids: readonly string[]) => {
  if (ids.length === 0) return;
  await db.powersync.execute(`DELETE FROM unsaved_change WHERE id IN (SELECT value FROM json_each(?))`, [
    JSON.stringify(ids),
  ]);
};

/** Dismiss everything listed. */
export const dismissAllUnsaved = async (db: SyncDb) => {
  await db.powersync.execute("DELETE FROM unsaved_change");
};

type Column = DeviceRow<typeof unsavedChanges>;

/** A set-aside record as `retryUnsaved` reads it, its `op` as stored. */
type SetAsideRow = Computed<{
  id: Column["id"];
  recordedAt: NonNullable<Column["recorded_at"]>;
  table: NonNullable<Column["table_name"]>;
  rowId: NonNullable<Column["row_id"]>;
  op: NonNullable<Column["op"]>;
  data: Column["data"];
  lineKey: NonNullable<Column["line_key"]>;
  writeId: Column["write_id"];
  writeSeq: Column["write_seq"];
  metadata: Column["metadata"];
  uploadKey: Column["upload_key"];
}>;

type SetAside = Omit<SetAsideRow, "op"> & { op: UploadOp["op"] };

const OPS = ["PUT", "PATCH", "DELETE"] as const;
const isOp = (op: string): op is UploadOp["op"] => (OPS as readonly string[]).includes(op);

const parseData = (data: string | null): Record<string, unknown> | null => {
  if (!data) return null;
  try {
    const value: unknown = JSON.parse(data);
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

/**
 * Records in write order, as writes: a run sharing a write id (none: its own),
 * in its op order even where a write's records were given different times.
 */
const writesOf = <R extends Pick<SetAside, "writeId" | "writeSeq">>(records: readonly R[]): R[][] => {
  const writes: R[][] = [];
  for (const record of records) {
    const last = writes.at(-1);
    if (last && record.writeId !== null && last[0]!.writeId === record.writeId) last.push(record);
    else writes.push([record]);
  }
  for (const write of writes) write.sort((a, b) => (a.writeSeq ?? 0) - (b.writeSeq ?? 0));
  return writes;
};

/**
 * The writes as requests, the uploader's way: whole writes up to UPLOAD_BATCH
 * ops, or one write alone up to SYNC_WRITE_LIMIT.
 */
const requestsOf = (writes: SetAside[][]) => {
  const requests: SetAside[][] = [];
  for (const write of writes) {
    const last = requests.at(-1);
    if (last && last.length + write.length <= UPLOAD_BATCH) last.push(...write);
    else if (write.length <= SYNC_WRITE_LIMIT) requests.push([...write]);
    // Over the limit (the uploader never sets one aside whole): its own writes, a batch at a time.
    else
      for (let i = 0; i < write.length; i += UPLOAD_BATCH)
        requests.push(write.slice(i, i + UPLOAD_BATCH).map((r) => ({ ...r, writeId: null })));
  }
  return requests;
};

const toOp = (r: SetAside): UploadOp => ({
  op: r.op,
  table: r.table,
  id: r.rowId,
  data: parseData(r.data),
  ...(r.metadata ? { metadata: r.metadata } : {}),
  ...(r.writeId === null ? {} : { write: r.writeId }),
  ...(r.uploadKey ? { key: r.uploadKey } : {}),
});

type LineRow = Filled<
  DeviceRow<typeof unsavedChanges, "id" | "recorded_at" | "write_id" | "write_seq">,
  "id" | "recorded_at"
>;

/**
 * Move what's still set aside on these lines to a failed try's time, in the
 * order it was in: a write's records share one time, and each write's is a
 * millisecond after the write before it. Every write on the line moves, the
 * unanswered ones and any set aside while the request was out too, so one
 * that was tried never sorts after a newer one (B-1324).
 */
const restamp = async (
  tx: Pick<SyncDb["powersync"], "getAll" | "execute">,
  lineKeys: readonly string[],
  now: number,
) => {
  const rows = await tx.getAll<LineRow>(
    `SELECT id, recorded_at, write_id, write_seq
     FROM unsaved_change WHERE outcome = 'set_aside' AND line_key IN (SELECT value FROM json_each(?))`,
    [JSON.stringify(lineKeys)],
  );
  const left = rows.map((r) => ({
    id: r.id,
    recordedAt: r.recorded_at,
    writeId: r.write_id,
    writeSeq: r.write_seq,
  }));
  // From a millisecond on: a write refused in the same answer (at `now`) is the older one.
  for (const [i, write] of writesOf(inWriteOrder(left)).entries())
    await tx.execute(
      "UPDATE unsaved_change SET recorded_at = ? WHERE id IN (SELECT value FROM json_each(?))",
      [new Date(now + 1 + i).toISOString(), JSON.stringify(write.map((r) => r.id))],
    );
};

/**
 * "Try again" (B-286): send a line's set-aside changes, oldest first, to
 * `sync.upload` directly (they already left the upload queue), each with the
 * write it was sent in, so a set-aside write goes whole again (B-294), and the
 * flag (`metadata`, B-1278) and the key it was sent with. Each
 * one the server applies is removed from the list; a refusal stays listed
 * with its new reason (and no Try again), a failure stays set aside, its line's
 * order kept (`restamp`), and the line's later requests wait for the next try.
 * A request that fails as a whole (offline, a 5xx) throws and changes nothing
 * it sent.
 */
export const retryUnsaved = async (db: SyncDb, ids: readonly string[], upload: UploadCall) => {
  const records = await db.powersync.getAll<SetAsideRow>(
    `SELECT id, recorded_at AS recordedAt, table_name AS "table", row_id AS rowId, op, data,
       line_key AS lineKey, write_id AS writeId, write_seq AS writeSeq, metadata,
       upload_key AS uploadKey
     FROM unsaved_change WHERE outcome = 'set_aside' AND id IN (SELECT value FROM json_each(?))`,
    [JSON.stringify(ids)],
  );
  const sendable = inWriteOrder(records).filter((r): r is SetAside => isOp(r.op));
  const lineKeys = [...new Set(sendable.map((r) => r.lineKey))];
  for (const request of requestsOf(writesOf(sendable))) {
    const { results } = await upload({ ops: request.map(toOp) });
    const now = Date.now();
    let failed = false;
    await db.powersync.writeTransaction(async (tx) => {
      for (const [i, record] of request.entries()) {
        const result = results[i];
        if (!result || result.id !== record.rowId) break;
        if (result.status === "applied")
          await tx.execute("DELETE FROM unsaved_change WHERE id = ?", [record.id]);
        else if (result.status === "rejected")
          await tx.execute(
            "UPDATE unsaved_change SET recorded_at = ?, code = ?, issues = ?, outcome = 'refused' WHERE id = ?",
            [
              new Date(now).toISOString(),
              result.code,
              result.issues?.length ? JSON.stringify(result.issues) : null,
              record.id,
            ],
          );
        else {
          failed = true;
          await tx.execute("UPDATE unsaved_change SET code = ?, issues = NULL WHERE id = ?", [
            result.code,
            record.id,
          ]);
        }
      }
      if (failed) await restamp(tx, lineKeys, now);
    });
    if (failed) break;
  }
};
