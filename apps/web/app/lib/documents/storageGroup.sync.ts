import type { SyncDb } from "../sync/index";

import { readRows } from "../timeline/timeline.sync";

/** One care group `userId` is in on the device, which the usage call is asked through; none without one. */
export const loadStorageGroupId = async (db: SyncDb, userId: string) => {
  const rows = await readRows<{ group_id: string }>(db, {
    sql: `SELECT group_id FROM care_group_member WHERE user_id = ? ORDER BY group_id LIMIT 1`,
    params: [userId],
  });
  return rows[0]?.group_id ?? null;
};
