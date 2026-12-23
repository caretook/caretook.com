import type { Computed, Filled } from "../sync/deviceRow";
import type { DeviceRow, providers } from "../sync/schema";
import type { SyncDb } from "../sync/index";

import { rpc } from "../core/rpc";
import { readRows } from "../timeline/timeline.sync";

// A saved person and a member as one: merging and separating them, online
// (owners and admins; the server decides), and the names of the people
// invites were made for. Each call names the user the screen was shown to
// (`forUser`) and throws when refused.

const POLL_MS = 100;

type Who = { groupId: string; forUser: string };

/** After the link changed, wait (up to `ms`) for it to sync back; past that it shows when it lands. */
const waitForLink = async (db: SyncDb, contactId: string, userId: string | null, ms = 5_000) => {
  const query = {
    sql: `SELECT 1 AS here FROM provider WHERE id = ? AND member_user_id IS ? LIMIT 1`,
    params: [contactId, userId],
  };
  const end = Date.now() + ms;
  for (;;) {
    if ((await readRows<Computed<{ here: number }>>(db, query)).length > 0) return;
    if (Date.now() >= end) return;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};

/** Merge a saved person with a member; the Undo of `separate` too. */
export const merge = async (
  db: SyncDb,
  { groupId, forUser }: Who,
  { contactId, userId }: { contactId: string; userId: string },
) => {
  await rpc.careGroup.linkContact({ groupId, contactId, userId }, { context: { forUser } });
  await waitForLink(db, contactId, userId);
};

/** Take a saved person and their member apart; the Undo of `merge` too. */
export const separate = async (db: SyncDb, { groupId, forUser }: Who, contactId: string) => {
  await rpc.careGroup.unlinkContact({ groupId, contactId }, { context: { forUser } });
  await waitForLink(db, contactId, null);
};

/** The names of the saved people the rows were made for, by id. */
export const contactNames = async (
  db: SyncDb,
  groupId: string,
  rows: readonly { contactId?: string | null }[],
): Promise<Map<string, string>> => {
  const ids = rows.flatMap(({ contactId }) => contactId ?? []);
  if (!ids.length) return new Map();
  const found = await readRows<Filled<DeviceRow<typeof providers, "id" | "name">, "name">>(db, {
    sql: `SELECT id, name FROM provider WHERE group_id = ? AND id IN (SELECT value FROM json_each(?)) ORDER BY id`,
    params: [groupId, JSON.stringify(ids)],
  });
  return new Map(found.map(({ id, name }) => [id, name]));
};
