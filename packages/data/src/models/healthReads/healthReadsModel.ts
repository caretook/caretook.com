import type { Tx } from "../../db";

import { sql } from "drizzle-orm";
import { dbMayFail, txOrDb } from "../../db";
import { isError } from "../../errors";

// System reads for the health check: no table of its own, nothing scoped.

/** The PowerSync replication slot's state; `lagBytes` is 0 when there is none. */
export type ReplicationSlot = { exists: boolean; active: boolean; lagBytes: number };

/**
 * The PowerSync replication slot on this database. PowerSync names its own
 * (`powersync_<id>_<hash>`) and a sync-config redeploy can leave two for a
 * while, so this judges the active one, else the newest (the highest id).
 * Lag is the WAL written since the slot last confirmed, in bytes.
 */
export const replicationSlot = async (tx?: Tx) => {
  const res = await dbMayFail(
    () =>
      txOrDb(tx).execute<{ active: boolean; lag_bytes: string | null }>(
        sql`SELECT active,
                   pg_wal_lsn_diff(pg_current_wal_lsn(), confirmed_flush_lsn)::bigint AS lag_bytes
              FROM pg_replication_slots
             WHERE slot_name LIKE 'powersync%'
               AND database = current_database()
             ORDER BY active DESC,
                      substring(slot_name FROM '^powersync_([0-9]+)_')::bigint DESC NULLS LAST,
                      slot_name DESC
             LIMIT 1`,
      ),
    "healthReadsModel:replicationSlot",
  );
  if (isError(res)) return res;
  const row = res.rows[0];
  if (!row) return { exists: false, active: false, lagBytes: 0 } satisfies ReplicationSlot;
  return { exists: true, active: row.active, lagBytes: Number(row.lag_bytes ?? 0) } satisfies ReplicationSlot;
};
