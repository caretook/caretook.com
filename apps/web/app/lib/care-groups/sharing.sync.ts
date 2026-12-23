import type { SharedField } from "@caretook/data/schema";
import type { careGroupMembers, careGroups, DeviceRow } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import { SHARED_FIELDS } from "@caretook/data/domain";
import { parseJson } from "../core/json";

/** One of the user's groups, and what they ticked for it to see of their account (`shared_fields`, JSON text). */
export type SharingRow = DeviceRow<typeof careGroups, "id" | "name"> &
  DeviceRow<typeof careGroupMembers, "shared_fields">;

/** What each of `userId`'s groups sees of their account's contact details, by name. */
export const sharingQuery = (userId: string): LocalQuery => ({
  sql: `SELECT g.id, g.name, m.shared_fields FROM care_group g
        JOIN care_group_member m ON m.group_id = g.id AND m.user_id = ?
        ORDER BY g.name, g.id`,
  params: [userId],
});

/** The ticked details, in order. */
export const toSharedFields = (json: string | null): SharedField[] => {
  const ticked = parseJson(json);
  return Array.isArray(ticked) ? SHARED_FIELDS.filter((field) => ticked.includes(field)) : [];
};
