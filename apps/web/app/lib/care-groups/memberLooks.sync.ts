import type { careGroupMembers, DeviceRow, users } from "../sync/schema";

// A file of its own: the header's avatar reads it with every page, and the
// Members page's queries and text (`members.sync`) stay off that first load.

/** A member's look: their membership and their avatar choice (`memberLooksQuery`). */
export type MemberLookRow = DeviceRow<typeof careGroupMembers, "id" | "user_id" | "created_at"> &
  DeviceRow<typeof users, "avatar_color" | "avatar_icon">;

/** The group's members with their avatar choices, for the member-aware avatar. */
export const memberLooksQuery = (groupId: string) => ({
  sql: `SELECT m.id, m.user_id, m.created_at, u.avatar_color, u.avatar_icon
        FROM care_group_member m LEFT JOIN "user" u ON u.id = m.user_id
        WHERE m.group_id = ?
        ORDER BY m.id`,
  params: [groupId],
});
