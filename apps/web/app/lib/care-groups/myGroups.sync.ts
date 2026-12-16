import type { MyGroup } from "../core/rpc";
import type { careGroupMembers, careGroups, DeviceRow } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

// The user's care groups on this device. A file of its own, so the /app frame
// (its group menu) doesn't load the timeline's queries and writes on every page.

export type GroupRow = DeviceRow<typeof careGroups, "id" | "name"> &
  DeviceRow<typeof careGroupMembers, "role"> & {
    recipient_id: string | null;
    recipient_name: string | null;
    recipient_preferred_name: string | null;
    recipient_time_zone: string | null;
    recipient_place: string | null;
    /** The recipient's home row: null when they have none. */
    recipient_home_id: string | null;
    recipient_city: string | null;
    recipient_state: string | null;
  };

/** The groups `userId` belongs to, with their role and the recipient. */
export const myGroupsQuery = (userId: string): LocalQuery => ({
  sql: `SELECT g.id, g.name, m.role, r.id AS recipient_id, r.name AS recipient_name,
               r.preferred_name AS recipient_preferred_name, r.time_zone AS recipient_time_zone,
               r.place AS recipient_place, h.id AS recipient_home_id,
               h.city AS recipient_city, h.state AS recipient_state
        FROM care_group g
        JOIN care_group_member m ON m.group_id = g.id AND m.user_id = ?
        LEFT JOIN care_recipient r ON r.group_id = g.id
        LEFT JOIN care_recipient_home h ON h.group_id = g.id AND h.recipient_id = r.id
        ORDER BY g.name, g.id`,
  params: [userId],
});

/** One group `userId` belongs to (no row when they aren't a member, or it isn't on the device). */
export const myGroupQuery = (userId: string, groupId: string): LocalQuery => ({
  sql: `SELECT g.id, g.name, m.role, r.id AS recipient_id, r.name AS recipient_name,
               r.preferred_name AS recipient_preferred_name, r.time_zone AS recipient_time_zone,
               r.place AS recipient_place, h.id AS recipient_home_id,
               h.city AS recipient_city, h.state AS recipient_state
        FROM care_group g
        JOIN care_group_member m ON m.group_id = g.id AND m.user_id = ?
        LEFT JOIN care_recipient r ON r.group_id = g.id
        LEFT JOIN care_recipient_home h ON h.group_id = g.id AND h.recipient_id = r.id
        WHERE g.id = ? LIMIT 1`,
  params: [userId, groupId],
});

export const toMyGroup = (row: GroupRow): MyGroup => ({
  id: row.id,
  name: row.name ?? "",
  role: (row.role ?? null) as MyGroup["role"],
  recipient: row.recipient_id
    ? { id: row.recipient_id, displayName: row.recipient_preferred_name || row.recipient_name || "" }
    : null,
});
