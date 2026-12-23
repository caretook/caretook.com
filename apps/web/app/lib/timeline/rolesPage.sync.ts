import type { EntryRole } from "@caretook/data/domain";
import type { HideableBuiltInRole } from "@caretook/data/schema";
import type { DeviceRow, groupRoles } from "../sync/schema";
import type { LocalQuery } from "./timeline.sync";

import { isNoRole } from "@caretook/data/domain";
import { builtInRoleRowId, HIDEABLE_BUILT_IN_ROLES } from "@caretook/data/schema";
import { useLiveQuery } from "../sync/index";

// The Roles page in group settings, from the device's copy (one query for the
// page): Driver and Phone support (no role is none to manage), then the group's own roles by name.
// Each says whether it's built in or who added it, whether it's hidden, and
// how many live events hold or need it (a note has only With). A built-in's `group_role`
// row only carries its hidden state, so it is never listed as a role itself,
// and a role for one entry alone (`entry_id` set) is that entry's, not the group's.

/** The built-ins the page lists. */
const LISTED = HIDEABLE_BUILT_IN_ROLES.filter((role) => !isNoRole(role));

/**
 * A role on the page. `id` is its `group_role` row's id: a built-in's derived
 * one (`builtInRoleRowId`), whether or not its row exists. `name` is a group's
 * own role's name; null on a built-in (its label is translated).
 */
export type RolesPageRow = DeviceRow<typeof groupRoles, "id" | "name"> & {
  /** The role as entries store it: a built-in's word, or `custom-` and the row's id. */
  role: EntryRole;
  /** The built-in's word; null on the group's own roles. */
  builtin: HideableBuiltInRole | null;
  /** Who added a group's own role, by their profile's name; null on a built-in or an unknown member. */
  creator: string | null;
  /** 1: not offered when picking a role. */
  hidden: 0 | 1;
  /** Live events holding or needing it, each once. */
  entries: number;
};

/** The page's roles, built-ins first in their order, then the group's own A to Z, each with its count. */
export const rolesPageQuery = (groupId: string): LocalQuery => {
  const builtIns = LISTED.map(() => "(?, ?, ?)").join(", ");
  return {
    sql: `WITH live AS (
            SELECT id FROM timeline_entry
            WHERE group_id = ? AND deleted_at IS NULL AND kind = 'event'
          ),
          used(entry_id, role) AS (
            SELECT m.entry_id, CASE WHEN m.role = 'with' THEN 'going' ELSE m.role END
              FROM timeline_entry_member m JOIN live l ON l.id = m.entry_id
            UNION
            SELECT n.entry_id, CASE WHEN n.role = 'with' THEN 'going' ELSE n.role END
              FROM timeline_entry_need n JOIN live l ON l.id = n.entry_id
          ),
          built_in(word, id, place) AS (VALUES ${builtIns})
          SELECT id, role, builtin, name, creator, hidden, entries FROM (
            SELECT b.id, b.word AS role, b.word AS builtin, NULL AS name, NULL AS creator, b.place,
              COALESCE((SELECT max(r.hidden) FROM group_role r
                        WHERE r.group_id = ? AND r.builtin = b.word), 0) AS hidden,
              (SELECT count(*) FROM used u WHERE u.role = b.word) AS entries
            FROM built_in b
            UNION ALL
            SELECT r.id, 'custom-' || lower(r.id), NULL, r.name, p.name, ${LISTED.length},
              COALESCE(r.hidden, 0),
              (SELECT count(*) FROM used u WHERE u.role = 'custom-' || lower(r.id))
            FROM group_role r LEFT JOIN "user" p ON p.id = r.created_by
            WHERE r.group_id = ? AND r.builtin IS NULL AND r.entry_id IS NULL AND r.name IS NOT NULL
          )
          ORDER BY place, name COLLATE NOCASE, id`,
    params: [
      groupId,
      ...LISTED.flatMap((word, place) => [word, builtInRoleRowId(groupId, word), place]),
      groupId,
      groupId,
    ],
  };
};

// One array for every render: `useLiveQuery` treats a new `initial` as new loader data.
const NO_ROWS: RolesPageRow[] = [];

/** The page's roles, live (so a hide, a rename or a new role arriving by sync moves its row). */
export function useRolesPage(groupId: string, initial: RolesPageRow[] = NO_ROWS): RolesPageRow[] {
  const query = rolesPageQuery(groupId);
  return useLiveQuery<RolesPageRow>(query.sql, query.params, initial);
}
